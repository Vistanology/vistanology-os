import { execFile as execute } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { sql } from 'drizzle-orm';
import { expect, test } from '@playwright/test';
import { connect, databaseConfig, localDirectory, payDatabaseConfig } from '../../packages/foundation/src/index.js';
import { alineDemoSlug, persistentDemoPayment } from '../../packages/foundation/src/pay-demo.js';
import { processPayJob } from '../../packages/foundation/src/pay-worker.js';
import { demoCredentials } from '../../packages/foundation/src/seed.js';

const execFile = promisify(execute);
const admin = connect(databaseConfig('migration',true));
const worker = connect(payDatabaseConfig(true));

test.beforeAll(async () => {
  await execFile(process.execPath,['--import','tsx','scripts/seed-aline-demo.ts','--test'],{ windowsHide:true });
});
test.afterAll(async () => {
  try {
    await admin.db.execute(sql`update pay_job set completed_at=clock_timestamp() where completed_at is null
      and organization_id=(select id from organization where slug=${alineDemoSlug})`);
    await admin.db.execute(sql`update reception_booking_notice set completed_at=clock_timestamp() where completed_at is null
      and organization_id=(select id from organization where slug=${alineDemoSlug})`);
  } finally { await Promise.all([admin.close(),worker.close()]); }
});

test('agenda, simula sinal, confere ledger e atende pelo painel da equipe', async ({ page, context }) => {
  const name = 'Pessoa Aline ' + randomUUID().slice(0,8);
  const phone = '(00) 90000-' + String(Math.floor(Math.random()*8000)+1000);
  const work = () => processPayJob(worker.db, job => {
    if (job.credentialRef!=='aline-demo') throw new Error('Fila fora da clínica demonstrativa.');
    return persistentDemoPayment(worker.db,job.id,job.account);
  });
  await page.goto('/aline/');
  await expect(page.getByRole('heading',{ name:'Agende seu atendimento' })).toBeVisible();
  await expect(page.getByRole('link',{ name:'Painel da equipe' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button',{ name:'Ver procedimentos' }).click();
  await page.getByRole('button',{ name:/Cuidado facial/ }).click();
  const day = await page.getByLabel('Data desejada').inputValue();
  await page.getByRole('button',{ name:'Consultar horários' }).click();
  await page.getByRole('group',{ name:'Opções disponíveis' }).getByRole('button').first().click();
  await page.getByLabel('Nome',{ exact:true }).fill(name);
  await page.getByLabel('Telefone',{ exact:true }).fill(phone);
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{ name:'Reservar horário' }).click();
  await expect(page.getByText(/Pré-reserva criada/)).toBeVisible();

  await expect.poll(async () => {
    const { rows:[row] } = await admin.db.execute<{ id:string; state:string }>(sql`
      select i.id,i.state from pay_intent i join organization o on o.id=i.organization_id
      join appointment ap on ap.id=i.appointment_id join patient p on p.id=ap.patient_id
      where o.slug=${alineDemoSlug} and p.name=${name}`);
    if (!row) return 'none';
    if (row.state!=='payable') {
      await admin.db.execute(sql`update pay_job set available_at=clock_timestamp() where intent_id=${row.id}`);
      await work();
    }
    return row.state;
  }).toBe('payable');
  await expect(page.getByText('Pix simulado')).toBeVisible();
  await page.getByRole('button',{ name:'Simular pagamento' }).click();
  await expect(page.getByText(/Simulação enviada/)).toBeVisible();
  await work();
  await expect(page.getByText('Recebimento registrado no Vista Pay.')).toBeVisible();

  await page.getByRole('button',{ name:'Recepção da clínica' }).click();
  await page.getByRole('button',{ name:'Falar com a equipe' }).click();
  const team = await context.newPage();
  await team.goto('/aline/?equipe=1');
  const { rows:[intent] } = await admin.db.execute<{ id:string; organization_id:string }>(sql`
    select i.id,i.organization_id from pay_intent i join appointment a on a.id=i.appointment_id
    join patient p on p.id=a.patient_id where p.name=${name}`);
  if (!intent) throw new Error('Intenção demonstrativa ausente.');
  const simulateFromTeam = '/api/organizations/'+intent.organization_id+'/vista-pay/intents/'+intent.id+'/simulate-receipt';
  const submitSimulation = () => team.evaluate(async path => (await fetch(path,{
    method:'POST',headers:{'content-type':'application/json'},body:'{}',
  })).status,simulateFromTeam);
  expect(await submitSimulation()).toBe(401);
  await team.getByLabel('Senha').fill((await demoCredentials(localDirectory(),true)).password);
  await team.getByRole('button',{ name:'Entrar' }).click();
  await team.getByRole('navigation',{name:'Áreas da equipe'}).getByRole('button',{name:'Integrações'}).click();
  await expect(team.getByRole('heading',{level:1,name:'Integrações'})).toBeVisible();
  await expect(team.getByText('Simulação local',{exact:true})).toBeVisible();
  expect(await submitSimulation()).toBe(202);
  await team.getByRole('button',{name:'Agenda',exact:true}).click();
  await team.getByLabel('Data da agenda').fill(day);
  const visit = team.getByRole('listitem').filter({hasText:name});
  await expect(visit).toContainText('Confirmado');
  await team.getByRole('button',{name:'Vista Pay',exact:true}).click();
  await expect(team.getByText(/Recebido R\$\s*50,00 · Devolvido/).first()).toBeVisible();
  await team.getByRole('button',{name:'Recepção',exact:true}).click();
  await team.getByRole('button',{ name:/Aguardando equipe/ }).first().click();
  await team.getByRole('button',{ name:'Assumir atendimento' }).click();
  await team.getByLabel('Resposta da equipe').fill('Olá. Estou acompanhando a sua reserva.');
  await team.getByRole('button',{ name:'Responder' }).click();
  await expect(page.getByText('Olá. Estou acompanhando a sua reserva.')).toBeVisible();

  await team.getByRole('button',{name:'Agenda',exact:true}).click();
  await visit.getByRole('button',{ name:'Reagendar' }).click();
  await team.getByRole('button',{ name:'Buscar horários' }).click();
  await team.getByRole('group',{ name:'Horários para reagendar' }).getByRole('button').first().click();
  await expect(team.getByText('Reagendamento registrado.')).toBeVisible();
  await expect(visit).toBeVisible();
  await visit.getByRole('button',{ name:'Cancelar horário' }).click();
  await expect(team.getByText('Cancelamento registrado.')).toBeVisible();
  await expect(visit).toContainText('Cancelado');
  const { rows:[credit] } = await admin.db.execute<{ receipts:number; refunds:number; state:string }>(sql`
    select i.state,count(*) filter(where l.kind='receipt')::int as receipts,count(*) filter(where l.kind='refund')::int as refunds
    from pay_intent i join appointment ap on ap.id=i.appointment_id join patient p on p.id=ap.patient_id
    join pay_ledger l on l.intent_id=i.id where p.name=${name} group by i.state`);
  expect(credit).toEqual({ receipts:1,refunds:0,state:'review' });
});
