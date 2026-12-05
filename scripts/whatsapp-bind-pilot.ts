import { sql } from 'drizzle-orm';
import { connect,databaseConfig } from '../packages/foundation/src/index.js';
import { alineDemoSlug } from '../packages/foundation/src/pay-demo.js';
import type { WhatsAppPilotScope } from '../packages/foundation/src/whatsapp-channel.js';

export function demoWhatsAppDatabase() {
  if (process.argv.slice(2).join(' ')!=='--apply' || process.env.VISTA_SIMULATED_ONLY!=='1' || process.env.VISTA_TEST==='1') {
    throw new Error('A vinculação exige --apply e pagamentos simulados no banco demonstrativo.');
  }
  const url = new URL(databaseConfig('migration',false));
  if (url.hostname!=='127.0.0.1' || url.pathname!=='/vista_dev') throw new Error('Banco demonstrativo local obrigatório.');
  return url;
}

export async function bindDemoWhatsApp(scope: Omit<WhatsAppPilotScope,'pilotRecipient'>, url: URL) {
  const connection = connect(url.href);
  try {
    await connection.db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${alineDemoSlug},0))`);
      await tx.execute(sql`insert into whatsapp_binding(organization_id,waba,phone_number,credential_ref,environment,enabled)
        select id,${scope.waba},${scope.phone},${scope.credentialRef},'live',true from organization where slug=${alineDemoSlug}
        on conflict (waba,phone_number) do update set enabled=true
        where whatsapp_binding.organization_id=excluded.organization_id and whatsapp_binding.credential_ref=excluded.credential_ref
          and whatsapp_binding.environment='live'`);
      const { rows:[row] } = await tx.execute(sql`select vista_private.whatsapp_pilot_bound(
        ${scope.waba},${scope.phone},${scope.credentialRef}) as allowed`);
      if (row?.allowed!==true) throw new Error('O vínculo diverge ou a clínica não usa exclusivamente pagamentos simulados.');
    });
  } finally { await connection.close(); }
}
