import { createServer } from 'node:http';
import type { ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { loadMetaProfile } from '../packages/foundation/src/omega-secrets.js';
import { challengeQuery, matchVerifyToken, signedByMeta } from '../packages/foundation/src/whatsapp-cloud.js';
import { readWebhookBody } from './payment-webhook-proxy.js';

const path = '/api/webhooks/whatsapp';
const maxBody = 131_072;
const signature = 'x-hub-signature-256';

function finish(response: ServerResponse, status: number, challenge = '') {
  response.writeHead(status,{ 'cache-control':'no-store','content-type':'text/plain; charset=utf-8',
    'x-content-type-options':'nosniff','content-length':Buffer.byteLength(challenge) }).end(challenge);
}

export function metaWebhookProxy(secrets: { appSecret:string; verifyToken:string }, http: typeof fetch) {
  const burst = 30;
  const refillPerSecond = 5;
  let tokens = burst;
  let accounted = performance.now();
  const server = createServer({ requestTimeout:5000, headersTimeout:4000, maxHeaderSize:8192, connectionsCheckingInterval:1000 },
    async (req,res) => {
      const target = req.url ?? '';
      const divider = target.indexOf('?');
      const route = divider<0 ? target : target.slice(0,divider);
      const query = divider<0 ? '' : target.slice(divider+1);
      if (route!==path) { finish(res,404); return; }
      if (req.method==='GET') {
        const params = Array.from(new URLSearchParams(query));
        const parsed = challengeQuery.safeParse(Object.fromEntries(params));
        if (params.length!==3 || !parsed.success || !matchVerifyToken(secrets.verifyToken,parsed.data['hub.verify_token'])) {
          finish(res,403); return;
        }
        finish(res,200,parsed.data['hub.challenge']);
        return;
      }
      if (req.method!=='POST') { res.setHeader('allow','GET, POST'); finish(res,405); return; }
      if (req.url!==path) { finish(res,404); return; }
      const timestamp = performance.now();
      tokens = Math.min(burst,tokens+(timestamp-accounted)*refillPerSecond/1000);
      accounted = timestamp;
      if (tokens<1) { res.setHeader('retry-after','1'); finish(res,429); return; }
      tokens--;
      const contentType = req.headers['content-type'] ?? '';
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType) || req.headers['content-encoding']) {
        finish(res,415); return;
      }
      try {
        const data = await readWebhookBody(req,maxBody);
        if (!data) { res.setHeader('connection','close'); finish(res,413); return; }
        const header = req.headers[signature];
        if (typeof header!=='string' || !signedByMeta(secrets.appSecret,data,header)) { finish(res,401); return; }
        const result = await http('http://127.0.0.1:3001'+path,{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
          headers:{ 'content-type':'application/json',[signature]:header },body:new Uint8Array(data),
        });
        await result.body?.cancel();
        finish(res,result.status===200 ? 200 : [400,401,413,429].includes(result.status) ? result.status : 503);
      } catch { finish(res,503); }
    });
  server.maxConnections = 40;
  return server;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (process.env.VISTA_WHATSAPP_WEBHOOK!=='1' || process.env.VISTA_SIMULATED_ONLY==='1' || process.env.VISTA_TEST==='1') {
    throw new Error('Ative expressamente o gateway local Meta fora da simulação.');
  }
  metaWebhookProxy(await loadMetaProfile(),fetch).listen(3103,'127.0.0.1',() => {
    console.log('Gateway Meta disponível em loopback na porta 3103.');
  });
}
