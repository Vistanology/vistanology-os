import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { expect,it,vi } from 'vitest';
import { compareMetaWabas, inspectMeta } from '../packages/foundation/src/meta-readiness.js';
import { metaProfile } from '../packages/foundation/src/omega-secrets.js';
import { metaWebhookProxy } from '../scripts/meta-webhook-proxy.js';

const settings = {
  graphVersion:'v27.0', appId:'10000001', waba:'10000002', phone:'10000003',
  appSecret:'app-secret-sintetico-apenas-local', accessToken:'token-sintetico-apenas-local-de-teste',
};
const scopes = ['whatsapp_business_management','whatsapp_business_messaging'];

it('lê perfis Meta gravados com a lista de templates vazia no formato antigo', () => {
  const profile = metaProfile.parse({ ...settings,credentialRef:'test-local',verifyToken:'v'.repeat(32),
    dataSecret:'d'.repeat(43),templates:null });
  expect(profile.templates).toEqual([]);
});

it('valida vínculo Meta somente por leitura de Graph e retorna indicadores sem credenciais',async () => {
  const transport = vi.fn<typeof fetch>().mockImplementation(async (input,init) => {
    const url = new URL(String(input));
    expect(url.origin).toBe('https://graph.facebook.com');
    expect(init?.method).toBe('GET');
    expect(init?.redirect).toBe('error');
    switch (url.pathname) {
      case '/v27.0/debug_token':
        expect(url.searchParams.get('input_token')).toBe(settings.accessToken);
        return Response.json({ data:{ app_id:settings.appId,is_valid:true,expires_at:0,scopes } });
      case '/v27.0/'+settings.waba: return Response.json({ id:settings.waba });
      case '/v27.0/'+settings.waba+'/subscribed_apps':
        return Response.json({ data:[{ whatsapp_business_api_data:{ id:settings.appId } }] });
      case '/v27.0/'+settings.waba+'/phone_numbers':
        if (url.searchParams.get('after')==='next') return Response.json({ data:[{ id:settings.phone }] });
        return Response.json({ data:[{ id:'10000004' }],paging:{ cursors:{after:'next'},next:'https://example.invalid/leak' } });
      default: throw new Error('rota inesperada');
    }
  });
  const report = await inspectMeta(settings,transport);
  expect(report).toMatchObject({
    token:'verified',expiry:'no-fixed-expiry',scopes:'verified',waba:'verified',phone:'verified',webhookSubscription:'verified',
  });
  expect(JSON.stringify(report)).not.toContain(settings.accessToken);
  expect(transport).toHaveBeenCalledTimes(6);
});

it('interrompe a inspeção diante de app, prazo ou escopo incompatível',async () => {
  for (const variant of [{app_id:'10000008'},{is_valid:false},{expires_at:1},{data_access_expires_at:1},{scopes:[]},{granular_scopes:[
    { scope:scopes[0],target_ids:['10000009'] },
  ]}]) {
    const http = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      data:{ app_id:settings.appId,is_valid:true,expires_at:0,scopes,...variant },
    }));
    const report = await inspectMeta(settings,http);
    expect(report.token==='mismatch' || report.scopes==='mismatch').toBe(true);
    expect(report.waba).toBe('unverified');
    expect(http).toHaveBeenCalledTimes(1);
  }
});

it('identifica a etapa e os códigos da Graph sem propagar mensagens ou exceções externas',async () => {
  const raw = 'texto privado retornado pela Graph';
  const failedToken = await inspectMeta(settings,vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    error:{ code:190,error_subcode:463,message:settings.accessToken,fbtrace_id:raw },
  },{ status:400 })));
  expect(failedToken).toMatchObject({ token:'unavailable',graphFailures:{ token:{ kind:'http',status:400,code:190,subcode:463 } } });
  expect(JSON.stringify(failedToken)).not.toContain(settings.accessToken);
  expect(JSON.stringify(failedToken)).not.toContain(raw);

  const rejected = await inspectMeta(settings,vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    data:{ is_valid:false,error:{ code:190,message:raw } },
  })));
  expect(rejected).toMatchObject({ token:'mismatch',tokenRejection:{ code:190 } });
  expect(JSON.stringify(rejected)).not.toContain(raw);

  const partial = await inspectMeta(settings,vi.fn<typeof fetch>().mockImplementation(async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/debug_token')) return Response.json({ data:{ app_id:settings.appId,is_valid:true,scopes } });
    if (url.pathname.endsWith('/phone_numbers')) return Response.json({ data:[{ id:settings.phone }] });
    if (url.pathname.endsWith('/subscribed_apps')) throw new Error(raw);
    if (url.searchParams.get('fields')==='id,health_status') return new Response(raw);
    return Response.json({ id:settings.waba });
  }));
  expect(partial).toMatchObject({ token:'verified',phone:'verified',webhookSubscription:'unavailable',graphFailures:{
    subscription:{ kind:'network' },messagingHealth:{ kind:'invalid-response' },
  } });
  expect(JSON.stringify(partial)).not.toContain(raw);
});

