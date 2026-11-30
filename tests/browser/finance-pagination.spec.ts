import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import * as schema from '../../packages/foundation/src/schema.js';
import { createClinicFixture } from '../clinic-fixture.js';

test('mantém totais de todas as páginas e recebe obrigação antiga após busca no servidor', async ({ page, baseURL }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Use apenas o servidor local.');
  const admin = connect(databaseConfig('migration', true));
  const config = appConfig(true), runtime = connect(config.DATABASE_URL);
  let membershipId = '';
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
    const { password } = await demoCredentials(localDirectory(), true);
    const email = 'finance-pages-' + randomUUID() + '@vista-demo.test';
    const owner = await fixtureIdentity(admin.db, createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} }), { name: 'Financeiro Aurora Demo', email }, password);
    const clinic = await createClinicFixture(admin.db, owner); membershipId = clinic.membershipId;
    await admin.db.insert(schema.professionalProfiles).values({ organizationId: clinic.id, membershipId });
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId: clinic.id, name: 'Fisioterapia', key: 'fisio' }).returning();
    if (!specialty) throw new Error('Fixture sem especialidade.');
    const [service] = await admin.db.insert(schema.services).values({ organizationId: clinic.id, specialtyId: specialty.id, name: 'Atendimento financeiro demonstrativo', key: 'financeiro', durationMinutes: 30, priceCents: 9900 }).returning();
    if (!service) throw new Error('Fixture sem serviço.');
    await admin.db.insert(schema.professionalServices).values({ organizationId: clinic.id, professionalId: membershipId, serviceId: service.id });
    await admin.db.insert(schema.clinicSettings).values({ organizationId: clinic.id, step: 7, completedAt: new Date() });
    await admin.db.insert(schema.professionalHours).values([1,2,3,4,5].map(weekday => ({ organizationId: clinic.id, membershipId, weekday, opensAt: '09:00', closesAt: '17:00' })));
    const people = await admin.db.insert(schema.patients).values(['Pessoa A · Financeiro', 'Pessoa B · Financeiro'].map(name => ({ organizationId: clinic.id, name, creationKey: randomUUID() }))).returning();
    const times: Date[] = [];
    const day = new Date(Date.now() + 30 * 86400000); day.setUTCHours(12,0,0,0);
    while(times.length < 61) {
      if(day.getUTCDay()!==0 && day.getUTCDay()!==6) for(let slot=0;slot<4 && times.length<61;slot++) times.push(new Date(day.getTime()+slot*3600000));
      day.setUTCDate(day.getUTCDate()+1);
    }
    const bookings = await admin.db.insert(schema.appointments).values(times.map((startsAt,index) => ({
      organizationId: clinic.id, patientId:people[index===0?1:0]!.id, professionalId:membershipId, professionalUserId:owner,
      serviceId:service.id,serviceLabel:service.name,startsAt,endsAt:new Date(startsAt.getTime()+1800000),creationKey:randomUUID(),
    }))).returning();
    const created = Date.now()-2000;
    await admin.db.insert(schema.obligations).values(bookings.map((booking,index) => ({
      organizationId:clinic.id,appointmentId:booking.id,payer:'direct' as const,
      amountCents:index===0?5000:10000,expectedCents:index===0?6000:12000,createdAt:new Date(created+index),
    })));
    await admin.db.insert(schema.financialPolicies).values({ organizationId: clinic.id, prepaymentAllowed: true });
    const next = new Date(times[times.length-1]!.getTime()+3600000);
    await admin.db.insert(schema.appointments).values({ organizationId: clinic.id, patientId: people[1]!.id,
      professionalId: membershipId, professionalUserId: owner, serviceId: service.id, serviceLabel: service.name,
      startsAt: next, endsAt: new Date(next.getTime()+1800000), creationKey: randomUUID(),
    });
    await page.emulateMedia({ colorScheme:'light' });
    await page.goto('/');
    await page.getByLabel('E-mail',{exact:true}).fill(email);await page.getByLabel('Senha',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByRole('button',{name:'Abrir '+clinic.name,exact:true}).click();
    if(info.project.name==='mobile') await page.getByRole('button',{name:'Mais',exact:true}).click();
    await page.getByRole('button',{name:'Financeiro',exact:true}).click();
    const table = page.getByRole('table',{name:'Obrigações financeiras'});
    const billed = page.locator('.finance-summary .metric-card').filter({has:page.getByText('Cobrado',{exact:true})});
    const net = page.locator('.finance-summary .metric-card').filter({has:page.getByText('Recebido líquido',{exact:true})});
    await expect(table.locator('tbody tr')).toHaveCount(50);await expect(billed).toContainText('6.050,00');
    await expect(table).not.toContainText('Pessoa B');
    await page.getByRole('button',{name:'Próxima página',exact:true}).click();
    await expect(table.locator('tbody tr')).toHaveCount(11);await expect(billed).toContainText('6.050,00');
    await expect(table).toContainText('Pessoa B');
    await page.getByText('Filtros financeiros',{exact:true}).click();
    await page.getByLabel('Buscar paciente no financeiro',{exact:true}).fill('Pessoa B');
    await page.getByRole('button',{name:'Aplicar filtros',exact:true}).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);await expect(billed).toContainText('50,00');
    await page.getByRole('button',{name:'Detalhes financeiros',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Detalhes da obrigação'});
    await expect(dialog).toContainText('Pessoa B');
    await dialog.getByRole('button',{name:'Registrar recebimento',exact:true}).click();
    await dialog.getByLabel('Valor em reais',{exact:true}).fill('20.00');
    await dialog.getByRole('button',{name:'Confirmar recebimento',exact:true}).click();
    await expect(dialog).toContainText('Recebido parcialmente');
    await dialog.getByRole('button',{name:'Voltar a obrigações',exact:true}).click();
    await expect(net).toContainText('20,00');
    await page.screenshot({path:join('reports','v1.2-aurora','e2e',info.project.name,'finance.png')});
    await page.getByText('Filtros financeiros',{exact:true}).click();
    await page.getByLabel('Buscar paciente no financeiro',{exact:true}).fill('');
    await page.getByRole('button',{name:'Aplicar filtros',exact:true}).click();
    await expect(table.locator('tbody tr')).toHaveCount(50);
    await expect(billed).toContainText('6.050,00');await expect(net).toContainText('20,00');
    await page.getByRole('button',{name:'Próxima página',exact:true}).click();
    await expect(table.locator('tbody tr')).toHaveCount(11);
    await page.getByText('Preparar recebimento antecipado',{exact:true}).click();
    await page.getByRole('button',{name:'Preparar obrigação',exact:true}).click();
    await expect(dialog).toBeVisible();await expect(dialog).toContainText('Pessoa B');
    await expect(dialog).toContainText('99,00');
    await dialog.getByRole('button',{name:'Voltar a obrigações',exact:true}).click();
    await expect(page.getByText('Página 1 · 50 de 62 obrigações nesta seleção',{exact:true})).toBeVisible();
  } finally {
    if(membershipId) await admin.db.update(schema.memberships).set({status:'inactive'}).where(eq(schema.memberships.id,membershipId));
    await Promise.all([admin.close(),runtime.close()]);
  }
});
