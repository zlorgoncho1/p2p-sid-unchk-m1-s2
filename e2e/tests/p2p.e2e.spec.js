const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { URLS } = require('../env');
const { runCompose, isReachable } = require('../helpers');

const NODE_OPTIONS = {
  'Node A': URLS.nodeA,
  'Node B': URLS.nodeB,
  'Node C': URLS.nodeC
};

test.describe.configure({ mode: 'serial' });

test('covers the full P2P workflow end to end', async ({ page }, testInfo) => {
  test.slow();

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Console de démonstration P2P' })).toBeVisible();

  await test.step('starts with three reachable nodes', async () => {
    const responses = await Promise.all([
      page.request.get(`${URLS.nodeA}/files`),
      page.request.get(`${URLS.nodeB}/files`),
      page.request.get(`${URLS.nodeC}/files`)
    ]);

    for (const response of responses) {
      expect(response.ok()).toBeTruthy();
    }
  });

  await test.step('lists local files on each node', async () => {
    for (const [label, url] of Object.entries(NODE_OPTIONS)) {
      await selectNode(page, label, url);
      await refreshFiles(page);

      const files = await getLocalFileNames(page);
      expect(files).toEqual([]);
      await expect(page.getByTestId('local-files-empty')).toBeVisible();
    }
  });

  await test.step('uploads a file from the UI and replicates it to all peers', async () => {
    await selectNode(page, 'Node A', URLS.nodeA);
    await page.getByTestId('file-input').setInputFiles({
      name: 'demo.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Bonjour P2P')
    });
    await page.getByTestId('upload-button').click();
    await expect.poll(() => page.getByTestId('status-message').textContent()).toContain('Liste locale chargée');

    for (const [label, url] of Object.entries(NODE_OPTIONS)) {
      await selectNode(page, label, url);
      await expectLocalFile(page, 'demo.txt');
    }
  });

  await test.step('downloads the replicated file from another node', async () => {
    await selectNode(page, 'Node C', URLS.nodeC);
    const download = await triggerLocalDownload(page, 'demo.txt');
    const contents = await saveAndReadDownload(download, testInfo, 'demo-from-node-c.txt');
    expect(contents).toBe('Bonjour P2P');
  });

  await test.step('uploads a filename containing spaces, commas and accents', async () => {
    const richFilename = 'photo de test, mars 2026 (résumé).png';
    const richBuffer = Buffer.from('contenu binaire enrichi');

    await selectNode(page, 'Node A', URLS.nodeA);
    await page.getByTestId('file-input').setInputFiles({
      name: richFilename,
      mimeType: 'application/octet-stream',
      buffer: richBuffer
    });
    await page.getByTestId('upload-button').click();
    await expect.poll(() => page.getByTestId('status-message').textContent()).toContain('Liste locale chargée');

    for (const [label, url] of Object.entries(NODE_OPTIONS)) {
      await selectNode(page, label, url);
      await expectLocalFile(page, richFilename);
    }

    await selectNode(page, 'Node B', URLS.nodeB);
    const download = await triggerLocalDownload(page, richFilename);
    const contents = await saveAndReadDownload(download, testInfo, 'rich-filename.bin');
    expect(contents).toBe('contenu binaire enrichi');
  });

  await test.step('searches a file in neighboring peers when it is absent locally', async () => {
    const response = await page.request.post(`${URLS.nodeA}/files/local-only.txt`, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Replicated': 'true'
      },
      data: Buffer.from('Recherche distribuée entre voisins')
    });
    expect(response.ok()).toBeTruthy();

    await selectNode(page, 'Node C', URLS.nodeC);
    await refreshFiles(page);
    expect(await getLocalFileNames(page)).not.toContain('local-only.txt');

    await page.getByTestId('distributed-search-input').fill('local-only.txt');
    const download = await triggerDistributedDownload(page);
    const contents = await saveAndReadDownload(download, testInfo, 'local-only.txt');
    expect(contents).toBe('Recherche distribuée entre voisins');

    await refreshFiles(page);
    expect(await getLocalFileNames(page)).not.toContain('local-only.txt');
  });

  await test.step('continues to work when a node is stopped', async () => {
    runCompose(['stop', 'node-b']);
    await expect.poll(() => isReachable(`${URLS.nodeB}/files`)).toBe(false);

    await selectNode(page, 'Node A', URLS.nodeA);
    await page.getByTestId('file-input').setInputFiles({
      name: 'degraded.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Réplication partielle tolérante aux pannes')
    });
    await page.getByTestId('upload-button').click();
    await expect.poll(() => page.getByTestId('status-message').textContent()).toContain('Liste locale chargée');

    await selectNode(page, 'Node C', URLS.nodeC);
    await expectLocalFile(page, 'degraded.txt');

    const localOnlyFailureResponse = await page.request.post(`${URLS.nodeA}/files/search-under-failure.txt`, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Replicated': 'true'
      },
      data: Buffer.from('Lecture distribuée malgré une panne')
    });
    expect(localOnlyFailureResponse.ok()).toBeTruthy();

    await refreshFiles(page);
    expect(await getLocalFileNames(page)).not.toContain('search-under-failure.txt');

    await page.getByTestId('distributed-search-input').fill('search-under-failure.txt');
    const download = await triggerDistributedDownload(page);
    const contents = await saveAndReadDownload(download, testInfo, 'search-under-failure.txt');
    expect(contents).toBe('Lecture distribuée malgré une panne');
  });
});

async function selectNode(page, label, url) {
  await page.getByTestId('node-select').selectOption(url);
  await expect(page.getByTestId('selected-node-label')).toHaveText(label);
}

async function refreshFiles(page) {
  await page.getByTestId('refresh-button').click();
}

async function getLocalFileNames(page) {
  return page.locator('[data-testid="local-file-item"]').evaluateAll((elements) =>
    elements
      .map((element) => element.getAttribute('data-filename'))
      .filter((value) => typeof value === 'string')
      .sort()
  );
}

async function expectLocalFile(page, filename) {
  await expect
    .poll(async () => {
      await refreshFiles(page);
      return getLocalFileNames(page);
    })
    .toContain(filename);
}

async function triggerLocalDownload(page, filename) {
  const downloadPromise = page.waitForEvent('download');
  await page.locator(`[data-testid="local-file-download"][data-filename="${filename}"]`).click();
  return downloadPromise;
}

async function triggerDistributedDownload(page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('distributed-search-button').click();
  return downloadPromise;
}

async function saveAndReadDownload(downloadPromise, testInfo, outputName) {
  const download = await downloadPromise;
  const outputPath = testInfo.outputPath(outputName);
  await download.saveAs(outputPath);
  return fs.readFileSync(outputPath, 'utf8');
}
