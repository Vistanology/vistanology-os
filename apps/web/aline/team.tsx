import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, ChartNoAxesCombined, ChevronLeft, ChevronRight, CircleHelp, CreditCard, House, Link2, Send, Settings, Users } from 'lucide-react';
import { Gel, Orb } from '../src/optical/material.js';
import { appointmentTime, brl, demoSlug, localDay, organizationApi, request, viewLabels, zone } from './api.js';

import { IntegrationCenter,Reconciliation } from './integrations.js';
import type { Review } from './integrations.js';
import './team-optical.css';

type Organization = { id:string; slug:string; name:string };
type Visit = { id:string; patientName:string; serviceId:string; professionalId:string; serviceLabel:string; startsAt:string; status:string; pendingReason:string|null };
type PaymentRow = { id:string; appointment_id:string; state:string; expected_cents:number; received_cents:number; refunded_cents:number;
  environment?:string;provider?:string;provider_charge?:string|null };
type Chat = { id:string; channel:string; state:string; updated_at:string };
type History = { id:string; state:string; history:{ id:string; input_label:string; internal:boolean; staff_id:string|null; response:{ message:string } }[] };
type Patient = { id:string; name:string };
type Clinic = { organization:{ name:string;timeZone:string }; settings?:{ address?:string|null } };

const areas = [
  ['overview','Visão geral',House,'aqua'],['agenda','Agenda',CalendarDays,'blue'],['inbox','Recepção',CircleHelp,'cyan'],
  ['pay','Vista Pay',CreditCard,'amber'],['review','Conciliação',ChartNoAxesCombined,'teal'],['integrations','Integrações',Link2,'violet'],
  ['patients','Clientes',Users,'green'],['settings','Configurações',Settings,'slate'],
] as const;
type Area = (typeof areas)[number][0];
const dateKey = new Intl.DateTimeFormat('sv-SE',{ timeZone:zone,dateStyle:'short' });
const until = (day:string,days:number) => new Date(Date.parse(day)+days*86_400_000).toISOString().slice(0,10);
const channelLabels: Record<string,string> = { web:'Site',whatsapp:'WhatsApp' };
const searchText = (text:string) => text.trim().normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('pt-BR');

const intakeLabel:Record<string,string> = {
  catalog:'Consulta de procedimentos',choice:'Seleção na lista',date:'Seleção de data',identity:'Identificação',
  status:'Consulta da reserva',payment:'Consulta de pagamento',price:'Consulta de preço',address:'Consulta de endereço',
  handoff:'Pedido de atendimento humano',reschedule:'Pedido de reagendamento',cancel:'Pedido de cancelamento',
  confirm_cancel:'Confirmação de cancelamento',
};

