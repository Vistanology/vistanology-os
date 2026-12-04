import { createHash, randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { appConfig, connect, createAuth, databaseConfig, localDirectory, organizationPermissions } from '../packages/foundation/src/index.js';
import { alineDemoAlias, alineDemoSlug } from '../packages/foundation/src/pay-demo.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import * as schema from '../packages/foundation/src/schema.js';
import { demoCredentials, fixtureIdentity } from '../packages/foundation/src/seed.js';
import type { SchedulingPolicy } from '../packages/foundation/src/scheduling-policy.js';

const isTest = process.argv.includes('--test');
const config = appConfig(isTest);
const admin = connect(databaseConfig('migration',isTest));
const runtime = connect(config.DATABASE_URL);
const auth = createAuth(runtime.db,{ origin:config.APP_ORIGIN,secret:config.BETTER_AUTH_SECRET,mail:async () => {} });
const email = 'aline-equipe@vista-demo.test';

try {
  if (new URL(config.DATABASE_URL).pathname !== (isTest ? '/vista_test' : '/vista_dev')) {
    throw new Error('O cenário Aline requer um banco local de demonstração.');
  }
  await runMigrations(admin.db);
  const { file, password } = await demoCredentials(localDirectory(),isTest);
  const account = await fixtureIdentity(admin.db,auth,{ name:'Equipe Aline · Demonstração',email },password);
  await admin.db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${alineDemoSlug},0))`);
    const [prior] = await tx.select({ id:schema.organizations.id }).from(schema.organizations)
      .where(eq(schema.organizations.slug,alineDemoSlug));
    if (prior) return;

    await tx.insert(schema.products).values({ code:'vista-saude',name:'Vista Saúde' }).onConflictDoNothing();
    const [clinic] = await tx.insert(schema.organizations).values({
      slug:alineDemoSlug,name:'Aline Rodrigues · Clínica demonstrativa',category:'clinica_pequena',timeZone:'America/Sao_Paulo',
    }).returning({ id:schema.organizations.id });
    if (!clinic) throw new Error('Clínica demonstrativa ausente.');
    const organizationId = clinic.id;
    const [membership] = await tx.insert(schema.memberships).values({ organizationId,userId:account }).returning();
    const [role] = await tx.insert(schema.roles).values({ organizationId,code:'owner',name:'Proprietária' }).returning();
    const [contract] = await tx.insert(schema.contracts).values({
      organizationId,product:'vista-saude',status:'active',startsAt:new Date('2025-01-01T00:00:00Z'),
    }).returning();
    if (!membership || !role || !contract) throw new Error('Identidade demonstrativa indisponível.');
    await tx.insert(schema.entitlements).values({ organizationId,contractId:contract.id,product:'vista-saude',status:'active' });
    await tx.insert(schema.membershipRoles).values({ organizationId,membershipId:membership.id,roleId:role.id });
    await tx.insert(schema.rolePermissions).values(Object.values(organizationPermissions).map(permission => ({
      organizationId,roleId:role.id,permission,
    })));
    await tx.insert(schema.clinicSettings).values({ organizationId,step:7,completedAt:new Date(),
      careMode:'particular',approval:'automatic',scheduleChanges:'immediate',opensAt:'09:00',closesAt:'17:00',
      address:'Rua das Acácias, 120 · endereço demonstrativo',
    });
    await tx.insert(schema.professionalProfiles).values({ organizationId,membershipId:membership.id });
    await tx.insert(schema.professionalHours).values([1,2,3,4,5].map(weekday => ({
      organizationId,membershipId:membership.id,weekday,opensAt:'09:00',closesAt:'17:00',
    })));
    const [specialty] = await tx.insert(schema.specialties).values({ organizationId,key:'estetica-demo',name:'Estética demonstrativa' }).returning();
    if (!specialty) throw new Error('Catálogo demonstrativo indisponível.');
    const rules: SchedulingPolicy = {
      automatic:true,requiresEvaluation:false,allowUnknownTotal:false,holdMinutes:15,depositMode:'fixed',depositValue:5000,
    };
    const prepared = await tx.insert(schema.services).values([
      { organizationId,specialtyId:specialty.id,key:'cuidado-facial',name:'Cuidado facial',durationMinutes:45,priceCents:22000,schedulingPolicy:rules },
      { organizationId,specialtyId:specialty.id,key:'avaliacao',name:'Avaliação estética',durationMinutes:30,priceCents:12000 },
    ]).returning();
    await tx.insert(schema.professionalServices).values(prepared.map(item => ({
      organizationId,serviceId:item.id,professionalId:membership.id,publicEnabled:true,
    })));
    await tx.insert(schema.publicBookingSettings).values({
      organizationId,active:true,minimumNoticeMinutes:5,selfServiceCutoffHours:0,approvalWorkMinutes:60,
    });
    await tx.execute(sql`insert into reception_profile(organization_id,enabled,publish_prices,publish_address)
      values(${organizationId},true,true,true)`);
    const digest = createHash('sha256').update(randomBytes(32)).digest('hex');
    await tx.execute(sql`insert into pay_connection(organization_id,provider,environment,account_ref,credential_ref,webhook_digest,enabled)
      values(${organizationId},'simulated','local',${alineDemoSlug},${alineDemoAlias},${digest},true)`);
  });
  console.log('Demonstração Aline preparada. Equipe: ' + email + '. Senha sintética em ' + file);
} finally {
  await Promise.all([admin.close(),runtime.close()]);
}
