import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { z } from 'zod';
import { connect, localDirectory, payDatabaseConfig } from '../../../packages/foundation/src/index.js';
import { infinitePay } from '../../../packages/foundation/src/pay-infinitepay.js';
import { processCheckoutJob, checkoutWebhookToken } from '../../../packages/foundation/src/pay-checkout.js';
import type { CheckoutWork } from '../../../packages/foundation/src/pay-checkout.js';
import { alineDemoAlias, persistentDemoPayment } from '../../../packages/foundation/src/pay-demo.js';
import { asaasSandbox } from '../../../packages/foundation/src/pay-asaas.js';
import { ProviderFailure } from '../../../packages/foundation/src/pay-provider.js';
import { SimulatedPixProvider } from '../../../packages/foundation/src/pay-simulator.js';
import { processPayJob } from '../../../packages/foundation/src/pay-worker.js';
import type { PayConnection } from '../../../packages/foundation/src/pay-worker.js';
import { protectedProfile } from '../../../packages/foundation/src/omega-secrets.js';

const allowNetwork = process.env.VISTA_TEST !== '1' && process.env.VISTA_SIMULATED_ONLY !== '1';
const sandboxPix = allowNetwork && process.env.VISTA_PAY_ASAAS_SANDBOX === '1';
const productionCheckout = allowNetwork && process.env.VISTA_PAY_INFINITEPAY_PRODUCTION === '1';
const configPath = join(localDirectory(), 'pay-providers.json');
const metadataShape = z.record(z.string(),z.object({ account:z.string().optional(),webhookOrigin:z.string().optional(),
  webhookToken:checkoutWebhookToken.optional(),redirectUrl:z.string().optional() }));
function providerMetadata() {
  try {
    return metadataShape.parse((sandboxPix || productionCheckout) && existsSync(configPath)
      ? JSON.parse(readFileSync(configPath,'utf8')) as unknown : {});
  } catch { throw new Error('Configuração privada dos provedores indisponível.'); }
}
const metadata = providerMetadata();
const providerAliases = Object.keys(metadata);
async function keysFor(enabled: boolean, provider: string, keyFormat: RegExp) {
  const values = new Map<string,string>();
  if (enabled) await Promise.all(providerAliases.map(async alias => {
    const credential = await protectedProfile(provider+'-'+alias,z.object({ apiKey:z.string().regex(keyFormat) })).catch(() => undefined);
    if (credential) values.set(alias,credential.apiKey);
  }));
  return values;
}
const asaasKeys = await keysFor(sandboxPix,'asaas',/^\$aact_hmlg_[A-Za-z0-9_$]{15,2048}$/);
const checkoutKeys = await keysFor(productionCheckout,'infinitepay',/^inchk_[A-Za-z0-9_-]{15,256}$/);
const simulations = new Map<string, SimulatedPixProvider>();

function resolve(settings: PayConnection) {
  if (settings.provider === 'simulated' && settings.environment === 'local') {
    if (settings.credentialRef === alineDemoAlias) return persistentDemoPayment(connection.db,settings.id,settings.account);
    const existing = simulations.get(settings.id);
    if (existing) return existing;
    const provider = new SimulatedPixProvider(settings.account);
    simulations.set(settings.id, provider);
    return provider;
  }
  if (settings.provider !== 'asaas' || settings.environment !== 'sandbox' || !settings.customerRef
    || !sandboxPix) throw new ProviderFailure('configuration');
  const apiKey = asaasKeys.get(settings.credentialRef);
  if (!apiKey) throw new ProviderFailure('configuration');
  return asaasSandbox(apiKey, settings.customerRef);
}

function resolveCheckout(job: CheckoutWork) {
  const secret = metadata[job.credentialRef];
  const apiKey = checkoutKeys.get(job.credentialRef);
  if (!productionCheckout || !apiKey || job.environment !== 'production' || !secret?.webhookOrigin || !secret.webhookToken || secret.account!==job.account) {
    throw new ProviderFailure('configuration');
  }
  const webhook = new URL(secret.webhookOrigin);
  if (webhook.protocol !== 'https:' || webhook.username || webhook.password || webhook.href !== webhook.origin + '/') {
    throw new ProviderFailure('configuration');
  }
  const webhookUrl = webhook.origin + '/api/webhooks/infinitepay/' + job.connection + '/' + secret.webhookToken;
  return infinitePay({ account: job.account, apiKey, redirectUrl: secret.redirectUrl, webhookUrl }, fetch);
}

const connection = connect(payDatabaseConfig(process.env.VISTA_TEST === '1'));
let running = true;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { running = false; });

console.log('Worker financeiro Vista Pay iniciado.');
try {
  while (running) {
    try {
      const pix = await processPayJob(connection.db, resolve);
      const checkout = productionCheckout ? await processCheckoutJob(connection.db, resolveCheckout, true) : 'idle';
      if (pix === 'idle' && checkout === 'idle') await setTimeout(750);
    } catch {
      console.error('Falha no processamento financeiro. A fila durável será consultada novamente.');
      await setTimeout(5000);
    }
  }
} finally {
  await connection.close();
}
