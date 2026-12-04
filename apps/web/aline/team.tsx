import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { appointmentTime, brl, demoSlug, localDay, organizationApi, request, viewLabels } from './api.js';

import { IntegrationCenter,Reconciliation } from './integrations.js';
import type { Review } from './integrations.js';

type Organization = { id:string; slug:string };
type Visit = { id:string; patientName:string; serviceId:string; professionalId:string; serviceLabel:string; startsAt:string; status:string; pendingReason:string|null };
type PaymentRow = { id:string; appointment_id:string; state:string; expected_cents:number; received_cents:number; refunded_cents:number };
type Chat = { id:string; channel:string; state:string; updated_at:string };
type History = { id:string; state:string; history:{ id:string; input_label:string; internal:boolean; staff_id:string|null; response:{ message:string } }[] };

const intakeLabel:Record<string,string> = {
  catalog:'Consulta de procedimentos',choice:'Seleção na lista',date:'Seleção de data',identity:'Identificação',
  status:'Consulta da reserva',payment:'Consulta de pagamento',price:'Consulta de preço',address:'Consulta de endereço',
  handoff:'Pedido de atendimento humano',reschedule:'Pedido de reagendamento',cancel:'Pedido de cancelamento',
  confirm_cancel:'Confirmação de cancelamento',
};

