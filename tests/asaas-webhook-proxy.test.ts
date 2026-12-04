import { once } from 'node:events';
import { expect, it } from 'vitest';
import { asaasSandboxProxy } from '../scripts/asaas-sandbox-webhook-proxy.js';

const connection = '44e96e37-161e-4e32-a702-2c4a07fa5c0b';
const path = '/api/webhooks/asaas/' + connection;
const webhookToken = 'synthetic_proxy_token_for_asaas_tests_only';

it('encaminha apenas o POST Asaas autorizado para a API de loopback', async () => {
  const seen: unknown[] = [];
  const transport: typeof fetch = async (url,init) => {
    seen.push({ url,method:init?.method,redirect:init?.redirect,headers:init?.headers,body:Buffer.from(init?.body as Uint8Array).toString() });
    return new Response(null,{ status:200 });
  };
  const server = asaasSandboxProxy({ connection,webhookToken },transport);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address = server.address();
  if (!address || typeof address==='string') throw new Error('Proxy local indisponível.');
  const local = 'http://127.0.0.1:' + address.port;
  const post = (route: string, token = webhookToken, body = '{}') => fetch(local+route, {
    method:'POST',headers:{ 'content-type':'application/json','asaas-access-token':token },body,
  });
  try {
    expect((await fetch(local+path)).status).toBe(405);
    for (const route of ['/','/api/health','/api/auth/sign-in/email','/api/organizations',path+'?bypass=1']) {
      expect((await post(route)).status).toBe(404);
    }
    expect((await post(path,'invalid')).status).toBe(401);
    expect((await post(path,webhookToken,'x'.repeat(24_577))).status).toBe(413);
    expect(seen).toEqual([]);
    expect((await post(path)).status).toBe(200);
    expect(seen).toEqual([{url:'http://127.0.0.1:3001'+path,method:'POST',redirect:'error',
      headers:{'content-type':'application/json','asaas-access-token':webhookToken},body:'{}'}]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
