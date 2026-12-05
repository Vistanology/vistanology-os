import { createHash, createHmac, randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import { appConfig, connect, createAuth, databaseConfig, localDirectory, payDatabaseConfig, saveSchedulingPolicy } from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { acceptPaymentEvent } from '../packages/foundation/src/pay.js';
import { SimulatedPixProvider } from '../packages/foundation/src/pay-simulator.js';
import { processPayJob } from '../packages/foundation/src/pay-worker.js';
import { changeHandoff, notifyReceptionBooking, readHandoff } from '../packages/foundation/src/reception-handoff.js';
import { whatsAppCloud } from '../packages/foundation/src/whatsapp-cloud.js';
import { processWhatsAppJob } from '../packages/foundation/src/whatsapp-channel.js';
import { wapiBinding,wapiTransport,wapiWebhookPath } from '../packages/foundation/src/wapi.js';
import { openReception, readReception, receptionTurn } from '../packages/foundation/src/reception-engine.js';
import type { ReceptionAction } from '../packages/foundation/src/reception-engine.js';
import { demoCredentials, fixtureIdentity } from '../packages/foundation/src/seed.js';
import { createPublicFixture } from './public-fixture.js';

const config = appConfig(true);
const runtime = connect(config.DATABASE_URL);
const admin = connect(databaseConfig('migration', true));
const pay = connect(payDatabaseConfig(true));
const worker = connect(databaseConfig('worker',true));
const auth = createAuth(runtime.db, { origin: config.APP_ORIGIN, secret: config.BETTER_AUTH_SECRET, mail: async () => {} });
const meta = { appSecret:'app-secret-sintetico-apenas-local',verifyToken:'verify-token-sintetico-apenas-local' };
const api = createServer({ db: runtime.db, auth, origin: config.APP_ORIGIN, publicSecret: config.BETTER_AUTH_SECRET, whatsApp: meta });
const secret = config.BETTER_AUTH_SECRET;
let owner: string, visitor: string;
const cleanup = new Set<string>();
const trace = randomUUID;

beforeAll(async () => {
  await runMigrations(admin.db);
  const { password } = await demoCredentials(localDirectory(), true);
  [owner, visitor] = await Promise.all(['Titular', 'Equipe'].map(name => fixtureIdentity(admin.db, auth, {
    name: name + ' recepção sintética', email: trace() + '@vista-demo.test',
  }, password))) as [string, string];
});
afterEach(async () => {
  for (const id of cleanup) await admin.db.execute(sql`update pay_job set completed_at=clock_timestamp()
    where organization_id=${id} and completed_at is null`);
  for (const id of cleanup) await admin.db.execute(sql`update reception_booking_notice set completed_at=clock_timestamp()
    where organization_id=${id} and completed_at is null`);
  cleanup.clear();
});
afterAll(async () => { await api.close(); await Promise.all([admin.close(), runtime.close(), pay.close(), worker.close()]); });

async function setup() {
  const f = await createPublicFixture(admin.db, owner, visitor);
  cleanup.add(f.clinic.id);
  await admin.db.execute(sql`insert into reception_profile(organization_id,enabled,publish_prices,publish_address)
    values(${f.clinic.id},true,true,true)`);
  await admin.db.execute(sql`update clinic_settings set address='Rua de Teste, 42' where organization_id=${f.clinic.id}`);
  const connection = trace(), token = trace()+trace(), provider = new SimulatedPixProvider('reception-' + connection);
  await admin.db.execute(sql`insert into pay_connection(id,organization_id,provider,environment,account_ref,credential_ref,webhook_digest,enabled)
    values(${connection},${f.clinic.id},'simulated','local',${provider.owner},'test',${createHash('sha256').update(token).digest('hex')},true)`);
  await saveSchedulingPolicy(runtime.db, owner, f.clinic.id, f.service.id, {
    automatic: true, requiresEvaluation: false, allowUnknownTotal: false, holdMinutes: 15, depositMode: 'fixed', depositValue: 5000,
  }, trace());
  const chat = await openReception(runtime.db, f.clinic.slug, 'web', secret);
  const turn = (action: ReceptionAction, key = trace()) => receptionTurn(runtime.db, f.clinic.slug, chat.token, 'web', action, {
    key, secret, network: trace(), trace: trace(),
  });
  const view = () => readReception(runtime.db, f.clinic.slug, chat.token, 'web', secret, trace());
  return { f, chat, turn, view, process: () => processPayJob(pay.db, job => {
    expect(job.id).toBe(connection);
    return provider;
  }), provider, receive: async (charge: string) => {
    provider.receive(charge);
    await acceptPaymentEvent(runtime.db, connection, token, { id: trace(), event: 'PAYMENT_RECEIVED', payment: { id: charge } });
  }};
}

it('orquestra catálogo, horários, pré-reserva e Vista Pay sem acreditar em texto de pagamento', async () => {
  const r = await setup();
  expect(await r.turn({ kind: 'text', text: 'Onde fica?' })).toMatchObject({ message: 'Rua de Teste, 42' });
  const list = await r.turn({ kind: 'text', text: 'Quero marcar um procedimento' });
  expect(list.options).toHaveLength(2);
  expect(list.options?.every(option => !option.includes('interno'))).toBe(true);
  expect(await r.turn({ kind: 'text', text: '1' })).toMatchObject({ input: 'date' });
  expect((await r.turn({ kind: 'text', text: 'Quanto custa?' })).message).toContain('237,89');
  expect((await r.turn({ kind: 'date', date: r.f.day })).options?.length).toBeGreaterThan(0);
  expect(await r.turn({ kind: 'choice', number: 1 })).toMatchObject({ input: 'identity' });
  const identity = { kind: 'identity' as const, consent: true as const, name: 'Pessoa de Teste', phone: '(00) 90000-0831' };
  const key = trace();
  const answers = await Promise.all([r.turn(identity,key),r.turn(identity,key)]);
  expect(answers.map(x => x.replayed).sort()).toEqual([false,true]);
  expect(await r.turn({ kind: 'text', text: 'Já paguei, confirme agora meu Pix' })).toMatchObject({ state: 'waiting_payment' });
  const before = await r.view();
  expect(before.reservation?.status).toBe('pending');
  expect(before.payment?.amountCents).toBe(5000);
  await r.process();
  await admin.db.execute(sql`update pay_job set available_at=clock_timestamp() where intent_id=${before.payment?.id}`);
  await r.process();
  expect((await r.view()).payment?.pix?.copyPaste).toMatch(/^SIMULADO/);
  const charge = [...r.provider.charges.keys()][0]!;
  await r.receive(charge);
  await r.process();
  expect(await r.view()).toMatchObject({ reservation: { status: 'confirmed' }, payment: { state: 'received' } });
  await expect.poll(async () => {
    await notifyReceptionBooking(worker.db);
    return (await r.view()).messages.some(item => item.message==='Seu horário foi confirmado.');
  }, { interval:50,timeout:4000 }).toBe(true);
  expect((await r.view()).state).toBe('automated');
  expect(await r.turn({ kind: 'text', text: 'Meu agendamento?' })).toMatchObject({ message: 'Seu horário está confirmado.' });
  const history = (await admin.db.execute<{ count: number }>(sql`select count(*)::int as count from reception_conversation_message
    where conversation_id=${r.chat.id} and message_key=${key}`)).rows[0];
  expect(history?.count).toBe(1);
});

it('restringe a sessão a clínica, origem e canal e encaminha perguntas clínicas', async () => {
  const a = await setup(), b = await setup();
  await expect(readReception(runtime.db, b.f.clinic.slug, a.chat.token, 'web', secret, trace())).rejects.toThrow();
  await expect(readReception(runtime.db, a.f.clinic.slug, a.chat.token, 'whatsapp', secret, trace())).rejects.toThrow();
  const path = '/api/public/v1/clinics/' + a.f.clinic.slug + '/reception/messages';
  const payload = { token: a.chat.token, key: trace(), action: { kind: 'text', text: 'Qual tratamento indicado para dor?' } };
  expect((await api.inject({ method:'POST',url:path,payload })).statusCode).toBe(403);
  const response = await api.inject({ method:'POST',url:path,payload,headers:{origin:config.APP_ORIGIN} });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ state: 'waiting_professional' });
  expect(await a.turn({ kind:'catalog' })).toMatchObject({ state: 'waiting_professional' });
  const stored = (await admin.db.execute<{ context_ciphertext: string }>(sql`
    select context_ciphertext from reception_conversation where id=${a.chat.id}`)).rows[0];
  expect(stored?.context_ciphertext).not.toContain(a.chat.token);
});

