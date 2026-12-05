import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';
import { cloudCredentials, metaId, senderNumber, webhookCredentials } from './whatsapp-cloud.js';
import { wapiInstanceId, wapiLid, wapiToken } from './wapi.js';

const run = promisify(execFile);
const alias = z.string().regex(/^[a-z][a-z0-9-]{1,79}$/);
const profileName = z.string().regex(/^[a-z][a-z0-9-]{1,95}$/);
const liveMetaProfile = cloudCredentials.extend(webhookCredentials.shape).extend({
  templates: z.preprocess(value => value===null ? [] : value,cloudCredentials.shape.templates),
  appId: metaId, waba: metaId, phone: metaId, credentialRef: alias,
  dataSecret: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  business: metaId.optional(), systemUser: metaId.optional(),
  phoneDisplay: z.string().regex(/^\+?[\d ()-]{7,24}$/).optional(), pilotRecipient: senderNumber.optional(),
});
const optionalMetaId = z.literal('').transform(() => undefined).or(metaId).optional();
export const metaProfile = liveMetaProfile.extend({ waba:optionalMetaId,phone:optionalMetaId });

export async function protectedProfile<T>(name: string, shape: z.ZodType<T>): Promise<T> {
  const profile = profileName.safeParse(name);
  if (!profile.success || process.platform !== 'win32' || !process.env.SystemRoot) {
    throw new Error('Armazenamento protegido indisponível.');
  }
  const powershell = join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase()!=='psmodulepath'));
  env.PSModulePath = join(dirname(powershell),'Modules');
  const source = fileURLToPath(new URL('../../../scripts/omega-secrets.ps1',import.meta.url));
  const script = existsSync(source) ? source : fileURLToPath(new URL('../../../../scripts/omega-secrets.ps1',import.meta.url));
  try {
    const { stdout } = await run(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,
      '-Action','Read','-Profile',profile.data],{ env, windowsHide:true, timeout:5000, maxBuffer:16_384 });
    return shape.parse(JSON.parse(stdout) as unknown);
  } catch {
    throw new Error('Perfil protegido ausente, inválido ou inacessível.');
  }
}

export function loadMetaProfile() {
  return protectedProfile('meta',liveMetaProfile);
}

export function loadMetaInspectionProfile() {
  return protectedProfile('meta',metaProfile);
}

type MetaGate = 'VISTA_WHATSAPP_WEBHOOK' | 'VISTA_WHATSAPP_NETWORK';

export async function loadEnabledMetaProfile(gate: MetaGate, env = process.env) {
  if (env.VISTA_TEST==='1' || env[gate]!=='1') return undefined;
  const pilot = env.VISTA_WHATSAPP_TEST_PILOT==='1';
  const simulation = env.VISTA_SIMULATED_ONLY==='1';
  if (pilot && !simulation) throw new Error('O piloto WhatsApp exige pagamentos em modo simulado.');
  if (simulation && !pilot) return undefined;
  const profile = await loadMetaProfile();
  if (pilot && !(profile.pilotRecipient && profile.systemUser && profile.business && profile.phoneDisplay)) {
    throw new Error('Configure o perfil protegido de teste e o único destinatário autorizado.');
  }
  return { ...profile, pilotRecipient:pilot ? profile.pilotRecipient : undefined };
}

const wapiSecret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const wapiProfile = z.object({
  instanceId:wapiInstanceId,token:wapiToken,webhookSecret:wapiSecret,dataSecret:wapiSecret,
  connectedNumber:senderNumber.optional(),pilotRecipient:senderNumber.optional(),pilotLid:wapiLid.optional(),
});

export function loadWapiProfile() {
  return protectedProfile('wapi',wapiProfile);
}

export async function loadEnabledWapiProfile(gate: 'VISTA_WAPI_WEBHOOK' | 'VISTA_WAPI_NETWORK', env = process.env) {
  if (env.VISTA_TEST==='1' || env[gate]!=='1') return undefined;
  const windowEnd = Date.parse(env.VISTA_WAPI_WINDOW_END ?? '');
  const remaining = windowEnd-Date.now();
  if (env.VISTA_SIMULATED_ONLY!=='1' || !Number.isFinite(remaining) || remaining<=0 || remaining>900_000) {
    throw new Error('W-API exige pagamentos simulados e uma janela ativa de até 15 minutos.');
  }
  const profile = await loadWapiProfile();
  const { connectedNumber,pilotRecipient } = profile;
  if (!connectedNumber || !pilotRecipient || connectedNumber===pilotRecipient) {
    throw new Error('Configure o número dedicado e o destinatário autorizado no perfil W-API.');
  }
  return { ...profile,connectedNumber,pilotRecipient,windowEnd };
}
