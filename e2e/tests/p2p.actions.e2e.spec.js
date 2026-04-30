const { test, expect } = require('@playwright/test');
const { URLS } = require('../env');

test.describe('UI · actions par fichier (preview / delete)', () => {
  const createdFilenames = new Set();

  test.afterEach(async ({ page }) => {
    for (const name of createdFilenames) {
      for (const url of [URLS.nodeA, URLS.nodeB, URLS.nodeC]) {
        try {
          await page.request.delete(`${url}/files/${name}`, {
            headers: { 'X-Replicated': 'true' }
          });
        } catch {
          // best-effort cleanup
        }
      }
      await expect
        .poll(async () => {
          const checks = await Promise.all(
            [URLS.nodeA, URLS.nodeB, URLS.nodeC].map(async (url) => {
              const res = await page.request.get(`${url}/files/internal/${name}`);
              return res.status();
            })
          );
          return checks.every((status) => status === 404);
        })
        .toBe(true);
    }
    createdFilenames.clear();
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Console de démonstration P2P' })
    ).toBeVisible();
    await page.getByTestId('node-select').selectOption(URLS.nodeA);
    await expect(page.getByTestId('selected-node-label')).toHaveText('Node A');
  });

  test('prévisualise un fichier texte dans une modale', async ({ page }) => {
    const filename = `preview-${Date.now()}.txt`;
    const payload = 'Bonjour aperçu P2P';
    const upload = await page.request.post(`${URLS.nodeA}/files/${filename}`, {
      headers: { 'Content-Type': 'application/octet-stream' },
      data: Buffer.from(payload)
    });
    expect(upload.ok()).toBeTruthy();
    createdFilenames.add(filename);

    await page.getByTestId('refresh-button').click();
    await expect(
      page.locator(`[data-testid="local-file-item"][data-filename="${filename}"]`)
    ).toBeVisible();

    await page
      .locator(`[data-testid="local-file-preview"][data-filename="${filename}"]`)
      .click();

    await expect(page.getByTestId('preview-overlay')).toBeVisible();
    await expect(page.getByTestId('preview-filename')).toHaveText(filename);
    await expect(page.getByTestId('preview-text')).toHaveText(payload);

    await page.getByTestId('preview-close').click();
    await expect(page.getByTestId('preview-overlay')).toHaveCount(0);

    page.once('dialog', (dialog) => dialog.accept());
    await page
      .locator(`[data-testid="local-file-delete"][data-filename="${filename}"]`)
      .click();
    await expect(
      page.locator(`[data-testid="local-file-item"][data-filename="${filename}"]`)
    ).toHaveCount(0);
  });

  test('supprime un fichier après confirmation et propage aux pairs', async ({ page }) => {
    const filename = `delete-${Date.now()}.txt`;
    const upload = await page.request.post(`${URLS.nodeA}/files/${filename}`, {
      headers: { 'Content-Type': 'application/octet-stream' },
      data: Buffer.from('à supprimer')
    });
    expect(upload.ok()).toBeTruthy();
    createdFilenames.add(filename);

    await page.getByTestId('refresh-button').click();
    await expect(
      page.locator(`[data-testid="local-file-item"][data-filename="${filename}"]`)
    ).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page
      .locator(`[data-testid="local-file-delete"][data-filename="${filename}"]`)
      .click();

    await expect(
      page.locator(`[data-testid="local-file-item"][data-filename="${filename}"]`)
    ).toHaveCount(0);

    const peerCheck = await page.request.get(
      `${URLS.nodeB}/files/internal/${filename}`
    );
    expect(peerCheck.status()).toBe(404);
  });

  test('annule la suppression si l’utilisateur refuse la confirmation', async ({ page }) => {
    const filename = `keep-${Date.now()}.txt`;
    const upload = await page.request.post(`${URLS.nodeA}/files/${filename}`, {
      headers: { 'Content-Type': 'application/octet-stream' },
      data: Buffer.from('on garde')
    });
    expect(upload.ok()).toBeTruthy();
    createdFilenames.add(filename);

    await page.getByTestId('refresh-button').click();
    await expect(
      page.locator(`[data-testid="local-file-item"][data-filename="${filename}"]`)
    ).toBeVisible();

    page.once('dialog', (dialog) => dialog.dismiss());
    await page
      .locator(`[data-testid="local-file-delete"][data-filename="${filename}"]`)
      .click();

    await expect(
      page.locator(`[data-testid="local-file-item"][data-filename="${filename}"]`)
    ).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page
      .locator(`[data-testid="local-file-delete"][data-filename="${filename}"]`)
      .click();
    await expect(
      page.locator(`[data-testid="local-file-item"][data-filename="${filename}"]`)
    ).toHaveCount(0);
  });
});
