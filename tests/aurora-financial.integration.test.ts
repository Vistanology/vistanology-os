import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import { appConfig, databaseConfig, localDirectory } from '../packages/foundation/src/config.js';
import { connect } from '../packages/foundation/src/database.js';
import { createAuth } from '../packages/foundation/src/auth.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { setActor, setOrganization } from '../packages/foundation/src/access.js';
import { demo, demoCredentials, fixtureIdentity, seedDemo } from '../packages/foundation/src/seed.js';
import * as schema from '../packages/foundation/src/schema.js';
import { createClinicFixture } from './clinic-fixture.js';

it('pagina mais de 200 obrigações e agrega filtros, pagamentos e estornos em centavos sem overflow ou troca de tenant', async () => {
  const admin = connect(databaseConfig('migration', true));
  const config = appConfig(true);
  const runtime = connect(config.DATABASE_URL);
  const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
  const server = createServer({ db: runtime.db, auth, origin: config.APP_ORIGIN, publicSecret: config.BETTER_AUTH_SECRET });
  try {
    await runMigrations(admin.db);
    const { password } = await demoCredentials(localDirectory(), true);
    await seedDemo(admin.db, auth, password);
    const email = 'financeiro-' + randomUUID() + '@vista-demo.test';
    const owner = await fixtureIdentity(admin.db, auth, { name: 'Limites Financeiros Demo', email }, password);
    const clinic = await createClinicFixture(admin.db, owner);
    const other = await createClinicFixture(admin.db, owner);
    await admin.db.insert(schema.professionalProfiles).values({ organizationId: clinic.id, membershipId: clinic.membershipId });
    await admin.db.insert(schema.clinicSettings).values({ organizationId: clinic.id, step: 7, completedAt: new Date() });
    await admin.db.insert(schema.professionalHours).values([1,2,3,4,5].map(weekday => ({ organizationId: clinic.id, membershipId: clinic.membershipId, weekday, opensAt: '09:00', closesAt: '17:00' })));
    const [specialty] = await admin.db.insert(schema.specialties).values({ organizationId: clinic.id, name: 'Fisioterapia', key: 'fisioterapia' }).returning();
    if (!specialty) throw new Error('Fixture incompleta.');
    const [service] = await admin.db.insert(schema.services).values({ organizationId: clinic.id, specialtyId: specialty.id, name: 'Limite numérico sintético', key: 'limite', durationMinutes: 30, priceCents: 10000000 }).returning();
    if (!service) throw new Error('Fixture incompleta.');
    await admin.db.insert(schema.professionalServices).values({ organizationId: clinic.id, professionalId: clinic.membershipId, serviceId: service.id });
    const people = await admin.db.insert(schema.patients).values(['Pessoa A · Demo', 'Pessoa B · Demo'].map(name => ({ organizationId: clinic.id, name, creationKey: randomUUID() }))).returning();
    const { rows: [civil] } = await admin.pool.query<{ today: string }>("select (clock_timestamp() at time zone 'America/Sao_Paulo')::date::text as today");
    if (!civil || !people[0] || !people[1]) throw new Error('Fixture incompleta.');
    const tomorrow = new Date(Date.parse(civil.today + 'T12:00:00Z') + 86400000).toISOString().slice(0,10);
    const times: Date[] = [];
    const day = new Date(Date.now() + 30 * 86400000);
    day.setUTCHours(12,0,0,0);
    while (times.length < 253) {
      if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) for (let slot = 0; slot < 9 && times.length < 253; slot++) times.push(new Date(day.getTime() + slot * 1800000));
      day.setUTCDate(day.getUTCDate() + 1);
    }
    const bookings = await admin.db.insert(schema.appointments).values(times.map((start, index) => ({
      organizationId: clinic.id, patientId: people[index < 250 ? 0 : 1]!.id, professionalId: clinic.membershipId,
      professionalUserId: owner, serviceId: service.id, serviceLabel: service.name, startsAt: start,
      endsAt: new Date(start.getTime() + 1800000), creationKey: randomUUID(),
    }))).returning();
    const charges = await admin.db.insert(schema.obligations).values(bookings.map((booking,index) => ({
      organizationId: clinic.id, appointmentId: booking.id, payer: 'direct' as const,
      amountCents: index < 250 ? 10000000 : index === 250 ? 12345 : index === 251 ? null : 0,
      expectedCents: index < 250 ? 10000000 : index === 250 ? 54321 : index === 251 ? null : 0,
      dueDate: index < 250 ? civil.today : tomorrow,
    }))).returning();
    const last = times.at(-1)!;
    const [advance] = await admin.db.insert(schema.appointments).values({
      organizationId: clinic.id, patientId: people[1]!.id, professionalId: clinic.membershipId,
      professionalUserId: owner, serviceId: service.id, serviceLabel: service.name,
      startsAt: new Date(last.getTime() + 3600000), endsAt: new Date(last.getTime() + 5400000), creationKey: randomUUID(),
    }).returning();
    if (!advance) throw new Error('Fixture sem agendamento para antecipação.');
    const login = await server.inject({ method: 'POST', url: '/api/auth/sign-in/email', remoteAddress: '198.18.55.31', headers: { origin: config.APP_ORIGIN }, payload: { email, password } });
    expect(login.statusCode,login.payload).toBe(200);
    const headers = { origin: config.APP_ORIGIN, cookie: login.cookies.map(cookie => cookie.name + '=' + cookie.value).join('; ') };
    const root = '/api/organizations/' + clinic.id + '/finance';
    const receipt = async (index: number, amountCents: number) => {
      const response = await server.inject({ method: 'POST', url: root + '/' + charges[index]!.id + '/receipt', headers,
        payload: { amountCents, method: 'Pix', effectiveDate: civil.today, creationKey: randomUUID() } });
      expect(response.statusCode,response.payload).toBe(200);
      return response.json<{ id: string }>().id;
    };
    const receiptId = await receipt(0,10000000);
    await receipt(250,3000);
    const refund = await server.inject({ method: 'POST', url: root + '/' + charges[0]!.id + '/refund', headers,
      payload: { receiptId, amountCents:15000, reason:'Teste real de estorno', effectiveDate:civil.today, creationKey:randomUUID() } });
    expect(refund.statusCode,refund.payload).toBe(200);
    type Result = { pageInfo:{matched:number;hasNext:boolean}; items:{id:string;appointmentId:string}[]; reservations:{id:string;patient:string}[]; summary:Record<string,number> };
    const read = async (payload: object, endpoint=root) => {
      const response = await server.inject({ method:'POST',url:endpoint+'/search',headers,payload });
      expect(response.statusCode,response.payload).toBe(200); return response.json<Result>();
    };
    const all: string[] = [];
    for(let page=1;page<=6;page++){
      const data=await read({page});
      expect(data.pageInfo).toMatchObject({matched:253,hasNext:page<6});
      expect(data.items).toHaveLength(page<6?50:3);
      expect(data.summary).toMatchObject({billedCents:2500012345,expectedCents:2500054321,grossReceivedCents:10003000,
        refundedCents:15000,netReceivedCents:9988000,balanceCents:2490024345,unknownAmountCount:1});
      expect(data.reservations.some(booking => booking.id === advance.id)).toBe(true);
      for(const item of data.items) expect(data.reservations.some(booking=>booking.id===item.appointmentId)).toBe(true);
      all.push(...data.items.map(item=>item.id));
    }
    expect(new Set(all).size).toBe(253);
    expect((await read({search:'Pessoa B'})).summary).toMatchObject({billedCents:12345,expectedCents:54321,netReceivedCents:3000,balanceCents:9345,unknownAmountCount:1});
    expect((await read({status:'Recebido parcialmente'})).pageInfo.matched).toBe(2);
    expect((await read({status:'Gratuito'})).pageInfo.matched).toBe(1);
    expect((await read({status:'Valor a definir'})).pageInfo.matched).toBe(1);
    expect((await read({dueFrom:tomorrow,dueThrough:tomorrow})).pageInfo.matched).toBe(3);
    expect((await read({},'/api/organizations/'+other.id+'/finance')).pageInfo.matched).toBe(0);
    expect((await read({})).pageInfo.matched).toBe(253);
    expect((await server.inject({method:'POST',url:root+'/search',headers,payload:{dueFrom:tomorrow,dueThrough:civil.today}})).statusCode).toBe(400);
    const [operator] = await admin.db.select({id:schema.user.id}).from(schema.user).where(eq(schema.user.email,demo.operator.email));
    if(!operator) throw new Error('Operador ausente.');
    await runtime.db.transaction(async tx=>{
      await setActor(tx,operator.id);await setOrganization(tx,clinic.id);
      const result=await tx.execute<{value:unknown}>(sql`select vista_private.financial_dashboard_page(${clinic.id}, '{}'::jsonb) as value`);
      expect(result.rows[0]?.value).toBeNull();
    });
  } finally { await server.close();await Promise.all([admin.close(),runtime.close()]); }
});
