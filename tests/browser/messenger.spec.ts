import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { demo, demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import { conversations, conversationMessages, conversationParticipants, memberships, user } from '../../packages/foundation/src/schema.js';
import { createClinicFixture } from '../clinic-fixture.js';

test('mantém histórico e compositor na conversa certa ao interromper uma paginação real', async ({ page, baseURL }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Use apenas o servidor local de testes.');
  const admin = connect(databaseConfig('migration', true));
  const config = appConfig(true);
  const runtime = connect(config.DATABASE_URL);
  const { password } = await demoCredentials(localDirectory(), true);
  const email = 'messenger-' + randomUUID() + '@vista-demo.test';
  let membershipId = '';
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
    const owner = await fixtureIdentity(admin.db, createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} }),
      { name: 'Equipe Aurora Demo', email }, password);
    const clinic = await createClinicFixture(admin.db, owner);
    membershipId = clinic.membershipId;
    const [participant] = await admin.db.select({ id: user.id }).from(user).where(eq(user.email, demo.receptionist.email));
    if (!participant) throw new Error('Fixture sem recepcionista.');
    await admin.db.insert(memberships).values({ organizationId: clinic.id, userId: participant.id });
    const threads = await admin.db.insert(conversations).values(['Equipe A — teste', 'Equipe B — teste'].map(title => ({ organizationId: clinic.id, title }))).returning();
    const first = threads[0], second = threads[1];
    if (!first || !second) throw new Error('Fixture sem conversas.');
    await admin.db.insert(conversationParticipants).values(threads.flatMap(thread => [owner, participant.id].map(userId => ({ organizationId: clinic.id, conversationId: thread.id, userId }))));
    await admin.db.insert(conversationMessages).values(Array.from({ length: 60 }, (_, index) => ({
      organizationId: clinic.id, conversationId: first.id, senderId: owner,
      message: 'Mensagem A ' + String(index + 1).padStart(2, '0'), creationKey: randomUUID(),
    })));
    await admin.db.insert(conversationMessages).values({ organizationId: clinic.id, conversationId: second.id, senderId: owner, message: 'Mensagem B reservada', creationKey: randomUUID() });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await page.getByLabel('E-mail', { exact: true }).fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir ' + clinic.name, exact: true }).click();
    if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Mais', exact: true }).click();
    await page.getByRole('button', { name: 'Chat interno', exact: true }).click();
    const list = page.getByRole('list', { name: 'Conversas', exact: true });
    await list.getByRole('listitem').filter({ hasText: first.title! }).getByRole('button', { name: 'Ver mensagens' }).click();
    const history = page.getByRole('region', { name: 'Mensagens da conversa' });
    await expect(history.getByText('Mensagem A 60', { exact: true })).toBeVisible();

    // Delay an actual authorized PostgreSQL response. No fabricated content or authorization.
    let release: (() => void) | undefined;
    let requested: (() => void) | undefined;
    let finished: (() => void) | undefined;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const reached = new Promise<void>(resolve => { requested = resolve; });
    const done = new Promise<void>(resolve => { finished = resolve; });
    const pattern = '**/chat/' + first.id + '?before=*';
    await page.route(pattern, async route => {
      try {
        const response = await route.fetch();
        requested?.();
        await gate;
        if (!route.request().failure()) await route.fulfill({ response });
      } finally { finished?.(); }
    });
    await page.getByRole('button', { name: 'Mensagens anteriores', exact: true }).click();
    await reached;
    if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Voltar às conversas' }).click();
    await list.getByRole('listitem').filter({ hasText: second.title! }).getByRole('button', { name: 'Ver mensagens' }).click();
    await expect(history.getByText('Mensagem B reservada', { exact: true })).toBeVisible();
    release?.(); await done; await page.unroute(pattern);
    await expect(history).not.toContainText('Mensagem A');
    let releasePost: (() => void) | undefined;
    let reachedPost: (() => void) | undefined;
    let endedPost: (() => void) | undefined;
    const postGate = new Promise<void>(resolve => { releasePost = resolve; });
    const postReached = new Promise<void>(resolve => { reachedPost = resolve; });
    const postDone = new Promise<void>(resolve => { endedPost = resolve; });
    const sendPattern = '**/chat/' + second.id;
    await page.route(sendPattern, async route => {
      if (route.request().method() !== 'POST') { await route.continue(); return; }
      try {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        reachedPost?.(); await postGate;
        if (!route.request().failure()) await route.fulfill({ response });
      } finally { endedPost?.(); }
    });
    await history.getByLabel('Mensagem', { exact: true }).fill('Novo apoio em B');
    await history.getByRole('button', { name: 'Enviar mensagem', exact: true }).click();
    await postReached;
    await history.getByRole('searchbox', { name: 'Buscar nesta conversa', exact: true }).fill('reservada');
    releasePost?.(); await postDone; await page.unroute(sendPattern);
    await expect(history.getByRole('searchbox', { name: 'Buscar nesta conversa', exact: true })).toHaveValue('reservada');
    await expect(history.getByText('Mensagem B reservada', { exact: true })).toBeVisible();
    await expect(history.getByText('Novo apoio em B', { exact: true })).toHaveCount(0);
    await history.getByRole('searchbox', { name: 'Buscar nesta conversa', exact: true }).fill('');
    await expect(history.getByText('Novo apoio em B', { exact: true })).toBeVisible();
    await page.screenshot({ path: join('reports', 'v1.2-aurora', 'e2e', info.project.name, 'messenger.png'), fullPage: true });
    const position = await history.locator('.messenger-composer').evaluate(node => {
      const composer = node.getBoundingClientRect();
      const panel = node.closest('.chat-workspace')!.getBoundingClientRect();
      return composer.top >= panel.top && composer.bottom <= panel.bottom + 1;
    });
    expect(position).toBe(true);
  } finally {
    if (membershipId) await admin.db.update(memberships).set({ status: 'inactive' }).where(eq(memberships.id, membershipId));
    await Promise.all([admin.close(), runtime.close()]);
  }
});
