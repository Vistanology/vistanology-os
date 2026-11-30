import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { test, expect } from '@playwright/test';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import * as schema from '../../packages/foundation/src/schema.js';
import { createPublicFixture } from '../public-fixture.js';

test('ficha apresenta registros persistidos e abre financeiro por ID sem misturar homônimos', async ({ page, baseURL }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Servidor local obrigatório.');
  const admin = connect(databaseConfig('migration', true)), config = appConfig(true), runtime = connect(config.DATABASE_URL);
  let organizationId = '';
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
    const { password } = await demoCredentials(localDirectory(), true);
    const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
    const email = randomUUID() + '@ficha-demo.test';
    const owner = await fixtureIdentity(admin.db, auth, { name: 'Gestão Ficha Demo', email }, password);
    const professional = await fixtureIdentity(admin.db, auth, { name: 'Equipe Ficha Demo', email: randomUUID() + '@ficha-demo.test' }, password);
    const f = await createPublicFixture(admin.db, owner, professional); organizationId = f.clinic.id;
    const people = await admin.db.insert(schema.patients).values([0, 1].map(index => ({ organizationId, name: 'Paciente Homônimo Demo', externalCode: 'FICHA-' + index, phone: '+5511900000000', email: 'ficha@paciente-demo.test', creationKey: randomUUID() }))).returning();
    const patient = people[0]!, other = people[1]!;
    const bookings = await admin.db.insert(schema.appointments).values(Array.from({ length: 4 }, (_, index) => {
      const startsAt = new Date(Date.UTC(2031, 0, index + 1, 12));
      return { organizationId, patientId: index === 3 ? other.id : patient.id, professionalId: f.primary, professionalUserId: owner,
        serviceId: f.service.id, serviceLabel: index === 3 ? 'Serviço homônimo reservado' : 'Consulta de acompanhamento', startsAt,
        endsAt: new Date(startsAt.getTime() + 1800000), creationKey: randomUUID(), insurancePlanId: f.plan.id, insuranceAmountCents: 12345, insuranceExpectedDays: 30 };
    })).returning();
    await admin.db.insert(schema.appointmentHistory).values(bookings.map(a => ({ organizationId, appointmentId: a.id, actorId: owner, action: 'booked' as const })));
    await admin.db.insert(schema.obligations).values(bookings.map(a => ({ organizationId, appointmentId: a.id, payer: 'insurance' as const,
      amountCents: a.patientId === patient.id ? 12345 : 999999, expectedCents: a.patientId === patient.id ? 12345 : 999999, claimStage: 'unbilled' as const })));
    const first = bookings[0]!;
    await admin.db.insert(schema.receptionCheckIns).values({ organizationId, appointmentId: first.id, actorId: owner });
    await admin.db.insert(schema.administrativeEncounters).values({ organizationId, appointmentId: first.id, professionalUserId: owner, startedBy: owner, completedBy: owner, completedAt: new Date(Date.now() + 1000) });
    await admin.db.insert(schema.returnRequests).values({ organizationId, encounterId: first.id, targetDate: '2031-03-01', suggestedMinutes: 30, billing: 'review', examReview: true });
    await page.goto('/'); await page.getByLabel('E-mail', { exact: true }).fill(email); await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir ' + f.clinic.name, exact: true }).click();
    await page.getByRole('button', { name: 'Pacientes', exact: true }).click();
    await page.getByLabel('Buscar paciente', { exact: true }).fill('FICHA-0'); await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await page.getByRole('button', { name: 'Detalhes de ' + patient.name, exact: true }).click();
    const detail = page.locator('.patient-detail');
    await expect(detail).toContainText('Próximo atendimento:'); await expect(detail).toContainText(f.clinic.name);
    const folder = join('reports', 'v1.2-aurora-final', info.project.name + '-light'); await mkdir(folder, { recursive: true });
    await page.screenshot({ path: join(folder, 'patients-record-overview.png'), fullPage: true });
    for (const [section, expected] of [['Agendamentos', 'Consulta de acompanhamento'], ['Histórico administrativo', 'Agendado'], ['Retornos', 'A agendar'], ['Convênios utilizados', '3 agendamento(s)']] as const) {
      await detail.getByRole('button', { name: section, exact: true }).click(); await expect(detail.getByRole('list')).toContainText(expected);
      await expect(detail).not.toContainText('Serviço homônimo reservado');
    }
    await detail.getByRole('button', { name: 'Financeiro', exact: true }).click();
    await expect(detail).toContainText('3 obrigação(ões)'); await expect(detail).toContainText('370,35');
    await page.screenshot({ path: join(folder, 'patients-record-finance.png'), fullPage: true });
    const searched = page.waitForResponse(response => response.url().endsWith('/finance/search') && response.request().method() === 'POST');
    await detail.getByRole('button', { name: 'Abrir operações financeiras deste paciente', exact: true }).click();
    const response = await searched; expect(response.request().postDataJSON().patientId).toBe(patient.id);
    expect((await response.json()).pageInfo.matched).toBe(3);
    await expect(page.getByText('Seleção pelo identificador do cadastro.', { exact: false })).toBeVisible();
    await expect(page.locator('.finance-summary')).toContainText('370,35');
    await page.getByRole('button', { name: 'Todos os pacientes', exact: true }).click();
    await expect(page.getByText('4 obrigações nesta seleção', { exact: false })).toBeVisible();
  } finally {
    if (organizationId) await admin.db.update(schema.memberships).set({ status: 'inactive' }).where(eq(schema.memberships.organizationId, organizationId));
    await Promise.all([admin.close(), runtime.close()]);
  }
});
