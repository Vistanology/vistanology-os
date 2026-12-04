import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { localDirectory } from '../packages/foundation/src/index.js';
import { checkoutWebhookToken } from '../packages/foundation/src/pay-checkout.js';
import { paymentWebhookProxy } from './payment-webhook-proxy.js';

const settings = z.strictObject({ connection:z.uuid(), routeToken:checkoutWebhookToken });

export function infinitePayWebhookProxy(config: z.infer<typeof settings>, http: typeof fetch = fetch) {
  const { connection,routeToken } = settings.parse(config);
  return paymentWebhookProxy({path:'/api/webhooks/infinitepay/'+connection+'/'+routeToken,
    maxBody:16_384,allowed:() => true},http);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const config = settings.parse(JSON.parse(await readFile(join(localDirectory(),'infinitepay-webhook-proxy.json'),'utf8')) as unknown);
  const server = infinitePayWebhookProxy(config);
  server.listen(3102,'127.0.0.1',() => console.log('Proxy restrito InfinitePay em 127.0.0.1:3102.'));
  for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,() => server.close());
}
