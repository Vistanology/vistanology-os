import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { test,expect,type Page } from '@playwright/test';
import { appConfig,databaseConfig,localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { createAuth } from '../../packages/foundation/src/auth.js';
import { demoCredentials,fixtureIdentity } from '../../packages/foundation/src/seed.js';
import { clinicSettings,memberships } from '../../packages/foundation/src/schema.js';
import { createClinicFixture } from '../clinic-fixture.js';

test('separa categorias e preserva rascunho ao recusar sobrescrita entre dois editores',async({page,baseURL},info)=>{
  if(!baseURL||new URL(baseURL).hostname!=='127.0.0.1')throw new Error('Use apenas o servidor local.');
  const admin=connect(databaseConfig('migration',true)),config=appConfig(true),runtime=connect(config.DATABASE_URL);
  let membershipId='',second:Page|undefined;
  let releaseSave=()=>{};
  try{
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
    const {password}=await demoCredentials(localDirectory(),true),email='settings-ui-'+randomUUID()+'@vista-demo.test';
    const actor=await fixtureIdentity(admin.db,createAuth(runtime.db,{origin:config.APP_ORIGIN,secret:config.BETTER_AUTH_SECRET,mail:async()=>{}}),{name:'Configurações Aurora Demo',email},password);
    const clinic=await createClinicFixture(admin.db,actor);membershipId=clinic.membershipId;
    await admin.db.insert(clinicSettings).values({organizationId:clinic.id,step:7,completedAt:new Date()});
    await page.emulateMedia({colorScheme:'light'});await page.goto('/');
    await page.getByRole('combobox',{name:'Aparência',exact:true}).selectOption('light');
    await page.getByLabel('E-mail',{exact:true}).fill(email);await page.getByLabel('Senha',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    const open=async(target:Page)=>{
      await target.getByRole('button',{name:'Abrir '+clinic.name,exact:true}).click();
      if(info.project.name==='mobile')await target.getByRole('button',{name:'Mais',exact:true}).click();
      await target.getByRole('button',{name:'Configurações do estabelecimento',exact:true}).click();
      await expect(target.getByLabel('Nome do estabelecimento',{exact:true})).toHaveValue(clinic.name);
    };
    await open(page);
    second=await page.context().newPage();await second.goto('/');await open(second);
    const name='Aurora Atualizada '+clinic.id.slice(0,5);
    await page.getByLabel('Nome do estabelecimento',{exact:true}).fill(name);
    await page.getByRole('button',{name:'Salvar configurações',exact:true}).click();
    await expect(page.getByText('Configurações salvas.',{exact:true})).toBeVisible();
    const categories=second.getByRole('navigation',{name:'Categorias de configurações'});
    await categories.getByRole('button',{name:'Contato',exact:true}).click();
    await second.getByLabel('Telefone de contato',{exact:true}).fill('11987654321');
    let receivedSave=()=>{};
    let deliveredSave=()=>{};
    const held=new Promise<void>(resolve=>{releaseSave=resolve;});
    const received=new Promise<void>(resolve=>{receivedSave=resolve;});
    const delivered=new Promise<void>(resolve=>{deliveredSave=resolve;});
    const savePath='**/api/organizations/'+clinic.id+'/clinic/settings';
    await second.route(savePath,async route=>{
      if(route.request().method()!=='PUT'){await route.continue();return;}
      const response=await route.fetch();receivedSave();await held;await route.fulfill({response});deliveredSave();
    });
    await expect(second.getByText('Alterações ainda não salvas.',{exact:true})).toBeVisible();
    await second.getByRole('button',{name:'Salvar configurações',exact:true}).click();
    await received;
    await expect(second.getByLabel('Telefone de contato',{exact:true})).toBeDisabled();
    releaseSave();await delivered;await second.unroute(savePath);
    await expect(second.getByRole('alert')).toContainText('As configurações foram alteradas');
    await expect(second.getByLabel('Telefone de contato',{exact:true})).toHaveValue('11987654321');
    await expect(second.getByRole('button',{name:'Salvar configurações',exact:true})).toBeDisabled();
    await second.screenshot({path:join('reports','v1.2-aurora','e2e',info.project.name,'settings-conflict.png')});
    await second.getByRole('button',{name:'Recarregar configurações',exact:true}).click();
    await expect(second.getByLabel('Telefone de contato',{exact:true})).toHaveValue('');
    await categories.getByRole('button',{name:'Identidade',exact:true}).click();
    await expect(second.getByLabel('Nome do estabelecimento',{exact:true})).toHaveValue(name);
    await categories.getByRole('button',{name:'Contato',exact:true}).click();
    await second.getByLabel('Telefone de contato',{exact:true}).fill('11987654321');
    await second.getByRole('button',{name:'Salvar configurações',exact:true}).click();
    await expect(second.getByText('Configurações salvas.',{exact:true})).toBeVisible();
    await categories.getByRole('button',{name:'Identidade',exact:true}).click();
    await second.getByLabel('Nome do estabelecimento',{exact:true}).fill('');
    await categories.getByRole('button',{name:'Contato',exact:true}).click();
    await second.getByRole('button',{name:'Salvar configurações',exact:true}).click();
    await expect(categories.getByRole('button',{name:'Identidade',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(second.getByLabel('Nome do estabelecimento',{exact:true})).toBeFocused();
    await second.getByLabel('Nome do estabelecimento',{exact:true}).fill(name);
    const persisted=await second.request.get('/api/organizations/'+clinic.id+'/clinic/settings');
    expect(persisted.ok()).toBe(true);expect(await persisted.json()).toMatchObject({name,settings:{contactPhone:'11987654321'}});
    if(info.project.name==='mobile')await second.setViewportSize({width:320,height:844});
    expect(await second.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(info.project.name==='mobile')await second.setViewportSize({width:390,height:844});
    await second.screenshot({path:join('reports','v1.2-aurora','e2e',info.project.name,'settings.png')});
  } finally{
    releaseSave();
    await second?.close();
    if(membershipId)await admin.db.update(memberships).set({status:'inactive'}).where(eq(memberships.id,membershipId));
    await Promise.all([admin.close(),runtime.close()]);
  }
});
