import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
const root = 'reports/v1.2-aurora';
const encode = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
const media = async (path: string) => 'data:image/png;base64,' + (await readFile(path)).toString('base64');
const titles: Record<string, string> = {
 '01-login.png': 'Login', '02-central.png': 'Central OS · Aurora', '02-central-recentes.png': 'Central · Acessos recentes', '20-onboarding.png': 'Onboarding · Especialidades', '03-seletor.png': 'Seletor pesquisável',
 '05-agenda-diaria.png': 'Agenda diária', '06-agenda-semanal.png': 'Agenda semanal', '06-grupo-simultaneo.png': 'Grupo simultâneo', '15-financeiro.png': 'Financeiro · seleção completa', '13-lista-espera.png': 'Lista de espera · consulta garantida', '17-configuracoes.png': 'Configurações · Identidade',
};
let items = '';
let count = 0;
for (const directory of ['desktop-light', 'desktop-dark', 'mobile-light', 'mobile-dark']) {
  for (const file of (await readdir(join(root, directory))).filter(file => file.endsWith('.png') && file !== 'failure.png').sort()) {
    const path = join(root, directory, file);
    const data = await media(path);
    const caption = directory + ' · ' + (titles[file] ?? file);
    items += `<figure data-device="${directory.split('-')[0]}" data-appearance="${directory.endsWith('dark') ? 'dark' : 'light'}"><button class="preview" aria-label="Ampliar ${encode(caption)}"><img src="${data}" alt="${encode(caption)}" loading="lazy"></button><figcaption>${encode(caption)} <a download="${directory}-${file}" href="${data}">PNG individual</a></figcaption></figure>`;
    count++;
  }
}
for (const device of ['desktop', 'mobile']) {
  const directory = join('e2e', device);
  const files = await readdir(join(root, directory)).catch(() => [] as string[]);
  for (const file of files.filter(file => file.endsWith('.png')).sort()) {
    const data = await media(join(root, directory, file));
    const functionalTitles: Record<string, string> = { 'settings.png': 'Configurações · categorias', 'settings-conflict.png': 'Configurações · edição concorrente', 'waitlist.png': 'Lista de espera · oferta e validade', 'finance.png': 'Financeiro · busca e recebimento', 'doctor.png': 'Estação do profissional', 'messenger.png': 'Vista Messenger', 'patients.png': 'Pacientes', 'insurance.png': 'Convênios', 'conclusao-prazo.png': 'Finalização · Prazo', 'conclusao-revisao.png': 'Finalização · Revisão' };
    const caption = device + ' · Jornada funcional · ' + (functionalTitles[file] ?? file.replace('.png', '')) + ' · fixture de teste, escala 1';
    items += `<figure data-device="${device}" data-appearance="${file === 'messenger.png' ? 'dark' : 'light'}"><button class="preview" aria-label="Ampliar ${encode(caption)}"><img src="${data}" alt="${encode(caption)}" loading="lazy"></button><figcaption>${encode(caption)} <a download="e2e-${device}-${file}" href="${data}">PNG individual</a></figcaption></figure>`;
    count++;
  }
}
await mkdir(root + '/comparisons', { recursive: true });
const comparisons = [
 ['Semana · desktop', 'desktop/06-agenda-semanal-viewport.png', 'desktop-light/06-agenda-semanal.png'],
 ['Semana · mobile', 'mobile/06-agenda-semanal-viewport.png', 'mobile-light/06-agenda-semanal.png'],
] as const;
let comparisonHtml = '';
for (const [title, before, after] of comparisons) {
  comparisonHtml += `<section class="comparison"><h3>${title}</h3><div class="pair"><figure><figcaption>V1.1 · 0342cb3</figcaption><button class="preview"><img src="${await media(join('reports/visual-review-0342cb3', before))}" alt="Antes: ${title}" loading="lazy"></button></figure><figure><figcaption>Aurora · em desenvolvimento</figcaption><button class="preview"><img src="${await media(join(root, after))}" alt="Depois: ${title}" loading="lazy"></button></figure></div></section>`;
}
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Vistanology Aurora — revisão progressiva</title><style>*{box-sizing:border-box}body{margin:0;background:#edf4f8;color:#203c4c;font:16px system-ui}header,main{max-width:1440px;margin:auto;padding:24px}header{padding-top:48px}h1{font-size:clamp(26px,4vw,42px);letter-spacing:-.04em}p{max-width:900px;line-height:1.6}nav{display:flex;gap:10px;flex-wrap:wrap}select,button,a{font:inherit}select,nav button{padding:10px;border:1px solid #748e9e;border-radius:6px;background:white;color:#203c4c}a{color:#076879}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:20px}figure{margin:0;background:white;border:1px solid #cbdce6;border-radius:10px;overflow:hidden}figcaption{padding:14px;font-size:13px;line-height:1.6}.preview{padding:0;border:0;background:transparent;display:block;width:100%;cursor:zoom-in}.preview img{width:100%;height:310px;object-fit:contain;object-position:top;display:block;background:#dce7ee}.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px}.comparison{margin:40px 0}dialog{max-width:96vw;max-height:96vh;padding:12px;border:0;background:#122538;border-radius:10px}dialog::backdrop{background:#06131ede}dialog img{max-width:90vw;max-height:84vh;object-fit:contain;display:block}dialog button{display:block;margin:0 0 10px auto;padding:10px 20px}.hidden,[hidden]{display:none!important}@media(max-width:700px){.pair{grid-template-columns:1fr}.grid{grid-template-columns:1fr}header,main{padding:18px}}</style><header><p>VISTANOLOGY OS · PROJECT AURORA</p><h1>Mais espaço para trabalhar.</h1><p>Revisão progressiva da V1.2. Esta galeria mostra os lotes de shell, agenda e aparência; o restante da diretiva continua em implementação. ${count} capturas reais em Microsoft Edge, com dados sintéticos persistidos no PostgreSQL. Os cartões de jornada funcional usam fixtures novas de vista_test, escala 1; não são comparações da Horizonte. Não é a entrega final da V1.2.</p><p>Semana de 30/11/2026, diária de 27/11/2026, proprietário Alex Jornada. Desktop 1440×900 e mobile 390×844 CSS px; escala 2. O relógio atual difere da captura antiga. A semana mantém colunas úteis com rolagem horizontal dentro do calendário desktop.</p><nav><select id="device" aria-label="Dispositivo"><option value="">Todos os dispositivos</option><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select><select id="appearance" aria-label="Aparência"><option value="">Ambas as aparências</option><option value="light">Aurora Light</option><option value="dark">Aurora Night</option></select><button id="compare">Ver comparações</button><a href="accessibility/typography.html">Comparação tipográfica</a><a href="verification.md">Verificação e limites</a></nav></header><main><div class="grid">${items}</div><div id="comparisons">${comparisonHtml}</div></main><dialog id="viewer" aria-label="Captura ampliada"><button type="button">Fechar</button><img alt=""></dialog><script>const viewer=document.querySelector('#viewer');document.addEventListener('click',event=>{const preview=event.target.closest('.preview');if(!preview)return;const image=preview.querySelector('img');viewer.querySelector('img').src=image.src;viewer.querySelector('img').alt=image.alt;viewer.showModal()});viewer.querySelector('button').onclick=()=>viewer.close();function filter(){document.querySelectorAll('.grid>figure').forEach(figure=>{figure.hidden=(device.value&&figure.dataset.device!==device.value)||(appearance.value&&figure.dataset.appearance!==appearance.value)})}const device=document.querySelector('#device'),appearance=document.querySelector('#appearance');device.onchange=filter;appearance.onchange=filter;document.querySelector('#compare').onclick=()=>document.querySelector('#comparisons').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});</script></html>`;
await writeFile(root + '/index.html', html);
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(pathToFileURL(resolve(root, 'index.html')).href);
  await page.locator('.grid .preview').first().click();
  await expect(page.getByRole('dialog', { name: 'Captura ampliada' })).toBeVisible();
  expect(await page.locator('#viewer img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  await page.getByRole('combobox', { name: 'Dispositivo', exact: true }).selectOption('mobile');
  expect(await page.locator('.grid > figure:not([hidden])').count()).toBeGreaterThan(0);
  expect(await page.locator('.grid > figure[data-device=desktop]:not([hidden])').count()).toBe(0);
  await writeFile(root + '/baseline/gallery-check.json', JSON.stringify({ capturedAt: new Date().toISOString(), browser: 'Microsoft Edge', captures: count, modal: 'passed', deviceFilter: 'passed' }, null, 2));
} finally { await browser.close(); }
console.log('Galeria progressiva: ' + count + ' capturas; duas comparações autênticas.');
