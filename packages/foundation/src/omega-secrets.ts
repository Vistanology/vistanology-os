import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';
import { cloudCredentials, metaId, webhookCredentials } from './whatsapp-cloud.js';

const run = promisify(execFile);
const alias = z.string().regex(/^[a-z][a-z0-9-]{1,79}$/);
const profileName = z.string().regex(/^[a-z][a-z0-9-]{1,95}$/);
const liveMetaProfile = cloudCredentials.extend(webhookCredentials.shape).extend({
  appId: metaId, waba: metaId, phone: metaId, credentialRef: alias,
  dataSecret: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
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
