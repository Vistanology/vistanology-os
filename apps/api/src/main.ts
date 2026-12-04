import { loadMetaProfile } from '../../../packages/foundation/src/omega-secrets.js';
import { join } from 'node:path';
import { appConfig, connect, createAuth, localDirectory, webPushConfig, writeLocalMail } from '../../../packages/foundation/src/index.js';
import { createServer } from './server.js';

const isTest = process.env.VISTA_TEST === '1';
const settings = appConfig(isTest);
const metaEnabled = !isTest && process.env.VISTA_SIMULATED_ONLY !== '1' && process.env.VISTA_WHATSAPP_WEBHOOK === '1';
const meta = metaEnabled ? await loadMetaProfile() : undefined;
const connection = connect(settings.DATABASE_URL);
const auth = createAuth(connection.db, {
  origin: settings.APP_ORIGIN,
  secret: settings.BETTER_AUTH_SECRET,
  mail: (message) => writeLocalMail(join(localDirectory(), isTest ? 'mail-test' : 'mail'), message),
});
const app = createServer({
  db: connection.db, auth, origin: settings.APP_ORIGIN, publicSecret: settings.BETTER_AUTH_SECRET,
  alineDemo: isTest ? process.env.VISTA_ALINE_DEMO === '1' : process.env.VISTA_SIMULATED_ONLY === '1',
  whatsApp: meta ? { appSecret:meta.appSecret, verifyToken:meta.verifyToken, dataSecret:meta.dataSecret, allowLive:true,
    binding:{ waba:meta.waba,phone:meta.phone } } : undefined,
  pushPublicKey: isTest ? undefined : webPushConfig('app')?.publicKey,
});
app.addHook('onClose', () => connection.close());

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close());
}
try {
  await app.listen({ host: '127.0.0.1', port: settings.API_PORT });
  console.log('API disponível em http://127.0.0.1:' + settings.API_PORT);
} catch {
  await app.close();
  throw new Error('Falha ao iniciar a API local.');
}
