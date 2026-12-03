import {randomUUID,createHmac} from 'node:crypto';
import {join} from 'node:path';
import {test as base,expect,type Page} from '@playwright/test';
import {eq,sql} from 'drizzle-orm';
import {appConfig,databaseConfig,localDirectory} from '../../packages/foundation/src/config.js';
import {connect} from '../../packages/foundation/src/database.js';
import {createAuth} from '../../packages/foundation/src/auth.js';
import {demoCredentials,fixtureIdentity} from '../../packages/foundation/src/seed.js';
import * as schema from '../../packages/foundation/src/schema.js';
import {createPublicFixture} from '../public-fixture.js';
import {selectPublicDay} from '../public-browser-helpers.js';
type Scenario=Awaited<ReturnType<typeof createPublicFixture>>;
const test=base.extend<{scenario:Scenario}>({
 scenario:async({baseURL},use)=>{
  if(!baseURL||new URL(baseURL).hostname!=='127.0.0.1')throw new Error('Use apenas o ambiente local de teste.');
  const admin=connect(databaseConfig('migration',true)),config=appConfig(true),runtime=connect(config.DATABASE_URL);
  try{
    await admin.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE 'public-booking:%'");
    const auth=createAuth(runtime.db,{origin:config.APP_ORIGIN,secret:config.BETTER_AUTH_SECRET,mail:async()=>{}}),{password}=await demoCredentials(localDirectory(),true);
    const actors=await Promise.all(['Profissional Público Demo','Profissional Alternativo Demo'].map(name=>fixtureIdentity(admin.db,auth,{name,email:randomUUID()+'@vista-demo.test'},password)));
    const scenario=await createPublicFixture(admin.db,actors[0]!,actors[1]!);
    try{await use(scenario);}finally{
      await admin.db.update(schema.appointments).set({status:'cancelled'}).where(eq(schema.appointments.organizationId,scenario.clinic.id));
      await admin.db.update(schema.memberships).set({status:'inactive'}).where(eq(schema.memberships.organizationId,scenario.clinic.id));
    }
  }finally{await Promise.all([admin.close(),runtime.close()]);}
 }
});
const next=async(page:Page)=>{await page.getByRole('button',{name:'Continuar',exact:true}).click();};
async function throughProfessional(page:Page,scenario:Scenario,insurance=false,secondary=false){
 await page.getByRole('button',{name:insurance?/^Convênio Encontre/:/^Particular Consulte/}).click();await next(page);
 if(insurance){
  await page.getByRole('button',{name:scenario.provider.name,exact:true}).click();
  await page.getByRole('button',{name:scenario.plan.name,exact:true}).click();
  await page.getByRole('button',{name:scenario.service.name,exact:true}).click();
 }else await page.getByRole('button',{name:'Particular · '+scenario.service.name,exact:true}).click();
 await next(page);await page.getByRole('button',{name:'Profissional · '+(secondary?'Profissional Alternativo Demo':'Profissional Público Demo'),exact:true}).click();await next(page);
}
async function chooseTime(page:Page,scenario:Scenario,time='09:00'){
 await selectPublicDay(page,scenario.day);
 await page.getByRole('group',{name:'Horários disponíveis',exact:true}).getByRole('button',{name:time,exact:true}).click();await next(page);
}
async function identify(page:Page,name:string){
 await page.getByLabel('Nome',{exact:true}).fill(name);await page.getByLabel('Telefone',{exact:true}).fill('(00) 90000-0000');
 await page.getByRole('button',{name:'Revisar reserva',exact:true}).click();
}
const address=(scenario:Scenario)=>'/agendar/'+scenario.clinic.slug;
test('executa seis etapas particular e convênio, descarta respostas antigas e mantém gestão no token atual',async({page,scenario},info)=>{
 test.setTimeout(60000); // Two full journeys plus two controlled real-response races.
 const root='reports/v1.2-aurora-final',device=info.project.name;
 await page.emulateMedia({colorScheme:'light'});await page.goto(address(scenario));
 await expect(page.getByRole('navigation',{name:'Operação da clínica'})).toHaveCount(0);
 await page.screenshot({path:join(root,device+'-light','public-01-modalidade.png')});
 await throughProfessional(page,scenario);
 let release=()=>{},arrived=()=>{},delivered=()=>{};
 const held=new Promise<void>(resolve=>{release=resolve;}),received=new Promise<void>(resolve=>{arrived=resolve;}),completed=new Promise<void>(resolve=>{delivered=resolve;});
 const routePattern='**/api/public/clinics/'+scenario.clinic.slug+'/slots?**';
 let intercepted=false;
 await page.route(routePattern,async route=>{
  if(intercepted||new URL(route.request().url()).searchParams.get('professionalId')!==scenario.primary){await route.continue();return;}
  intercepted=true;const response=await route.fetch();arrived();await held;await route.fulfill({response});delivered();
 });
 try{
  await selectPublicDay(page,scenario.day);await received;
  await page.getByRole('button',{name:'Voltar',exact:true}).click();
  await page.getByRole('button',{name:'Profissional · Profissional Alternativo Demo',exact:true}).click();await next(page);
  await selectPublicDay(page,scenario.day);
  const times=page.getByRole('group',{name:'Horários disponíveis',exact:true});
  await expect(times.getByRole('button',{name:'13:00',exact:true})).toBeVisible();
  release();await completed;await page.unroute(routePattern);
  await expect(times.getByRole('button',{name:'09:00',exact:true})).toHaveCount(0);
  await expect(times.getByRole('button',{name:'13:00',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Escolher outro dia',exact:true}).click();
  await page.screenshot({path:join(root,device+'-light','public-04-calendario.png')});
  await times.getByRole('button',{name:'13:00',exact:true}).click();
  await page.getByRole('button',{name:'Voltar',exact:true}).click();
  await page.getByRole('button',{name:'Profissional · Profissional Alternativo Demo',exact:true}).click();await next(page);
  await expect(times.getByRole('button',{name:'13:00',exact:true})).toHaveAttribute('aria-pressed','true');
  await next(page);
  await identify(page,'Pessoa Particular Aurora');
  await page.getByRole('button',{name:'Voltar',exact:true}).click();
  await expect(page.getByLabel('Nome',{exact:true})).toHaveValue('Pessoa Particular Aurora');
  await page.getByRole('button',{name:'Revisar reserva',exact:true}).click();
  await page.screenshot({path:join(root,device+'-light','public-06-revisao.png')});
  const checker=connect(databaseConfig('migration',true));
  try{expect(await checker.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId,scenario.clinic.id))).toHaveLength(0);}finally{await checker.close();}
  await page.getByRole('button',{name:'Reservar horário',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Confirmado',exact:true})).toBeVisible();
  const direct=await page.getByRole('link',{name:'Gerenciar minha reserva',exact:true}).getAttribute('href');if(!direct)throw new Error('Missing management link.');
  await page.getByRole('link',{name:'Gerenciar minha reserva',exact:true}).click();
  await expect(page.getByText('Profissional Alternativo Demo',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Confirmar presença',exact:true}).click();
  await expect(page.getByText('Presença confirmada.',{exact:true})).toBeVisible();
  await page.screenshot({path:join(root,device+'-light','public-07-reserva.png')});
  await page.emulateMedia({colorScheme:'dark'});await page.goto(address(scenario));
  await throughProfessional(page,scenario,true);await chooseTime(page,scenario,'09:00');await identify(page,'Pessoa Convênio Aurora');
  await expect(page.locator('html')).toHaveAttribute('data-appearance','night');
  await expect(page.getByText('Sua solicitação precisará de aprovação.',{exact:true})).toBeVisible();
  await page.screenshot({path:join(root,device+'-dark','public-06-convenio.png')});
  await page.getByRole('button',{name:'Reservar horário',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Aguardando aprovação',exact:true})).toBeVisible();
  const insured=await page.getByRole('link',{name:'Gerenciar minha reserva',exact:true}).getAttribute('href');if(!insured)throw new Error('Missing management link.');
  await page.getByRole('link',{name:'Gerenciar minha reserva',exact:true}).click();
  await page.screenshot({path:join(root,device+'-dark','public-07-solicitacao.png')});
  // Hold a real response for the old token while the hash switches to the other reservation.
  let releaseView=()=>{},viewArrived=()=>{},viewDelivered=()=>{};
  const gate=new Promise<void>(resolve=>{releaseView=resolve;}),seen=new Promise<void>(resolve=>{viewArrived=resolve;}),done=new Promise<void>(resolve=>{viewDelivered=resolve;});
  const viewPattern='**/api/public/reservations/view';let seenOld=false;
  await page.route(viewPattern,async route=>{
    if(seenOld||route.request().postDataJSON().token!==direct.slice(direct.indexOf('#')+1)){await route.continue();return;}
    seenOld=true;const response=await route.fetch();viewArrived();await gate;await route.fulfill({response});viewDelivered();
  });
  try{
    await page.goto(direct);await seen;await page.goto(insured);
    await expect(page.getByRole('heading',{name:'Aguardando aprovação',exact:true})).toBeVisible();
    releaseView();await done;await page.unroute(viewPattern);
    await expect(page.getByRole('heading',{name:'Aguardando aprovação',exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Confirmado',exact:true})).toHaveCount(0);
  }finally{releaseView();}
  for(const width of info.project.name==='mobile'?[320,360,390,430]:[1280,1440]){
    await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
 }finally{release();}
});
test('dois pacientes disputam a mesma vaga sem sessão administrativa e apenas um recebe confirmação',async({page,scenario})=>{
 const second=await page.context().newPage();
 try{
  await Promise.all([page.goto(address(scenario)),second.goto(address(scenario))]);
  await Promise.all([throughProfessional(page,scenario),throughProfessional(second,scenario)]);
  await Promise.all([chooseTime(page,scenario),chooseTime(second,scenario)]);
  await Promise.all([identify(page,'Paciente Disputa A'),identify(second,'Paciente Disputa B')]);
  const replies=Promise.all([page.waitForResponse(response=>response.url().endsWith('/appointments')&&response.request().method()==='POST'),second.waitForResponse(response=>response.url().endsWith('/appointments')&&response.request().method()==='POST')]);
  await Promise.all([page.getByRole('button',{name:'Reservar horário',exact:true}).click(),second.getByRole('button',{name:'Reservar horário',exact:true}).click()]);
  const statuses=(await replies).map(response=>response.status());expect([...statuses].sort()).toEqual([200,409]);
  const winner=statuses[0]===200?page:second,loser=statuses[0]===409?page:second;
  await expect(winner.getByRole('heading',{name:'Confirmado',exact:true})).toBeVisible();
  await expect(loser.getByRole('alert')).toContainText('não está mais disponível');
  await expect(loser.getByRole('heading',{name:'Confirmado',exact:true})).toHaveCount(0);
  const checker=connect(databaseConfig('migration',true));try{
    expect(await checker.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId,scenario.clinic.id))).toHaveLength(1);
    expect(await checker.db.select().from(schema.patients).where(eq(schema.patients.organizationId,scenario.clinic.id))).toHaveLength(1);
  }finally{await checker.close();}
 }finally{await second.close();}
});
test('recupera gravação após perder a resposta, inclusive com publicação suspensa, sem armazenar identificação no navegador',async({page,scenario})=>{
 await page.goto(address(scenario));await throughProfessional(page,scenario);await chooseTime(page,scenario);await identify(page,'Pessoa Resposta Perdida');
 const target='**/api/public/clinics/'+scenario.clinic.slug+'/appointments';let dropped=false;
 await page.route(target,async route=>{
  if(dropped){await route.continue();return;}dropped=true;const response=await route.fetch();expect(response.status()).toBe(200);await route.abort('failed');
 });
 await page.getByRole('button',{name:'Reservar horário',exact:true}).click();
 await expect(page.getByRole('button',{name:'Verificar a mesma reserva',exact:true})).toBeVisible();
 const checker=connect(databaseConfig('migration',true));
 try{
  const {rows:[before]}=await checker.db.execute<{n:number}>(sql`select count(*)::int n from public.appointment where organization_id=${scenario.clinic.id}`);
  expect(before?.n).toBe(1);
  await checker.db.update(schema.publicBookingSettings).set({active:false}).where(eq(schema.publicBookingSettings.organizationId,scenario.clinic.id));
  if(Date.now()%60000>58000)await page.waitForTimeout(2100);
  const rateKey='public-booking:write:'+createHmac('sha256',appConfig(true).BETTER_AUTH_SECRET).update('127.0.0.1').digest('hex');
  const rateState={count:10,lastRequest:Math.floor(Date.now()/60000)*60000};
  await checker.db.insert(schema.rateLimit).values({key:rateKey,...rateState}).onConflictDoUpdate({target:schema.rateLimit.key,set:rateState});
  const limited=page.waitForResponse(response=>response.url().endsWith('/appointments')&&response.request().method()==='POST');
  await page.getByRole('button',{name:'Verificar a mesma reserva',exact:true}).click();
  expect((await limited).status()).toBe(429);
  await expect(page.getByRole('button',{name:'Verificar a mesma reserva',exact:true})).toBeVisible();
  // Model an older rate bucket; the production limiter itself starts the next window.
  await checker.db.update(schema.rateLimit).set({lastRequest:0}).where(eq(schema.rateLimit.key,rateKey));
  await page.getByRole('button',{name:'Verificar a mesma reserva',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Confirmado',exact:true})).toBeVisible();
  expect(await checker.db.select().from(schema.appointments).where(eq(schema.appointments.organizationId,scenario.clinic.id))).toHaveLength(1);
  expect(await checker.db.select().from(schema.patients).where(eq(schema.patients.organizationId,scenario.clinic.id))).toHaveLength(1);
  const storage=await page.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
  expect(storage).not.toMatch(/Pessoa Resposta Perdida|90000-0000|manageToken/);
 }finally{await checker.close();}
});
