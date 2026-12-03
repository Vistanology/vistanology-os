import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { demo, demoCredentials } from '../../packages/foundation/src/seed.js';

test('instala arquivos estáticos, controla a atualização e mantém a API fora do cache offline', async ({ page, context }) => {
  await page.goto('/');
  const auth = page.getByRole('heading', { name: 'Entre na sua conta' });
  await expect(auth).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ lang: 'pt-BR', display: 'standalone', start_url: '/',
    icons: expect.arrayContaining([expect.objectContaining({ sizes: '192x192' }), expect.objectContaining({ sizes: '512x512' })]) });
  expect((await page.request.get('/vista-512.png')).headers()['content-type']).toContain('image/png');

  const compiled = join('apps', 'web', 'dist', 'sw.js');
  const original = await readFile(compiled, 'utf8');
  try {
    await writeFile(compiled, original + '\n/* Verificação da atualização no navegador */\n', 'utf8');
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    const update = page.getByRole('button', { name: 'Atualizar aplicativo' });
    await expect(update).toBeVisible();
    await Promise.all([page.waitForEvent('load'), update.click()]);
    await expect(update).toHaveCount(0);
  } finally {
    await writeFile(compiled, original, 'utf8');
  }
  await expect(auth).toBeVisible();

  const cachedPaths = await page.evaluate(async () => {
    const keys = await caches.keys();
    const files = await Promise.all(keys.map(async (key) => (await (await caches.open(key)).keys()).map((item) => new URL(item.url).pathname)));
    return files.flat();
  });
  expect(cachedPaths).toContain('/index.html');
  expect(cachedPaths).toContain('/vista-login.webp');
  expect(cachedPaths.every((path) => !path.startsWith('/api/'))).toBe(true);

  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Sem conexão/)).toBeVisible();
    await expect(page.getByText('Não foi possível conectar à Vistanology.')).toBeVisible();
    expect(await page.evaluate(() => fetch('/api/account').then(() => 'resposta', () => 'indisponível'))).toBe('indisponível');
    await page.screenshot({ path: join('reports', 'phase-11', 'pwa-offline.png') });
  } finally { await context.setOffline(false); }
});

test('mantém acesso por teclado e layout sem rolagem horizontal nas dez larguras', async ({ page }) => {
  const widths = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560];
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Aparência', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: 'E-mail' })).toBeFocused();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow();
    if ([390, 1440].includes(width)) await page.screenshot({ path: join('reports', 'phase-11', 'autenticacao-' + width + '.png'), fullPage: true });
  }
  const admin = connect(databaseConfig('migration', true));
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
  } finally { await admin.close(); }
  const { password } = await demoCredentials(localDirectory(), true);
  await page.getByRole('textbox', { name: 'E-mail' }).fill(demo.professional.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Abrir Cali Saúde', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cali Saúde', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agenda', exact: true })).toBeVisible();
  expect(await page.evaluate(() => ({
    institutional: getComputedStyle(document.querySelector('.workspace-header')!).fontFamily,
    operations: getComputedStyle(document.querySelector('.clinic-panel')!).fontFamily,
  }))).toMatchObject({ institutional: expect.stringContaining('Source Sans 3'), operations: expect.stringContaining('Source Sans 3') });
  await page.getByRole('button', { name: 'Agenda', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Agenda', exact: true })).toBeVisible();
  await page.locator('.agenda-filters > summary').click();
  await expect(page.getByLabel('Filtrar por profissional')).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow();
    if ([320, 390, 1440, 1920].includes(width)) await page.screenshot({ path: join('reports', 'phase-11', 'clinica-' + width + '.png'), fullPage: true });
  }
  for (const appearance of ['light', 'night'] as const) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const account = page.locator('.account-menu > summary');
    await expect(account).toHaveAccessibleName(/Menu da conta/);
    await account.click();
    await page.getByRole('combobox', { name: 'Aparência', exact: true }).selectOption(appearance);
    await expect(page.locator('html')).toHaveAttribute('data-appearance', appearance);
    await account.click();
    for (const [module, region] of [['Recepção', 'Recepção'], ['Financeiro', 'Financeiro'], ['Chat interno', 'Chat interno']] as const) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole('navigation', { name: 'Operação da clínica', exact: true }).getByRole('button', { name: module, exact: true }).click();
      await expect(page.getByRole('region', { name: region, exact: true })).toBeVisible();
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await noOverflow();
      }
    }
  }
  const menu = page.getByRole('button', { name: 'Mais', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Avisos da clínica', exact: true }).click();
  await expect(page.getByText(/Avisos no dispositivo indisponíveis neste ambiente/)).toBeVisible();
});
