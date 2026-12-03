import { expect, test } from '@playwright/test';
import { databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { demo, demoCredentials } from '../../packages/foundation/src/seed.js';

test('mantém o foco no seletor, devolve ao acionador e respeita movimento reduzido', async ({ page }, info) => {
  const { password } = await demoCredentials(localDirectory(), true);
  const database = connect(databaseConfig('migration', true));
  await database.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'").finally(() => database.close());
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: info.project.name === 'desktop' ? 'light' : 'dark' });
  await page.goto('/');
  await page.getByLabel('E-mail', { exact: true }).fill(demo.professional.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const launcher = page.getByRole('region', { name: 'Aplicativos habilitados' });
  await launcher.getByLabel('Estabelecimento').selectOption({ label: demo.cali.name });
  await launcher.getByRole('button', { name: 'Vista Saúde Cali Saúde', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Trocar estabelecimento · Cali Saúde', exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Trocar estabelecimento' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Fechar seletor' })).toBeFocused();
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    const escaped = await dialog.evaluate(modal => document.activeElement !== document.body && !modal.contains(document.activeElement));
    expect(escaped).toBe(false);
  }
  await dialog.getByRole('searchbox', { name: 'Buscar estabelecimento' }).fill('nenhum resultado sintético');
  await expect(dialog.getByText('Nenhum estabelecimento encontrado.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await trigger.evaluate(button => getComputedStyle(button).outlineStyle)).not.toBe('none');
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  expect(await trigger.evaluate(button => Math.max(...getComputedStyle(button).transitionDuration.split(',').map(Number.parseFloat)))).toBeLessThanOrEqual(0.001);
});
