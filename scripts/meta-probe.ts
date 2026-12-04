import { inspectMeta } from '../packages/foundation/src/meta-readiness.js';
import { loadMetaInspectionProfile } from '../packages/foundation/src/omega-secrets.js';

try {
  const readiness = await inspectMeta(await loadMetaInspectionProfile(),fetch);
  process.stdout.write(JSON.stringify(readiness,null,2)+'\n');
  if (readiness.phone!=='verified') process.exitCode = 1;
} catch {
  console.error('Configure o perfil protegido da Meta com credenciais substitutas.');
  process.exitCode = 1;
}