it('distingue titular do token, atribuição, modo de teste e inscrição de webhook',async () => {
  const business = '10000010', systemUser = '10000011', phoneDisplay = '+1 555 100 2000';
  const config = { ...settings,business,systemUser,phoneDisplay };
  function scenario(other: 'none'|'user'|'waba'|'phone') {
    return vi.fn<typeof fetch>().mockImplementation(async input => {
      const url = new URL(String(input));
      switch (url.pathname) {
        case '/v27.0/debug_token': return Response.json({ data:{
          app_id:settings.appId,user_id:other==='user' ? '10000012' : systemUser,is_valid:true,type:'SYSTEM_USER',
          scopes:[...scopes,'business_management'],
        } });
        case '/v27.0/'+settings.waba: return Response.json({ id:other==='waba' ? '10000090' : settings.waba,health_status:{
          can_send_message:'LIMITED',entities:[
            { entity_type:'WABA',id:settings.waba,can_send_message:'AVAILABLE' },
            { entity_type:'BUSINESS',id:business,can_send_message:'LIMITED',
              errors:[{ error_code:141010,error_description:'descrição privada',possible_solution:'link privado' }] },
          ],
        } });
        case '/v27.0/'+business+'/owned_whatsapp_business_accounts': return Response.json({ data:[{ id:settings.waba }] });
        case '/v27.0/'+business+'/system_users': return Response.json({ data:[{ id:systemUser,role:'ADMIN' }] });
        case '/v27.0/'+settings.waba+'/assigned_users':
          expect(url.searchParams.get('business')).toBe(business);
          return Response.json({ data:[{ id:systemUser }] });
        case '/v27.0/'+settings.waba+'/subscribed_apps': return Response.json({ data:[{ whatsapp_business_api_data:{ id:'10000099' } }] });
        case '/v27.0/'+settings.waba+'/phone_numbers': return Response.json({ data:[{
          id:other==='phone' ? '10000030' : settings.phone,display_phone_number:phoneDisplay,status:'LINKED',account_mode:'SANDBOX',
        }] });
        default: return new Response(null,{ status:404 });
      }
    });
  }
  const configured = await inspectMeta(config,scenario('none'));
  expect(configured).toMatchObject({
    tokenType:'SYSTEM_USER',systemRole:'ADMIN',systemUser:'verified',business:'verified',assignment:'verified',
    phone:'verified',testNumber:'verified',webhookSubscription:'mismatch',messagingHealth:'LIMITED',
  });
  expect(configured.messagingHealthIssues).toEqual([{ entity:'BUSINESS',status:'LIMITED',codes:[141010] }]);
  expect(JSON.stringify(configured)).not.toContain(phoneDisplay);
  expect(JSON.stringify(configured)).not.toContain('privad');
  expect(await inspectMeta(config,scenario('user'))).toMatchObject({ systemUser:'mismatch',waba:'unverified' });
  expect(await inspectMeta(config,scenario('waba'))).toMatchObject({ waba:'mismatch',phone:'unverified' });
  expect(await inspectMeta(config,scenario('phone'))).toMatchObject({ phone:'mismatch',testNumber:'unverified' });
});

it('descobre somente vínculos inequívocos sem selecionar um número comercial automaticamente',async () => {
  const transport = vi.fn<typeof fetch>().mockImplementation(async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/debug_token')) return Response.json({ data:{
      app_id:settings.appId,is_valid:true,scopes,
      granular_scopes:[{ scope:scopes[0],target_ids:[settings.waba] }],
    } });
    if (url.pathname.endsWith('/phone_numbers')) return Response.json({ data:[
      { id:settings.phone,code_verification_status:'VERIFIED' },{ id:'10000004' },
    ] });
    return Response.json({ id:settings.waba,business_verification_status:'verified' });
  });
  const result = await inspectMeta({ ...settings,phone:undefined,waba:undefined },transport);
  expect(result).toMatchObject({ expiry:'unknown',discoveredWaba:settings.waba,businessVerification:'verified',phone:'unverified' });
  expect(result.discoveredPhone).toBeUndefined();
});

