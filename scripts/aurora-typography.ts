import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
const root = 'reports/v1.2-aurora/accessibility';
await mkdir(root, { recursive: true });
const font = await readFile('node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2');
const candidates = ['Source Sans 3', 'Segoe UI', 'Arial'];
const panels = candidates.map(name => `<section style="font-family:'${name}',sans-serif"><h2>${name}</h2><p class="sample">Um novo olhar para o seu dia.</p><p>Organização, confiança e acolhimento. Acompanhe chegadas e decisões sem perder o contexto.</p><table><tr><th>Horário</th><th>Paciente</th><th>Pendente</th></tr><tr><td>09:00</td><td>Ana Demo</td><td>R$ 180,00</td></tr><tr><td>19:30</td><td>Elisa Demo</td><td>R$ 1.250,90</td></tr></table><p>Retorno recomendado · 28/02/2027</p><button>Iniciar atendimento</button><label>Buscar paciente<input value="Clínica Horizonte · Demo"></label><small>Dados sintéticos · 0123456789 · I l 1 O 0</small></section>`).join('');
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Aurora — comparação tipográfica</title><style>@font-face{font-family:'Source Sans 3';src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');font-weight:200 900}*{box-sizing:border-box}body{margin:0;padding:40px;background:#edf3f7;color:#203c4c;font:16px 'Segoe UI',sans-serif}h1{font-size:26px}.panels{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:32px}section{background:white;padding:24px;border:1px solid #cbdbe4;border-radius:12px;font-size:15px;line-height:1.5;min-width:0}h2{font-size:20px}.sample{font-size:28px;line-height:1.1;font-weight:600}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:14px}td,th{padding:12px 3px;text-align:left;border-bottom:1px solid #d5e2e9}button,input{font:inherit;padding:10px;border:1px solid #748e9e;border-radius:6px;width:100%}button{background:#087988;color:white;margin:16px 0}label{display:grid;gap:6px}small{display:block;margin-top:24px}@media(max-width:900px){.panels{grid-template-columns:1fr}}</style><h1>Uma mesma tarefa. Três leituras.</h1><p>Comparação real em 1440 px: mesmas medidas, pesos e textos. Nenhuma nova dependência de fonte.</p><div class="panels">${panels}</div><p>Source Sans 3: fonte livre incorporada para reprodução. Segoe UI e Arial: fontes disponíveis neste Windows; não redistribuídas.</p></html>`;
await writeFile(root + '/typography.html', html);
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(resolve(root, 'typography.html')).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: root + '/typography.png', fullPage: true });
  await writeFile(root + '/typography-metrics.json', JSON.stringify(await page.locator('.sample').evaluateAll(nodes => nodes.map(node => ({
    family: getComputedStyle(node).fontFamily, height: node.getBoundingClientRect().height,
    ready: document.fonts.check('28px ' + getComputedStyle(node).fontFamily),
  }))), null, 2));
} finally { await browser.close(); }
