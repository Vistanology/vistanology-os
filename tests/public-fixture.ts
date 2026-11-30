import type {Database} from '../packages/foundation/src/database.js';
import * as schema from '../packages/foundation/src/schema.js';
import {createClinicFixture,nextWeekday} from './clinic-fixture.js';
export async function createPublicFixture(db:Database,owner:string,secondActor:string,approval:'manual'|'automatic'='automatic'){
  const clinic=await createClinicFixture(db,owner);
  await db.insert(schema.clinicSettings).values({organizationId:clinic.id,step:7,completedAt:new Date(),careMode:'both',approval,opensAt:'08:00',closesAt:'18:00'});
  const [second]=await db.insert(schema.memberships).values({organizationId:clinic.id,userId:secondActor}).returning();
  if(!second)throw new Error('Fixture sem profissional.');
  const people=[clinic.membershipId,second.id];
  await db.insert(schema.professionalProfiles).values(people.map(membershipId=>({organizationId:clinic.id,membershipId})));
  await db.insert(schema.professionalHours).values(people.flatMap((membershipId,index)=>[1,2,3,4,5].map(weekday=>({
    organizationId:clinic.id,membershipId,weekday,opensAt:index?'13:00':'09:00',closesAt:index?'16:00':'12:00',
  }))));
  const [specialty]=await db.insert(schema.specialties).values({organizationId:clinic.id,name:'Fisioterapia',key:'fisio'}).returning();
  if(!specialty)throw new Error('Fixture sem especialidade.');
  const services=await db.insert(schema.services).values([
    {organizationId:clinic.id,specialtyId:specialty.id,name:'Consulta demonstrativa',key:'consulta',durationMinutes:30,priceCents:23789},
    {organizationId:clinic.id,specialtyId:specialty.id,name:'Procedimento interno reservado',key:'interno',durationMinutes:30,priceCents:98765},
  ]).returning();
  const service=services[0]!,hidden=services[1]!;
  await db.insert(schema.professionalServices).values([
    ...people.map(professionalId=>({organizationId:clinic.id,professionalId,serviceId:service.id,publicEnabled:true})),
    {organizationId:clinic.id,professionalId:clinic.membershipId,serviceId:hidden.id,publicEnabled:false},
  ]);
  const [provider]=await db.insert(schema.insuranceProviders).values({organizationId:clinic.id,name:'Operadora Horizonte Demo',key:'horizonte'}).returning();
  if(!provider)throw new Error('Fixture sem operadora.');
  const plans=await db.insert(schema.insurancePlans).values([
    {organizationId:clinic.id,providerId:provider.id,name:'Plano Aurora Demo',key:'aurora'},
    {organizationId:clinic.id,providerId:provider.id,name:'Plano interno reservado',key:'interno'},
  ]).returning();
  const plan=plans[0]!;
  await db.insert(schema.insuranceEligibility).values([
    ...people.map(professionalId=>({organizationId:clinic.id,planId:plan.id,serviceId:service.id,professionalId,amountCents:15321,expectedDays:37,authorizationRequired:true})),
    {organizationId:clinic.id,planId:plans[1]!.id,serviceId:hidden.id,professionalId:clinic.membershipId,amountCents:76543,expectedDays:17,authorizationRequired:true},
  ]);
  await db.insert(schema.publicBookingSettings).values({organizationId:clinic.id,active:true,minimumNoticeMinutes:0,selfServiceCutoffHours:48,approvalWorkMinutes:120});
  return {clinic,primary:clinic.membershipId,secondary:second.id,service,hidden,plan,provider,day:nextWeekday(1),secondaryUser:secondActor,owner};
}
