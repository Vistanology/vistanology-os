import { join } from 'node:path';
import { selectPublicDay } from '../public-browser-helpers.js';
import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { and, eq, sql } from 'drizzle-orm';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { appointments as appointmentRecords, membershipRoles, memberships, organizations, patients, rolePermissions, roles, services, user } from '../../packages/foundation/src/schema.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { demo, demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import { distributeWaitlist } from '../../packages/foundation/src/waitlist.js';
import { createClinicFixture, nextWeekday } from '../clinic-fixture.js';

const test = base.extend<{ clinic: Awaited<ReturnType<typeof createClinicFixture>> & { ownerEmail: string } }>({
  clinic: async ({ baseURL }, use) => {
    if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Use o servidor local de testes.');
    const admin = connect(databaseConfig('migration', true));
    const config = appConfig(true);
    const runtime = connect(config.DATABASE_URL);
    try {
      // Browsers share the loopback address in vista_test.
      await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
      const { password } = await demoCredentials(localDirectory(), true);
      const ownerEmail = 'jornada-' + crypto.randomUUID() + '@vista-demo.test';
      const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
      const ownerId = await fixtureIdentity(admin.db, auth, { name: demo.professional.name, email: ownerEmail }, password);
      const fixture = await createClinicFixture(admin.db, ownerId);
      try {
        await use({ ...fixture, ownerEmail });
      } finally {
        await admin.db.update(appointmentRecords).set({ status: 'cancelled' }).where(and(eq(appointmentRecords.organizationId, fixture.id),
          sql`not exists (select from reception_check_in c where c.organization_id = ${appointmentRecords.organizationId} and c.appointment_id = ${appointmentRecords.id})`));
        await admin.db.update(memberships).set({ status: 'inactive' }).where(eq(memberships.id, fixture.membershipId));
      }
    } finally {
      await Promise.all([admin.close(), runtime.close()]);
    }
  },
});

