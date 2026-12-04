import { once } from 'node:events';
import { expect,it } from 'vitest';
import { infinitePayWebhookProxy } from '../scripts/infinitepay-webhook-proxy.js';
import { cloudEvents,whatsAppCloud } from '../packages/foundation/src/whatsapp-cloud.js';

it('encaminha o webhook InfinitePay pelo caminho exato sem encaminhar cabeçalhos externos',async () => {
  const connection='44e96e37-161e-4e32-a702-2c4a07fa5c0b', routeToken='d'.repeat(64);
  const route='/api/webhooks/infinitepay/'+connection+'/'+routeToken;
  const seen:unknown[]=[];
  const server=infinitePayWebhookProxy({connection,routeToken},async (url,init) => {
    seen.push([url,init?.headers,init?.redirect]); return new Response(null,{status:200});
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  if (!address || typeof address==='string') throw new Error('Gateway indisponível');
  const base='http://127.0.0.1:'+address.port;
  try {
    for (const path of ['/api/health','/api/auth',route.slice(0,-1),route+'?redirect=x']) {
      expect((await fetch(base+path,{method:'POST'})).status).toBe(404);
    }
    expect((await fetch(base+route)).status).toBe(405);
    const post=(body:string)=>fetch(base+route,{method:'POST',body,headers:{'content-type':'application/json',authorization:'inbound-test'}});
    expect((await post('a'.repeat(16385))).status).toBe(413);
    expect((await post('{}')).status).toBe(200);
    expect(seen).toEqual([['http://127.0.0.1:3001'+route,{'content-type':'application/json'},'error']]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});

it('interpreta o webhook Meta sem número e direciona texto simulado pelo campo recipient',async () => {
  const phone='15555551234', bsuid='US.13491208655302741918';
  const events=cloudEvents({object:'whatsapp_business_account',entry:[{id:'12345678',changes:[{field:'messages',value:{
    metadata:{phone_number_id:phone},
    messages:[{id:'wamid.bsuid',timestamp:'1760000000',from_user_id:bsuid,type:'text',text:{body:'Olá'}}],
    statuses:[{id:'wamid.status',timestamp:'1760000000',recipient_user_id:bsuid,status:'delivered'}],
  }}]}]});
  expect(events[0]?.messages[0]?.from).toBe(bsuid);
  expect(events[0]?.statuses[0]?.recipient_id).toBe(bsuid);
  const send=whatsAppCloud({graphVersion:'v27.0',accessToken:'a'.repeat(40),templates:[]},phone,async (_url,init)=>{
    expect(JSON.parse(String(init?.body))).toEqual({
      messaging_product:'whatsapp',recipient_type:'individual',recipient:bsuid,type:'text',text:{body:'Olá',preview_url:false},
    });
    return Response.json({messages:[{id:'wamid.sent'}]});
  });
  await expect(send(bsuid,{kind:'text',text:'Olá',serviceWindow:true})).resolves.toBe('wamid.sent');
});
