const { test, expect } = require('@playwright/test');
const { URLS } = require('../env');

test.describe('UI · cas d’erreur (non-passants)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Console de démonstration P2P' })
    ).toBeVisible();
    await selectNode(page, 'Node A', URLS.nodeA);
  });

  test('refuse l’upload sans fichier sélectionné', async ({ page }) => {
    await page.getByTestId('upload-button').click();

    const status = page.getByTestId('status-message');
    await expect(status).toHaveText(/Choisis un fichier/);
    await expect(status).toHaveClass(/status-error/);
  });

  test('refuse une recherche distribuée sans nom', async ({ page }) => {
    await page.getByTestId('distributed-search-input').fill('   ');
    await page.getByTestId('distributed-search-button').click();

    const status = page.getByTestId('status-message');
    await expect(status).toHaveText(/Indique un nom de fichier/);
    await expect(status).toHaveClass(/status-error/);
  });

  test('affiche une erreur quand le fichier est introuvable partout', async ({ page }) => {
    await page.getByTestId('distributed-search-input').fill('inconnu-' + Date.now() + '.txt');
    await page.getByTestId('distributed-search-button').click();

    const status = page.getByTestId('status-message');
    await expect(status).toHaveText(/Téléchargement impossible/);
    await expect(status).toHaveClass(/status-error/);
  });

  test('rejette un nom de fichier trop long côté backend', async ({ page }) => {
    const tooLong = 'a'.repeat(256) + '.txt';
    const response = await page.request.post(`${URLS.nodeA}/files/${tooLong}`, {
      headers: { 'Content-Type': 'application/octet-stream' },
      data: Buffer.from('x')
    });
    expect(response.status()).toBe(400);
  });

  test('refuse un upload avec un type media non supporté', async ({ page }) => {
    const response = await page.request.post(`${URLS.nodeA}/files/test.txt`, {
      headers: { 'Content-Type': 'application/json' },
      data: '{"foo":"bar"}'
    });
    expect(response.status()).toBe(415);
  });

  test('renvoie 404 sur lecture interne d’un fichier absent', async ({ page }) => {
    const response = await page.request.get(
      `${URLS.nodeA}/files/internal/inexistant-${Date.now()}.txt`
    );
    expect(response.status()).toBe(404);
  });

  test('vide la liste et signale l’erreur si le nœud est inaccessible', async ({ page }) => {
    await page.route('**/files', (route) => route.abort('failed'));
    await page.getByTestId('refresh-button').click();

    const status = page.getByTestId('status-message');
    await expect(status).toHaveText(/Impossible de charger la liste locale/);
    await expect(status).toHaveClass(/status-error/);
    await expect(page.getByTestId('local-files-empty')).toBeVisible();

    await page.unroute('**/files');
  });
});

async function selectNode(page, label, url) {
  await page.getByTestId('node-select').selectOption(url);
  await expect(page.getByTestId('selected-node-label')).toHaveText(label);
}
