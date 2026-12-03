import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';

type Capture = { id: string; title: string; organization: string; role: string; file: string; appearance: string;
  device: string; width: number; height: number; scale: number; capturedAt: string; state: string; applicationCommit?: string };
type Matrix = { commit: string; browser: string; entries: Capture[]; gaps: unknown[] };
const root = 'reports/v1.2-aurora-final';
const matrix = JSON.parse(await readFile(join(root, 'visual-matrix.json'), 'utf8')) as Matrix;
const groups = Map.groupBy(matrix.entries, capture => capture.id);
const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
const title = (appearance: string, device: string) => (appearance === 'night' ? 'Night' : 'Light') + ' · ' + (device === 'mobile' ? 'Mobile' : 'Desktop');
const formatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const render = (prefix = '', include = [...groups.keys()]) => include.map(id => {
  const matches = groups.get(id) ?? [];
  const first = matches[0];
  if (!first) return '';
  return `<section data-surface="${escape(id)}"><h2>${escape(first.title)}</h2><p>${escape(first.state)} · ${escape(first.organization)} · ${escape(first.role)}</p><div class="captures">${matches.map(capture => {
    if (!/^(desktop|mobile)-(light|dark)\/final-[a-z-]+\.png$/.test(capture.file)) throw new Error('Caminho de captura inválido.');
    const asset = prefix + capture.file;
    const variant = title(capture.appearance, capture.device);
    const caption = capture.width + ' × ' + capture.height + ' · escala ' + capture.scale + ' · ' + formatter.format(new Date(capture.capturedAt)) + ' · ' + escape((capture.applicationCommit ?? matrix.commit).slice(0, 7));
    return `<figure data-theme="${escape(capture.appearance)}" data-device="${escape(capture.device)}"><a href="${asset}" class="preview" aria-label="Ampliar ${escape(first.title + ' · ' + variant)}"><img src="${asset}" alt="${escape(first.title + ' · ' + variant)}" loading="lazy"></a><figcaption><strong>${variant}</strong><span>${caption}</span><a href="${asset}" download>Baixar PNG</a></figcaption></figure>`;
  }).join('')}</div></section>`;
}).join('');

function document(heading: string, navigation: string, content: string) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading} · Vistanology OS</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#edf5f6;color:#132c35;font:16px system-ui;line-height:1.5}header,main{width:min(1480px,100%);margin:auto;padding:32px clamp(16px,4vw,64px)}header{padding-top:42px;padding-bottom:4px}h1{margin:6px 0;font-size:clamp(28px,5vw,60px);line-height:1.08;letter-spacing:-.04em}small{color:#26616a;font-weight:650}h2{margin:0;font-size:23px;letter-spacing:-.02em}p{max-width:78ch;margin:8px 0 16px}section{margin:0 0 34px;border-top:1px solid #a6c1c6;padding-top:20px}nav{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:22px 0}select,button{font:inherit;padding:8px 12px;border:1px solid #65868b;border-radius:6px;background:#fff;color:#132c35}label{display:flex;gap:6px;align-items:center}a{color:#03566a}a:focus-visible,button:focus-visible,select:focus-visible{outline:3px solid #167d91;outline-offset:3px}.captures{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px}figure{margin:0;border:1px solid #a6c1c6;background:#fff;border-radius:8px;overflow:hidden}.preview{display:block;background:#d5e5e9}.preview img{display:block;height:260px;width:100%;object-position:top;object-fit:contain}figcaption{padding:12px;display:grid;gap:4px}figcaption span{font-size:13px}dialog{max-width:95vw;max-height:94vh;border:0;border-radius:8px;padding:14px;background:#102c34;color:#fff}dialog::backdrop{background:#06171bdd}dialog img{display:block;width:auto;max-width:88vw;margin:10px auto;object-fit:contain}dialog button{display:block;position:sticky;top:0;margin-inline-start:auto} [hidden]{display:none!important}
</style><header><small>Vistanology OS · Aurora</small><h1>${heading}</h1><p>${matrix.entries.length} capturas em ${escape(matrix.browser)} com dados sintéticos. A atualização mais recente usa <code>${escape(matrix.commit.slice(0, 12))}</code>. Cada imagem identifica seu próprio commit.</p>${navigation}</header><main>${content}</main><dialog aria-label="Captura ampliada"><button type="button">Fechar</button><img alt=""></dialog>
<script>
const dialog=document.querySelector('dialog');const image=dialog.querySelector('img');
document.addEventListener('click',event=>{const link=event.target.closest('.preview');if(!link||event.ctrlKey||event.metaKey)return;event.preventDefault();image.src=link.href;image.alt=link.querySelector('img').alt;dialog.showModal()});
dialog.querySelector('button').addEventListener('click',()=>dialog.close());
const device=document.querySelector('#device'),theme=document.querySelector('#theme'),surface=document.querySelector('#surface');
const filter=()=>{for(const section of document.querySelectorAll('[data-surface]')){section.hidden=Boolean(surface?.value&&section.dataset.surface!==surface.value);for(const card of section.querySelectorAll('figure'))card.hidden=Boolean((device?.value&&card.dataset.device!==device.value)||(theme?.value&&card.dataset.theme!==theme.value))}};
for(const control of [device,theme,surface])control?.addEventListener('change',filter);
</script></html>`;
}

const filters = `<nav aria-label="Filtros da galeria"><label>Tela<select id="surface"><option value="">Todas</option>${[...groups].map(([id, captures]) => `<option value="${escape(id)}">${escape(captures[0]!.title)}</option>`).join('')}</select></label><label>Dispositivo<select id="device"><option value="">Todos</option><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select></label><label>Tema<select id="theme"><option value="">Ambos</option><option value="light">Light</option><option value="night">Night</option></select></label><a href="comparisons/index.html">Comparar telas</a><a href="verification.md">Relatório de verificação</a></nav>`;
const galleryPath = join(root, 'index.html');
const comparisonPath = join(root, 'comparisons/index.html');
await writeFile(galleryPath, document('Galeria da Aurora', filters, render()));
await writeFile(comparisonPath, document('Comparações Light e Night', '<nav><a href="../index.html">Voltar à galeria</a></nav>',
  render('../', ['hub', 'agenda-semana', 'recepcao', 'control-center', 'agendamento-publico'])));

for (const capture of matrix.entries) {
  const png = await readFile(join(dirname(galleryPath), capture.file));
  if (png.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error('PNG inválido em ' + capture.file);
}
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve(galleryPath)).href);
  await expect(page.locator('figure')).toHaveCount(matrix.entries.length);
  await page.locator('.preview').first().click();
  await expect(page.getByRole('dialog', { name: 'Captura ampliada' })).toBeVisible();
  await expect.poll(() => page.locator('dialog img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.getByLabel('Dispositivo').selectOption('mobile');
  await expect(page.locator('figure[data-device="desktop"]:not([hidden])')).toHaveCount(0);
  await page.getByRole('link', { name: 'Comparar telas' }).click();
  await expect(page.getByRole('heading', { name: 'Comparações Light e Night' })).toBeVisible();
} finally { await browser.close(); }
console.log('Galeria verificada em arquivo local. Capturas: ' + matrix.entries.length + '; lacunas: ' + matrix.gaps.length);
