import { useEffect,useState } from 'react';
import { appointmentTime,brl,request,viewLabels } from './api.js';

type Readiness = {
  infinitepay: string; asaas: string; whatsapp: string; simulatedPayments:boolean;
};
type PaymentDetail = {
  id:string; state:string; expectedCents:number; totalCents:number|null; holdDeadline:string;
  ledger:{id:string;kind:string;amount_cents:number;net_cents:number|null;fee_cents:number|null;recorded_at:string}[];
  externalRefunds:{id:string;state:string;amount_cents:number;reason:string}[];
};
export type Review = {id:string;intent_id:string|null;reason:string;last_at:string;occurrences:number};
const readinessLabel:Record<string,string>={
  unconfigured:'Configuração pendente',verification_pending:'Validação pendente',simulated:'Simulado',sandbox:'Sandbox configurado',
};
const verificationSteps = {
  infinitepay:'Confirme a titularidade, a conta de recebimento e a autorização para um checkout controlado.',
  asaas:'Valide a chave Sandbox e a entrega do webhook de teste.',
  whatsapp:'Confirme o acesso à conta, o número de teste e o callback HTTPS autorizado.',
};
const reasonLabel:Record<string,string>={
  paid_reservation_cancelled:'Reserva paga cancelada',checkout_submission_unknown:'Emissão em análise',
  checkout_value_or_method_mismatch:'Divergência de valor ou modalidade',checkout_verification_unavailable:'Consulta ao provedor indisponível',
  checkout_transaction_conflict:'Referência de recebimento já registrada',late_receipt:'Pagamento recebido após o prazo',
  reservation_ineligible:'Recebimento sem reserva elegível',external_refund_discrepancy:'Divergência na devolução externa',
};
const refundLabel:Record<string,string>={
  requested:'Devolução solicitada',waiting_external:'Aguardando devolução externa',reported:'Devolução informada',
  verified:'Devolução confirmada',discrepancy:'Divergência na devolução',
};

export function IntegrationCenter({base}:{base:string}) {
  const [readiness,setReadiness]=useState<Readiness>();
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    void request<Readiness>(base+'/vista-pay/integrations').then(info=>{if(active)setReadiness(info);})
      .catch(()=>{if(active)setError('Não foi possível consultar as integrações.');});
    return ()=>{active=false;};
  },[base,revision]);
  return <section className="panel operator" aria-labelledby="integration-title">
    <div className="operations-title"><h2 id="integration-title">Integrações</h2>
      <button type="button" onClick={()=>{setError('');setRevision(value=>value+1);}}>Atualizar</button>
    </div>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {readiness ? <dl className="integration-status">
      {([['infinitepay','InfinitePay'],['asaas','Asaas'],['whatsapp','WhatsApp']] as const).map(([key,label]) =>
        <div key={key}><dt>{label}</dt><dd><strong>{readinessLabel[readiness[key]] ?? 'Indisponível'}</strong>
          <p>{verificationSteps[key]}</p></dd></div>)}
      {readiness.simulatedPayments && <div><dt>Pagamentos desta clínica</dt><dd>Simulação local</dd></div>}
    </dl> : !error && <p role="status">Consultando integrações…</p>}
  </section>;
}

export function Reconciliation({base,reviews}:{base:string;reviews:Review[]}) {
  const [selected,setSelected]=useState('');
  const [detail,setDetail]=useState<PaymentDetail>();
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!selected)return;
    let active=true;
    void request<PaymentDetail>(base+'/vista-pay/intents/'+selected).then(value=>{if(active)setDetail(value);})
      .catch(()=>{if(active)setError('Não foi possível carregar os lançamentos.');});
    return ()=>{active=false;};
  },[base,selected]);
  return <section className="panel operator" aria-labelledby="review-title">
    <h2 id="review-title">Conciliação</h2>
    {reviews.length ? <ul className="records">{reviews.map(item=><li key={item.id}>
      <strong>{reasonLabel[item.reason] ?? 'Movimento em análise'}</strong>
      <span>{appointmentTime(item.last_at)} · {item.occurrences} registro(s)</span>
      {item.intent_id && <button type="button" aria-expanded={selected===item.intent_id}
        onClick={()=>{setDetail(undefined);setError('');setSelected(selected===item.intent_id?'':item.intent_id ?? '');}}>
        {selected===item.intent_id?'Fechar lançamentos':'Ver lançamentos'}
      </button>}
    </li>)}</ul> : <p>Nenhuma ocorrência de conciliação.</p>}
    {error && <p role="alert" className="feedback error">{error}</p>}
    {selected && !detail && !error && <p role="status">Carregando lançamentos…</p>}
    {detail && <div className="finance-detail">
      <p><strong>{viewLabels[detail.state] ?? 'Em análise'}</strong> · Sinal de {brl(detail.expectedCents)}</p>
      <ul className="records">{detail.ledger.map(movement=><li key={movement.id}>
        <strong>{movement.kind==='receipt'?'Recebimento':'Devolução'} · {brl(movement.amount_cents)}</strong>
        <span>{appointmentTime(movement.recorded_at)}</span>
        {movement.net_cents!==null && <span>Líquido {brl(movement.net_cents)} · Taxa {brl(movement.fee_cents ?? 0)}</span>}
      </li>)}</ul>
      {detail.externalRefunds.map(refund=><p key={refund.id}>{refundLabel[refund.state] ?? 'Devolução em análise'} · {brl(refund.amount_cents)}</p>)}
    </div>}
  </section>;
}
