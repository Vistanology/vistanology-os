import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { chromium, devices, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { preview } from 'vite';
import { localDirectory } from '../packages/foundation/src/config.js';
import { demoCredentials } from '../packages/foundation/src/seed.js';

const base = 'http://127.0.0.1:5173';
const output = process.argv.includes('--nexus') ? 'reports/project-aline-nexus' : 'reports/project-aline-omega';
const widths = [320,360,375,390,414,430,768,1024,1440,1920];
const browser = await chromium.launch({ channel:'msedge' });
async function attachTiming(page: Page) {
  await page.addInitScript(() => {
    const timing = { lcp:0,cls:0,longTasks:0,maxInteractionMs:0 };
    let shiftStart = -Infinity;
    let lastShift = -Infinity;
    let cluster = 0;
    Object.defineProperty(window,'vistaOmegaTiming',{ value:timing });
    for (const [type,record] of [
      ['largest-contentful-paint',(entry:PerformanceEntry) => { timing.lcp = entry.startTime; }],
      ['layout-shift',(entry:PerformanceEntry) => {
        const shift = entry as PerformanceEntry & { hadRecentInput:boolean;value:number };
        if (shift.hadRecentInput) return;
        if (entry.startTime-lastShift>1000 || entry.startTime-shiftStart>5000) {
          shiftStart = entry.startTime; cluster = 0;
        }
        lastShift = entry.startTime; cluster += shift.value;
        timing.cls = Math.max(timing.cls,cluster);
      }],
      ['longtask',() => { timing.longTasks++; }],
      ['event',(entry:PerformanceEntry) => {
        if ((entry as PerformanceEntry & { interactionId?:number }).interactionId) {
          timing.maxInteractionMs = Math.max(timing.maxInteractionMs,entry.duration);
        }
      }],
    ] as const) {
      if (PerformanceObserver.supportedEntryTypes.includes(type)) new PerformanceObserver(list => list.getEntries().forEach(record))
        .observe({ type,buffered:true,durationThreshold:16 } as PerformanceObserverInit);
    }
  });
}

async function readTiming(page: Page) {
  return page.evaluate(() => {
    const chromiumPerformance = performance as Performance & { memory?:{ usedJSHeapSize:number } };
    return {
      timing:(window as Window & { vistaOmegaTiming?:unknown }).vistaOmegaTiming,
      heapMiB: chromiumPerformance.memory ? Math.round(chromiumPerformance.memory.usedJSHeapSize / 1048576 * 100) / 100 : null,
    };
  });
}

async function accessibility(page: Page) {
  await page.addScriptTag({ path:'node_modules/axe-core/axe.min.js' });
  return page.evaluate(async () => {
    const engine = (window as Window & { axe?:{ run():Promise<{ violations:{ id:string;impact:string|null }[] }> } }).axe;
    if (!engine) throw new Error('Axe indisponível.');
    return (await engine.run()).violations.map(({id,impact}) => ({ id,impact }));
  });
}

async function checkWidth(page: Page) {
  const dimensions = await page.evaluate(() => ({ page:document.documentElement.scrollWidth,viewport:innerWidth }));
  if (dimensions.page>dimensions.viewport) throw new Error('Rolagem horizontal na largura '+dimensions.viewport);
}

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{ rate:4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{
    offline:false,latency:150,downloadThroughput:200_000,uploadThroughput:93_750,connectionType:'cellular3g',
  });
}

