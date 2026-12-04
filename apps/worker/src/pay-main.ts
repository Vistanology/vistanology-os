import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { z } from 'zod';
import { connect, localDirectory, payDatabaseConfig } from '../../../packages/foundation/src/index.js';
import { asaasSandbox } from '../../../packages/foundation/src/pay-asaas.js';
import { ProviderFailure } from '../../../packages/foundation/src/pay-provider.js';
import { SimulatedPixProvider } from '../../../packages/foundation/src/pay-simulator.js';
import { processPayJob } from '../../../packages/foundation/src/pay-worker.js';
import type { PayConnection } from '../../../packages/foundation/src/pay-worker.js';

const configPath = join(localDirectory(), 'pay-providers.json');
const credentials = z.record(z.string(), z.object({ apiKey: z.string() }))
  .parse(existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) as unknown : {});
const simulations = new Map<string, SimulatedPixProvider>();

function resolve(settings: PayConnection) {
  if (settings.provider === 'simulated' && settings.environment === 'local') {
    const existing = simulations.get(settings.id);
    if (existing) return existing;
    const provider = new SimulatedPixProvider(settings.account);
    simulations.set(settings.id, provider);
    return provider;
  }
  if (settings.provider !== 'asaas' || settings.environment !== 'sandbox' || !settings.customerRef
    || process.env.VISTA_PAY_ASAAS_SANDBOX !== '1' || process.env.VISTA_SIMULATED_ONLY === '1'
    || process.env.VISTA_TEST === '1') throw new ProviderFailure('configuration');
  const secret = credentials[settings.credentialRef];
  if (!secret) throw new ProviderFailure('configuration');
  return asaasSandbox(secret.apiKey, settings.customerRef);
}

const connection = connect(payDatabaseConfig(process.env.VISTA_TEST === '1'));
let running = true;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { running = false; });

console.log('Worker financeiro Vista Pay iniciado.');
try {
  while (running) {
    try {
      if (await processPayJob(connection.db, resolve) === 'idle') await setTimeout(750);
    } catch {
      console.error('Falha no processamento financeiro. A fila durável será consultada novamente.');
      await setTimeout(5000);
    }
  }
} finally {
  await connection.close();
}