it('identifica a cliente em duas mensagens do WhatsApp sem publicar nome ou telefone no histórico',async () => {
  const { f } = await setup();
  const chat = await openReception(runtime.db,f.clinic.slug,'whatsapp',secret);
  const turn = (text:string) => receptionTurn(runtime.db,f.clinic.slug,chat.token,'whatsapp',{ kind:'text',text },{
    key:trace(),secret,network:trace(),trace:trace(),
  });
  await turn('Quero marcar um horário');
  await turn('1');
  expect((await turn(f.day)).options?.length).toBeGreaterThan(0);
  expect(await turn('1')).toMatchObject({ step:'identity',message:'Qual é o seu nome para a reserva?' });
  const name = 'Pessoa Omega Sintética', phone = '(00) 90000-0456';
  expect(await turn(name)).toMatchObject({ step:'identity_phone' });
  expect(await turn('texto indefinido')).toMatchObject({ step:'identity_phone' });
  expect(await turn(phone)).toMatchObject({ state:'waiting_payment' });
  const view = await readReception(runtime.db,f.clinic.slug,chat.token,'whatsapp',secret,trace());
  expect(view.reservation?.status).toBe('pending');
  const result = await admin.db.execute(sql`select input_label, response from reception_conversation_message where conversation_id=${chat.id}`);
  expect(JSON.stringify(result.rows)).not.toContain(name);
  expect(JSON.stringify(result.rows)).not.toContain(phone);
});

