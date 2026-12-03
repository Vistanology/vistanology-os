/* global document, innerWidth, innerHeight, HTMLElement, HTMLDialogElement, localStorage, location, requestAnimationFrame, window */
import process from 'node:process';
import console from 'node:console';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const referencePath = process.argv[2];
assert(referencePath, 'Informe o caminho do HTML Optical como primeiro argumento.');
const base = 'http://127.0.0.1:5173';
const referenceUrl = 'http://optical-reference.test/';
const output = resolve(process.argv[3] ?? 'reports/aurora-optical');
const reference = await readFile(referencePath, 'utf8');
const password = (await readFile(join(process.env.LOCALAPPDATA, 'VistanologyOS', 'dev', 'demo-password.txt'), 'utf8')).trim();
const viewports = [[320,568],[360,640],[375,667],[390,844],[414,896],[430,932],[768,1024],[844,390],[1024,768],
  [1100,768],[1101,768],[1280,800],[1366,768],[1440,900],[1920,1080],[2560,1440],[3840,2160]];
const cases = [['desktop-dia',1440,900,'light'],['desktop-noite',1440,900,'dark'],['mobile-dia',390,844,'light'],['mobile-noite',390,844,'dark']];
const browser = await chromium.launch({ channel: 'msedge' });
const evidence = [];
const findings = [];
await mkdir(output, { recursive: true });

function inspect(page, surface) {
  return page.evaluate(wanted => {
    const ids = { hub: '.optical-hub, #optical-topbar, #optical-bottomnav', dashboard: '.optical-dashboard, #optical-sidebar, #optical-topbar, #optical-bottomnav',
      picker: '.optical-picker, .optical-picker-body', lab: '.aero-lab' };
    const selectors = 'button, h1, h2, h3, .ec-name, .lr-name, .sp-label, .chip, .orb, .gel, .stat-pill, .app-tile, .kpi, .card, .sd-text, .date-pill, .av-name';
    const roots = [...document.querySelectorAll(ids[wanted])];
    const outside = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) outside.push('largura da página ' + document.documentElement.scrollWidth);
    for (const root of roots) {
      for (const element of [root, ...root.querySelectorAll(selectors)]) {
        if (element.closest('.account-menu:not([open]) .account-menu-items, .visually-hidden, .sr-only')) continue;
        const { width, height, left, right } = element.getBoundingClientRect();
        if (!width || !height) continue;
        const description = (element.getAttribute('aria-label') || element.className?.baseVal || element.className || element.tagName) + ' ' + element.textContent?.trim().slice(0, 30);
        if (left < -1 || right > innerWidth + 1) outside.push(description + ' ' + Math.round(left) + '…' + Math.round(right));
        if (element instanceof HTMLElement && element.clientWidth && element.scrollWidth > element.clientWidth + 2 && !element.matches('.app-tile,.estab-card,.glass,.av-name,.sd-text')) {
          outside.push('conteúdo horizontal: ' + description + ' ' + element.scrollWidth + ' > ' + element.clientWidth);
        }
      }
      if (root instanceof HTMLDialogElement && root.open) {
        const rectangle = root.getBoundingClientRect();
        if (rectangle.top < -1 || rectangle.bottom > innerHeight + 1) outside.push('diálogo fora da altura disponível: ' + Math.round(rectangle.top) + '…' + Math.round(rectangle.bottom) + '/' + innerHeight);
      }
    }
    return [...new Set(outside)];
  }, surface);
}

