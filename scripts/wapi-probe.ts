import { loadWapiProfile } from '../packages/foundation/src/omega-secrets.js';
import { inspectWapi } from '../packages/foundation/src/wapi.js';

try {
  const profile = await loadWapiProfile();
  const report = await inspectWapi(profile,fetch);
  console.log(JSON.stringify({ ...report,pilotConfigured:!!profile.connectedNumber && !!profile.pilotRecipient },null,2));
  if (report.authentication!=='verified') process.exitCode = 1;
} catch {
  console.error('Perfil protegido da W-API ausente ou inacessível.');
  process.exitCode = 1;
}
