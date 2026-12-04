import { sql } from 'drizzle-orm';
import { connect, databaseConfig } from '../packages/foundation/src/index.js';
import { inspectMeta } from '../packages/foundation/src/meta-readiness.js';
import { loadMetaProfile } from '../packages/foundation/src/omega-secrets.js';
import { alineDemoSlug } from '../packages/foundation/src/pay-demo.js';

async function bindPilot() {
  if (process.argv.slice(2).join(' ')!=='--apply' || process.env.VISTA_SIMULATED_ONLY!=='1' || process.env.VISTA_TEST==='1') {
    throw new Error('A vinculação exige --apply e pagamentos simulados no banco demonstrativo.');
  }
  const url = new URL(databaseConfig('migration',false));
  if (url.hostname!=='127.0.0.1' || url.pathname!=='/vista_dev') throw new Error('Banco demonstrativo local obrigatório.');
  const profile = await loadMetaProfile();
  if (!(profile.business && profile.systemUser && profile.phoneDisplay && profile.pilotRecipient)) {
    throw new Error('Complete o perfil do número de teste e do destinatário autorizado.');
  }
  const checked = await inspectMeta(profile,fetch);
  if (checked.systemUser!=='verified' || checked.assignment!=='verified' || checked.business!=='verified' || checked.testNumber!=='verified') {
    throw new Error('A sonda precisa confirmar o usuário, o portfólio, a atribuição e o número de teste.');
  }
  const connection = connect(url.href);
  try {
    await connection.db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${alineDemoSlug},0))`);
      await tx.execute(sql`insert into whatsapp_binding(organization_id,waba,phone_number,credential_ref,environment,enabled)
        select id,${profile.waba},${profile.phone},${profile.credentialRef},'live',true from organization where slug=${alineDemoSlug}
        on conflict (waba,phone_number) do update set enabled=true
        where whatsapp_binding.organization_id=excluded.organization_id and whatsapp_binding.credential_ref=excluded.credential_ref
          and whatsapp_binding.environment='live'`);
      const { rows:[row] } = await tx.execute(sql`select vista_private.whatsapp_pilot_bound(
        ${profile.waba},${profile.phone},${profile.credentialRef}) as allowed`);
      if (row?.allowed!==true) throw new Error('O vínculo diverge ou a clínica não usa exclusivamente pagamentos simulados.');
    });
    console.log('Vínculo local do piloto preparado na demonstração Aline.');
  } finally { await connection.close(); }
}
try { await bindPilot(); }
catch (error) {
  console.error(error instanceof Error && !('cause' in error) ? error.message : 'Não foi possível preparar a vinculação local do piloto.');
  process.exitCode = 1;
}