it('serializa atendimento humano e retorna a automação somente após comando autorizado', async () => {
  const a = await setup(), b = await setup();
  await a.turn({ kind:'handoff' });
  await expect(readHandoff(runtime.db, owner, b.f.clinic.id, a.chat.id)).rejects.toThrow();
  await expect(changeHandoff(runtime.db, visitor, a.f.clinic.id, a.chat.id, { action:'take',key:trace() }, secret, trace())).rejects.toThrow();
  const staff = (input: Parameters<typeof changeHandoff>[4]) =>
    changeHandoff(runtime.db, owner, a.f.clinic.id, a.chat.id, input, secret, trace());
  await expect(staff({ action:'take',key:trace() })).resolves.toMatchObject({ state:'human' });
  await expect(a.turn({ kind:'catalog' })).resolves.toMatchObject({ state:'human',message:'' });
  const reply = { action:'send' as const,key:trace(),message:'Olá, sou da equipe da clínica.' };
  await Promise.all([staff(reply),staff(reply)]);
  const open = await a.view();
  expect(open).toMatchObject({ state:'human' });
  expect(open.messages).toEqual(expect.arrayContaining([expect.objectContaining({ sender:'staff',message:reply.message })]));
  expect((await readHandoff(runtime.db, owner, a.f.clinic.id, a.chat.id))).toMatchObject({ state:'human',ownerId:owner });
  await expect(staff({ action:'resume',key:trace() })).resolves.toMatchObject({ state:'automated' });
  await expect(a.turn({ kind:'catalog' })).resolves.toMatchObject({ state:'waiting_customer' });
});

