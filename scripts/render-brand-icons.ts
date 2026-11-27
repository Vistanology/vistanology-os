import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = await readFile('apps/web/public/vistanology-mark.svg', 'utf8');
const browser = await chromium.launch({ channel: 'msedge' });
try {
  for (const size of [192, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent('<body style="margin:0;display:grid;place-items:center;width:100vw;height:100vh;background:#eaf7f3"><img style="width:72%;height:72%" alt="" src="data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') + '"></body>');
    await page.locator('img').evaluate((element) => (element as HTMLImageElement).decode());
    await page.screenshot({ path: 'apps/web/public/vista-' + size + '.png' });
    await page.close();
  }
} finally { await browser.close(); }
console.log('Ícones PWA renderizados a partir da marca vetorial própria.');
