import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { setActor, type Auth, type Database } from '../packages/foundation/src/index.js';
import { demo, fixtureIdentity } from '../packages/foundation/src/seed.js';
import { user } from '../packages/foundation/src/schema.js';

export const founderClinic = { name: 'Clínica Primeiro Dia · Demonstração', slug: 'primeiro-dia-vista-demo' };
export const founderOwner = { name: 'Proprietária Primeiro Dia', email: 'primeiro-dia@vista-demo.test' };

export async function seedFounder(admin: Database, runtime: Database, auth: Auth, password: string) {
  const [operator] = await admin.select({ id: user.id }).from(user).where(eq(user.email, demo.operator.email));
  if (!operator) throw new Error('Operador sintético indisponível.');
  await fixtureIdentity(admin, auth, founderOwner, password);
  const created = await runtime.transaction(async tx => {
    await setActor(tx, operator.id);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${founderClinic.slug}, 0))`);
    const listed = await tx.execute<{ result: { organizations: { slug: string }[] } }>(sql`
      SELECT vista_private.platform_summary_filtered(${founderClinic.slug}, null) AS result`);
    if (listed.rows[0]?.result?.organizations.some(entry => entry.slug === founderClinic.slug)) return false;
    const category = 'clinica_pequena';
    const input = { ...founderClinic, ownerEmail: founderOwner.email, category, timeZone: 'America/Sao_Paulo' };
    const { rows: [clinic] } = await tx.execute<{ id: string | null }>(sql`
      SELECT vista_private.platform_create(${JSON.stringify(input)}, ${randomUUID()}) AS id`);
    if (!clinic?.id) throw new Error('A criação da clínica sintética falhou.');
    const startsAt = new Date(Date.now() - 86_400_000).toISOString();
    const commands = [
      ['contract', { contractId: null, product: 'vista-saude', enabled: true, status: 'active', startsAt,
        endsAt: null, implementationCents: 0, monthlyCents: 0, discountCents: 0, notes: 'Demonstração local' }],
      ['organization', { status: 'active', category }],
    ] as const;
    for (const [command, data] of commands) {
      const { rows: [changed] } = await tx.execute<{ id: string | null }>(sql`
        SELECT vista_private.platform_change(${clinic.id}, ${command}, ${JSON.stringify(data)}, ${randomUUID()}) AS id`);
      if (!changed?.id) throw new Error('A ativação da clínica sintética falhou.');
    }
    return true;
  });
  return created;
}
