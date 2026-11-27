import { join } from 'node:path';
import { test as base, expect } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { appointments, memberships, user } from '../../packages/foundation/src/schema.js';
import { demo, demoCredentials } from '../../packages/foundation/src/seed.js';
import { distributeWaitlist } from '../../packages/foundation/src/waitlist.js';
import { createClinicFixture, nextWeekday } from '../clinic-fixture.js';

const test = base.extend<{ clinic: Awaited<ReturnType<typeof createClinicFixture>> }>({
  clinic: async ({ baseURL }, use) => {
    if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Use o servidor local de testes.');
    const admin = connect(databaseConfig('migration', true));
    try {
      const [owner] = await admin.db.select({ id: user.id }).from(user).where(eq(user.email, demo.professional.email));
      if (!owner) throw new Error('Conta demonstrativa ausente.');
      const fixture = await createClinicFixture(admin.db, owner.id);
      try {
        await use(fixture);
      } finally {
        await admin.db.update(appointments).set({ status: 'cancelled' }).where(eq(appointments.organizationId, fixture.id));
        await admin.db.update(memberships).set({ status: 'inactive' }).where(eq(memberships.id, fixture.membershipId));
      }
    } finally {
      await admin.close();
    }
  },
});

test('configura clínica, recebe reserva pública e antecipa pela lista de espera', async ({ page, clinic, browser }, testInfo) => {
  const renderErrors: string[] = [];
  const agendaDay = nextWeekday(1, testInfo.project.name === 'desktop' ? 2 : 3);
  page.on('pageerror', (error) => renderErrors.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error' && /same key/.test(entry.text())) renderErrors.push(entry.text());
  });
  const { password } = await demoCredentials(localDirectory(), true);
  const evidence = (name: string) => join('reports', 'phase-06', testInfo.project.name + '-' + name + '.png');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.screenshot({ path: evidence('login') });
  await page.getByLabel('E-mail').fill(demo.professional.email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Meus estabelecimentos' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir Cali Saúde' }).click();
  const active = page.getByRole('region', { name: 'Estabelecimento em uso' });
  await expect(active.getByRole('heading', { name: 'Cali Saúde', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Trocar estabelecimento' }).click();
  await page.getByRole('button', { name: 'Abrir Miss Fortune Saúde' }).click();
  await expect(active.getByRole('heading', { name: 'Miss Fortune Saúde', exact: true })).toBeVisible();
  await expect(active.getByRole('heading', { name: 'Cali Saúde', exact: true })).toHaveCount(0);
  await page.screenshot({ path: evidence('estabelecimentos') });

  await page.getByRole('button', { name: 'Trocar estabelecimento' }).click();
  await page.getByRole('button', { name: 'Abrir ' + clinic.name, exact: true }).click();
  await page.getByRole('button', { name: 'Configurar clínica', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Identificação', exact: true })).toBeVisible();
  await page.getByLabel('E-mail do estabelecimento').fill('clinica-teste@vista-demo.test');
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Especialidades', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Abrir ' + clinic.name, exact: true }).click();
  await page.getByRole('button', { name: 'Retomar configuração', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Especialidades', exact: true })).toBeVisible();
  await page.getByLabel('Fisioterapia').check();
  await page.screenshot({ path: evidence('onboarding') });
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Atuação do proprietário', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Sim', exact: true }).check();
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await page.getByLabel('Recepcionistas').fill('2');
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await page.getByLabel('Modalidades de atendimento').selectOption('both');
  await page.getByRole('button', { name: 'Salvar e continuar', exact: true }).click();
  await page.getByRole('button', { name: 'Concluir configuração', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Profissionais', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Catálogo de atendimento', exact: true }).click();
  await page.getByLabel('Nome do serviço').fill('Avaliação inicial');
  await page.getByRole('button', { name: 'Adicionar serviço', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Serviços', exact: true })).toContainText('Avaliação inicial');
  await page.screenshot({ path: evidence('catalogo'), fullPage: true });
  await page.getByRole('button', { name: 'Mudanças de horário', exact: true }).click();
  await page.getByText('Solicitar mudança no meu horário', { exact: true }).click();
  await page.getByLabel('Novo início').fill('09:00');
  await page.getByLabel('Novo fim').fill('16:00');
  await page.getByLabel('Motivo').fill('Ajuste sintético de expediente');
  await page.getByRole('button', { name: 'Registrar solicitação', exact: true }).click();
  await expect(page.getByText('Segunda-feira · Pendente', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect(page.getByText('Segunda-feira · Aprovada', { exact: true })).toBeVisible();
  await page.screenshot({ path: evidence('aprovacao'), fullPage: true });
  await page.getByRole('button', { name: 'Pacientes', exact: true }).click();
  await page.getByRole('button', { name: 'Cadastrar paciente', exact: true }).click();
  await page.getByLabel('Nome do paciente').fill('Paciente Sintético de Navegador');
  await page.getByLabel('Identificador administrativo').fill('SINTETICO-NAVEGADOR');
  await page.getByRole('button', { name: 'Salvar cadastro', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Resultados de pacientes' })).toContainText('Paciente Sintético de Navegador');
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
  await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('day');
  await page.getByRole('button', { name: 'Reagendar', exact: true }).click();
  await page.getByLabel('Horário disponível').selectOption({ label: '09:30' });
  await page.getByRole('button', { name: 'Confirmar reagendamento', exact: true }).click();
  await expect(appointments).toContainText('09:30 · Paciente Sintético de Navegador');
  await page.getByRole('button', { name: 'Cancelar agendamento', exact: true }).click();
  await page.getByLabel('Motivo do cancelamento', { exact: true }).fill('Cancelamento sintético no navegador');
  await page.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click();
  await expect(appointments).toContainText('Cancelado');

  await page.getByRole('button', { name: 'Agendamento online', exact: true }).click();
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
    await visitor.getByRole('combobox', { name: 'Serviço', exact: true }).selectOption({ label: 'Avaliação inicial' });
    await visitor.getByRole('combobox', { name: 'Profissional', exact: true }).selectOption({ label: demo.professional.name });
    await visitor.getByLabel('Data do atendimento', { exact: true }).fill(agendaDay);
    await visitor.getByRole('combobox', { name: 'Horário', exact: true }).selectOption({ label: '10:00' });
    await visitor.getByLabel('Nome', { exact: true }).fill('Visitante Sintético de Navegador');
    await visitor.getByLabel('Telefone', { exact: true }).fill('(00) 90000-0000');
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
    await page.getByRole('button', { name: 'Lista de espera', exact: true }).click();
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

  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  expect(renderErrors).toEqual([]);
});
