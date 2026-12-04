import { inspectMeta } from '../packages/foundation/src/meta-readiness.js';
import { loadMetaInspectionProfile } from '../packages/foundation/src/omega-secrets.js';

try {
  const profile = await loadMetaInspectionProfile();
  const readiness = await inspectMeta(profile,fetch);
  process.stdout.write(JSON.stringify(readiness,null,2)+'\n');
  const expected = readiness.phone==='verified' &&
    (!profile.systemUser || readiness.systemUser==='verified' && readiness.assignment==='verified') &&
    (!profile.business || readiness.business==='verified') &&
    (!profile.phoneDisplay || readiness.testNumber==='verified');
  if (!expected) process.exitCode = 1;
} catch {
  console.error('Configure o perfil protegido da Meta com credenciais substitutas.');
  process.exitCode = 1;
}
