import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { test, expect, type Page } from '@playwright/test';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { organizationPermissions } from '../../packages/foundation/src/access.js';
import { demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import * as schema from '../../packages/foundation/src/schema.js';
import { createClinicFixture } from '../clinic-fixture.js';

test('duas recepções preservam o rascunho, consultam a versão atual e resolvem o conflito explicitamente', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(60000);
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Servidor local obrigatório.');
  const admin = connect(databaseConfig('migration', true)), config = appConfig(true), runtime = connect(config.DATABASE_URL);
  const secondContext = await browser.newContext({ baseURL, viewport: info.project.use.viewport, isMobile: info.project.use.isMobile, hasTouch: info.project.use.hasTouch });
  let organizationId = '';
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
    const { password } = await demoCredentials(localDirectory(), true);
    const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
    const emails = [randomUUID() + '@recepcao-demo.test', randomUUID() + '@recepcao-demo.test'];
    const actors = await Promise.all(emails.map((email, index) => fixtureIdentity(admin.db, auth, { name: 'Recepção Demo ' + (index + 1), email }, password)));
    const clinic = await createClinicFixture(admin.db, actors[0]!); organizationId = clinic.id;
    await admin.db.insert(schema.clinicSettings).values({ organizationId, step: 7, completedAt: new Date() });
    const [role] = await admin.db.select().from(schema.roles).where(eq(schema.roles.organizationId, organizationId));
    if (!role) throw new Error('Papel ausente.');
    await admin.db.update(schema.roles).set({ code: 'reception', name: 'Recepção' }).where(eq(schema.roles.id, role.id));
    await admin.db.delete(schema.rolePermissions).where(eq(schema.rolePermissions.roleId, role.id));
    await admin.db.insert(schema.rolePermissions).values([organizationPermissions.view, organizationPermissions.patientRead, organizationPermissions.patientWrite].map(permission => ({ organizationId, roleId: role.id, permission })));
    const [member] = await admin.db.insert(schema.memberships).values({ organizationId, userId: actors[1]! }).returning();
    if (!member) throw new Error('Vínculo ausente.');
    await admin.db.insert(schema.membershipRoles).values({ organizationId, membershipId: member.id, roleId: role.id });
    const [patient] = await admin.db.insert(schema.patients).values({ organizationId, name: 'Paciente Aurora Concorrente', phone: '+5511900000000', email: 'original@paciente-demo.test', creationKey: randomUUID() }).returning();
    if (!patient) throw new Error('Paciente ausente.');
    const second = await secondContext.newPage();
    const open = async (target: Page, email: string) => {
      await target.goto('/');
      await target.getByLabel('E-mail', { exact: true }).fill(email);
      await target.getByLabel('Senha', { exact: true }).fill(password);
      await target.getByRole('button', { name: 'Entrar', exact: true }).click();
      await target.getByRole('button', { name: 'Abrir ' + clinic.name, exact: true }).click();
      await target.getByRole('button', { name: 'Pacientes', exact: true }).click();
      await target.getByRole('button', { name: 'Editar ' + patient.name, exact: true }).click();
    };
    await open(page, emails[0]!); await open(second, emails[1]!);
    await page.getByLabel('Telefone', { exact: true }).fill('+5511911111111');
    await second.getByLabel('E-mail', { exact: true }).fill('rascunho@paciente-demo.test');
    await page.getByRole('button', { name: 'Salvar cadastro', exact: true }).click();
    await expect(page.getByText('Cadastro salvo.', { exact: true })).toBeVisible();
    await second.getByRole('button', { name: 'Salvar cadastro', exact: true }).click();
    await expect(second.getByRole('alert')).toContainText('Seu rascunho foi preservado');
    await expect(second.getByLabel('E-mail', { exact: true })).toHaveValue('rascunho@paciente-demo.test');
    await expect(second.getByRole('button', { name: 'Salvar cadastro', exact: true })).toBeDisabled();
    await second.getByRole('button', { name: 'Consultar versão atual sem descartar', exact: true }).click();
    const review = second.getByRole('region', { name: 'Revisão de alterações' });
    await expect(review).toContainText('+5511911111111');
    await expect(second.getByLabel('Telefone', { exact: true })).toHaveValue('+5511900000000');
    await second.getByLabel('Telefone', { exact: true }).fill('+5511911111111');
    const folder = join('reports', 'v1.2-aurora-final', info.project.name + '-light'); await mkdir(folder, { recursive: true });
    await second.getByRole('heading', { name: 'Pacientes', exact: true }).scrollIntoViewIfNeeded();
    await second.screenshot({ path: join(folder, 'patients-concurrency-review.png'), fullPage: true });
    await second.getByRole('button', { name: 'Revisei e quero manter meu rascunho', exact: true }).click();
    await second.getByRole('button', { name: 'Salvar cadastro', exact: true }).click();
    await expect(second.getByText('Cadastro salvo.', { exact: true })).toBeVisible();
    const [stored] = await admin.db.select().from(schema.patients).where(and(eq(schema.patients.organizationId, organizationId), eq(schema.patients.id, patient.id)));
    expect(stored).toMatchObject({ phone: '+5511911111111', email: 'rascunho@paciente-demo.test' });
    await second.getByRole('button', { name: 'Detalhes de ' + patient.name, exact: true }).click();
    await expect(second.locator('.patient-detail')).toContainText('rascunho@paciente-demo.test');
    await expect(second.getByRole('button', { name: 'Financeiro', exact: true })).toHaveCount(0);
    expect(await second.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await second.screenshot({ path: join(folder, 'patients-administrative-profile.png'), fullPage: true });
    if(info.project.name==='mobile')await second.getByRole('button',{name:'Mais',exact:true}).click();
    await second.getByRole('button',{name:'Configurações do estabelecimento',exact:true}).click();
    const hub=second.getByRole('region',{name:'Central de configurações especializadas'});
    await expect(hub.getByRole('button',{name:'Segurança da sua conta',exact:false})).toBeVisible();
    await expect(second.getByRole('form',{name:'Editar configurações do estabelecimento'})).toHaveCount(0);
    for(const name of ['Convênios','Equipe, cargos e permissões','Financeiro','Assinatura e contrato']){
      await expect(hub.getByRole('button',{name,exact:false})).toHaveCount(0);
    }

  } finally {
    if (organizationId) await admin.db.update(schema.memberships).set({ status: 'inactive' }).where(eq(schema.memberships.organizationId, organizationId));
    await secondContext.close(); await Promise.all([admin.close(), runtime.close()]);
  }
});