it('recebe webhooks Meta assinados, vincula ao tenant e envia com transporte simulado e consentimento', async () => {
  const r = await setup();
  const waba = String(Math.floor(Math.random()*1e11)+1e11);
  const phone = String(Math.floor(Math.random()*1e11)+1e11);
  const sender = '00000000998';
  const route = '/api/webhooks/whatsapp';
  const body = (value: object, id = waba) => JSON.stringify({
    object:'whatsapp_business_account',entry:[{id,changes:[{field:'messages',value:{metadata:{phone_number_id:phone},...value}}]}],
  });
  const sign = (message: string) => 'sha256=' + createHmac('sha256',meta.appSecret).update(message).digest('hex');
  const post = (payload: string, signature = sign(payload)) => api.inject({
    method:'POST',url:route,headers:{'content-type':'application/json','x-hub-signature-256':signature},payload,
  });
  const now = Math.floor(Date.now()/1000);
  const message = (id: string, text: string, time = now, account = waba) =>
    body({ messages:[{id,from:sender,timestamp:String(time),type:'text',text:{body:text}}] },account);
  const counts = () => admin.db.execute<{ inbox: number; outbound: number }>(sql`
    select (select count(*)::int from whatsapp_inbox where organization_id=${r.f.clinic.id}) as inbox,
      (select count(*)::int from whatsapp_outbox where organization_id=${r.f.clinic.id}) as outbound`).then(x => x.rows[0]);
  const queue = () => admin.db.execute<{status:string;attempts:number}>(sql`
    select status,attempts from whatsapp_outbox where organization_id=${r.f.clinic.id} order by available_at,id`).then(x => x.rows);
  const binding = trace();
  await admin.db.execute(sql`insert into whatsapp_binding(id,organization_id,waba,phone_number,credential_ref,environment,enabled)
    values(${binding},${r.f.clinic.id},${waba},${phone},'graph-fixture','local',true)`);
  const verify = await api.inject({ method:'GET',url:route,query:{
    'hub.mode':'subscribe','hub.verify_token':meta.verifyToken,'hub.challenge':'20261',
  } });
  expect(verify.statusCode).toBe(200);
  expect(verify.body).toBe('20261');
  expect((await post(message('wamid.test1','olá'),sign('outro'))).statusCode).toBe(401);
  expect((await post(message('wamid.tenant','olá',now,'1234567899'))).statusCode).toBe(200);
  expect(await counts()).toEqual({ inbox:0,outbound:0 });
  const first = message('wamid.test1','olá');
  expect((await Promise.all([post(first),post(first)])).map(x => x.statusCode)).toEqual([200,200]);
  expect(await counts()).toEqual({ inbox:1,outbound:1 });

  const captured: string[] = [];
  let throttled = true;
  const transport: typeof fetch = async (url,init) => {
    expect(url).toBe('https://graph.facebook.com/v27.0/' + phone + '/messages');
    const dto = JSON.parse(String(init?.body)) as { to:string; text:{body:string} };
    expect(dto.to).toBe(sender);
    if (throttled) { throttled = false; return new Response(null,{ status:429 }); }
    captured.push(dto.text.body);
    return Response.json({ messages:[{id:'wamid.out'+captured.length}] });
  };
  const resolver = () => whatsAppCloud({ graphVersion:'v27.0',accessToken:'transporte-sintetico-ja-validado-localmente',templates:[] },phone,transport);
  const send = () => processWhatsAppJob(worker.db,secret,resolver);
  expect(await send()).toBe('processed');
  expect(await queue()).toMatchObject([{ status:'queued',attempts:1 }]);
  await admin.db.execute(sql`update whatsapp_outbox set available_at=clock_timestamp() where binding_id=${binding}`);
  expect(await send()).toBe('processed');
  expect(captured[0]).toContain('ACEITO');
  expect((await post(message('wamid.test2','ACEITO',now+1))).statusCode).toBe(200);
  await send();
  expect((await post(message('wamid.test3','Quero agendar',now+2))).statusCode).toBe(200);
  await send();
  expect(captured[2]).toContain('Consulta demonstrativa');
  const read = body({ statuses:[{ id:'wamid.out3',status:'read',timestamp:String(now),recipient_id:sender }] });
  const sent = body({ statuses:[{ id:'wamid.out3',status:'sent',timestamp:String(now),recipient_id:sender }] });
  await post(read);
  await post(sent);
  expect((await queue()).some(j => j.status==='read')).toBe(true);
  await post(message('wamid.test4','Quero falar com a equipe',now+3));
  await post(message('wamid.test5','PARAR',now+4));
  expect(await send()).toBe('idle');
  expect((await queue()).some(j => j.status==='suppressed')).toBe(true);
  expect(captured).toHaveLength(3);
});

