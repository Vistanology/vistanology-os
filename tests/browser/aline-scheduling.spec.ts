import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  appConfig, connect, createAuth, databaseConfig, localDirectory, saveSchedulingPolicy,
} from '../../packages/foundation/src/index.js';
import { demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import { createPublicFixture } from '../public-fixture.js';

test('apresenta retenção Pix na agenda sem oferecer aprovação manual', async ({ page, baseURL }) => {
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Servidor local obrigatório.');
  const config = appConfig(true);
  const admin = connect(databaseConfig('migration', true));
  const runtime = connect(config.DATABASE_URL);
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE 'public-booking:%' OR key LIKE '127.0.0.1|%'");
    const { password } = await demoCredentials(localDirectory(), true);
    const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
    const email = randomUUID() + '@vista-demo.test';
    const owner = await fixtureIdentity(admin.db, auth, { name: 'Gestão sintética Phase 01', email }, password);
    const other = await fixtureIdentity(admin.db, auth, { name: 'Equipe sintética Phase 01', email: randomUUID() + '@vista-demo.test' }, password);
    const f = await createPublicFixture(admin.db, owner, other);
    await saveSchedulingPolicy(runtime.db, owner, f.clinic.id, f.service.id, {
      automatic: true, requiresEvaluation: false, allowUnknownTotal: false, holdMinutes: 15,
      depositMode: 'fixed', depositValue: 5000,
    }, randomUUID());
    const sessionResponse = await page.request.post('/api/public/v1/sessions', { headers: { origin: baseURL } });
    expect(sessionResponse.status()).toBe(201);
    const { session } = await sessionResponse.json() as { session: string };
    const name = 'Contato grade Phase 01';
    const hold = await page.request.post('/api/public/v1/clinics/' + f.clinic.slug + '/holds', {
      headers: { origin: baseURL, 'x-booking-session': session, 'idempotency-key': randomUUID() },
      data: {
        day: f.day, startsAt: f.day + 'T12:00:00.000Z', professionalId: f.primary, serviceId: f.service.id,
        name, phone: '(00) 90000-0001', email: '',
      },
    });
    expect(hold.status()).toBe(201);

    await page.goto('/');
    await page.getByLabel('E-mail', { exact: true }).fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir ' + f.clinic.name, exact: true }).click();
    await page.getByRole('button', { name: 'Abrir agenda', exact: true }).click();
    await page.getByLabel('Data da agenda').fill(f.day);
    const appointment = page.getByRole('button', { name: new RegExp(name) }).filter({ visible: true });
    await expect(appointment).toBeVisible();
    await appointment.click();
    const detail = page.getByRole('dialog', { name: 'Detalhes do agendamento' });
    await expect(detail).toContainText('Aguardando Pix');
    await expect(detail.getByRole('button', { name: 'Aprovar reserva' })).toHaveCount(0);
    await expect(detail.getByRole('button', { name: 'Reagendar' })).toHaveCount(0);
  } finally {
    await Promise.all([admin.close(), runtime.close()]);
  }
});
