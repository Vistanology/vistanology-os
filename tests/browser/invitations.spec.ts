import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { and, eq } from 'drizzle-orm';
import { appConfig, databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { organizationPermissions } from '../../packages/foundation/src/access.js';
import { demoCredentials, fixtureIdentity } from '../../packages/foundation/src/seed.js';
import * as schema from '../../packages/foundation/src/schema.js';
import { createClinicFixture } from '../clinic-fixture.js';

test('oferece convites fora da operação a papel sem gestão de equipe e respeita revogação no servidor', async ({page,baseURL},info) => {
  if(!baseURL || new URL(baseURL).hostname!=='127.0.0.1') throw new Error('Use apenas o servidor local.');
  const admin=connect(databaseConfig('migration',true)), config=appConfig(true), runtime=connect(config.DATABASE_URL);
  let membershipId='';
  try {
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
    const {password}=await demoCredentials(localDirectory(),true);
    const email='invite-only-'+randomUUID()+'@vista-demo.test';
    const actor=await fixtureIdentity(admin.db,createAuth(runtime.db,{origin:config.APP_ORIGIN,secret:config.BETTER_AUTH_SECRET,mail:async()=>{}}),{name:'Convites Aurora Demo',email},password);
    const clinic=await createClinicFixture(admin.db,actor); membershipId=clinic.membershipId;
    await admin.db.delete(schema.membershipRoles).where(eq(schema.membershipRoles.membershipId,membershipId));
    const [role]=await admin.db.insert(schema.roles).values({organizationId:clinic.id,code:'custom_'+randomUUID(),name:'Apenas convites'}).returning();
    if(!role) throw new Error('Fixture incompleta.');
    await admin.db.insert(schema.membershipRoles).values({organizationId:clinic.id,membershipId,roleId:role.id});
    await admin.db.insert(schema.rolePermissions).values([organizationPermissions.view,organizationPermissions.invite].map(permission=>({organizationId:clinic.id,roleId:role.id,permission})));
    await admin.db.insert(schema.roles).values([{organizationId:clinic.id,code:'professional',name:'Profissional de saúde'},{organizationId:clinic.id,code:'reception',name:'Recepcionista'}]);
    await page.goto('/');
    await page.getByLabel('E-mail',{exact:true}).fill(email);await page.getByLabel('Senha',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    const open=async()=>{await page.getByRole('button',{name:'Abrir '+clinic.name,exact:true}).click();await expect(page.locator('.clinic-panel')).toBeVisible();};
    await open();
    await expect(page.getByText('Convidar para o estabelecimento',{exact:true})).toHaveCount(0);
    if(info.project.name==='mobile') await page.getByRole('button',{name:'Mais',exact:true}).click();
    await expect(page.getByRole('button',{name:'Equipe e cargos',exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'Convidar pessoas',exact:true}).click();
    await expect(page.getByRole('region',{name:'Convites do estabelecimento'})).toBeVisible();
    const recipient='recipient-'+randomUUID()+'@vista-demo.test';
    await page.getByLabel('E-mail do destinatário').fill(recipient);
    await page.getByRole('button',{name:'Criar convite',exact:true}).click();
    await expect(page.getByRole('status')).toContainText('Convite criado.');
    const saved=await admin.db.select().from(schema.invitations).where(and(eq(schema.invitations.organizationId,clinic.id),eq(schema.invitations.email,recipient)));
    expect(saved).toHaveLength(1);expect(saved[0]?.createdBy).toBe(actor);
    await admin.db.delete(schema.rolePermissions).where(and(eq(schema.rolePermissions.roleId,role.id),eq(schema.rolePermissions.permission,organizationPermissions.invite)));
    const denied=await page.request.post('/api/organizations/'+clinic.id+'/invitations',{headers:{origin:config.APP_ORIGIN},data:{email:'denied@vista-demo.test',role:'professional'}});
    expect(denied.status()).toBe(403);
    await page.reload();await open();
    if(info.project.name==='mobile') await page.getByRole('button',{name:'Mais',exact:true}).click();
    await expect(page.getByRole('button',{name:'Convidar pessoas',exact:true})).toHaveCount(0);
  } finally {
    if(membershipId) await admin.db.update(schema.memberships).set({status:'inactive'}).where(eq(schema.memberships.id,membershipId));
    await Promise.all([admin.close(),runtime.close()]);
  }
});