const screenLabels = {
  central: 'Central e cabeçalho', aplicativos: 'Aplicativos habilitados', seletor: 'Seletor de estabelecimentos',
  painel: 'Dashboard da clínica', graficos: 'Indicadores e gráficos', navegacao: 'Navegação da clínica',
  laboratorio: 'Laboratório Aero',
};
const profileLabels = {
  'desktop-dia': 'Desktop · Aero Dia', 'desktop-noite': 'Desktop · Aurora Noite',
  'mobile-dia': 'Mobile · Aero Dia', 'mobile-noite': 'Mobile · Aurora Noite',
};
function gallery() {
  const navigation = Object.entries(profileLabels).map(([id, label]) => '<a href="#' + id + '">' + label + '</a>').join('');
  const groups = cases.map(([id, width, height]) => {
    const comparisons = evidence.filter(item => item.id === id).map(({ screen }) => {
      const images = [['html', 'HTML Optical original'], ['aurora', 'Aurora integrado']].map(([suffix, label]) => {
        const filename = [id, screen, suffix].join('-') + '.png';
        return '<figure><figcaption>' + label + '</figcaption><a href="' + filename + '" target="_blank" rel="noopener">'
          + '<img src="' + filename + '" width="' + width + '" height="' + height + '" loading="lazy" alt="'
          + screenLabels[screen] + ' — ' + label + '"></a></figure>';
      });
      return '<article><h3>' + screenLabels[screen] + '</h3><div class="pair' + (width < 600 ? ' mobile' : '') + '">' + images.join('') + '</div></article>';
    });
    return '<section id="' + id + '"><h2>' + profileLabels[id] + ' <small>' + width + ' × ' + height + '</small></h2>' + comparisons.join('\n') + '</section>';
  });
  return '<!doctype html>\n<html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Aurora Optical · Comparação visual</title><style>'
    + ':root{color-scheme:light dark;font:16px/1.45 system-ui,sans-serif}body{max-width:1550px;margin:auto;padding:24px}'
    + 'h1{margin-bottom:4px}small,figcaption{font-size:.85rem}nav{display:flex;gap:8px;flex-wrap:wrap}'
    + 'nav a{border:1px solid #7e94af80;padding:8px 12px;border-radius:10px;color:inherit}'
    + 'section{border-top:1px solid #7e94af80;margin-top:32px;padding-top:12px}article{margin-bottom:24px}'
    + '.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.pair.mobile{max-width:800px}'
    + 'figure{margin:0;min-width:0}figcaption{font-weight:650;margin-bottom:5px}'
    + 'img{display:block;width:100%;height:auto;box-sizing:border-box;border:1px solid #7e94af80;border-radius:8px}'
    + '@media(max-width:520px){body{padding:12px}.pair{gap:6px}}</style>'
    + '<header><h1>Aurora Optical</h1><p>Comparação visual lado a lado no Microsoft Edge. Clique em uma imagem para abri-la no tamanho original.</p>'
    + '<nav aria-label="Resoluções e temas">' + navigation + '</nav></header><main>' + groups.join('\n') + '</main></html>\n';
}

