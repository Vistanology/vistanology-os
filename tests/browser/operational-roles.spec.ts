import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { connect } from '../../packages/foundation/src/database.js';
import { demo, demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import { memberships, membershipRoles, organizations, roles, rolePermissions, specialties, professionalServices, services } from '../../packages/foundation/src/schema.js';
import { createClinicFixture } from '../clinic-fixture.js';

const profiles = [
  { name: 'Médica Marina', role: 'professional', specialty: 'Medicina' },
  { name: 'Dentista Daniel', role: 'professional', specialty: 'Odontologia' },
  { name: 'Fisioterapeuta Bianca', role: 'professional', specialty: 'Fisioterapia' },
  { name: 'Recepção Rosa', role: 'reception' },
  { name: 'Gerente Gabriel', role: 'manager' },
  { name: 'Financeiro Felipe', role: 'finance' },
] as const;

test('abre a operação em Edge com os privilégios de cada função', async ({ browser }, info) => {
  test.setTimeout(90_000);
  const config = appConfig(true);
  const admin = connect(databaseConfig('migration', true));
  const runtime = connect(config.DATABASE_URL);
  const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
  const { password } = await demoCredentials(localDirectory(), true);
  const tag = randomUUID();
  const identity = (name: string, index: number) => ({ name, email: 'operacao-' + index + '-' + tag + '@vista-demo.test' });
  let clinic: Awaited<ReturnType<typeof createClinicFixture>> | undefined;
  try {
    const owner = identity('Proprietária Olívia', 0);
    clinic = await createClinicFixture(admin.db, await fixtureIdentity(admin.db, auth, owner, password));
    const clinicId = clinic.id;
    const [template] = await admin.db.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, demo.cali.slug));
    if (!template) throw new Error('Organização de referência ausente.');
    for (const [index, profile] of profiles.entries()) {
      const person = identity(profile.name, index + 1);
      const id = await fixtureIdentity(admin.db, auth, person, password);
      await admin.db.transaction(async tx => {
        const [membership] = await tx.insert(memberships).values({ organizationId: clinicId, userId: id }).returning();
        const [templateRole] = await tx.select().from(roles).where(and(eq(roles.organizationId, template.id), eq(roles.code, profile.role)));
        if (!membership || !templateRole) throw new Error('Vínculo ou cargo de referência ausente.');
        await tx.insert(roles).values({ organizationId: clinicId, code: profile.role, name: templateRole.name }).onConflictDoNothing();
        const [role] = await tx.select().from(roles).where(and(eq(roles.organizationId, clinicId), eq(roles.code, profile.role)));
        if (!role) throw new Error('Cargo da clínica sintética ausente.');
        const grants = await tx.select({ permission: rolePermissions.permission }).from(rolePermissions).where(eq(rolePermissions.roleId, templateRole.id));
        await tx.insert(rolePermissions).values(grants.map(grant => ({ ...grant, organizationId: clinicId, roleId: role.id }))).onConflictDoNothing();
        await tx.insert(membershipRoles).values({ membershipId: membership.id, organizationId: clinicId, roleId: role.id });
        if ('specialty' in profile) {
          const key = profile.specialty.toLocaleLowerCase('pt-BR');
          const [specialty] = await tx.insert(specialties).values({ organizationId: clinicId, name: profile.specialty, key }).returning();
          if (!specialty) throw new Error('Especialidade sintética ausente.');
          const [service] = await tx.insert(services).values({ organizationId: clinicId, specialtyId: specialty.id,
            name: 'Consulta de ' + profile.specialty, key, durationMinutes: 30 }).returning();
          if (!service) throw new Error('Serviço sintético ausente.');
          await tx.insert(professionalServices).values({ organizationId: clinicId, professionalId: membership.id, serviceId: service.id });
        }
      });
    }
    for (const [index, profile] of [{ name: owner.name, role: 'owner' }, ...profiles].entries()) {
      // Each synthetic role is a separate client, but the local browser shares one peer IP.
      await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
      const page = await browser.newPage({
        ...info.project.use,
        colorScheme: info.project.name === 'desktop' ? 'light' : 'dark',
      });
      try {
        await page.goto(config.APP_ORIGIN);
        await page.getByLabel('E-mail', { exact: true }).fill(identity(profile.name, index).email);
        await page.getByLabel('Senha', { exact: true }).fill(password);
        await page.getByRole('button', { name: 'Entrar', exact: true }).click();
        const launcher = page.getByRole('region', { name: 'Aplicativos habilitados' });
        await expect(launcher.getByRole('button', { name: /Vista Saúde/ })).toBeVisible();
        await expect(launcher.getByRole('button', { name: /Administração Vistanology/ })).toHaveCount(0);
        if (profile.role === 'finance') {
          await expect(launcher.getByRole('button', { name: /Recepção|Pacientes/ })).toHaveCount(0);
          await launcher.getByRole('button', { name: /Financeiro/ }).click();
          await expect(page.getByRole('heading', { name: 'Financeiro administrativo', exact: true })).toBeVisible();
          await expect(page.getByText('Nenhuma obrigação encontrada. Revise os filtros.', { exact: true })).toBeVisible();
        } else {
          if (profile.role !== 'owner') await expect(launcher.getByRole('button', { name: /Financeiro/ })).toHaveCount(0);
          await launcher.getByRole('button', { name: /Vista Saúde/ }).click();
          if (profile.role === 'professional') {
            await expect(page.getByRole('region', { name: 'Minha estação', exact: true })).toBeVisible();
            await expect(page.getByText('Nenhum atendimento nesta seleção.', { exact: true })).toBeVisible();
            await expect(page.getByRole('button', { name: 'Registrar chegada', exact: true })).toHaveCount(0);
          } else {
            await expect(page.getByRole('region', { name: 'Hoje na clínica', exact: true })).toBeVisible();
            await expect(page.getByText('Nenhum atendimento em aberto hoje.', { exact: true })).toBeVisible();
          }
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (profile.role === 'finance' || profile.role === 'manager' || index === 1) {
          await page.screenshot({ path: join('reports', 'v1.2-aurora-final', info.project.name === 'desktop' ? 'desktop-light' : 'mobile-dark',
            'fin-f-' + profile.role + '.png'), fullPage: true });
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    if (clinic) await admin.db.update(memberships).set({ status: 'inactive' }).where(eq(memberships.organizationId, clinic.id));
    await Promise.all([admin.close(), runtime.close()]);
  }
});