it.each(['Meta','W-API'])('percorre o piloto %s com fila restrita, agenda, recebimento e atendimento humano',async provider => {
  const r = await setup();
  const ids = () => String(Math.floor(Math.random()*1e11)+1e11);
  const isWapi = provider==='W-API';
  const wapi = { instanceId:trace().replace(/-/g,'').slice(0,18).toUpperCase().match(/.{6}/g)!.join('-'),
    token:'token-wapi-inteiramente-sintetico',connectedNumber:ids(),pilotRecipient:'00000000897',
    pilotLid:'98213148000897@lid',windowEnd:Date.now()+840_000,webhookSecret:'gateway-wapi-sintetico',dataSecret:secret };
  const pilot = isWapi ? { ...wapi,...wapiBinding(wapi) } : { waba:ids(),phone:ids(),credentialRef:'nexus-fixture',pilotRecipient:'00000000897' };
  const other = '00000000898';
  let stopped = false;
  const server = createServer({ db:runtime.db,auth,origin:config.APP_ORIGIN,publicSecret:secret,
    wapi:isWapi ? { ...wapi,active:() => !stopped,stop:() => { stopped=true; } } : undefined,whatsApp:isWapi ? undefined : {
    ...meta,allowLive:true,binding:{ waba:pilot.waba,phone:pilot.phone,recipient:pilot.pilotRecipient },
  } });
  const unscoped = createServer({ db:runtime.db,auth,origin:config.APP_ORIGIN,publicSecret:secret,whatsApp:{
    ...meta,allowLive:true,binding:pilot,
  } });
  const route = '/api/webhooks/whatsapp';
  const binding = trace();
  const now = Math.floor(Date.now()/1000)-30;
  const sign = (body:string) => 'sha256='+createHmac('sha256',meta.appSecret).update(body).digest('hex');
  const sendEvent = async (content:object, to=server, waba=pilot.waba,phone=pilot.phone) => {
    const body = JSON.stringify({ object:'whatsapp_business_account',entry:[{ id:waba,
      changes:[{ field:'messages',value:{ metadata:{phone_number_id:phone},...content } }],
    }] });
    return to.inject({ method:'POST',url:route,headers:{ 'content-type':'application/json','x-hub-signature-256':sign(body) },payload:body });
  };
  let sequence = 0;
  const inbound = (text:string,from=pilot.pilotRecipient,when=now+sequence,id=trace()) => ({
    messages:[{ id,from,timestamp:String(when),type:'text',text:{ body:text } }],
  });
  const responses: {id:string;body:string}[] = [];
  const wapiPost = (payload:object, key=wapi.webhookSecret) => server.inject({ method:'POST',url:wapiWebhookPath,
    headers:{ 'content-type':'application/json','x-vista-wapi-gateway':key },payload });
  const wapiMessage = (text:string,from=wapi.pilotRecipient,when=now+sequence,messageId=trace()) => ({
    event:'webhookReceived',instanceId:wapi.instanceId,connectedPhone:wapi.connectedNumber,isGroup:false,fromMe:false,
    moment:when,messageId,chat:{ id:from===wapi.pilotRecipient ? wapi.pilotLid : from },sender:{ id:from,senderLid:wapi.pilotLid },
    msgContent:{ extendedTextMessage:{text} },
  });
  const bridge = (text:string,when=now+sequence,id=trace()) => isWapi
    ? wapiPost(wapiMessage(text,wapi.pilotRecipient,when,id)) : sendEvent(inbound(text,pilot.pilotRecipient,when,id));
  const sendWapi = wapiTransport(wapi,async (input,init) => {
    const target = new URL(String(input));
    expect(target.origin).toBe('https://api.w-api.app');
    expect(target.searchParams.get('instanceId')).toBe(wapi.instanceId);
    if (init?.method==='GET') return Response.json({ instanceId:wapi.instanceId,connected:true,connectedPhone:wapi.connectedNumber });
    const item = JSON.parse(String(init?.body)) as { phone:string;message:string };
    expect(item.phone).toBe(wapi.pilotLid);
    const id = 'wapi.nexus.'+trace();
    responses.push({ id,body:item.message });
    return Response.json({ instanceId:wapi.instanceId,messageId:id,insertedId:trace() });
  });
  const resolve = () => isWapi ? sendWapi : whatsAppCloud({ graphVersion:'v25.0',accessToken:'credencial-inteiramente-sintetica-para-teste',templates:[] },
    pilot.phone,async (_,init) => {
      const item = JSON.parse(String(init?.body)) as { to:string;text:{ body:string } };
      expect(item.to).toBe(pilot.pilotRecipient);
      const id = 'wamid.nexus.'+trace();
      responses.push({id,body:item.text.body});
      return Response.json({ messages:[{id}] });
    },pilot.pilotRecipient);
  const drain = () => processWhatsAppJob(worker.db,secret,resolve,true,pilot);
  async function turn(text:string) {
    sequence++;
    expect((await bridge(text)).statusCode).toBe(200);
    expect(await drain()).toBe('processed');
    return responses.at(-1)!;
  }
  try {
    await admin.db.execute(sql`insert into whatsapp_binding(id,organization_id,waba,phone_number,credential_ref,environment,enabled)
      values(${binding},${r.f.clinic.id},${pilot.waba},${pilot.phone},${pilot.credentialRef},'live',true)`);
    if (isWapi) {
      expect((await wapiPost(wapiMessage('Oi'),'wrong')).statusCode).toBe(401);
      for (const ignored of [
        { instanceId:'OTHER0-OTHER0-OTHER0' },{ connectedPhone:ids() },{ fromMe:true },{ isGroup:true },
        { sender:{id:other},chat:{id:other} },{ sender:{id:'89888844445555@lid'},chat:{id:'89888844445555@lid'} },
      ]) expect((await wapiPost({ ...wapiMessage('Oi'),...ignored })).statusCode).toBe(200);
    } else {
      expect((await sendEvent(inbound('Oi'),server,ids())).statusCode).toBe(200);
      expect((await sendEvent(inbound('Oi'),server,pilot.waba,ids())).statusCode).toBe(200);
      expect((await sendEvent(inbound('Oi',other))).statusCode).toBe(200);
    }
    const storedCount = () => admin.db.execute<{ count:number }>(sql`select count(*)::int as count from whatsapp_inbox
      where binding_id=${binding}`).then(result => result.rows[0]?.count);
    expect(await storedCount()).toBe(0);
    if (!isWapi) await sendEvent(inbound('Oi',other),unscoped);
    expect(await drain()).toBe('idle');
    expect((await turn('Oi')).body).toContain('ACEITO');
    await turn('ACEITO');
    expect((await turn('Oi, tudo bem?')).body).toContain('recepção virtual');
    expect((await turn('Tem horário amanhã?')).body).toContain('Consulta demonstrativa');
    expect((await turn('1')).body).toMatch(/horário/);
    expect((await turn(r.f.day.split('-').reverse().join('/'))).body).toContain('Escolha um horário');
    await bridge('1',now-10);
    expect(await drain()).toBe('idle');
    expect((await turn('1')).body).toContain('seu nome');
    await turn('Pessoa Nexus Sintética');
    const duplicateId = trace(), chosenAt = now+(++sequence);
    await Promise.all([bridge('(00) 90000-1542',chosenAt,duplicateId),bridge('(00) 90000-1542',chosenAt,duplicateId)]);
    expect(await drain()).toBe('processed');
    expect(responses.at(-1)?.body).toContain('Pré-reserva criada');
    expect(await drain()).toBe('idle');
    const { rows:[intent] } = await admin.db.execute<{ id:string;state:string }>(sql`select id,state from pay_intent where organization_id=${r.f.clinic.id}`);
    expect(intent?.state).toBe('requested');
    expect((await turn('Já paguei')).body).not.toContain('está confirmado');
    await r.process();
    await admin.db.execute(sql`update pay_job set available_at=clock_timestamp() where intent_id=${intent?.id}`);
    await r.process();
    const charge = [...r.provider.charges.keys()][0];
    if (!charge) throw new Error('Cobrança sintética ausente.');
    await r.receive(charge);
    await r.process();
    const confirmation = await turn('Minha reserva');
    expect(confirmation.body).toContain('está confirmado');
    if (isWapi) await wapiPost({ ...wapiMessage(''),event:'webhookDelivery',fromApi:true,messageId:confirmation.id });
    else await sendEvent({ statuses:[{ id:confirmation.id,status:'failed',timestamp:String(now+sequence),recipient_id:pilot.pilotRecipient }] });
    const delivery = await admin.db.execute<{ status:string }>(sql`select status from whatsapp_outbox where external_ref=${confirmation.id}`);
    expect(delivery.rows[0]?.status).toBe(isWapi ? 'sent' : 'failed');
    expect((await turn('Quero falar com a Aline')).body).toContain('equipe');
    const { rows:[thread] } = await admin.db.execute<{ conversation_id:string }>(sql`
      select conversation_id from whatsapp_contact where binding_id=${binding} and conversation_id is not null`);
    expect(thread?.conversation_id).toBeTruthy();
    await changeHandoff(runtime.db,owner,r.f.clinic.id,thread!.conversation_id,{ action:'take',key:trace() },secret,trace());
    await bridge('Preciso remarcar',now+(++sequence));
    expect(await drain()).toBe('idle');
    await changeHandoff(runtime.db,owner,r.f.clinic.id,thread!.conversation_id,{ action:'send',key:trace(),message:'Vamos conferir sua reserva.' },secret,trace());
    expect(await drain()).toBe('processed');
    expect(responses.at(-1)?.body).toBe('Vamos conferir sua reserva.');
    await changeHandoff(runtime.db,owner,r.f.clinic.id,thread!.conversation_id,{ action:'resume',key:trace() },secret,trace());
    expect((await turn('Minha reserva')).body).toContain('está confirmado');
    const ledger = await admin.db.execute<{ count:number }>(sql`select count(*)::int as count from pay_ledger
      where intent_id=${intent?.id} and kind='receipt'`);
    expect(ledger.rows[0]?.count).toBe(1);
    if (isWapi) {
      await bridge('Minha reserva',now+(++sequence));
      await admin.db.execute(sql`update whatsapp_outbox set available_at=clock_timestamp()-interval '20 minutes'
        where binding_id=${binding} and status='queued'`);
      expect(await drain()).toBe('idle');
      while (responses.length<24) await turn('Minha reserva');
      await bridge('Minha reserva',now+(++sequence));
      expect(await drain()).toBe('idle');
      expect(responses).toHaveLength(24);
      expect((await wapiPost({ event:'webhookDisconnected',instanceId:wapi.instanceId,disconnected:true,moment:now+sequence })).statusCode).toBe(200);
      expect((await bridge('Oi')).statusCode).toBe(403);
    }
  } finally {
    await Promise.all([server.close(),unscoped.close()]);
    await admin.db.execute(sql`update whatsapp_outbox set status='suppressed' where binding_id=${binding} and status='queued'`);
  }
});