try {
  const login = await browser.newContext();
  const response = await login.request.post(base + '/api/auth/sign-in/email', {
    headers: { origin: base }, data: { email: 'alex@vista-demo.test', password },
  });
  assert.equal(response.status(), 200, 'A autenticação sintética local precisa estar disponível.');
  const identity = await response.json();
  const organizations = await login.request.get(base + '/api/organizations');
  assert(organizations.ok(), 'A lista de vínculos da demonstração precisa estar disponível.');
  const entries = await organizations.json();
  const clinic = entries.find(item => item.name === 'Cali Saúde');
  assert(clinic, 'O vínculo de demonstração da Cali Saúde precisa estar disponível.');
  const recent = Object.fromEntries(['Cali Saúde', 'Miss Fortune Saúde'].flatMap((name, index) => {
    const entry = entries.find(item => item.name === name);
    return entry ? [[entry.id, new Date(Date.now() - index * 60_000).toISOString()]] : [];
  }));
  const storageState = await login.storageState();
  await login.close();
  let savedMetrics;
  for (const [id, width, height, colorScheme] of cases) {
    const options = { viewport: { width, height }, colorScheme, reducedMotion: 'reduce', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' };
    const live = await browser.newContext({ ...options, storageState });
    await live.addInitScript(({ origin, key, value }) => {
      if (location.origin === origin) localStorage.setItem(key, value);
    }, { origin: base, key: 'vistanology:recent:' + identity.user.id, value: JSON.stringify(recent) });
    const mock = await browser.newContext({ ...options, serviceWorkers: 'block' });
    await mock.route('**/*', route => {
      if (route.request().url() !== referenceUrl || route.request().resourceType() !== 'document') return route.abort();
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: reference, headers: {
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'",
      } });
    });
    await mock.addInitScript(theme => localStorage.setItem('vistanology-aurora', JSON.stringify({
      theme, blur: 9, aurora: 25, bubbles: 1, sound: false, motion: false,
    })), colorScheme);
    const app = await live.newPage();
    const source = await mock.newPage();
    app.setDefaultTimeout(12_000);
    source.setDefaultTimeout(12_000);
    app.on('pageerror', error => findings.push({ profile: id, error: error.message }));
    try {
      const capture = async (name, liveElement, sourceElement) => {
        await liveElement.waitFor();
        await sourceElement.waitFor();
        for (const [suffix, page] of [['html', source], ['aurora', app]]) {
          await page.evaluate(() => document.fonts.ready.then(() => {
            for (const element of document.querySelectorAll('.rv')) element.classList.add('in');
          }));
          await page.screenshot({ path: join(output, id + '-' + name + '-' + suffix + '.png'), animations: 'disabled' });
        }
        evidence.push({ id, width, height, screen: name });
      };
      const alignTop = locator => locator.evaluate(element => {
        window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 82);
      });
      const sweep = async surface => {
        if (width !== 1440) return;
        for (const [w, h] of viewports) {
          await app.setViewportSize({ width: w, height: h });
          await app.evaluate(() => new Promise(resolveFrame => requestAnimationFrame(() => requestAnimationFrame(resolveFrame))));
          // Edge can update dynamic viewport units after the resize frame.
          await app.waitForTimeout(120);
          const errors = await inspect(app, surface);
          if (errors.length) findings.push({ profile: id, surface, viewport: [w,h], errors });
        }
        await app.setViewportSize({ width, height });
      };
      await Promise.all([app.goto(base), source.goto(referenceUrl)]);
      await app.locator('.apps-grid .app-tile').first().waitFor();
      await capture('central', app.locator('.hub-hero'), source.locator('.hub-hero'));
      const liveApps = app.locator('#optical-apps');
      const sourceApps = source.locator('#apps');
      await Promise.all([alignTop(liveApps), alignTop(sourceApps)]);
      await capture('aplicativos', liveApps, sourceApps);
      await Promise.all([app.evaluate(() => window.scrollTo(0, 0)), source.evaluate(() => window.scrollTo(0, 0))]);
      await sweep('hub');

      await app.locator('.optical-hub .sect .gel').first().click();
      await source.locator('[data-action="ver-todos"]').first().click();
      await capture('seletor', app.locator('.optical-picker[open]'), source.locator('.drawer'));
      await sweep('picker');
      await app.locator('.optical-picker').getByRole('button', { name: 'Abrir Cali Saúde', exact: true }).click();
      await source.locator('.drawer button[data-id="cali"]').click();
      await app.locator('.optical-dashboard .kpi').first().waitFor();
      await app.locator('.optical-dashboard .dashboard-band .lrow').first().waitFor();
      await capture('painel', app.locator('.optical-dashboard'), source.locator('.clinic .hero'));
      const liveWeek = app.getByRole('heading', { name: 'Semana em movimento' });
      const sourceWeek = source.getByText('Semana em movimento', { exact: true });
      await app.locator('.optical-week time').first().waitFor();
      const weekDays = await app.locator('.optical-week time').evaluateAll(times => times.map(time => time.dateTime));
      const weekAgenda = await live.request.get(base + '/api/organizations/' + clinic.id + '/agenda', {
        params: { day: weekDays[0], through: weekDays.at(-1) },
      });
      assert(weekAgenda.ok(), 'A agenda da demonstração precisa estar disponível.');
      const { rows } = await weekAgenda.json();
      const date = new Intl.DateTimeFormat('sv-SE', { timeZone: clinic.timeZone, dateStyle: 'short' });
      const weeklyExpected = weekDays.map(day => rows.filter(row => row.status === 'confirmed' && date.format(new Date(row.startsAt)) === day).length);
      const weeklyDisplayed = (await app.locator('.optical-week li > b').allTextContents()).map(Number);
      assert.deepEqual(weeklyDisplayed, weeklyExpected, 'Os totais semanais precisam corresponder à agenda.');
      await Promise.all([alignTop(liveWeek), alignTop(sourceWeek)]);
      await capture('graficos', liveWeek, sourceWeek);
      await Promise.all([app.evaluate(() => window.scrollTo(0, 0)), source.evaluate(() => window.scrollTo(0, 0))]);
      await sweep('dashboard');
      savedMetrics ??= await app.locator('.optical-dashboard .kpi').allTextContents();

      if (width < 1100) {
        await app.getByRole('button', { name: 'Abrir menu', exact: true }).click();
        await source.locator('[data-action="open-sidebar"]').click();
        await capture('navegacao', app.locator('.optical-clinic-menu[open]'), source.locator('#sidebar.open'));
        await app.keyboard.press('Escape');
        await source.locator('[data-action="open-sidebar"]').click({ force: true });
      }

      await app.locator('.account-menu > summary').click();
      await app.getByRole('button', { name: 'Laboratório Aero', exact: true }).click();
      await source.locator('[data-action="avatar-menu"]').click();
      await source.locator('[data-action="menu-config"]').click();
      await capture('laboratorio', app.getByRole('dialog', { name: 'Laboratório Aero' }), source.locator('.set-card').first());
      await sweep('lab');
    } finally {
      await Promise.all([live.close(), mock.close()]);
    }
  }
  await writeFile(join(output, 'verificacao.json'), JSON.stringify({ viewports, evidence, findings, metrics: savedMetrics }, null, 2) + '\n');
  await writeFile(join(output, 'index.html'), gallery());
  assert.equal(findings.length, 0, JSON.stringify(findings, null, 2));
  console.log(evidence.length + ' pares de capturas; ' + viewports.length + ' resoluções por tema e superfície, sem extrapolação horizontal.');
} finally {
  await browser.close();
}
