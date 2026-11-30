import {randomUUID} from 'node:crypto';
import {eq,and,sql} from 'drizzle-orm';
import {it,expect} from 'vitest';
import {createServer} from '../apps/api/src/server.js';
import {appConfig,databaseConfig,localDirectory} from '../packages/foundation/src/config.js';
import {connect} from '../packages/foundation/src/database.js';
import {createAuth} from '../packages/foundation/src/auth.js';
import {runMigrations} from '../packages/foundation/src/migration.js';
import {demoCredentials,fixtureIdentity} from '../packages/foundation/src/seed.js';
import * as schema from '../packages/foundation/src/schema.js';
import {createPublicFixture} from './public-fixture.js';
import {createClinicFixture} from './clinic-fixture.js';

async function harness(){
  const admin=connect(databaseConfig('migration',true)),config=appConfig(true),runtime=connect(config.DATABASE_URL);
  const auth=createAuth(runtime.db,{origin:config.APP_ORIGIN,secret:config.BETTER_AUTH_SECRET,mail:async()=>{}});
  const server=createServer({db:runtime.db,auth,origin:config.APP_ORIGIN,publicSecret:config.BETTER_AUTH_SECRET});
  await runMigrations(admin.db);const {password}=await demoCredentials(localDirectory(),true);
  const actors=await Promise.all(['Profissional Público Demo','Profissional Alternativo Demo'].map(name=>fixtureIdentity(admin.db,auth,{name,email:randomUUID()+'@vista-demo.test'},password)));
  const fixture=await createPublicFixture(admin.db,actors[0]!,actors[1]!);
  const base='/api/public/clinics/'+fixture.clinic.slug;
  const call=(url:string,payload?:object,ip='198.18.46.31')=>server.inject({url,method:payload?'POST':'GET',headers:{origin:config.APP_ORIGIN},payload,remoteAddress:ip});
  const close=async()=>{await server.close();await Promise.all([admin.close(),runtime.close()]);};
  return {admin,server,fixture,base,call,close};
}
it('publica somente combinações autorizadas e dias reais, com disputa anônima e recuperação idempotente após despublicar',async()=>{
  const h=await harness();try{
    const {fixture:f,base,call,admin}=h;
    const catalog=await call(base);expect(catalog.statusCode).toBe(200);
    expect(catalog.json()).toMatchObject({careMode:'both',policy:{approval:'automatic',selfServiceCutoffHours:48,approvalWorkMinutes:120}});
    expect(catalog.payload).not.toMatch(/Procedimento interno reservado|Plano interno reservado|23789|98765|15321|amountCents|expectedDays|@vista-demo/);
    expect(catalog.json<{services:{durationMinutes:number}[]}>().services.every(item=>item.durationMinutes===30)).toBe(true);
    await admin.db.update(schema.professionalProfiles).set({active:false}).where(and(eq(schema.professionalProfiles.organizationId,f.clinic.id),eq(schema.professionalProfiles.membershipId,f.secondary)));
    const inactive=await call(base);expect(inactive.json<{services:unknown[]}>().services).toHaveLength(1);expect(inactive.json<{insurance:unknown[]}>().insurance).toHaveLength(1);
    await admin.db.update(schema.professionalProfiles).set({active:true}).where(and(eq(schema.professionalProfiles.organizationId,f.clinic.id),eq(schema.professionalProfiles.membershipId,f.secondary)));
    const month={month:f.day.slice(0,7)+'-01',professionalId:f.primary,serviceId:f.service.id};
    const days=await call(base+'/availability',month);expect(days.statusCode,days.payload).toBe(200);
    expect(days.json<{day:string;available:boolean}[]>()).toContainEqual({day:f.day,available:true});
    const other=await createClinicFixture(admin.db,f.owner);
    const denied=await call(base+'/availability',{...month,professionalId:other.membershipId});
    expect(denied.json()).toEqual([]);
    expect((await call(base+'/availability',{...month,month:f.day.slice(0,7)+'-02'})).statusCode).toBe(400);
    expect((await call(base+'/availability',{...month,month:'2099-01-01'})).json()).toEqual([]);
    const body={day:f.day,startsAt:f.day+'T12:00:00.000Z',professionalId:f.primary,serviceId:f.service.id,name:'Paciente Público Sintético',phone:'(00) 90000-0000',email:''};
    const payloads=[{...body,creationKey:randomUUID()},{...body,name:'Segundo Paciente Sintético',creationKey:randomUUID()}];
    const attempts=await Promise.all(payloads.map((payload,index)=>call(base+'/appointments',payload,'198.18.46.'+(40+index))));
    expect(attempts.map(result=>result.statusCode).sort()).toEqual([200,409]);
    const winningIndex=attempts.findIndex(result=>result.statusCode===200),winner=attempts[winningIndex]!.json<{manageToken:string;status:string}>();
    expect(winner.status).toBe('confirmed');
    const charges=await admin.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId,f.clinic.id));expect(charges).toHaveLength(1);
    const patients=await admin.db.select().from(schema.patients).where(eq(schema.patients.organizationId,f.clinic.id));expect(patients).toHaveLength(1);
    const slotQuery=new URLSearchParams({day:f.day,serviceId:f.service.id,professionalId:f.primary});
    const slots=await call(base+'/slots?'+slotQuery);expect(slots.payload).not.toContain(body.startsAt);expect(slots.payload).not.toMatch(/Paciente|manageToken|insurance_amount/);
    await admin.db.update(schema.publicBookingSettings).set({active:false}).where(eq(schema.publicBookingSettings.organizationId,f.clinic.id));
    const replay=await call(base+'/appointments',payloads[winningIndex]);expect(replay.statusCode,replay.payload).toBe(200);expect(replay.json()).toMatchObject(winner);
    expect((await admin.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId,f.clinic.id)))).toHaveLength(1);
    const managed=await call('/api/public/reservations/view',{token:winner.manageToken});expect(managed.json()).toMatchObject({professional:'Profissional Público Demo',selfServiceCutoffHours:48,status:'confirmed'});
    const cancelled=await call('/api/public/reservations/cancel',{token:winner.manageToken});expect(cancelled.statusCode).toBe(200);
    expect((await call('/api/public/reservations/cancel',{token:winner.manageToken})).statusCode).toBe(200);
    const history=await admin.db.select().from(schema.appointmentHistory).where(and(eq(schema.appointmentHistory.organizationId,f.clinic.id),eq(schema.appointmentHistory.action,'cancelled')));
    expect(history).toHaveLength(1);
  }finally{await h.close();}
});
it('trata convênio como solicitação e recusa links adulterados, revogados e expirados sem efeitos colaterais',async()=>{
  const h=await harness();try{
    const {fixture:f,base,call,admin}=h;
    const payload={day:f.day,startsAt:f.day+'T12:00:00.000Z',professionalId:f.primary,serviceId:f.service.id,insurancePlanId:f.plan.id,
      name:'Paciente Convênio Demo',phone:'(00) 90000-0000',email:'',creationKey:randomUUID()};
    const booked=await call(base+'/appointments',payload);expect(booked.statusCode,booked.payload).toBe(200);
    const result=booked.json<{status:string;manageToken:string}>();expect(result.status).toBe('pending');
    expect((await call('/api/public/reservations/view',{token:result.manageToken})).json()).toMatchObject({insurance:{plan:f.plan.name},status:'pending',professional:'Profissional Público Demo'});
    const corrupt=(result.manageToken[0]==='A'?'B':'A')+result.manageToken.slice(1);
    expect((await call('/api/public/reservations/view',{token:corrupt})).statusCode).toBe(404);
    await admin.db.update(schema.appointments).set({approvalDeadline:new Date(Date.now()-60000)}).where(eq(schema.appointments.organizationId,f.clinic.id));
    expect((await call('/api/public/reservations/view',{token:result.manageToken})).json()).toMatchObject({status:'expired',canCancel:false,canConfirmAttendance:false});
    const replay=await call(base+'/appointments',payload);expect(replay.json<{status:string}>().status).toBe('expired');
    expect((await call('/api/public/reservations/cancel',{token:result.manageToken})).statusCode).toBe(409);
    await admin.db.update(schema.appointments).set({manageExpiresAt:new Date(Date.now()-60000)}).where(eq(schema.appointments.organizationId,f.clinic.id));
    expect((await call('/api/public/reservations/view',{token:result.manageToken})).statusCode).toBe(404);
    expect((await call(base+'/appointments',payload)).statusCode).toBe(409);
    expect((await call('/api/public/reservations/attendance',{token:result.manageToken})).statusCode).toBe(409);
    await admin.db.update(schema.appointments).set({manageHash:null,manageExpiresAt:null}).where(eq(schema.appointments.organizationId,f.clinic.id));
    expect((await call('/api/public/reservations/view',{token:result.manageToken})).statusCode).toBe(404);
    expect((await call(base+'/appointments',payload)).statusCode).toBe(409);
    const {rows:[count]}=await admin.db.execute<{n:number}>(sql`select count(*)::int n from public.patient where organization_id=${f.clinic.id}`);expect(count?.n).toBe(1);
  }finally{await h.close();}
});
