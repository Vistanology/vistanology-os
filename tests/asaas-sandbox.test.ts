import { expect, it } from 'vitest';
import { asaasSandbox } from '../packages/foundation/src/pay-asaas.js';

const syntheticKey = '$aact_hmlg_contrato_sintetico';
const charge = {
  id: 'pay_sintetico', externalReference: 'vista-pay-teste', billingType: 'PIX', value: 50.19, netValue: 49.20,
  status: 'RECEIVED', pixTransaction: 'pix_sintetico', paymentDate: '2026-12-04',
};

function fixture(responses: { value: unknown; status?: number }[]) {
  const requests: { url: URL; method: string | undefined; headers: Headers; body: BodyInit | null | undefined; redirect?: RequestRedirect }[] = [];
  const http: typeof fetch = async (input, options) => {
    requests.push({ url: new URL(String(input)), method: options?.method, headers: new Headers(options?.headers),
      body: options?.body, redirect: options?.redirect });
    const next = responses.shift();
    if (!next) throw new Error('Contrato de transporte sem resposta sintética.');
    return Response.json(next.value, { status: next.status ?? 200 });
  };
  return { requests, adapter: asaasSandbox(syntheticKey, 'cus_sintetico', http) };
}

it('usa exclusivamente endpoints Asaas Sandbox v3 com centavos exatos e verifica carteira e QR', async () => {
  const { adapter, requests } = fixture([
    {value:{data:[{id:'wallet_sintetica'}]}},
    {value:{...charge,status:'PENDING',pixTransaction:null}},
    {value:charge},
    {value:{encodedImage:'YXNhYXM=',payload:'Pix-sintetico',expirationDate:'2026-12-05 08:30:00'}},
    {value:{data:[charge],hasMore:false}},
    {value:{id:charge.id,deleted:true}},
  ]);
  expect(await adapter.account()).toBe('wallet_sintetica');
  await adapter.create({externalReference:charge.externalReference,amountCents:5019,holdDeadline:new Date('2026-12-05T01:00:00Z')});
  expect(await adapter.retrieve(charge.id)).toMatchObject({status:'received',amountCents:5019,netCents:4920,
    receiptRef:'pix_sintetico',paidAt:null,paidDate:'2026-12-04'});
  expect(await adapter.qr(charge.id)).toMatchObject({copyPaste:'Pix-sintetico',expiresAt:'2026-12-05T11:30:00.000Z'});
  expect(await adapter.find(charge.externalReference)).toHaveLength(1);
  expect(await adapter.cancel(charge.id)).toBe(true);
  expect(requests.map(({method,url})=>[method,url.pathname])).toEqual([
    ['GET','/v3/wallets/'],['POST','/v3/payments'],['GET','/v3/payments/pay_sintetico'],
    ['GET','/v3/payments/pay_sintetico/pixQrCode'],['GET','/v3/payments'],['DELETE','/v3/payments/pay_sintetico'],
  ]);
  expect(requests.every(({url,headers,redirect})=>url.origin==='https://api-sandbox.asaas.com'
    && headers.get('access_token')===syntheticKey && redirect==='error')).toBe(true);
  expect(JSON.parse(String(requests[1]!.body))).toMatchObject({customer:'cus_sintetico',billingType:'PIX',value:50.19,
    dueDate:'2026-12-04',externalReference:charge.externalReference});
  expect(String(requests[1]!.body)).toContain('"value":50.19');
  expect(requests[4]!.url.searchParams.get('externalReference')).toBe(charge.externalReference);
});

it('distingue confirmação, baixa em dinheiro, ausência de cobrança e estorno verificado', async () => {
  const {adapter,requests} = fixture([
    {value:{...charge,status:'CONFIRMED'}},
    {value:{...charge,billingType:'RECEIVED_IN_CASH',pixTransaction:null}},
    {value:{},status:404}, {value:charge},
    {value:[{value:15.01,status:'DONE',description:'vista-pay-00000000-0000-4000-8000-000000000001'},
      {value:1,status:'PENDING',description:'externo',transactionReceiptUrl:'https://example.test/recibo'}]},
  ]);
  expect((await adapter.retrieve(charge.id))?.status).toBe('settling');
  expect(await adapter.retrieve(charge.id)).toMatchObject({method:'RECEIVED_IN_CASH',receiptRef:null});
  expect(await adapter.retrieve(charge.id)).toBeNull();
  const marker='vista-pay-00000000-0000-4000-8000-000000000001';
  await adapter.refund(charge.id,{marker,amountCents:1501});
  expect(await adapter.refunds(charge.id)).toEqual([
    {amountCents:1501,status:'done',marker,reference:marker},
    {amountCents:100,status:'pending',marker:null,reference:expect.stringMatching(/^[0-9a-f]{64}$/)},
  ]);
  expect(requests[3]?.url.pathname).toBe('/v3/payments/pay_sintetico/refund');
  expect(requests[4]?.url.pathname).toBe('/v3/payments/pay_sintetico/refunds');
  expect(JSON.parse(String(requests[3]?.body))).toEqual({value:15.01,description:marker});
});

it('rejeita chave de produção, precisão excessiva e final ambíguo de paginação', async () => {
  expect(()=>asaasSandbox('$aact_prod_sintetico','cus_sintetico')).toThrow('configuration');
  const {adapter,requests} = fixture([
    {value:{...charge,value:50.191}},
    {value:{data:[charge],hasMore:true}},
  ]);
  await expect(adapter.retrieve(charge.id)).rejects.toThrow('contract');
  await expect(adapter.find(charge.externalReference)).rejects.toThrow('contract');
  await expect(adapter.retrieve('https://example.test')).rejects.toThrow('contract');
  expect(requests).toHaveLength(2);
});
