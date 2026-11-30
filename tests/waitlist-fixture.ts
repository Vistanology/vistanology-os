import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../packages/foundation/src/database.js';
import * as schema from '../packages/foundation/src/schema.js';
import { createClinicFixture } from './clinic-fixture.js';

export async function createWaitlistFixture(db: Database, actor: string) {
  const clinic=await createClinicFixture(db,actor), membershipId=clinic.membershipId;
  await db.insert(schema.clinicSettings).values({organizationId:clinic.id,step:7,completedAt:new Date()});
  await db.insert(schema.professionalProfiles).values({organizationId:clinic.id,membershipId});
  await db.insert(schema.professionalHours).values([1,2,3,4,5].map(weekday=>({organizationId:clinic.id,membershipId,weekday,opensAt:'09:00',closesAt:'17:00'})));
  const [specialty]=await db.insert(schema.specialties).values({organizationId:clinic.id,name:'Fisioterapia',key:'fisio'}).returning();
  if(!specialty)throw new Error('Fixture incompleta.');
  const [service]=await db.insert(schema.services).values({organizationId:clinic.id,specialtyId:specialty.id,name:'Consulta demonstrativa',key:'consulta',durationMinutes:30}).returning();
  if(!service)throw new Error('Fixture incompleta.');
  await db.insert(schema.professionalServices).values({organizationId:clinic.id,professionalId:membershipId,serviceId:service.id});
  const people=await db.insert(schema.patients).values(['Pessoa A · Espera','Pessoa B · Espera'].map(name=>({organizationId:clinic.id,name,creationKey:randomUUID()}))).returning();
  const times:Date[]=[], day=new Date(Date.now()+45*86400000);day.setUTCHours(12,0,0,0);
  while(times.length<111){
    if(day.getUTCDay()!==0&&day.getUTCDay()!==6)for(let slot=0;slot<8&&times.length<111;slot++)times.push(new Date(day.getTime()+slot*1800000));
    day.setUTCDate(day.getUTCDate()+1);
  }
  const bookings=await db.insert(schema.appointments).values(times.map((startsAt,index)=>({
    organizationId:clinic.id,patientId:people[index===0?1:0]!.id,professionalId:membershipId,professionalUserId:actor,
    serviceId:service.id,serviceLabel:service.name,startsAt,endsAt:new Date(startsAt.getTime()+1800000),creationKey:randomUUID(),
  }))).returning();
  const entries=await db.insert(schema.waitlistEntries).values(bookings.slice(0,61).map((booking,index)=>({
    organizationId:clinic.id,appointmentId:booking.id,desiredStart:new Date(booking.startsAt.getTime()-7*86400000),
    status:index===1?'accepted' as const:index===2?'cancelled' as const:'waiting' as const,createdAt:new Date(Date.now()-10000+index),
  }))).returning();
  const offered=entries[0]!, latest=entries[60]!;
  const accepted=entries[1]!;
  await db.update(schema.appointments).set({startsAt:accepted.desiredStart,endsAt:new Date(accepted.desiredStart.getTime()+1800000)})
    .where(eq(schema.appointments.id,accepted.appointmentId));
  const opportunities=await db.insert(schema.waitlistOpportunities).values([offered,latest].map(entry=>({
    organizationId:clinic.id,professionalId:membershipId,startsAt:entry.desiredStart,
  }))).returning();
  await db.insert(schema.waitlistOffers).values([
    {organizationId:clinic.id,opportunityId:opportunities[0]!.id,entryId:offered.id,expiresAt:new Date(Date.now()+1800000)},
    {organizationId:clinic.id,opportunityId:opportunities[1]!.id,entryId:latest.id,expiresAt:new Date(Date.now()+1800000)},
    {organizationId:clinic.id,opportunityId:opportunities[1]!.id,entryId:entries[59]!.id,createdAt:new Date(Date.now()-3600000),expiresAt:new Date(Date.now()-1800000)},
  ]);
  await db.insert(schema.waitlistSettings).values({organizationId:clinic.id,active:true});
  return {clinic,bookings,entries,offered,latest};
}