export function Team() {
  const [organization,setOrganization] = useState<string>();
  const [loading,setLoading] = useState(true);
  const [selected,setSelected] = useState<History>();
  const [day,setDay] = useState(localDay(3));
  const [visits,setVisits] = useState<Visit[]>([]);
  const [payments,setPayments] = useState<PaymentRow[]>([]);
  const [reviews,setReviews] = useState<Review[]>([]);
  const [chats,setChats] = useState<Chat[]>([]);
  const [error,setError] = useState('');
  const [move,setMove] = useState<Visit>();
  const [nextDay,setNextDay] = useState(localDay(4));
  const [slots,setSlots] = useState<{startsAt:string}[]>([]);
  const [response,setResponse] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);

  async function resolveIdentity() {
    try {
      const organizations = await request<Organization[]>('/api/organizations');
      const demo = organizations.find(item => item.slug===demoSlug);
      if (demo) setOrganization(demo.id);
    } catch { /* Login remains available when there is no session. */ }
    finally { setLoading(false); }
  }
  useEffect(() => { void resolveIdentity(); },[]);
  useEffect(() => {
    if (!organization) return;
    let valid = true;
    const base = organizationApi(organization);
    const load = async () => {
      const [agenda,pay,inbox] = await Promise.all([
        request<{rows:Visit[]}>(base+'/agenda?day='+day),request<{intents:PaymentRow[];reviews:Review[]}>(base+'/vista-pay'),
        request<Chat[]>(base+'/reception-conversations'),
      ]);
      if (valid) { setVisits(agenda.rows); setPayments(pay.intents); setReviews(pay.reviews); setChats(inbox); }
    };
    const tick = () => void load().catch(failure => { if (valid) setError((failure as Error).message); });
    tick();
    const timer = window.setInterval(tick,3500);
    return () => { valid = false; window.clearInterval(timer); };
  },[day,organization]);

  async function perform(callback: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await callback(); } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void perform(async () => {
      await request('/api/auth/sign-in/email','POST',{ email:fields.get('email'),password:fields.get('password') });
      await resolveIdentity();
    });
  }

  if (!organization) return <main className="team single">
    <section className="panel operator">
      <h1>Painel da equipe</h1>
      {loading ? <p>Verificando sessão…</p> : <form className="identity" onSubmit={login}>
        <label>E-mail<input type="email" name="email" defaultValue="aline-equipe@vista-demo.test" autoComplete="username" required /></label>
        <label>Senha<input type="password" name="password" autoComplete="current-password" required /></label>
        <button className="primary" disabled={busy}>Entrar</button>
      </form>}
      {error && <p role="alert" className="feedback error">{error}</p>}
    </section>
  </main>;

  const base = organizationApi(organization);
  const inbox = base + '/reception-conversations';
  const open = (id: string) => request<History>(inbox+'/'+id).then(setSelected);
  const command = (action: string) => selected && perform(async () => {
    await request(inbox+'/'+selected.id,'POST',{ action,key:crypto.randomUUID(),...(action==='send' ? { message:response } : {}) });
    setResponse('');
    await open(selected.id);
  });
  const agenda = base + '/agenda';
  async function loadSlots() {
    if (!move) return;
    const filters = new URLSearchParams({day:nextDay,professionalId:move.professionalId,serviceId:move.serviceId,appointmentId:move.id});
    setSlots(await request(agenda+'/slots?'+filters));
  }

  return <main className="team">
    <div className="team-header">
      <h1>Painel da equipe</h1>
      <dl className="team-summary">
        <div><dt>Agendamentos na data</dt><dd>{visits.filter(item=>['pending','confirmed'].includes(item.status)).length}</dd></div>
        <div><dt>Sinais recebidos na lista</dt><dd>{brl(payments.reduce((cents,item)=>cents+item.received_cents,0))}</dd></div>
        <div><dt>Conversas aguardando equipe</dt><dd>{chats.filter(item=>item.state==='waiting_professional').length}</dd></div>
      </dl>
    </div>
    {notice && <p role="status" className="feedback">{notice}</p>}
    {error && <p role="alert" className="feedback error">{error}</p>}
    <div className="team-grid">
      <section className="panel operator"><h2>Agenda</h2>
        <label>Data da agenda<input type="date" value={day} onChange={event => setDay(event.target.value)} /></label>
        <ul className="records">{visits.map(visit => <li key={visit.id}>
          <strong>{visit.serviceLabel} · {visit.patientName}</strong><span>{appointmentTime(visit.startsAt)} · {viewLabels[visit.status] ?? visit.status}</span>
          {['pending','confirmed'].includes(visit.status) && <div className="quick">
            <button type="button" onClick={() => { setMove(visit); setSlots([]); }}>Reagendar</button>
            <button type="button" onClick={() => void perform(async () => {
              const paid = visit.pendingReason==='payment_hold' && visit.status==='confirmed';
              await request(agenda+'/appointments/'+visit.id+(paid ? '/paid-change' : '/cancel'),'POST',{
                ...(paid ? { action:'cancel' } : {}),reason:'Cancelamento na demonstração local',
              });
              setNotice('Cancelamento registrado.');
            })}>Cancelar horário</button>
          </div>}
        </li>)}</ul>
        {!visits.length && <p>Nenhum agendamento para essa data.</p>}
        {move && <div className="move">
          <h3>Novo horário</h3>
          <form className="inline" onSubmit={event => { event.preventDefault(); void perform(loadSlots); }}>
            <label>Nova data<input type="date" value={nextDay} onChange={event => setNextDay(event.target.value)} required /></label>
            <button disabled={busy}>Buscar horários</button>
          </form>
          <div className="options" role="group" aria-label="Horários para reagendar">{slots.map(slot => <button key={slot.startsAt} type="button" disabled={busy} onClick={() => void perform(async () => {
            const paid = move.pendingReason==='payment_hold' && move.status==='confirmed';
            await request(agenda+'/appointments/'+move.id+(paid ? '/paid-change' : '/reschedule'),'POST',{
              ...(paid ? { action:'reschedule' } : {}),day:nextDay,startsAt:slot.startsAt,
            });
            setDay(nextDay); setMove(undefined); setSlots([]); setNotice('Reagendamento registrado.');
          })}>{appointmentTime(slot.startsAt)}</button>)}</div>
        </div>}
      </section>
      <section className="panel operator"><h2>Vista Pay</h2>
        <ul className="records">{payments.map(item => <li key={item.id}>
          <strong>{viewLabels[item.state] ?? item.state} · {brl(item.expected_cents)}</strong>
          <span>Recebido {brl(item.received_cents)} · Devolvido {brl(item.refunded_cents)}</span>
        </li>)}</ul>
        {!payments.length && <p>Nenhum sinal registrado.</p>}
      </section>
      <Reconciliation base={base} reviews={reviews} />
      <IntegrationCenter base={base} />
      <section className="panel operator handoff"><h2>Conversas</h2>
        <ul className="records">{chats.map(chat => <li key={chat.id}><button type="button"
          onClick={() => void perform(() => open(chat.id))}>
          {viewLabels[chat.state] ?? chat.state} · {appointmentTime(chat.updated_at)} · {chat.channel}
        </button></li>)}</ul>
        {!chats.length && <p>Aguardando primeiro atendimento.</p>}
        {selected && <div className="handoff-detail">
          <h3>{viewLabels[selected.state]}</h3>
          <div className="quick">
            <button type="button" disabled={busy} onClick={() => void perform(() => open(selected.id))}>Atualizar conversa</button>
            {selected.state==='human' ? <>
              <button type="button" disabled={busy} onClick={() => void command('resume')}>Retomar automação</button>
              <button type="button" disabled={busy} onClick={() => void command('resolve')}>Encerrar atendimento</button>
            </> : selected.state!=='resolved' && <button className="primary" type="button" disabled={busy}
              onClick={() => void command('take')}>Assumir atendimento</button>}
          </div>
          <ul className="records">{selected.history.filter(item => !item.internal).map(item => <li key={item.id}>
            {item.staff_id ? <p><strong>Equipe</strong> {item.response.message}</p> : <>
              <span>Entrada: {intakeLabel[item.input_label] ?? item.input_label}</span>
              {item.response.message && <p>Recepção virtual: {item.response.message}</p>}
            </>}
          </li>)}</ul>
          {selected.state==='human' && <form className="composer" onSubmit={event => { event.preventDefault(); void command('send'); }}>
            <label className="sr-only" htmlFor="staff-message">Resposta da equipe</label>
            <input id="staff-message" required maxLength={500} value={response} onChange={event => setResponse(event.target.value)}
              placeholder="Resposta da equipe" /><button className="primary" disabled={busy}>Responder</button>
          </form>}
        </div>}
      </section>
    </div>
  </main>;
}
