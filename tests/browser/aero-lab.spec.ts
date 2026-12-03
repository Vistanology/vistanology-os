import { mkdir, readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { demo, demoCredentials } from '../../packages/foundation/src/seed.js';

test('aplica e exporta preferências Aero sem alterar o contexto da conta', async ({ page, baseURL }, info) => {
  const database = connect(databaseConfig('migration', true));
  await database.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'").finally(() => database.close());
  const { password } = await demoCredentials(localDirectory(), true);
  const login = await page.request.post('/api/auth/sign-in/email', { headers: { origin: baseURL! }, data: { email: demo.professional.email, password } });
  expect(login.status()).toBe(200);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.name));
  const trigger = page.locator('.account-menu > summary');
  const lab = page.getByRole('dialog', { name: 'Laboratório Aero' });
  const launcher = page.getByRole('region', { name: 'Aplicativos habilitados' });
  async function open() {
    await trigger.click();
    await page.getByRole('button', { name: 'Laboratório Aero', exact: true }).click();
    await expect(lab).toBeVisible();
  }
  await page.goto('/');
  await expect(launcher.getByLabel('Estabelecimento')).toBeVisible();
  await open();
  await lab.getByRole('radio', { name: 'Aurora Noite' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'night');
  await lab.getByRole('slider', { name: /Bolhas ambiente/ }).fill('4');
  await expect(page.locator('.aero-atmosphere i')).toHaveCount(4);
  await lab.getByRole('slider', { name: /Brilho da aurora/ }).fill('64');
  await lab.getByRole('slider', { name: /Intensidade do vidro/ }).fill('19');
  expect(await page.locator('html').evaluate(root => [root.style.getPropertyValue('--aero-glow'), root.style.getPropertyValue('--aero-blur')])).toEqual(['64%', '19px']);
  await lab.getByRole('switch', { name: /Transparência reduzida/ }).check();
  await expect(page.locator('.aero-atmosphere')).toBeHidden();
  await lab.getByRole('switch', { name: /Densidade compacta/ }).check();
  await lab.getByRole('switch', { name: /Animações/ }).uncheck();
  await lab.getByRole('switch', { name: /Sons da interface/ }).check();
  const downloaded = page.waitForEvent('download');
  await lab.getByRole('button', { name: 'Exportar preferências JSON' }).click();
  const saved = JSON.parse(await readFile(await (await downloaded).path(), 'utf8'));
  expect(saved).toEqual({ theme: 'night', blur: 19, glow: 64, bubbles: 4, motion: false, sound: true, solid: true, compact: true });
  await page.keyboard.press('Escape');
  await expect(lab).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(launcher.getByLabel('Estabelecimento')).toBeVisible();
  await open();
  await expect(lab.getByRole('radio', { name: 'Aurora Noite' })).toBeChecked();
  await expect(lab.getByRole('switch', { name: /Densidade compacta/ })).toBeChecked();
  await lab.getByRole('button', { name: 'Restaurar aparência' }).click();
  await expect(lab.getByRole('radio', { name: 'Automático' })).toBeChecked();
  await expect(lab.getByRole('slider', { name: /Bolhas ambiente/ })).toHaveValue('1');
  await expect(lab.getByRole('switch', { name: /Sons da interface/ })).not.toBeChecked();
  const viewport = page.viewportSize()!;
  for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844], [414, 896], [430, 932], [844, 390],
    [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3840, 2160]] as const) {
    await page.setViewportSize({ width, height });
    expect(await lab.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await lab.evaluate(node => { const rect = node.getBoundingClientRect(); return rect.top >= 0 && rect.bottom <= innerHeight; })).toBe(true);
  }
  await page.setViewportSize(viewport);
  const mobile = info.project.name === 'mobile';
  await lab.getByRole('radio', { name: mobile ? 'Aero Dia' : 'Aurora Noite' }).check();
  expect(await page.locator('.aero-lab-heading').evaluate(async header => {
    const art = getComputedStyle(header).backgroundImage.match(/url\("([^"]+)"\)/)?.[1];
    if (!art) return 0;
    const image = new Image(); image.src = art;
    await image.decode();
    return image.naturalWidth;
  })).toBeGreaterThan(0);
  await lab.evaluate(node => { node.scrollTop = 0; });
  await mkdir('reports/aurora-aero-lab', { recursive: true });
  await page.screenshot({ path: 'reports/aurora-aero-lab/' + (mobile ? 'mobile-day' : 'desktop-night') + '.png', animations: 'disabled' });
  await page.keyboard.press('Escape');
  await launcher.getByLabel('Estabelecimento').selectOption({ label: demo.cali.name });
  await launcher.getByRole('button', { name: 'Vista Saúde Cali Saúde' }).click();
  const clinic = page.getByRole('region', { name: 'Estabelecimento em uso' });
  await expect(clinic.getByRole('heading', { name: demo.cali.name })).toBeAttached();
  await open();
  await lab.getByRole('radio', { name: 'Aurora Noite' }).check();
  await page.keyboard.press('Escape');
  await expect(clinic.getByRole('heading', { name: demo.cali.name })).toBeAttached();
  expect(errors).toEqual([]);
});
