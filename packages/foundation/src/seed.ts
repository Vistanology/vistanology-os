import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { organizationPermissions, vistaSaude } from './access.js';
import type { Auth } from './auth.js';
import type { Database } from './database.js';
import * as schema from './schema.js';

type FixtureUser = { name: string; email: string };

export async function demoCredentials(directory: string, isTest: boolean) {
  await mkdir(directory, { recursive: true });
  const file = join(directory, isTest ? 'demo-test-password.txt' : 'demo-password.txt');
  try {
    await writeFile(file, randomBytes(24).toString('base64url'), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
  }
  return { file, password: await readFile(file, 'utf8') };
}

export async function fixtureIdentity(admin: Database, auth: Auth, person: FixtureUser, password: string) {
  const [existing] = await admin.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, person.email));
  if (existing) return existing.id;
  const result = await auth.api.signUpEmail({ body: { ...person, password } });
  await admin.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, result.user.id));
  return result.user.id;
}

export const demo = {
  professional: { name: 'Alex Jornada', email: 'alex@vista-demo.test' },
  receptionist: { name: 'Rita Agenda', email: 'rita@vista-demo.test' },
  operator: { name: 'Operação Vistanology', email: 'operacao@vista-demo.test' },
  cali: { slug: 'cali-saude', name: 'Cali Saúde' },
  missFortune: { slug: 'miss-fortune-saude', name: 'Miss Fortune Saúde' },
};

