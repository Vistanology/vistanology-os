import { inspectMeta } from '../packages/foundation/src/meta-readiness.js';
import { loadMetaProfile } from '../packages/foundation/src/omega-secrets.js';
import { bindDemoWhatsApp,demoWhatsAppDatabase } from './whatsapp-bind-pilot.js';

async function bindPilot() {
  const url = demoWhatsAppDatabase();
  const profile = await loadMetaProfile();
  if (!(profile.business && profile.systemUser && profile.phoneDisplay && profile.pilotRecipient)) {
    throw new Error('Complete o perfil do número de teste e do destinatário autorizado.');
  }
  const checked = await inspectMeta(profile,fetch);
  if (checked.systemUser!=='verified' || checked.assignment!=='verified' || checked.business!=='verified' || checked.testNumber!=='verified') {
    throw new Error('A sonda precisa confirmar o usuário, o portfólio, a atribuição e o número de teste.');
  }
  await bindDemoWhatsApp(profile,url);
  console.log('Vínculo local do piloto preparado na demonstração Aline.');
}
try { await bindPilot(); }
catch (error) {
  console.error(error instanceof Error && !('cause' in error) ? error.message : 'Não foi possível preparar a vinculação local do piloto.');
  process.exitCode = 1;
}