export function Team() {
  const [organization,setOrganization] = useState<Organization>();
  const [loading,setLoading] = useState(true);
  const [selected,setSelected] = useState<History>();
  const [day,setDay] = useState(localDay(3));
  const [agendaView,setAgendaView] = useState('day');
  const [area,setArea] = useState<Area>('overview');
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
  const [filter,setFilter] = useState('all');
  const [channel,setChannel] = useState('all');
  const [search,setSearch] = useState('');
  const [patients,setPatients] = useState<Patient[]>();
  const [clinic,setClinic] = useState<Clinic>();
  const [refreshKey,setRefreshKey] = useState(0);
  const historyScroll = useRef<HTMLUListElement>(null);
  const latestItem = selected?.history.at(-1)?.id;

  async function resolveIdentity() {
    try {
      const organizations = await request<Organization[]>('/api/organizations');
      const demo = organizations.find(item => item.slug===demoSlug);
      if (demo) setOrganization(demo);
    } catch { /* Login remains available when there is no session. */ }
    finally { setLoading(false); }
  }
  useEffect(() => { void resolveIdentity(); },[]);
  useEffect(() => {
    if (historyScroll.current) historyScroll.current.scrollTop = historyScroll.current.scrollHeight;
  },[latestItem,area]);
  useEffect(() => {
    if (!organization) return;
    let valid = true;
    const base = organizationApi(organization.id);
    const range = agendaView==='day' ? day : day+'&through='+until(day,agendaView==='week' ? 6 : 30);
    const load = async () => {
      if (area==='agenda' || area==='overview') {
        const result = await request<{rows:Visit[]}>(base+'/agenda?day='+(area==='overview' ? day : range));
        if (valid) setVisits(result.rows);
      }
      if (area==='pay' || area==='review' || area==='overview') {
        const result = await request<{intents:PaymentRow[];reviews:Review[]}>(base+'/vista-pay');
        if (valid) { setPayments(result.intents); setReviews(result.reviews); }
      }
      if (area==='inbox' || area==='overview') {
        const result = await request<Chat[]>(base+'/reception-conversations');
        if (valid) setChats(result);
      }
      if (area==='settings') {
        const result = await request<Clinic>(base+'/clinic');
        if (valid) setClinic(result);
      }
    };
    const tick = () => {
      if (document.visibilityState==='visible') void load().catch(failure => { if (valid) setError((failure as Error).message); });
    };
    tick();
    const timer = ['patients','settings','integrations'].includes(area) ? undefined : window.setInterval(tick,5000);
    return () => { valid = false; window.clearInterval(timer); };
  },[agendaView,area,day,organization,refreshKey]);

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

  const base = organizationApi(organization.id);
  const inbox = base + '/reception-conversations';
  const open = (id: string) => request<History>(inbox+'/'+id).then(setSelected);
  const command = (action: string) => selected && perform(async () => {
    await request(inbox+'/'+selected.id,'POST',{ action,key:crypto.randomUUID(),...(action==='send' ? { message:response } : {}) });
    setResponse('');
    await open(selected.id);
    setRefreshKey(value => value+1);
  });
  const agenda = base + '/agenda';
  async function loadSlots() {
    if (!move) return;
    const filters = new URLSearchParams({day:nextDay,professionalId:move.professionalId,serviceId:move.serviceId,appointmentId:move.id});
    setSlots(await request(agenda+'/slots?'+filters));
  }

  const title = areas.find(item => item[0]===area)?.[1];
  const visibleChats = chats.filter(chat => (filter==='all' || chat.state===filter) && (channel==='all' || chat.channel===channel) &&
    searchText([viewLabels[chat.state],channelLabels[chat.channel],appointmentTime(chat.updated_at)].join(' ')).includes(searchText(search)));
  const dayGroups = agendaView==='week' ? Array.from({ length:7 },(_,index) => until(day,index)) : [];
  const visitRecord = (visit: Visit) => <li key={visit.id}>
    <strong>{visit.serviceLabel} · {visit.patientName}</strong><span>{appointmentTime(visit.startsAt)} · {viewLabels[visit.status] ?? visit.status}</span>
    {['pending','confirmed'].includes(visit.status) && <div className="quick">
      <button type="button" onClick={() => { setMove(visit); setSlots([]); }}>Reagendar</button>
      <button type="button" disabled={busy} onClick={() => void perform(async () => {
        const paid = visit.pendingReason==='payment_hold' && visit.status==='confirmed';
        await request(agenda+'/appointments/'+visit.id+(paid ? '/paid-change' : '/cancel'),'POST',{
          ...(paid ? { action:'cancel' } : {}),reason:'Cancelamento na demonstração local',
        });
        setNotice('Cancelamento registrado.'); setRefreshKey(value => value+1);
      })}>Cancelar horário</button>
    </div>}
  </li>;

  return <main className="team aline-workspace">
    <nav className="team-navigation" aria-label="Áreas da equipe">
      {areas.map(([key,label,Icon,tone]) => <button type="button" key={key} aria-current={key===area ? 'page' : undefined}
        onClick={() => { setArea(key); setError(''); setNotice(''); }}><Orb size={30} tone={tone}><Icon size={15} /></Orb>{label}</button>)}
    </nav>
    <div className="team-content">
      <header className="team-header"><div><p>Painel da equipe</p><h1>{title}</h1></div>
        <p className="team-establishment">{organization.name}</p>
      </header>
      {notice && <p role="status" className="feedback">{notice}</p>}
      {error && <p role="alert" className="feedback error">{error}</p>}
      {area==='overview' && <dl className="team-summary">
        <div><dt>Agendamentos na data</dt><dd>{visits.filter(item=>['pending','confirmed'].includes(item.status)).length}</dd></div>
        <div><dt>Sinais recebidos na lista</dt><dd>{brl(payments.reduce((cents,item)=>cents+item.received_cents,0))}</dd></div>
        <div><dt>Conversas aguardando equipe</dt><dd>{chats.filter(item=>item.state==='waiting_professional').length}</dd></div>
      </dl>}
      {area==='agenda' && <section className="panel operator" aria-label="Agendamentos">
        <div className="team-filters">
          <label>Data da agenda<input type="date" required value={day}
            onChange={event => { if (event.target.value) setDay(event.target.value); }} /></label>
          <label>Visualização<select value={agendaView} onChange={event => setAgendaView(event.target.value)}>
            <option value="day">Dia</option><option value="week">Semana</option><option value="list">Próximos 30 dias</option>
          </select></label>
          {agendaView==='week' && <div className="team-week-nav" aria-label="Navegação semanal" role="group">
            <Gel className="ghost" icon={ChevronLeft} onClick={() => setDay(until(day,-7))}>Anterior</Gel>
            <Gel className="ghost" icon={ChevronRight} onClick={() => setDay(until(day,7))}>Próxima</Gel>
          </div>}
        </div>
        {agendaView==='week' ? <div className="team-week">{dayGroups.map(date => <section key={date} data-today={date===localDay()}>
          <h2>{new Intl.DateTimeFormat('pt-BR',{ weekday:'short', day:'numeric', month:'short',timeZone:'UTC' }).format(new Date(date))}</h2>
          {visits.some(visit => dateKey.format(new Date(visit.startsAt))===date)
            ? <ul className="records">{visits.filter(visit => dateKey.format(new Date(visit.startsAt))===date).map(visitRecord)}</ul>
            : <p>Sem agendamentos</p>}
        </section>)}</div> : <ul className="records">{visits.map(visitRecord)}</ul>}
        {!visits.length && agendaView!=='week' && <p>Nenhum agendamento no período.</p>}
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
            setRefreshKey(value => value+1);
          })}>{appointmentTime(slot.startsAt)}</button>)}</div>
        </div>}
      </section>}
      {area==='pay' && <section className="panel operator" aria-label="Recebimentos">
        <ul className="records">{payments.map(item => <li key={item.id}>
          <strong>{viewLabels[item.state] ?? item.state} · {brl(item.expected_cents)}</strong>
          <span>Recebido {brl(item.received_cents)} · Devolvido {brl(item.refunded_cents)}</span>
          {item.provider==='simulated' && item.environment==='local' && item.state==='payable' && item.provider_charge &&
            <Gel className="ghost" disabled={busy} onClick={() => void perform(async () => {
              await request(base+'/vista-pay/intents/'+item.id+'/simulate-receipt','POST',{});
              setNotice('Simulação enviada. O worker verifica o recebimento.');
              setRefreshKey(value => value+1);
            })}>Simular recebimento</Gel>}
        </li>)}</ul>
        {!payments.length && <p>Nenhum sinal registrado.</p>}
      </section>}
      {area==='review' && <Reconciliation base={base} reviews={reviews} />}
      {area==='integrations' && <IntegrationCenter base={base} />}
      {area==='patients' && <section className="panel operator" aria-label="Busca de clientes">
        <form className="inline" onSubmit={event => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('client');
          void perform(async () => {
            const result = await request<{ items:Patient[] }>(base+'/patients/search','POST',{ search:value });
            setPatients(result.items);
          });
        }}>
          <label>Nome<input name="client" required minLength={2} maxLength={100} /></label>
          <button className="primary" disabled={busy}>Buscar</button>
        </form>
        {patients && (patients.length ? <ul className="records">{patients.map(patient =>
          <li key={patient.id}>{patient.name}</li>)}</ul> : <p>Nenhum cliente encontrado.</p>)}
      </section>}
      {area==='settings' && <section className="panel operator" aria-label="Configuração da clínica">
        <dl className="integration-status">
          <div><dt>Estabelecimento</dt><dd>{clinic?.organization.name ?? 'Carregando'}</dd></div>
          <div><dt>Fuso horário</dt><dd>{clinic?.organization.timeZone ?? 'Carregando'}</dd></div>
        </dl>
      </section>}
      {area==='inbox' && <section className="panel operator handoff team-inbox" data-open={Boolean(selected)} aria-label="Conversas">
        <div className="team-inbox-list"><h2>Conversas</h2>
          <div className="team-filters">
            <label>Buscar conversas<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
            <label>Estado<select value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="all">Todos</option>
              {['waiting_professional','human','waiting_payment','waiting_customer','automated','resolved'].map(value =>
                <option key={value} value={value}>{viewLabels[value]}</option>)}
            </select></label>
            <label>Canal<select value={channel} onChange={event => setChannel(event.target.value)}>
              <option value="all">Todos</option><option value="web">Site</option><option value="whatsapp">WhatsApp</option>
            </select></label>
          </div>
          <ul className="records">{visibleChats.map(chat => <li key={chat.id}><button type="button" aria-pressed={selected?.id===chat.id}
            onClick={() => void perform(() => open(chat.id))}>
            <strong>{viewLabels[chat.state] ?? chat.state}</strong>
            <span>{channelLabels[chat.channel] ?? chat.channel} · {appointmentTime(chat.updated_at)}</span>
          </button></li>)}</ul>
          {!visibleChats.length && <p>{chats.length ? 'Nenhuma conversa com esses filtros.' : 'Aguardando primeiro atendimento.'}</p>}
        </div>
        {selected && <div className="handoff-detail">
          <button className="inbox-back" type="button" onClick={() => { setSelected(undefined); setResponse(''); }}>Voltar às conversas</button>
          <h2>{viewLabels[selected.state]}</h2>
          <div className="quick">
            <Gel className="ghost" disabled={busy} onClick={() => void perform(() => open(selected.id))}>Atualizar conversa</Gel>
            {selected.state==='human' ? <>
              <Gel className="ghost" disabled={busy} onClick={() => void command('resume')}>Retomar automação</Gel>
              <Gel className="ghost" disabled={busy} onClick={() => void command('resolve')}>Encerrar atendimento</Gel>
            </> : selected.state!=='resolved' && <Gel disabled={busy} onClick={() => void command('take')}>Assumir atendimento</Gel>}
          </div>
          <ul className="records team-dialogue" ref={historyScroll} aria-label="Histórico da conversa" tabIndex={0}>
            {selected.history.filter(item => !item.internal).map(item => <li key={item.id} data-staff={Boolean(item.staff_id)}>
              {!item.staff_id && <span>{intakeLabel[item.input_label] ?? item.input_label}</span>}
              {item.response.message && <p><strong>{item.staff_id ? 'Equipe' : 'Recepção virtual'}</strong>{item.response.message}</p>}
            </li>)}
          </ul>
          {selected.state==='human' && <form className="composer" onSubmit={event => { event.preventDefault(); void command('send'); }}>
            <label className="sr-only" htmlFor="staff-message">Resposta da equipe</label>
            <input id="staff-message" required maxLength={500} value={response} onChange={event => setResponse(event.target.value)}
              placeholder="Resposta da equipe" /><Gel type="submit" icon={Send} disabled={busy}>Responder</Gel>
          </form>}
        </div>}
      </section>}
    </div>
  </main>;
}