export async function seedDemo(admin: Database, auth: Auth, password: string) {
  const professional = await fixtureIdentity(admin, auth, demo.professional, password);
  const receptionist = await fixtureIdentity(admin, auth, demo.receptionist, password);
  const operator = await fixtureIdentity(admin, auth, demo.operator, password);
  return admin.transaction(async (tx) => {
    await tx.insert(schema.products).values({ code: vistaSaude, name: 'Vista Saúde' }).onConflictDoNothing();
    await tx.insert(schema.permissions).values([
      { code: organizationPermissions.view, description: 'Visualizar a organização' },
      { code: organizationPermissions.rename, description: 'Alterar o nome da organização' },
      { code: organizationPermissions.invite, description: 'Convidar profissionais e recepcionistas' },
      { code: organizationPermissions.configureClinic, description: 'Configurar a clínica e seus serviços' },
      { code: organizationPermissions.viewProfessionals, description: 'Visualizar os profissionais da clínica' },
      { code: organizationPermissions.scheduleRequest, description: 'Solicitar mudança nos próprios horários' },
      { code: organizationPermissions.scheduleReview, description: 'Decidir solicitações de horários da clínica' },
      { code: organizationPermissions.patientRead, description: 'Consultar cadastros administrativos de pacientes' },
      { code: organizationPermissions.patientWrite, description: 'Cadastrar e editar pacientes' },
      { code: organizationPermissions.patientImport, description: 'Importar cadastros administrativos de pacientes' },
      { code: organizationPermissions.agendaManage, description: 'Consultar e alterar os agendamentos da clínica' },
      { code: organizationPermissions.receptionView, description: 'Consultar a recepção da clínica' },
      { code: organizationPermissions.receptionCheckIn, description: 'Registrar a chegada ou a falta do paciente' },
      { code: organizationPermissions.encounterOwn, description: 'Registrar o próprio atendimento administrativo' },
      { code: organizationPermissions.financeRead, description: 'Consultar obrigações e registros de caixa' },
      { code: organizationPermissions.financeReceive, description: 'Registrar recebimentos efetivos' },
      { code: organizationPermissions.financeAdjust, description: 'Ajustar valores, estornar e movimentar faturamento administrativo' },
    ]).onConflictDoNothing();
    await tx.insert(schema.platformGrants).values({ userId: operator, permission: 'platform.organizations.manage' }).onConflictDoNothing();

    const fixtures = [
      { ...demo.cali, assignments: [[professional, 'owner'], [receptionist, 'reception']] },
      { ...demo.missFortune, assignments: [[professional, 'professional']] },
    ];
    const ids: Record<string, string> = {};

    for (const fixture of fixtures) {
      await tx.insert(schema.organizations).values({
        slug: fixture.slug, name: fixture.name, category: 'clinica_pequena', timeZone: 'America/Sao_Paulo',
      }).onConflictDoNothing({ target: schema.organizations.slug });
      const [organization] = await tx.select().from(schema.organizations).where(eq(schema.organizations.slug, fixture.slug));
      if (!organization) throw new Error('A organização demonstrativa não foi registrada.');
      ids[fixture.slug] = organization.id;

      const organizationId = organization.id;
      await tx.insert(schema.patients).values({
        organizationId, name: fixture.slug === demo.cali.slug ? 'Paciente Sintético Cali' : 'Paciente Sintético Fortune',
        externalCode: 'DEMO-001', creationKey: 'a150f6f7-6bfd-40e7-93a6-c89cd241df2a',
      }).onConflictDoNothing();
      const [entitlement] = await tx.select().from(schema.entitlements).where(eq(schema.entitlements.organizationId, organizationId));
      if (!entitlement) {
        const [contract] = await tx.insert(schema.contracts).values({
          organizationId, product: vistaSaude, status: 'active', startsAt: new Date('2025-01-01T00:00:00Z'),
        }).returning({ id: schema.contracts.id });
        if (!contract) throw new Error('O contrato demonstrativo não foi registrado.');
        await tx.insert(schema.entitlements).values({ organizationId, product: vistaSaude, contractId: contract.id, status: 'active' });
      }

      await tx.insert(schema.roles).values([
        { organizationId, code: 'owner', name: 'Proprietário' },
        { organizationId, code: 'administrator', name: 'Administrador' },
        { organizationId, code: 'manager', name: 'Gerente' },
        { organizationId, code: 'professional', name: 'Profissional de saúde' },
        { organizationId, code: 'reception', name: 'Recepcionista' },
        { organizationId, code: 'finance', name: 'Financeiro' },
        { organizationId, code: 'assistant', name: 'Auxiliar' },
      ]).onConflictDoNothing();
      const organizationRoles = await tx.select().from(schema.roles).where(eq(schema.roles.organizationId, organizationId));
      const grants = organizationRoles.flatMap((role) => {
        const view = { organizationId, roleId: role.id, permission: organizationPermissions.view };
        if (role.code === 'owner') return [
          { ...view, permission: organizationPermissions.chatUse }, { ...view, permission: organizationPermissions.reportRead },
          { ...view, permission: organizationPermissions.teamManage },
          { ...view, permission: organizationPermissions.reportRebuild }, { ...view, permission: organizationPermissions.auditRead },
          view, { ...view, permission: organizationPermissions.rename }, { ...view, permission: organizationPermissions.invite },
          { ...view, permission: organizationPermissions.configureClinic }, { ...view, permission: organizationPermissions.viewProfessionals },
          { ...view, permission: organizationPermissions.scheduleRequest }, { ...view, permission: organizationPermissions.scheduleReview },
          { ...view, permission: organizationPermissions.patientRead }, { ...view, permission: organizationPermissions.patientWrite },
          { ...view, permission: organizationPermissions.patientImport },
          { ...view, permission: organizationPermissions.agendaManage },
          { ...view, permission: organizationPermissions.receptionView },
          { ...view, permission: organizationPermissions.receptionCheckIn },
          { ...view, permission: organizationPermissions.encounterOwn },
          { ...view, permission: organizationPermissions.financeRead }, { ...view, permission: organizationPermissions.financeReceive },
          { ...view, permission: organizationPermissions.financeAdjust },
        ];
        if (role.code === 'finance') return [view, { ...view, permission: organizationPermissions.chatUse },
          { ...view, permission: organizationPermissions.reportRead }, { ...view, permission: organizationPermissions.financeRead },
          { ...view, permission: organizationPermissions.financeReceive }, { ...view, permission: organizationPermissions.financeAdjust }];
        if (role.code === 'professional') return [view, { ...view, permission: organizationPermissions.chatUse }, { ...view, permission: organizationPermissions.scheduleRequest },
          { ...view, permission: organizationPermissions.encounterOwn }];
        return ['administrator', 'manager', 'reception'].includes(role.code)
          ? [view, { ...view, permission: organizationPermissions.chatUse },
            ...(['administrator', 'manager'].includes(role.code) ? [{ ...view, permission: organizationPermissions.reportRead }, { ...view, permission: organizationPermissions.auditRead }] : []),
            ...(role.code === 'administrator' ? [{ ...view, permission: organizationPermissions.reportRebuild }] : []),
            { ...view, permission: organizationPermissions.viewProfessionals },
            { ...view, permission: organizationPermissions.patientRead }, { ...view, permission: organizationPermissions.patientWrite },
            { ...view, permission: organizationPermissions.patientImport },
            { ...view, permission: organizationPermissions.agendaManage }, { ...view, permission: organizationPermissions.receptionView },
            { ...view, permission: organizationPermissions.receptionCheckIn }]
          : [view];
      });
      await tx.insert(schema.rolePermissions).values(grants).onConflictDoNothing();

      for (const [userId, roleCode] of fixture.assignments) {
        const role = organizationRoles.find((item) => item.code === roleCode);
        if (!userId || !role) throw new Error('Vínculo demonstrativo inválido.');
        await tx.insert(schema.memberships).values({ organizationId, userId }).onConflictDoNothing();
        const members = await tx.select().from(schema.memberships).where(eq(schema.memberships.organizationId, organizationId));
        const member = members.find((item) => item.userId === userId);
        if (!member) throw new Error('O vínculo demonstrativo não foi registrado.');
        await tx.insert(schema.membershipRoles).values({
          organizationId, membershipId: member.id, roleId: role.id,
        }).onConflictDoNothing();
      }
    }
    return { ids, professional, receptionist, operator };
  });
}
