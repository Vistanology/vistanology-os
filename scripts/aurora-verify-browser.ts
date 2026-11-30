import { chromium, expect, type Cookie } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localDirectory } from '../packages/foundation/src/config.js';

const root = 'reports/v1.2-aurora';
const scenario = JSON.parse(await readFile('reports/visual-review-0342cb3/scenario.json', 'utf8')) as { name: string; organizationId: string; today: string; weekStart: string; onboardingName: string; onboardingId: string };
const password = await readFile(join(localDirectory(), 'demo-password.txt'), 'utf8');
const browser = await chromium.launch({ channel: 'msedge' });
const results: object[] = [];
const errors: string[] = [];
const measurements: object[] = [];
await mkdir(join(root, 'performance'), { recursive: true });
let authentication: Cookie[] = [];
try {
  for (const { mobile, appearance } of [{ mobile: false, appearance: 'light' }, { mobile: false, appearance: 'night' }, { mobile: true, appearance: 'light' }, { mobile: true, appearance: 'night' }]) {
    const directory = (mobile ? 'mobile-' : 'desktop-') + (appearance === 'night' ? 'dark' : 'light');
    await mkdir(join(root, directory), { recursive: true });
    const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 900 }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const durations: number[] = [];
    let requestCount = 0;
    let apiRequestCount = 0;
    page.on('request', request => { requestCount++; if (new URL(request.url()).pathname.startsWith('/api/')) apiRequestCount++; });
    page.on('requestfinished', request => {
      if (!new URL(request.url()).pathname.startsWith('/api/')) return;
      const timing = request.timing();
      if (timing.requestStart >= 0 && timing.responseEnd >= timing.requestStart) durations.push(timing.responseEnd - timing.requestStart);
    });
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
    const switchStarted = Date.now();
    await page.getByRole('button', { name: 'Abrir ' + scenario.name, exact: true }).click();
    await expect(page.locator('.clinic-panel')).toBeVisible();
    const switchMilliseconds = Date.now() - switchStarted;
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
    await page.setViewportSize({ width: mobile ? 390 : 1440, height: mobile ? 844 : 900 });
    await navigate('Financeiro');
    await expect(page.getByText('Carregando seleção financeira…', { exact: true })).toHaveCount(0);
    await expect(page.locator('.finance-summary')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: join(root, directory, '15-financeiro.png') });
    await navigate('Lista de espera');
    await expect(page.getByText('Carregando lista de espera…', { exact: true })).toHaveCount(0);
    await expect(page.locator('.waitlist-policy')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: join(root, directory, '13-lista-espera.png') });
    await navigate('Configurações do estabelecimento');
    await expect(page.getByRole('form', { name: 'Editar configurações do estabelecimento' })).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 0 }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: join(root, directory, '17-configuracoes.png') });
    await page.getByRole('button', { name: 'Voltar à central Vistanology OS' }).click();
    await expect(page.getByRole('heading', { name: 'Meus estabelecimentos' })).toBeVisible();
    await page.screenshot({ path: join(root, directory, '02-central-recentes.png') });
    await page.getByRole('button', { name: 'Abrir ' + scenario.onboardingName, exact: true }).click();
    await expect(page.locator('.clinic-panel')).toBeVisible();
    if (mobile) await page.getByRole('button', { name: 'Mais', exact: true }).click();
    await (mobile ? page.getByRole('dialog', { name: 'Módulos da clínica' }) : page.getByRole('navigation', { name: 'Operação da clínica' })).getByRole('button', { name: 'Retomar configuração', exact: true }).click();
    await expect(page.locator('.clinic-setup')).toBeVisible();
    await page.screenshot({ path: join(root, directory, '20-onboarding.png') });
    const pageMetrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      return { domContentLoadedMilliseconds: navigation?.domContentLoadedEventEnd, browserJSHeapBytes: memory?.usedJSHeapSize };
    });
    const sorted = [...durations].sort((a, b) => a - b);
    measurements.push({ device: mobile ? 'mobile' : 'desktop', appearance, ...pageMetrics, switchMilliseconds, requestCount, apiRequestCount,
      apiObservedCount: sorted.length, apiResponseP95Milliseconds: sorted[Math.max(0, Math.ceil(sorted.length * .95) - 1)] });
    await context.close();
  }
  expect(errors).toEqual([]);
  await writeFile(join(root, 'performance', 'exploratory-browser.json'), JSON.stringify({
    capturedAt: new Date().toISOString(), environment: 'Windows / Edge / Vite development / vista_dev',
    scope: 'Single Horizonte scenario, four independent contexts. Includes login, navigation, calendar, switches and setup. Not a load or SQL benchmark.',
    limitations: ['No medium/large clinic volume', 'No SQL query count', 'JS heap is browser estimate, not OS or server memory', 'Warm local server; not production build'], measurements,
  }, null, 2));
  await writeFile(join(root, 'baseline/browser-check.json'), JSON.stringify({ capturedAt: new Date().toISOString(), browser: 'Microsoft Edge', checkpoint: 'V1.2 worktree', scenario, deviceScaleFactor: 2, results, pageErrors: errors }, null, 2));
} finally { await browser.close(); }
