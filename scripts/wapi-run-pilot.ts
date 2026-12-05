import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import fastify from 'fastify';
import { z } from 'zod';
import { registerWapi } from '../apps/api/src/wapi.js';
import { appConfig,connect,databaseConfig } from '../packages/foundation/src/index.js';
import { loadEnabledWapiProfile } from '../packages/foundation/src/omega-secrets.js';
import { assertWhatsAppPilot,processWhatsAppJob } from '../packages/foundation/src/whatsapp-channel.js';
import { inspectWapi,wapiBinding,wapiTransport,wapiWebhookPath } from '../packages/foundation/src/wapi.js';
import { wapiWindow } from '../packages/foundation/src/wapi-window.js';
import { wapiWebhookProxy } from './wapi-webhook-proxy.js';

async function runPilot() {
  if (process.argv.slice(2).join(' ')!=='--start' || process.env.VISTA_WAPI_NETWORK!=='1') {
    throw new Error('A janela requer autorização de ingresso e respostas e o argumento --start.');
  }
  const saved = await loadEnabledWapiProfile('VISTA_WAPI_WEBHOOK');
  if (!saved) throw new Error('Perfil W-API indisponível para ativação.');
  const profile = saved;
  const evidence = await inspectWapi(profile,fetch);
  if (!evidence.connected || !evidence.dedicatedNumberMatches || !evidence.trial) {
    throw new Error('A W-API precisa confirmar o número dedicado e o plano de teste ativo.');
  }
  const paths = {
    received:'webhookReceivedUrl',delivery:'webhookDeliveryUrl',connected:'webhookConnectedUrl',
    disconnected:'webhookDisconnectedUrl','message-status':'webhookStatusUrl',
  } as const;
  type Event = keyof typeof paths;
  const events = Object.keys(paths) as Event[];
  const settings = z.object({
    instanceId:z.literal(profile.instanceId),webhookReceivedUrl:z.string(),webhookDeliveryUrl:z.string(),
    webhookConnectedUrl:z.string(),webhookDisconnectedUrl:z.string(),webhookStatusUrl:z.string(),
  });
  async function call(path:string, value?:string) {
    const url = new URL(path,'https://api.w-api.app');
    url.searchParams.set('instanceId',profile.instanceId);
    const response = await fetch(url,{
      method:value===undefined ? 'GET' : 'PUT',redirect:'error',signal:AbortSignal.timeout(5500),
      headers:{ authorization:'Bearer '+profile.token,'content-type':'application/json' },
      body:value===undefined ? undefined : JSON.stringify({value}),
    });
    const data:unknown = await response.json().catch(() => undefined);
    if (!response.ok) throw new Error('W-API retornou HTTP '+response.status+' em '+path+'.');
    return data;
  }
  async function setHook(event:Event,value:string) {
    const response = await call('/v1/webhook/update-webhook-'+event,value);
    if (!z.object({error:z.literal(false)}).safeParse(response).success) {
      throw new Error('W-API rejeitou a configuração do evento '+event+'.');
    }
  }
  const prior = settings.parse(await call('/v1/instance/fetch-instance'));
  const binding = { ...profile,...wapiBinding(profile) };
  const appDb = connect(appConfig(false).DATABASE_URL);
  const worker = connect(databaseConfig('worker',false));
  const control = wapiWindow(profile.windowEnd);
  const pilot = fastify({ logger:false });
  registerWapi(pilot,appDb.db,{ ...profile,...control });
  const gateway = wapiWebhookProxy(profile.webhookSecret,control.active,fetch,3105);
  const binary = fileURLToPath(new URL('../.tools/wapi/cloudflared.exe',import.meta.url));
  const changed: Event[] = [];
  let tunnel: ReturnType<typeof spawn> | undefined;
  const stop = () => control.stop();
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  try {
    await assertWhatsAppPilot(appDb.db,binding);
    // Verify that the original value can be restored before accepting traffic.
    await setHook('received',prior.webhookReceivedUrl);
    await pilot.listen({host:'127.0.0.1',port:3105});
    gateway.listen(3104,'127.0.0.1');
    await once(gateway,'listening');
    tunnel = spawn(binary,['tunnel','--no-autoupdate','--url','http://127.0.0.1:3104'],{ windowsHide:true,stdio:['ignore','pipe','pipe'] });
    const origin = await new Promise<string>((resolve,reject) => {
      globalThis.setTimeout(() => reject(new Error('Cloudflare não informou a origem temporária.')),30_000).unref();
      tunnel?.once('error',reject);
      tunnel?.once('exit',() => reject(new Error('Cloudflare encerrou antes da confirmação.')));
      for (const stream of [tunnel?.stdout,tunnel?.stderr]) stream?.on('data',(chunk: Buffer) => {
        const line = chunk.toString();
        const match = /\|\s+(https:\/\/[a-z0-9-]+\.trycloudflare\.com)\s+\|/.exec(line);
        if (match?.[1]) resolve(match[1]);
      });
    });
    const callback = origin+wapiWebhookPath+'/'+profile.webhookSecret;
    const check = async (path:string,expected:number) => {
      const response = await fetch(path,{ redirect:'error',signal:AbortSignal.timeout(5500) });
      await response.body?.cancel();
      if (response.status!==expected) throw new Error('A verificação HTTPS de isolamento falhou.');
    };
    for (let attempt=0;;attempt++) {
      try {
        await Promise.all([check(origin+'/',404),check(origin+'/api/health',404),check(origin+wapiWebhookPath,404),check(callback,405)]);
        break;
      } catch (error) {
        if (attempt>=5 || !control.active()) throw error;
        await setTimeout(1000);
      }
    }
    for (const event of events) {
      if (!control.active()) throw new Error('A janela expirou durante a configuração.');
      changed.push(event);
      await setHook(event,callback);
    }
    const actual = settings.parse(await call('/v1/instance/fetch-instance'));
    if (events.some(event => actual[paths[event]]!==callback)) throw new Error('A W-API não confirmou todos os webhooks.');
    console.log(JSON.stringify({ready:true,origin,closesAt:new Date(profile.windowEnd).toISOString(),events,isolated:true}));
    const send = wapiTransport(profile,fetch,Date.now,control.active,control.stop);
    while (control.active() && tunnel.exitCode===null) {
      const result = await processWhatsAppJob(worker.db,profile.dataSecret,() => send,true,binding);
      if (result==='idle') await setTimeout(500);
    }
  } finally {
    gateway.closeAllConnections();
    gateway.close();
    tunnel?.kill();
    await pilot.close();
    await Promise.all([appDb.close(),worker.close()]);
    const restored = await Promise.allSettled(changed.map(event => setHook(event,prior[paths[event]])));
    const checked = changed.length ? await call('/v1/instance/fetch-instance').then(data => settings.parse(data)).catch(() => undefined) : prior;
    const cleanup = changed.every((event,index) => restored[index]?.status==='fulfilled' && checked?.[paths[event]]===prior[paths[event]]);
    console.log(JSON.stringify({ closed:true,restored:cleanup,changedEvents:changed.length }));
    process.removeListener('SIGINT',stop);
    process.removeListener('SIGTERM',stop);
    if (!cleanup) {
      console.error('Confira no painel os webhooks que não foram restaurados.');
      process.exitCode = 1;
    }
  }
}

try { await runPilot(); }
catch (error) {
  console.error(error instanceof Error && !('cause' in error) && !('issues' in error) ? error.message : 'Falha na janela W-API.');
  process.exitCode = 1;
}