try {
  await mkdir(output,{ recursive:true });
  const results = [];
  const desktop = await browser.newContext();
  for (const width of widths) {
    const page = await desktop.newPage();
    await page.setViewportSize({ width,height:width<768 ? 844 : 960 });
    await attachTiming(page);
    await page.goto(base+'/aline/',{ waitUntil:'networkidle' });
    await page.getByRole('heading',{ name:'Agende seu atendimento' }).waitFor();
    await checkWidth(page);
    results.push({ width,...await readTiming(page) });
    await page.screenshot({ path:join(output,'agenda-'+width+'.png'),fullPage:true });
    await page.close();
  }
  const mobile = await browser.newContext(devices['iPhone 14']);
  const page = await mobile.newPage();
  await page.goto(base+'/aline/');
  await page.getByRole('button',{ name:'Ver procedimentos' }).click();
  await page.getByRole('button',{ name:/Cuidado facial/ }).click();
  const day = await page.getByLabel('Data desejada').inputValue();
  await page.getByRole('button',{ name:'Consultar horários' }).click();
  const firstSlot = page.getByRole('group',{ name:'Opções disponíveis' }).getByRole('button').first();
  await firstSlot.waitFor();
  await checkWidth(page);
  await page.screenshot({ path:join(output,'iphone-horarios.png'),fullPage:true });
  await firstSlot.click();
  const name = 'Pessoa Omega '+randomUUID().slice(0,8);
  await page.getByLabel('Nome',{ exact:true }).fill(name);
  await page.getByLabel('Telefone',{ exact:true }).fill('(00) 90000-'+String(1000+Math.floor(Math.random()*9000)));
  await page.getByRole('checkbox').check();
  await checkWidth(page);
  await page.screenshot({ path:join(output,'iphone-identificacao.png'),fullPage:true });
  const publicIssues = await accessibility(page);
  await page.getByRole('button',{ name:'Reservar horário' }).click();
  await page.getByText('Pix simulado',{ exact:true }).waitFor({ timeout:25_000 });
  await checkWidth(page);
  await page.screenshot({ path:join(output,'iphone-sinal.png'),fullPage:true });
  await page.getByRole('button',{ name:'Simular pagamento' }).click();
  await page.getByText('Recebimento registrado no Vista Pay.').waitFor({ timeout:25_000 });
  await page.screenshot({ path:join(output,'iphone-confirmacao.png'),fullPage:true });
  await page.getByRole('button',{ name:'Recepção da clínica' }).click();
  await page.getByRole('button',{ name:'Falar com a equipe' }).click();

  const team = await desktop.newPage();
  await team.setViewportSize({ width:1440,height:960 });
  await team.goto(base+'/aline/?equipe=1');
  await team.getByLabel('Senha').fill((await demoCredentials(localDirectory(),false)).password);
  await team.getByRole('button',{ name:'Entrar' }).click();
  const navigation = team.getByRole('navigation',{ name:'Áreas da equipe' });
  await navigation.getByRole('button',{ name:'Agenda',exact:true }).click();
  await team.getByLabel('Data da agenda').fill(day);
  const record = team.getByRole('listitem').filter({ hasText:name });
  await record.waitFor();
  await checkWidth(team);
  await team.screenshot({ path:join(output,'equipe-agenda.png'),fullPage:true });
  await team.getByLabel('Visualização').selectOption('week');
  await record.waitFor();
  await team.screenshot({ path:join(output,'equipe-semana.png'),fullPage:true });

  await navigation.getByRole('button',{ name:'Recepção',exact:true }).click();
  await team.getByRole('button',{ name:/Aguardando equipe/ }).first().click();
  await team.getByRole('button',{ name:'Assumir atendimento' }).click();
  await team.getByLabel('Resposta da equipe').fill('Olá. Estou acompanhando sua reserva de demonstração.');
  await team.getByRole('button',{ name:'Responder' }).click();
  await page.getByText('Olá. Estou acompanhando sua reserva de demonstração.').waitFor();
  await team.screenshot({ path:join(output,'equipe-recepcao.png'),fullPage:true });
  const staffIssues = await accessibility(team);
  await team.setViewportSize({ width:390,height:844 });
  await checkWidth(team);
  await team.screenshot({ path:join(output,'equipe-recepcao-mobile.png'),fullPage:true });
  await navigation.getByRole('button',{ name:'Integrações',exact:true }).click();
  await team.getByText('Simulação local',{exact:true}).waitFor();
  await team.setViewportSize({ width:1440,height:960 });
  await team.screenshot({ path:join(output,'equipe-integracoes.png'),fullPage:true });
  await navigation.getByRole('button',{ name:'Vista Pay',exact:true }).click();
  await team.getByText(/Recebido R\$\s*50,00 · Devolvido/).first().waitFor();
  await team.screenshot({ path:join(output,'equipe-pagamentos.png'),fullPage:true });
  await navigation.getByRole('button',{ name:'Conciliação',exact:true }).click();
  const canceledReviews = team.getByRole('listitem').filter({ hasText:'Reserva paga cancelada' });
  const beforeCancellation = await canceledReviews.count();
  await navigation.getByRole('button',{ name:'Agenda',exact:true }).click();
  const viewMode = team.getByLabel('Visualização');
  await viewMode.selectOption('day');
  await record.getByRole('button',{ name:'Cancelar horário' }).click();
  await team.getByText('Cancelamento registrado.').waitFor();
  await navigation.getByRole('button',{ name:'Conciliação',exact:true }).click();
  await expect(canceledReviews).toHaveCount(beforeCancellation+1);
  await canceledReviews.first().getByRole('button',{ name:'Ver lançamentos' }).click();
  await team.getByText(/Recebimento · R\$/).first().waitFor();
  await team.screenshot({ path:join(output,'equipe-conciliacao.png'),fullPage:true });
  await navigation.getByRole('button',{ name:'Configurações',exact:true }).click();
  await team.getByText('America/Sao_Paulo',{ exact:true }).waitFor();
  await team.screenshot({ path:join(output,'equipe-configuracoes.png'),fullPage:true });
  const throttledContext = await browser.newContext(devices['iPhone 14']);
  const throttled = await throttledContext.newPage();
  await attachTiming(throttled);
  await throttle(throttled);
  await throttled.goto(base+'/aline/',{ waitUntil:'networkidle' });
  await checkWidth(throttled);
  await throttled.getByRole('button',{ name:'Ver procedimentos' }).click();
  await throttled.getByRole('heading',{ name:'Escolha um procedimento' }).waitFor();
  const throttledMetrics = await readTiming(throttled);
  await throttledContext.close();

  const builtPreview = await preview({
    configFile:false, root:'apps/web/aline',base:'/aline/',build:{ outDir:'../../../dist/aline-demo' },
    preview:{ host:'127.0.0.1',port:5181,strictPort:true },
  });
  const productionContext = await browser.newContext(devices['iPhone 14']);
  let staticMetrics;
  try {
    const production = await productionContext.newPage();
    await attachTiming(production);
    await throttle(production);
    await production.goto('http://127.0.0.1:5181/aline/',{ waitUntil:'networkidle' });
    await production.getByRole('heading',{ name:'Agende seu atendimento' }).waitFor();
    await checkWidth(production);
    staticMetrics = await readTiming(production);
  } finally {
    await productionContext.close();
    await builtPreview.close();
  }
  await writeFile(join(output,'browser-metrics.json'),JSON.stringify({
    browser:'Microsoft Edge em loopback',device:'iPhone 14 emulado',date:new Date().toISOString(),viewportRuns:results,
    throttled:{ cpuFactor:4,latencyMs:150,downloadKbitPerSecond:1600,uploadKbitPerSecond:750,
      development:throttledMetrics,compiledOpening:staticMetrics },
    axe:{ publicIdentity:publicIssues,staffInbox:staffIssues },
  },null,2)+'\n');
} finally {
  await browser.close();
}