async function clinicFunction(page: Page, name: string) {
  await expect(page.locator('.clinic-panel')).toBeVisible();
  if (page.viewportSize()!.width <= 760) {
    await page.getByRole('button', { name: 'Mais', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Módulos da clínica' })).toBeVisible();
  }
  const navigation = page.viewportSize()!.width <= 760 ? page.getByRole('dialog', { name: 'Módulos da clínica' }) : page.getByRole('navigation', { name: 'Operação da clínica' });
  await navigation.getByRole('button', { name, exact: true }).click();
}

test('configura clínica, recebe reserva pública e antecipa pela lista de espera', async ({ page, clinic, browser }, testInfo) => {
  const renderErrors: string[] = [];
  const agendaDay = nextWeekday(1, testInfo.project.name === 'desktop' ? 2 : 3);
  page.on('pageerror', (error) => renderErrors.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error' && /same key/.test(entry.text())) renderErrors.push(entry.text());
  });
  const { password } = await demoCredentials(localDirectory(), true);
  const evidence = (name: string) => ['doctor', 'conclusao-prazo', 'conclusao-revisao'].includes(name)
    ? join('reports', 'v1.2-aurora', 'e2e', testInfo.project.name, name + '.png')
    : ['calendario', 'equipe', 'configuracoes'].includes(name)
    ? join('reports', 'phase-12', testInfo.project.name + '-' + name + '.png')
    : join('test-results', 'journey', testInfo.project.name + '-' + name + '.png');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.screenshot({ path: evidence('login') });
  await page.getByLabel('E-mail').fill(demo.professional.email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Olá, Alex.' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Aplicativos habilitados' })).toContainText('Vista Saúde');
  await page.getByRole('navigation', { name: 'Central pessoal' }).getByRole('button', { name: 'Estabelecimentos' }).click();
  await expect(page.getByRole('heading', { name: 'Meus estabelecimentos' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir Cali Saúde' }).click();
  const active = page.getByRole('region', { name: 'Estabelecimento em uso' });
  await expect(active.getByRole('heading', { name: 'Cali Saúde', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Trocar estabelecimento' }).click();
  await page.getByRole('button', { name: 'Abrir Miss Fortune Saúde' }).click();
  await expect(active.getByRole('heading', { name: 'Miss Fortune Saúde', exact: true })).toBeVisible();
  await expect(active.getByRole('heading', { name: 'Cali Saúde', exact: true })).toHaveCount(0);
  await page.screenshot({ path: evidence('estabelecimentos') });

  await page.locator('.account-menu > summary').click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByLabel('E-mail').fill(clinic.ownerEmail);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Abrir ' + clinic.name, exact: true }).click();
  await clinicFunction(page, 'Configurar clínica');
  await expect(page.getByRole('heading', { name: 'Identificação', exact: true })).toBeVisible();
  await expect(page.locator('.clinic-setup .clinic-sidebar')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Navegação rápida da clínica' })).toHaveCount(0);
  await page.getByLabel('E-mail do estabelecimento').fill('clinica-teste@vista-demo.test');
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Especialidades', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Abrir ' + clinic.name, exact: true }).click();
  await clinicFunction(page, 'Retomar configuração');
  await expect(page.getByRole('heading', { name: 'Especialidades', exact: true })).toBeVisible();
  await page.getByLabel('Buscar especialidade', { exact: true }).fill('fisio');
  await page.getByLabel('Fisioterapia').check();
  await page.getByLabel('Outra especialidade', { exact: true }).fill('Pilates demonstrativo');
  await page.getByRole('button', { name: 'Incluir especialidade', exact: true }).click();
  await expect(page.getByLabel('Pilates demonstrativo', { exact: true })).toBeChecked();
  await page.screenshot({ path: evidence('onboarding') });
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Atuação do proprietário', exact: true })).toBeVisible();
  const savedSpecialties = await page.request.get('/api/organizations/' + clinic.id + '/clinic');
  expect(await savedSpecialties.json()).toMatchObject({ specialties: expect.arrayContaining([expect.objectContaining({ name: 'Pilates demonstrativo' }), expect.objectContaining({ name: 'Fisioterapia' })]) });
  await page.getByRole('radio', { name: 'Sim', exact: true }).check();
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await page.getByLabel('Recepcionistas').fill('2');
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await page.getByLabel('Modalidades de atendimento').selectOption('both');
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await page.getByRole('button', { name: 'Concluir configuração', exact: true }).click();
  const next = page.getByRole('region', { name: 'Configuração inicial concluída' });
  await expect(next).toBeVisible();
  const finF = join('reports', 'v1.2-aurora-final', testInfo.project.name === 'desktop' ? 'desktop-light' : 'mobile-light');
  await page.screenshot({ path: join(finF, 'fin-f-primeiros-passos.png'), fullPage: true });
  await expect(page.getByRole('heading', { name: 'Profissionais', exact: true })).toBeVisible();
  await next.getByRole('button', { name: 'Cadastrar serviços', exact: true }).click();
  await page.getByLabel('Nome do serviço').fill('Avaliação inicial');
  await page.getByLabel('Valor particular em reais').fill('100.00');
  await page.getByRole('button', { name: 'Adicionar serviço', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Serviços', exact: true })).toContainText('Avaliação inicial');
  await page.screenshot({ path: evidence('catalogo'), fullPage: true });
  await clinicFunction(page, 'Mudanças de horário');
  await page.getByText('Solicitar mudança no meu horário', { exact: true }).click();
  await page.getByLabel('Novo início').fill('09:00');
  await page.getByLabel('Novo fim').fill('16:00');
  await page.getByLabel('Motivo', { exact: true }).fill('Ajuste sintético de expediente');
  await page.getByRole('button', { name: 'Registrar solicitação', exact: true }).click();
  await expect(page.getByText('Segunda-feira · Pendente', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect(page.getByText('Segunda-feira · Aprovada', { exact: true })).toBeVisible();
  await page.getByText('Propor alteração de disponibilidade', { exact: true }).click();
  const leave = new Date(agendaDay + 'T00:00:00Z');
  leave.setUTCDate(leave.getUTCDate() + 1);
  const leaveDay = leave.toISOString().slice(0, 10);
  await page.getByLabel('Primeiro dia da ausência', { exact: true }).fill(leaveDay);
  await page.getByLabel('Último dia da ausência', { exact: true }).fill(leaveDay);
  await page.getByLabel('Motivo da proposta', { exact: true }).fill('Ausência sintética no navegador');
  await page.getByRole('button', { name: 'Registrar proposta de disponibilidade', exact: true }).click();
  await page.getByRole('button', { name: 'Aprovar disponibilidade', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Propostas de disponibilidade' })).toContainText('Ausência ou férias · Aprovada');
  await page.screenshot({ path: evidence('aprovacao'), fullPage: true });
  await page.getByRole('button', { name: 'Pacientes', exact: true }).click();
  await page.getByRole('button', { name: 'Cadastrar paciente', exact: true }).click();
  await page.getByLabel('Nome do paciente').fill('Paciente Sintético de Navegador');
  await page.getByLabel('Identificador administrativo').fill('SINTETICO-NAVEGADOR');
  await page.getByRole('button', { name: 'Salvar cadastro', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Resultados de pacientes' })).toContainText('Paciente Sintético de Navegador');
  await page.screenshot({ path: evidence('pacientes'), fullPage: true });
  await page.getByText('Importar pacientes', { exact: true }).click();
  await page.getByRole('form', { name: 'Arquivo de pacientes' }).locator('input[type=file]').setInputFiles({
    name: 'pacientes-sinteticos.csv', mimeType: 'text/csv',
    buffer: Buffer.from('nome,email\nPessoa Sintética Importada,importada@vista-demo.test\n'),
  });
  await page.getByRole('button', { name: 'Preparar importação', exact: true }).click();
  await page.getByRole('combobox', { name: 'Coluna de Nome', exact: true }).selectOption({ label: 'nome' });
  await page.getByRole('combobox', { name: 'Coluna de E-mail', exact: true }).selectOption({ label: 'email' });
  await page.getByRole('button', { name: 'Revisar registros', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Prévia da importação' })).toContainText('Pessoa Sintética Importada');
  await page.getByRole('button', { name: 'Confirmar importação', exact: true }).click();
  await expect(page.getByText('1 importados · 0 inválidos · 0 duplicados · 0 avisos ignorados.')).toBeVisible();

  await page.getByRole('button', { name: 'Agenda', exact: true }).click();
  await page.getByLabel('Data da agenda').fill(agendaDay);
  await page.getByText('Vincular serviço a profissional', { exact: true }).click();
  await page.getByRole('button', { name: 'Vincular serviço', exact: true }).click();
  await page.getByRole('button', { name: 'Novo agendamento', exact: true }).click();
  const booking = page.getByRole('form', { name: 'Novo agendamento' });
  await booking.getByRole('combobox', { name: 'Paciente', exact: true }).selectOption({ label: 'Paciente Sintético de Navegador' });
  await booking.getByRole('combobox', { name: 'Serviço', exact: true }).selectOption({ label: 'Avaliação inicial' });
  await booking.getByRole('combobox', { name: 'Profissional', exact: true }).selectOption({ label: demo.professional.name });
  await booking.getByRole('button', { name: 'Confirmar agendamento', exact: true }).click();
  const appointments = page.getByRole('list', { name: 'Agendamentos', exact: true });
  await expect(appointments).toContainText('09:00 · Paciente Sintético de Navegador');
  await page.screenshot({ path: evidence('agenda'), fullPage: true });
  await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('month');
  await expect(page.getByLabel('Calendário mensal')).toContainText('1 atendimento');
  await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('week');
  const movable = page.getByRole('button', { name: /^09:00(?: · |–09:30 )Paciente Sintético de Navegador\b/ });
  await expect(movable).toBeVisible();
  await page.screenshot({ path: evidence('calendario'), fullPage: true });
  if (testInfo.project.name === 'desktop') await movable.dragTo(page.locator('[data-date="' + agendaDay + '"] > button').first());
  else {
    await movable.click();
    await page.getByRole('dialog', { name: 'Detalhes do agendamento' }).getByRole('button', { name: 'Reagendar', exact: true }).click();
  }
  await page.getByLabel('Horário disponível').selectOption({ label: '09:30' });
  await page.getByRole('button', { name: 'Confirmar reagendamento', exact: true }).click();
  await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('day');
  await expect(appointments).toContainText('09:30 · Paciente Sintético de Navegador');
  await page.getByRole('button', { name: 'Cancelar agendamento', exact: true }).click();
  await page.getByLabel('Motivo do cancelamento', { exact: true }).fill('Cancelamento sintético no navegador');
  await page.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await expect(appointments).toContainText('Cancelado');

  await clinicFunction(page, 'Agendamento online');
  await page.getByLabel('Aceitar reservas pelo link público').check();
  await page.getByLabel('Avaliação inicial · ' + demo.professional.name).check();
  await page.getByRole('button', { name: 'Salvar publicação', exact: true }).click();
  const publicLink = page.getByRole('link', { name: 'Abrir link público', exact: true });
  await expect(publicLink).toBeVisible();
  const visitor = await browser.newPage({ viewport: page.viewportSize() ?? { width: 390, height: 844 } });
  try {
    const address = await publicLink.getAttribute('href');
    if (!address) throw new Error('Link público ausente.');
    await visitor.goto(new URL(address, page.url()).href);
    await expect(visitor.getByRole('heading', { name: clinic.name })).toBeVisible();
    await visitor.getByRole('button', { name: /^Particular Consulte/ }).click();
    await visitor.getByRole('button', { name: 'Continuar', exact: true }).click();
    await visitor.getByRole('button', { name: 'Particular · Avaliação inicial', exact: true }).click();
    await visitor.getByRole('button', { name: 'Continuar', exact: true }).click();
    await visitor.getByRole('button', { name: 'Profissional · ' + demo.professional.name, exact: true }).click();
    await visitor.getByRole('button', { name: 'Continuar', exact: true }).click();
    await selectPublicDay(visitor, agendaDay);
    await visitor.getByRole('group', { name: 'Horários disponíveis', exact: true }).getByRole('button', { name: '10:00', exact: true }).click();
    await visitor.getByRole('button', { name: 'Continuar', exact: true }).click();
    await visitor.getByLabel('Nome', { exact: true }).fill('Visitante Sintético de Navegador');
    await visitor.getByLabel('Telefone', { exact: true }).fill('(00) 90000-0000');
    await visitor.getByRole('button', { name: 'Revisar reserva', exact: true }).click();
    await visitor.screenshot({ path: evidence('reserva-publica'), fullPage: true });
    await visitor.getByRole('button', { name: 'Reservar horário', exact: true }).click();
    await expect(visitor.getByRole('heading', { name: 'Aguardando aprovação', exact: true })).toBeVisible();
    const manage = visitor.getByRole('link', { name: 'Gerenciar minha reserva', exact: true });
    await manage.click();
    await expect(visitor.getByText('Aguardando aprovação', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Agenda', exact: true }).click();
    await page.getByLabel('Data da agenda').fill(agendaDay);
    await page.getByRole('button', { name: 'Aprovar reserva', exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar aprovação', exact: true }).click();
    await expect(page.getByText('Reserva aprovada.', { exact: true })).toBeVisible();
    await visitor.reload();
    await expect(visitor.getByRole('heading', { name: 'Confirmado', exact: true })).toBeVisible();
    await visitor.screenshot({ path: evidence('reserva-confirmada'), fullPage: true });
    await clinicFunction(page, 'Lista de espera');
    await page.getByText('Configurar lista de espera', { exact: true }).click();
    await page.getByLabel('Habilitar antecipação', { exact: true }).check();
    await page.getByRole('button', { name: 'Salvar lista de espera', exact: true }).click();
    await expect(page.getByText('Configuração salva.', { exact: true })).toBeVisible();
    const reservationLink = visitor.url();
    await visitor.reload();
    await visitor.getByText('Antecipar atendimento', { exact: true }).click();
    await visitor.getByLabel('Data desejada', { exact: true }).fill(agendaDay);
    await visitor.getByLabel('Horário desejado', { exact: true }).fill('09:00');
    await visitor.getByRole('button', { name: 'Salvar horário desejado', exact: true }).click();
    await expect(visitor.getByText(/Sua reserva atual foi mantida/)).toBeVisible();
    const worker = connect(databaseConfig('worker', true));
    try {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await distributeWaitlist(worker.db) === -1) break;
      }
    } finally {
      await worker.close();
    }
    await visitor.reload();
    await visitor.getByText('Antecipar atendimento', { exact: true }).click();
    await visitor.getByRole('link', { name: /^Ver oferta de / }).click();
    await expect(visitor.getByRole('heading', { name: 'Oferta de antecipação', exact: true })).toBeVisible();
    await visitor.screenshot({ path: evidence('oferta'), fullPage: true });
    await visitor.getByRole('button', { name: 'Confirmar antecipação', exact: true }).click();
    await expect(visitor.getByText('Antecipação confirmada.', { exact: true })).toBeVisible();
    await visitor.goto(reservationLink);
    await expect(visitor.getByText(/Avaliação inicial/)).toBeVisible();
    await visitor.getByRole('button', { name: 'Cancelar reserva', exact: true }).click();
    await visitor.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
    await expect(visitor.getByRole('heading', { name: 'Cancelado', exact: true })).toBeVisible();
  } finally {
    await visitor.close();
  }

  const checker = connect(databaseConfig('migration', true));
  try {
    const [membership] = await checker.db.select().from(memberships).where(eq(memberships.id, clinic.membershipId));
    const [patient] = await checker.db.select().from(patients).where(and(eq(patients.organizationId, clinic.id), eq(patients.externalCode, 'SINTETICO-NAVEGADOR')));
    const [service] = await checker.db.select().from(services).where(eq(services.organizationId, clinic.id));
    if (!membership || !patient || !service) throw new Error('A recepção precisa dos cadastros da clínica.');
    const slot = await checker.pool.query<{ start: Date; end: Date }>(`
      SELECT s.start, s.start + interval '30 minutes' AS end
      FROM generate_series(
        date_trunc('day', statement_timestamp(), 'America/Sao_Paulo'),
        date_trunc('day', statement_timestamp(), 'America/Sao_Paulo') + interval '23 hours 30 minutes', interval '30 minutes'
      ) AS s(start)
      WHERE NOT EXISTS (
        SELECT FROM appointment a WHERE a.professional_user_id = $1 AND a.status IN ('pending', 'confirmed')
          AND tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(s.start, s.start + interval '30 minutes', '[)')
      ) ORDER BY s.start LIMIT 1
    `, [membership.userId]);
    const times = slot.rows[0];
    if (!times) throw new Error('Nenhum horário de teste está disponível hoje.');
    await checker.db.insert(appointmentRecords).values({
      organizationId: clinic.id, patientId: patient.id, serviceId: service.id, professionalId: clinic.membershipId,
      professionalUserId: membership.userId, serviceLabel: service.name, startsAt: times.start, endsAt: times.end,
      creationKey: crypto.randomUUID(),
    });
  } finally {
    await checker.close();
  }
  await page.getByRole('button', { name: 'Recepção', exact: true }).click();
  const arrival = page.getByRole('button', { name: 'Registrar chegada', exact: true });
  await expect(arrival).toBeVisible();
  const dateFilter = page.getByLabel('Data da recepção', { exact: true });
  await page.getByText(/^Data e filtros/).click();
  const today = await dateFilter.inputValue();
  const pastRequest = '**/api/organizations/' + clinic.id + '/reception?day=2000-01-01';
  const held = Promise.withResolvers<void>();
  await page.route(pastRequest, async route => {
    await held.promise;
    await route.continue();
  });
  try {
    await dateFilter.fill('2000-01-01');
    await expect(page.getByText('Carregando fila…', { exact: true })).toBeVisible();
    await expect(arrival).toHaveCount(0);
  } finally {
    held.resolve();
  }
  await expect(page.getByText('Nenhum atendimento nesta seleção.', { exact: true })).toBeVisible();
  await page.unroute(pastRequest);
  await dateFilter.fill(today);
  await page.getByRole('button', { name: 'Registrar chegada', exact: true }).click();
  await page.getByRole('button', { name: 'Iniciar atendimento', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Fila da recepção' })).toContainText('Em atendimento');
  await clinicFunction(page, 'Minha estação');
  await expect(page.getByRole('region', { name: 'Atendimento em andamento', exact: true })).toContainText('Paciente Sintético de Navegador');
  await page.screenshot({ path: evidence('recepcao'), fullPage: true });
  await page.screenshot({ path: evidence('doctor'), fullPage: true });
  await page.getByRole('region', { name: 'Minha estação', exact: true }).getByRole('button', { name: 'Avisos', exact: true }).click();
  await page.getByRole('button', { name: 'Finalizar atendimento', exact: true }).click();
  await page.getByRole('combobox', { name: 'Indicação de retorno', exact: true }).selectOption('months');
  await page.getByLabel('Quantidade', { exact: true }).fill('3');
  await expect(page.getByText('Data recomendada:', { exact: false })).toBeVisible();
  await page.screenshot({ path: evidence('conclusao-prazo'), fullPage: true });
  await page.getByRole('button', { name: 'Continuar para condições', exact: true }).click();
  await page.getByRole('button', { name: 'Revisar conclusão', exact: true }).click();
  await expect(page.getByText('A recepção receberá a recomendação.', { exact: false })).toBeVisible();
  await page.screenshot({ path: evidence('conclusao-revisao'), fullPage: true });
  await page.getByRole('button', { name: 'Concluir atendimento', exact: true }).click();
  await clinicFunction(page, 'Recepção');
  await page.getByRole('region', { name: 'Recepção', exact: true }).getByRole('button', { name: 'Retornos', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Retornos solicitados', exact: true })).toContainText('Pendente');
  await page.screenshot({ path: evidence('retorno'), fullPage: true });
  await clinicFunction(page, 'Financeiro');
  await page.getByRole('button', { name: 'Detalhes financeiros', exact: true }).click();
  await expect(page.getByText('Nenhum recebimento registrado.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();
  await page.getByLabel('Valor em reais', { exact: true }).fill('40.00');
  await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Detalhes da obrigação' })).toContainText('Recebido parcialmente');
  await page.getByRole('button', { name: 'Registrar recebimento', exact: true }).click();
  await page.getByLabel('Valor em reais', { exact: true }).fill('60.00');
  await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Lançamentos', exact: true }).getByRole('listitem')).toHaveCount(2);

  await page.screenshot({ path: evidence('financeiro'), fullPage: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Detalhes da obrigação' })).not.toBeVisible();
  await page.getByText('Filtros financeiros', { exact: true }).click();
  await page.getByLabel('Situação do pagamento').selectOption('Pendente');
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await expect(page.getByText('Carregando seleção financeira…', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Obrigações financeiras' })).toHaveCount(0);
  await page.getByText('Filtros financeiros', { exact: true }).click();
  await page.getByLabel('Situação do pagamento').selectOption('Recebido');
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await expect(page.getByText('Carregando seleção financeira…', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('table', { name: 'Obrigações financeiras' })).toContainText('Paciente Sintético de Navegador');

  const setup = connect(databaseConfig('migration', true));
  let period: string;
  try {
    const [person] = await setup.db.select({ id: user.id }).from(user).where(eq(user.email, demo.receptionist.email));
    if (!person) throw new Error('Conta de recepção ausente.');
    const [member] = await setup.db.insert(memberships).values({ organizationId: clinic.id, userId: person.id }).returning();
    const [role] = await setup.db.insert(roles).values({ organizationId: clinic.id, code: 'reception', name: 'Recepção' }).returning();
    if (!member || !role) throw new Error('Participante não encontrado.');
    await setup.db.insert(membershipRoles).values({ organizationId: clinic.id, membershipId: member.id, roleId: role.id });
    await setup.db.insert(rolePermissions).values({ organizationId: clinic.id, roleId: role.id, permission: 'chat.use' });
    const { rows: [previous] } = await setup.pool.query<{ start: Date; month: string }>(`SELECT
      (date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '1 month') AT TIME ZONE 'America/Sao_Paulo' as start,
      to_char(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '1 month', 'YYYY-MM') as month`);
    if (!previous) throw new Error('Competência de teste indisponível.');
    period = previous.month;
    await setup.db.update(organizations).set({ createdAt: previous.start }).where(eq(organizations.id, clinic.id));
  } finally {
    await setup.close();
  }
  await clinicFunction(page, 'Chat interno');
  await page.getByText('Nova conversa', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Participantes', exact: true }).selectOption({ label: demo.receptionist.name });
  await page.getByRole('button', { name: 'Abrir conversa', exact: true }).click();
  await page.getByLabel('Mensagem', { exact: true }).fill('Escala de apoio confirmada.');
  await page.getByRole('button', { name: 'Enviar mensagem', exact: true }).click();
  await expect(page.getByText('Escala de apoio confirmada.', { exact: true })).toBeVisible();
  await page.screenshot({ path: evidence('chat'), fullPage: true });
  await clinicFunction(page, 'Relatórios mensais');
  await page.getByLabel('Mês encerrado', { exact: true }).fill(period);
  await page.getByLabel('Justificativa', { exact: true }).fill('Verificação de demonstração');
  await page.getByRole('button', { name: 'Gerar versão', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Baixar PDF' })).toBeVisible();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Baixar PDF' }).click();
  expect((await downloaded).suggestedFilename()).toContain(period);
  await page.screenshot({ path: evidence('relatorios'), fullPage: true });
  await clinicFunction(page, 'Auditoria');
  const exported = page.getByRole('list', { name: 'Eventos de auditoria' }).getByRole('listitem')
    .filter({ hasText: 'Relatório exportado' }).first();
  await expect(exported.getByText('Relatório exportado', { exact: true })).toBeVisible();
  await exported.getByText('Detalhes técnicos', { exact: true }).click();
  await expect(exported.getByText('report.exported', { exact: true })).toBeVisible();
  await page.screenshot({ path: evidence('auditoria'), fullPage: true });
  await clinicFunction(page, 'Equipe e cargos');
  await page.getByText('Cargos e permissões', { exact: true }).click();
  await page.getByLabel('Nome do cargo', { exact: true }).fill('Apoio demonstrativo');
  await page.getByRole('button', { name: 'Salvar cargo', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Cargos disponíveis' })).toContainText('Apoio demonstrativo');
  await page.screenshot({ path: evidence('equipe'), fullPage: true });
  await clinicFunction(page, 'Configurações do estabelecimento');
  await page.getByLabel('Logotipo', { exact: true }).setInputFiles(join('apps', 'web', 'public', 'vista-192.png'));
  await expect(page.getByRole('img', { name: 'Prévia do logotipo' })).toBeVisible();
  await page.getByRole('button', { name: 'Salvar configurações', exact: true }).click();
  await expect(page.getByText('Configurações salvas.', { exact: true })).toBeVisible();
  await page.screenshot({ path: evidence('configuracoes'), fullPage: true });
  await page.getByRole('button', { name: 'Voltar à central Vistanology OS' }).click();
  await page.getByRole('button', { name: 'Compromissos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Próximos compromissos', exact: true })).toBeVisible();
  await page.screenshot({ path: evidence('compromissos'), fullPage: true });

  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Minha conta' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sessões ativas' })).toBeVisible();
  await page.getByLabel('Fuso horário pessoal').selectOption('America/Manaus');
  await page.getByRole('button', { name: 'Salvar preferência' }).click();
  await expect(page.getByRole('status')).toHaveText('Preferências atualizadas.');
  await page.getByRole('button', { name: 'Convites', exact: true }).click();
  await expect(page.getByText('Você não tem convites pendentes.')).toBeVisible();
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await expect(page.getByLabel('Fuso horário pessoal')).toHaveValue('America/Manaus');
  await page.screenshot({ path: evidence('conta') });
  await page.getByLabel('Fuso horário pessoal').selectOption('America/Sao_Paulo');
  await page.getByRole('button', { name: 'Salvar preferência' }).click();
  await expect(page.getByRole('status')).toHaveText('Preferências atualizadas.');

  await page.locator('.account-menu > summary').click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  expect(renderErrors).toEqual([]);
});