it('compara as WABAs pela lista oficial de números e exige ID e número exibido correspondentes',async () => {
  const alternate = '10000052';
  const phoneDisplay = '+1 555 100 2000';
  const profile = { ...settings,phoneDisplay,systemUser:'10000011' };
  const transport = vi.fn<typeof fetch>().mockImplementation(async (input,init) => {
    const url = new URL(String(input));
    expect(init?.method).toBe('GET');
    if (url.pathname.endsWith('/debug_token')) return Response.json({ data:{
      app_id:settings.appId,user_id:'10000012',is_valid:true,type:'USER',scopes,
    } });
    const [, , waba, edge] = url.pathname.split('/');
    if (edge==='phone_numbers') return Response.json({ data:[{ id:settings.phone,
      display_phone_number:waba===alternate ? '1 (555) 100-2000' : '+1 555 100 2999',account_mode:'SANDBOX' }] });
    if (edge==='subscribed_apps') return Response.json({ data:[] });
    return Response.json({ id:waba,health_status:{ can_send_message:'AVAILABLE' } });
  });
  const result = await compareMetaWabas(profile,alternate,transport);
  expect(result.matchingWabas).toEqual([alternate]);
  expect(result.accounts).toMatchObject([
    { waba:settings.waba,readiness:{ phone:'verified',phoneDisplayMatch:'mismatch',testNumber:'mismatch',systemUser:'mismatch' } },
    { waba:alternate,readiness:{ phone:'verified',phoneDisplayMatch:'verified',testNumber:'verified',systemUser:'mismatch' } },
  ]);
  expect(await inspectMeta(profile,transport)).toMatchObject({ phone:'unverified',systemUser:'mismatch' });
  expect(profile.waba).toBe(settings.waba);
  expect(JSON.stringify(result)).not.toContain(phoneDisplay);
});

it('limita ingresso local Meta ao desafio e ao corpo autenticado na rota WhatsApp',async () => {
  const verifyToken = 'verify-token-sintetico-apenas-local';
  const body = '{ "object": "whatsapp_business_account", "entry": [] }';
  const signature = 'sha256='+createHmac('sha256',settings.appSecret).update(body).digest('hex');
  const forward = vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{status:200}));
  const server = metaWebhookProxy({ verifyToken,appSecret:settings.appSecret },forward);
  try {
    server.listen(0,'127.0.0.1'); await once(server,'listening');
    const address = server.address();
    if (!address || typeof address==='string') throw new Error('Gateway não iniciou.');
    const base = 'http://127.0.0.1:'+address.port;
    const route = '/api/webhooks/whatsapp';
    const post = (data:string, auth=signature, type='application/json', path=route) => fetch(base+path,{
      method:'POST',body:data,headers:{'x-hub-signature-256':auth,'content-type':type,'authorization':'external'},
    });
    const query = '?hub.mode=subscribe&hub.challenge=123456&hub.verify_token=';
    for (const path of ['/api/auth','/aline/','/api/webhooks/infinitepay','/api/webhooks/whatsapp/']) {
      expect((await fetch(base+path+query+verifyToken)).status).toBe(404);
    }
    expect((await fetch(base+route,{method:'PUT'})).status).toBe(405);
    expect((await fetch(base+route+query+'wrong')).status).toBe(403);
    expect((await fetch(base+route+query+verifyToken+'&hub.challenge=123456')).status).toBe(403);
    expect((await fetch(base+route+query+verifyToken+'?unexpected=1')).status).toBe(403);
    const challenge = await fetch(base+route+query+verifyToken);
    expect(challenge.status).toBe(200);
    expect(await challenge.text()).toBe('123456');
    expect((await post(body+' ')).status).toBe(401);
    expect((await post(body,signature,'text/plain')).status).toBe(415);
    expect((await post(body,signature,'application/json',route+'?unexpected=1')).status).toBe(404);
    expect((await post('a'.repeat(131_073))).status).toBe(413);
    expect(forward).not.toHaveBeenCalled();
    expect((await post(body)).status).toBe(200);
    expect(forward).toHaveBeenCalledExactlyOnceWith('http://127.0.0.1:3001'+route,expect.objectContaining({
      method:'POST',redirect:'error',headers:{'content-type':'application/json','x-hub-signature-256':signature},
      body:new Uint8Array(Buffer.from(body)),
    }));
    const burst = await Promise.all(Array.from({ length:36 },() => post(body,'invalid')));
    expect(burst.some(response => response.status===429 && response.headers.get('retry-after')==='1')).toBe(true);
    expect(forward).toHaveBeenCalledTimes(1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
