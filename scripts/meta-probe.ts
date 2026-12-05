import { parseArgs } from 'node:util';
import { compareMetaWabas, inspectMeta } from '../packages/foundation/src/meta-readiness.js';
import { loadMetaInspectionProfile } from '../packages/foundation/src/omega-secrets.js';

try {
  const { values } = parseArgs({ options:{ 'compare-waba':{ type:'string' } } });
  const saved = await loadMetaInspectionProfile();
  const trailingBraceRemoved = /^[A-Za-z0-9]+\}$/.test(saved.accessToken);
  const profile = trailingBraceRemoved ? { ...saved,accessToken:saved.accessToken.slice(0,-1) } : saved;
  if (values['compare-waba']!==undefined) {
    const comparison = await compareMetaWabas(profile,values['compare-waba'],fetch);
    process.stdout.write(JSON.stringify({ ...comparison,trailingBraceRemoved },null,2)+'\n');
    if (comparison.matchingWabas.length!==1) process.exitCode = 1;
  } else {
    const readiness = await inspectMeta(profile,fetch);
    process.stdout.write(JSON.stringify({ ...readiness,trailingBraceRemoved },null,2)+'\n');
    const expected = readiness.phone==='verified' &&
      (!profile.systemUser || readiness.systemUser==='verified' && readiness.assignment==='verified') &&
      (!profile.business || readiness.business==='verified') &&
      (!profile.phoneDisplay || readiness.testNumber==='verified');
    if (!expected) process.exitCode = 1;
  }
} catch {
  console.error('Confira o perfil protegido da Meta com credenciais substitutas e, para comparação, um ID WABA alternativo distinto.');
  process.exitCode = 1;
}
