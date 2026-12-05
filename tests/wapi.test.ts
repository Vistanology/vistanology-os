import { once } from 'node:events';
import { expect,it,vi } from 'vitest';
import { inspectWapi,wapiEvent,wapiTransport,wapiWebhookPath } from '../packages/foundation/src/wapi.js';
import { wapiWebhookProxy } from '../scripts/wapi-webhook-proxy.js';

const profile = {
  instanceId:'FIXT00-FIXT00-FIXT00',token:'wapi-synthetic-token-only-for-test',connectedNumber:'550000000001',
  pilotRecipient:'550000000002',pilotLid:'91827364550@lid',windowEnd:Date.now()+840_000,
};
const text = { kind:'text',text:'Horário disponível',serviceWindow:true } as const;
const key = 'segredo-sintetico-do-webhook-W-API';

it('confere a instância desconectada por GET sem consultar aparelho nem divulgar a credencial ou endereço do webhook',async () => {
  const provider = vi.fn<typeof fetch>().mockImplementation(async (input,init) => {
    expect(new URL(String(input)).origin).toBe('https://api.w-api.app');
    expect(init?.method).toBe('GET');
    expect(init?.headers).toEqual({ authorization:'Bearer '+profile.token });
    return Response.json({ instanceId:profile.instanceId,connected:false,planType:'PRO',isTrial:true,token:profile.token,
      webhookReceivedUrl:'https://private.invalid/secret' });
  });
  const report = await inspectWapi(profile,provider);
  expect(report).toMatchObject({ authentication:'verified',connected:false,numberConfirmed:false,plan:'PRO',trial:true,webhooks:{received:true} });
  expect(JSON.stringify(report)).not.toMatch(/invalid|synthetic/);
  expect(provider).toHaveBeenCalledTimes(2);
});

it('interrompe a saída quando o número muda e não reenvia automaticamente uma submissão com resultado desconhecido',async () => {
  const rejected = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ instanceId:profile.instanceId,
    connected:true,connectedPhone:'550000000003' }));
  const stop = vi.fn();
  const halted = wapiTransport(profile,rejected,Date.now,() => true,stop);
  await expect(halted('550000000004',text)).rejects.toHaveProperty('outcome','rejected');
  expect(rejected).not.toHaveBeenCalled();
  await expect(halted(profile.pilotRecipient,text)).rejects.toHaveProperty('outcome','rejected');
  await expect(halted(profile.pilotRecipient,text)).rejects.toHaveProperty('outcome','rejected');
  expect(rejected).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(1);
  const unstable = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ instanceId:profile.instanceId,connected:true,connectedPhone:profile.connectedNumber }))
    .mockRejectedValueOnce(new DOMException('timeout','TimeoutError'));
  await expect(wapiTransport(profile,unstable)(profile.pilotRecipient,text)).rejects.toHaveProperty('outcome','unknown');
  expect(unstable).toHaveBeenCalledTimes(2);
});

it('normaliza somente o LID autorizado e descarta replay fora da janela',() => {
  const timestamp = Date.now();
  const event = { instanceId:profile.instanceId,event:'webhookReceived',connectedPhone:profile.connectedNumber,isGroup:false,
    fromMe:false,messageId:'000000000001',moment:Math.floor(timestamp/1000),sender:{id:profile.pilotLid},
    chat:{id:profile.pilotLid},msgContent:{conversation:'Testando'} };
  expect(wapiEvent(event,profile,timestamp).events[0]?.messages[0]?.from).toBe(profile.pilotRecipient);
  expect(wapiEvent(event,{ ...profile,pilotLid:undefined },timestamp).events).toHaveLength(0);
  expect(wapiEvent({ ...event,moment:event.moment-720 },profile,timestamp).events).toHaveLength(0);
  expect(wapiEvent({ ...event,chat:{id:'status@broadcast'} },profile,timestamp).events).toHaveLength(0);
});

it('permite somente a rota de webhook secreta e encaminha ao loopback sem propagar o caminho secreto',async () => {
  let active = true;
  const internal = vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{ status:200 }));
  const gateway = wapiWebhookProxy(key,() => active,internal);
  try {
    gateway.listen(0,'127.0.0.1');
    await once(gateway,'listening');
    const socket = gateway.address();
    if (!socket || typeof socket==='string') throw new Error('Porta de teste indisponível');
    const loop = 'http://127.0.0.1:'+socket.port;
    const webhook = loop+wapiWebhookPath+'/'+key;
    const post = (url:string,body:string) => fetch(url,{ method:'POST',headers:{'content-type':'application/json'},body });
    expect((await fetch(loop+'/api/admin')).status).toBe(404);
    expect((await post(loop+wapiWebhookPath+'/wrong','{}')).status).toBe(404);
    expect((await fetch(webhook)).status).toBe(405);
    expect((await post(webhook,'x'.repeat(65_537))).status).toBe(413);
    expect((await post(webhook,'{}')).status).toBe(200);
    expect(internal.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001'+wapiWebhookPath);
    expect(internal.mock.calls[0]?.[1]?.headers).toMatchObject({'x-vista-wapi-gateway':key});
    active = false;
    expect((await post(webhook,'{}')).status).toBe(403);
    expect(internal).toHaveBeenCalledTimes(1);
  } finally {
    gateway.closeAllConnections();
    await new Promise<void>(resolve => gateway.close(() => resolve()));
  }
});
