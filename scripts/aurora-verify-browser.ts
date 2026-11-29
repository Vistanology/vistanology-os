import { chromium, expect, type Cookie } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localDirectory } from '../packages/foundation/src/config.js';

const root = 'reports/v1.2-aurora';
const scenario = JSON.parse(await readFile('reports/visual-review-0342cb3/scenario.json', 'utf8')) as { name: string; organizationId: string; today: string; weekStart: string };
const password = await readFile(join(localDirectory(), 'demo-password.txt'), 'utf8');
const browser = await chromium.launch({ channel: 'msedge' });
const results: object[] = [];
const errors: string[] = [];
let authentication: Cookie[] = [];
try {
  for (const { mobile, appearance } of [{ mobile: false, appearance: 'light' }, { mobile: false, appearance: 'night' }, { mobile: true, appearance: 'light' }, { mobile: true, appearance: 'night' }]) {
    const directory = (mobile ? 'mobile-' : 'desktop-') + (appearance === 'night' ? 'dark' : 'light');
    await mkdir(join(root, directory), { recursive: true });
    const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 900 }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:5173');
    await page.getByRole('combobox', { name: 'Aparência', exact: true }).selectOption(appearance);
    await expect(page.locator('html')).toHaveAttribute('data-appearance', appearance);
    await page.screenshot({ path: join(root, directory, '01-login.png') });
    await page.getByLabel('E-mail', { exact: true }).fill('alex@vista-demo.test');
    await page.getByLabel('Senha', { exact: true }).fill(password.trim());
    if (authentication.length) {
      await context.addCookies(authentication);
      await page.reload();
    } else {
      const response = page.waitForResponse(response => response.url().endsWith('/api/auth/sign-in/email'));
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      if ((await response).status() === 429) {
        await page.waitForTimeout(60_000);
        await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      }
      await expect(page.getByRole('heading', { name: 'Meus estabelecimentos' })).toBeVisible();
      authentication = await context.cookies();
    }
    await expect(page.getByRole('heading', { name: 'Meus estabelecimentos' })).toBeVisible();
    await page.screenshot({ path: join(root, directory, '02-central.png') });
    await page.getByRole('button', { name: 'Abrir ' + scenario.name, exact: true }).click();
    await expect(page.locator('.clinic-panel')).toBeVisible();
    const navigate = async (name: string) => {
      if (mobile) await page.getByRole('button', { name: 'Mais', exact: true }).click();
      await (mobile ? page.getByRole('dialog', { name: 'Módulos da clínica' }) : page.getByRole('navigation', { name: 'Operação da clínica' })).getByRole('button', { name, exact: true }).click();
    };
    await navigate('Agenda');
    await expect(page.getByRole('combobox', { name: 'Visualização', exact: true })).toBeVisible();
    await page.getByLabel('Data da agenda').fill(scenario.weekStart);
    await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('week', { timeout: 10000 }).catch(async failure => {
      await page.screenshot({ path: join(root, directory, 'failure.png') });
      console.log(await page.locator('body').innerText());
      throw failure;
    });
    await expect(page.locator(mobile ? '.agenda-mobile' : '.week-scroll')).toBeVisible();
    await expect(page.getByText('Carregando agenda…', { exact: true })).toHaveCount(0);
    await page.screenshot({ path: join(root, directory, '06-agenda-semanal.png'), fullPage: false });
    if (!mobile) {
      const group = page.getByRole('button', { name: /atendimentos simultâneos/ }).first();
      await group.click();
      const dialog = page.getByRole('dialog', { name: 'Atendimentos simultâneos' });
      await expect(dialog).toBeVisible();
      const count = await dialog.locator('li').count();
      expect(count).toBeGreaterThan(1);
      await page.screenshot({ path: join(root, directory, '06-grupo-simultaneo.png') });
      await dialog.getByRole('button', { name: 'Fechar grupo' }).click();
    }
    await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('day');
    await page.getByLabel('Data da agenda').fill(scenario.today);
    await expect(page.getByText('Carregando agenda…', { exact: true })).toHaveCount(0);
    if (!mobile) {
      await expect(page.locator('.timeline-scroll')).toBeVisible();
      expect(await page.locator('.timeline-scroll').evaluate(node => node.scrollTop)).toBeGreaterThan(300);
      await page.getByLabel('Escala de horários').selectOption('2.4');
    }
    await page.screenshot({ path: join(root, directory, '05-agenda-diaria.png'), fullPage: false });
    await page.getByRole('button', { name: 'Trocar estabelecimento', exact: true }).click();
    const picker = page.getByRole('dialog', { name: 'Trocar estabelecimento' });
    await picker.getByLabel('Buscar estabelecimento').fill('Miss');
    await expect(picker.getByRole('button', { name: 'Abrir Miss Fortune Saúde', exact: true })).toBeVisible();
    await page.screenshot({ path: join(root, directory, '03-seletor.png') });
    await picker.getByRole('button', { name: 'Fechar seletor' }).click();
    for (const width of mobile ? [320, 360, 390, 430, 768] : [1024, 1280, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: mobile ? 844 : 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const metrics = await page.evaluate(() => ({
        headerHeight: document.querySelector('.workspace-header')?.getBoundingClientRect().height,
        contentTop: document.querySelector('.clinic-section')?.getBoundingClientRect().top,
        globalNavigationCount: document.querySelectorAll('.workspace-navigation').length,
      }));
      results.push({ width, mobile, appearance, ...metrics });
    }
    await context.close();
  }
  expect(errors).toEqual([]);
  await writeFile(join(root, 'baseline/browser-check.json'), JSON.stringify({ capturedAt: new Date().toISOString(), browser: 'Microsoft Edge', checkpoint: 'V1.2 worktree', scenario, deviceScaleFactor: 2, results, pageErrors: errors }, null, 2));
} finally { await browser.close(); }
