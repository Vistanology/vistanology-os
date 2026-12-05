import { loadWapiProfile } from '../packages/foundation/src/omega-secrets.js';
import { inspectWapi,wapiBinding } from '../packages/foundation/src/wapi.js';
import { bindDemoWhatsApp,demoWhatsAppDatabase } from './whatsapp-bind-pilot.js';

try {
  const url = demoWhatsAppDatabase();
  const profile = await loadWapiProfile();
  const { connectedNumber,pilotRecipient } = profile;
  if (!connectedNumber || !pilotRecipient || connectedNumber===pilotRecipient) {
    throw new Error('Preencha o número dedicado e o destinatário permitido no perfil protegido.');
  }
  const evidence = await inspectWapi(profile,fetch);
  if (!evidence.dedicatedNumberMatches) throw new Error('O fornecedor precisa confirmar o número dedicado conectado.');
  await bindDemoWhatsApp(wapiBinding({ ...profile,connectedNumber }),url);
  console.log('Vínculo W-API preparado no ambiente sintético da Aline.');
} catch (error) {
  console.error(error instanceof Error && !('cause' in error) ? error.message : 'Não foi possível vincular o piloto W-API.');
  process.exitCode = 1;
}
