import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { localDirectory } from '../packages/foundation/src/index.js';

import { paymentWebhookProxy } from './payment-webhook-proxy.js';
const settings = z.strictObject({
  connection: z.uuid(),
  webhookToken: z.string().min(32).max(255).regex(/^\S+$/).refine(token => !token.startsWith('$aact_')),
});
const hash = (value: string) => createHash('sha256').update(value).digest();

export function asaasSandboxProxy(config: z.infer<typeof settings>, http: typeof fetch = fetch) {
  const { connection,webhookToken } = settings.parse(config);
  const expected = hash(webhookToken);
  return paymentWebhookProxy({
    path:'/api/webhooks/asaas/'+connection,maxBody:24_576,
    allowed(req) {
      const provided = req.headers['asaas-access-token'];
      return typeof provided==='string' && provided.length<=255 && timingSafeEqual(hash(provided),expected);
    },
    forwardHeaders:{ 'asaas-access-token':webhookToken },
  },http);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const configPath = join(localDirectory(),'asaas-sandbox-proxy.json');
  const config = settings.parse(JSON.parse(await readFile(configPath,'utf8')) as unknown);
  const server = asaasSandboxProxy(config);
  server.listen(3101,'127.0.0.1',() => console.log('Proxy restrito Asaas Sandbox escutando em 127.0.0.1:3101.'));
  for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,() => server.close());
}
