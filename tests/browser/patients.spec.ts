import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import { memberships, patients } from '../../packages/foundation/src/schema.js';
import { createClinicFixture } from '../clinic-fixture.js';

test('pagina 61 pacientes, ordena no servidor e abre somente o detalhe autorizado', async ({ page, baseURL }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Use somente servidor local de teste.');
  const admin = connect(databaseConfig('migration', true));
  const config = appConfig(true);
  const runtime = connect(config.DATABASE_URL);
  let membershipId = '';
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
    const { password } = await demoCredentials(localDirectory(), true);
    const email = 'pacientes-' + randomUUID() + '@vista-demo.test';
    const owner = await fixtureIdentity(admin.db, createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} }),
      { name: 'Cadastros Aurora Demo', email }, password);
    const clinic = await createClinicFixture(admin.db, owner);
    membershipId = clinic.membershipId;
    await admin.db.insert(patients).values(Array.from({ length: 61 }, (_, index) => ({
      organizationId: clinic.id, name: 'Pessoa Aurora ' + String(index).padStart(3, '0'),
      email: String(index).padStart(3, '0') + '@cadastro-demo.test', externalCode: 'SINTETICO-' + index,
      creationKey: randomUUID(),
    })));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await page.getByLabel('E-mail', { exact: true }).fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir ' + clinic.name, exact: true }).click();
    await page.getByRole('button', { name: 'Pacientes', exact: true }).click();
    const table = page.getByRole('table', { name: 'Resultados de pacientes' });
    await expect(table.locator('tbody tr')).toHaveCount(50);
    await page.getByRole('button', { name: 'Próxima', exact: true }).click();
    await expect(table.locator('tbody tr')).toHaveCount(11);
    await expect(table.locator('tbody tr').first()).toContainText('Pessoa Aurora 050');
    await page.getByRole('combobox', { name: 'Ordenar pacientes', exact: true }).selectOption('name-desc');
    await expect(table.locator('tbody tr')).toHaveCount(50);
    await expect(table.locator('tbody tr').first()).toContainText('Pessoa Aurora 060');
    await expect(page.getByText('Página 1 · 50 exibidos', { exact: false })).toBeVisible();
    await page.getByLabel('Buscar paciente', { exact: true }).fill('060@cadastro-demo.test');
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    if (info.project.name === 'mobile') {
      await page.setViewportSize({ width: 320, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await page.screenshot({ path: join('reports', 'v1.2-aurora', 'e2e', info.project.name, 'patients.png') });
    await page.getByRole('button', { name: 'Detalhes de Pessoa Aurora 060', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Pessoa Aurora 060' })).toBeVisible();
    await expect(page.locator('.patient-detail')).toContainText('060@cadastro-demo.test');
    await page.getByRole('button', { name: 'Agendamentos', exact: true }).click();
    await expect(page.getByText('Nenhum agendamento registrado.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Voltar para pacientes', exact: true }).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
  } finally {
    if (membershipId) await admin.db.update(memberships).set({ status: 'inactive' }).where(eq(memberships.id, membershipId));
    await Promise.all([admin.close(), runtime.close()]);
  }
});
