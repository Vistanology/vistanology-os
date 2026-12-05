import { pathToFileURL } from 'node:url';
import { loadEnabledWapiProfile } from '../packages/foundation/src/omega-secrets.js';
import { wapiBodyLimit,wapiWebhookPath } from '../packages/foundation/src/wapi.js';
import { wapiWindow } from '../packages/foundation/src/wapi-window.js';
import { paymentWebhookProxy } from './payment-webhook-proxy.js';

export function wapiWebhookProxy(secret: string, active: () => boolean, http: typeof fetch, forwardPort = 3001) {
  let tokens = 12;
  let accounted = performance.now();
  return paymentWebhookProxy({
    path:wapiWebhookPath+'/'+secret,forwardPath:wapiWebhookPath,forwardPort,maxBody:wapiBodyLimit,
    forwardHeaders:{ 'x-vista-wapi-gateway':secret },
    allowed:() => {
      const now = performance.now();
      tokens = Math.min(12,tokens+(now-accounted)*0.002);
      accounted = now;
      if (!active()) return 403;
      if (tokens<1) return 429;
      tokens--;
      return true;
    },
  },http);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const profile = await loadEnabledWapiProfile('VISTA_WAPI_WEBHOOK');
  if (!profile) throw new Error('Ative expressamente o gateway W-API.');
  const server = wapiWebhookProxy(profile.webhookSecret,wapiWindow(profile.windowEnd).active,fetch);
  server.listen(3104,'127.0.0.1',() => console.log('Gateway W-API em loopback na porta 3104.'));
  setTimeout(() => server.close(),Math.max(0,profile.windowEnd-Date.now())).unref();
}
