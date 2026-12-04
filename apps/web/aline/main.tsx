import { lazy, StrictMode, Suspense, useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { appointmentTime, brl, frontDesk, localDay, request, viewLabels } from './api.js';
import type { Action, Conversation, ConversationView, Reply } from './api.js';
import './style.css';
import './booking.css';

const Team = lazy(() => import('./team.js').then(module => ({ default:module.Team })));
type Stored = { conversation: Conversation; prompt?: Reply };
const sessionKey = 'vista.aline.demo.session';

function restore(): Stored | undefined {
  try {
    const value = sessionStorage.getItem(sessionKey);
    return value ? JSON.parse(value) as Stored : undefined;
  } catch { return undefined; }
}

const stageTitles = ['Procedimento','Horário','Seus dados','Reserva'];
const quickActions = [
  { kind:'status', label:'Minha reserva' }, { kind:'address', label:'Endereço' },
  { kind:'handoff', label:'Falar com a equipe' },
] as const;

function Booking() {
  const [stored,setStored] = useState(restore);
  const [info,setInfo] = useState<ConversationView>();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const [note,setNote] = useState('');
  const [text,setText] = useState('');
  const [day,setDay] = useState(localDay(3));
  const [today,setToday] = useState(Date.now());
  const [offset,setOffset] = useState(0);
  const [usedSimulation,setUsedSimulation] = useState(false);
  const [showReception,setShowReception] = useState(false);
  const retry = useRef<{ action:Action; key:string } | null>(null);
  const busy = useRef(false);
  const revision = useRef(0);
  const focal = useRef<HTMLHeadingElement>(null);
  const conversation = stored?.conversation;
  const token = conversation?.token;
  const prompt = stored?.prompt;
  const state = info?.state ?? prompt?.state ?? conversation?.state;
  const step = info ? info.step : prompt?.step;
  const payment = info?.payment;
  const reservation = info?.reservation;
  const selection = info?.selection;
  const holdDeadline = payment?.holdDeadline;
  const checking = state==='waiting_payment' || state==='waiting_professional' || state==='human' || showReception;
  const inTeam = state==='waiting_professional' || state==='human';
  const moving = step==='move_date' || step==='move_slots';
  const currentStage = !moving && reservation ? 3 : step==='identity' ? 2 : step==='date' || step==='slots' || moving ? 1 : 0;

  function save(value: Stored) {
    setStored(value);
    try { sessionStorage.setItem(sessionKey,JSON.stringify(value)); } catch { /* The active session still works. */ }
  }
  async function refresh(capability: string) {
    const requested = ++revision.current;
    const view = await request<ConversationView>(frontDesk+'/view','POST',{ token:capability });
    if (requested===revision.current) {
      setInfo(view);
      const received = Date.now();
      setToday(received);
      setOffset(Date.parse(view.serverTime)-received);
    }
  }
  useEffect(() => {
    if (!token) return;
    let active = true;
    const capability = token;
    function check() {
      if (busy.current || document.visibilityState!=='visible') return;
      void refresh(capability).catch(() => {
        if (active) setError('Não foi possível atualizar a reserva. Tente novamente.');
      });
    }
    check();
    document.addEventListener('visibilitychange',check);
    const timer = checking ? window.setInterval(check,4000) : undefined;
    return () => {
      active = false;
      document.removeEventListener('visibilitychange',check);
      window.clearInterval(timer);
    };
  },[token,checking]);
  useEffect(() => {
    if (!holdDeadline || reservation?.status!=='pending') return;
    const timer = window.setInterval(() => setToday(Date.now()),1000);
    return () => window.clearInterval(timer);
  },[holdDeadline,reservation?.status]);
  useEffect(() => { if (token) focal.current?.focus({ preventScroll:true }); },[currentStage,token]);

  async function act(action: Action, startNew = false) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError(''); setNote('');
    let active = startNew ? undefined : conversation;
    try {
      if (!active) {
        const next = await request<Conversation>(frontDesk+'/start','POST',{});
        revision.current++;
        active = next;
        setInfo(undefined); setUsedSimulation(false);
        save({ conversation:next });
        retry.current = null;
      }
      const saved = retry.current;
      const key = saved && JSON.stringify(saved.action)===JSON.stringify(action) ? saved.key : crypto.randomUUID();
      retry.current = { action,key };
      const result = await request<Reply>(frontDesk+'/messages','POST',{ token:active.token,key,action });
      retry.current = null;
      const chatId = active.id;
      setInfo(previous => previous?.id===chatId ? { ...previous, step:result.step,state:result.state } : previous);
      const options = result.options ?? (result.step===prompt?.step && !['date','catalog','choice'].includes(action.kind)
        ? prompt?.options : undefined);
      save({ conversation:active,prompt:{ ...result,options } });
      if (action.kind==='text') setText('');
      if (action.kind==='handoff') setShowReception(true);
      await refresh(active.token);
    } catch (failure) { setError((failure as Error).message); }
    finally { busy.current = false; setPending(false); }
  }

  async function simulate() {
    if (!token || busy.current) return;
    busy.current = true; setPending(true); setNote(''); setError('');
    try {
      await request('/api/local/aline-demo/simulate-payment','POST',{ token });
      setUsedSimulation(true);
      setNote('Simulação enviada. A confirmação aparece após a verificação financeira.');
      await refresh(token);
    } catch (failure) { setError((failure as Error).message); }
    finally { busy.current = false; setPending(false); }
  }

  function identity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void act({ kind:'identity',name:String(fields.get('name')),phone:String(fields.get('phone')),consent:true });
  }

  const remaining = holdDeadline ? Math.max(0,Math.ceil((Date.parse(holdDeadline)-today-offset)/1000)) : 0;
  const pendingPayment = Boolean(payment && reservation?.status==='pending' && remaining>0);
  const options = prompt?.step===step ? prompt?.options : undefined;
  const choice = (number: number) => void act({ kind:'choice',number });
  const help = () => { setShowReception(true); document.getElementById('appointment-help')?.scrollIntoView({ block:'nearest' }); };
  const heading = !conversation ? 'Agende seu atendimento'
    : inTeam ? 'Atendimento com a equipe'
    : currentStage===3 ? (reservation?.status==='confirmed' ? 'Seu horário está confirmado' : 'Sua reserva')
    : step==='identity' ? 'Seus dados' : currentStage===1 ? (moving ? 'Escolha um novo horário' : 'Escolha um horário') : 'Escolha um procedimento';

  return <main id="booking" className="booking-shell">
    <aside className="booking-aside">
      <p className="booking-kicker">Agenda online</p>
      <p className="booking-aside-title">Aline<br /> Rodrigues</p>
      {selection && <dl className="booking-selection"><dt>Seu procedimento</dt>
        <dd>{selection.service}</dd><dd>{selection.professional}</dd>
      </dl>}
    </aside>
    <div className="booking-content">
      <section className="booking-work" aria-labelledby="booking-title" aria-busy={pending}>
        <ol className="booking-steps" aria-label="Etapas do agendamento">
          {stageTitles.map((stage,index) => <li key={stage} data-complete={index<currentStage}
            aria-current={index===currentStage ? 'step' : undefined}><span>{stage}</span></li>)}
        </ol>
        <h1 id="booking-title" tabIndex={-1} ref={focal}>{heading}</h1>
        {!conversation && <><p>Consulte os procedimentos e os horários disponíveis.</p>
          <div className="booking-cta"><button className="primary" type="button" disabled={pending}
            onClick={() => void act({kind:'catalog'})}>{pending ? 'Consultando…' : 'Ver procedimentos'}</button></div>
        </>}
        {conversation && prompt?.message && <p className="booking-feedback" role="status">{prompt.message}</p>}
        {selection && !reservation && (step==='identity' || step==='date' || step==='slots') &&
          <section className="booking-review" aria-label="Informações do atendimento">
            <strong>{selection.service}</strong>
            {selection.startsAt && <span>{appointmentTime(selection.startsAt)}</span>}
            {selection.publishedPrice!==null && <span>Valor do procedimento {brl(selection.publishedPrice)}</span>}
            {selection.bookingMode==='payment_hold' && <p>A confirmação deste horário depende da verificação do sinal.</p>}
          </section>}
        {conversation && !inTeam && !['resolved'].includes(state ?? '') && <>
          {(step==='catalog' || step==='slots' || step==='move_slots') && options?.length && <div className={step==='catalog' ? 'booking-services' : 'booking-slots'}
            role="group" aria-label="Opções disponíveis">
            {options.map((option,index) => <button type="button" key={option} disabled={pending} onClick={() => choice(index+1)}>{option}</button>)}
          </div>}
          {(step==='date' || step==='slots' || moving) && <form className="booking-form booking-date" onSubmit={event => {
            event.preventDefault(); void act({kind:'date',date:day});
          }}>
            <label>Data desejada<input name="date" type="date" required value={day} min={localDay()}
              onChange={event => setDay(event.target.value)} /></label>
            <div className="booking-cta"><button className="primary" disabled={pending}>Consultar horários</button></div>
          </form>}
          {step==='identity' && <form className="booking-form" onSubmit={identity}>
            <label>Nome<input name="name" autoComplete="name" required minLength={2} maxLength={120} /></label>
            <label>Telefone<input name="phone" type="tel" autoComplete="tel" required minLength={8} maxLength={32} /></label>
            <label className="consent"><input type="checkbox" required /> Autorizo usar estes dados para agendar meu atendimento.</label>
            <div className="booking-cta"><button className="primary" disabled={pending}>Reservar horário</button></div>
          </form>}
          {step==='cancel' && <div className="booking-cta"><button className="primary" type="button" onClick={() => void act({ kind:'confirm_cancel' })}
            disabled={pending}>Confirmar cancelamento</button></div>}
          {!reservation && (step==='date' || step==='slots' || step==='identity' || !step || !options && step==='catalog') &&
            <button className="booking-link" type="button" disabled={pending} onClick={() => void act({kind:'catalog'})}>Ver procedimentos</button>}
        </>}
        {reservation && <section className="booking-reservation" aria-label="Sua reserva">
          <span className="booking-status" data-confirmed={reservation.status==='confirmed'}>{viewLabels[reservation.status] ?? reservation.status}</span>
          <h2>{appointmentTime(reservation.startsAt)}</h2>
          {info?.selection && <p>{info.selection.service} · {info.selection.professional}</p>}
          <dl>
            {typeof reservation.priceCents==='number' && <div><dt>Valor total</dt><dd>{brl(reservation.priceCents)}</dd></div>}
            {payment && <div><dt>Sinal</dt><dd>{brl(payment.amountCents)}</dd></div>}
            {payment && reservation.status==='pending' && <div><dt>Prazo restante</dt><dd>{Math.floor(remaining/60)} min {remaining%60} s</dd></div>}
            {payment && typeof reservation.priceCents==='number' && <div>
              <dt>{payment.state==='received' ? 'Saldo restante' : 'Saldo após o sinal'}</dt>
              <dd>{brl(Math.max(0,reservation.priceCents-payment.amountCents))}</dd></div>}
          </dl>
          {reservation.status==='confirmed' && payment && <p>Alterações após o sinal são atendidas pela equipe.</p>}
          {payment?.state==='received' && <p className="notice">Recebimento registrado no Vista Pay.</p>}
          {payment && reservation.status==='pending' && (['review','failed','submission_unknown'].includes(payment.state) || !remaining) &&
            <p role="status">{!remaining ? 'Prazo do sinal encerrado. Consulte a equipe se já pagou.' : 'A equipe precisa verificar o estado do sinal.'}</p>}
          {pendingPayment && payment?.checkout && <div className="booking-payment">
            <p>Pix ou cartão na InfinitePay. Confira o recebedor antes de pagar.</p>
            <a className="primary external" href={payment.checkout.url} target="_blank" rel="noreferrer">Abrir checkout</a>
          </div>}
          {pendingPayment && payment?.manualPix && <div className="booking-payment">
            <strong>Pix com conferência da equipe</strong><span>{payment.manualPix}</span>
          </div>}
          {pendingPayment && payment?.pix && <div className="booking-payment">
            <strong>{payment.environment==='local' ? 'Pix simulado' : 'Pix do sinal'}</strong>
            {payment.environment!=='local' && <img alt="QR Code Pix do sinal" width="160" height="160"
              src={'data:image/png;base64,'+payment.pix.imageBase64} />}
            <div className="quick"><button type="button" onClick={() => {
              const code = payment.pix?.copyPaste;
              if (code) void navigator.clipboard.writeText(code).then(() => setNote('Pix Copia e Cola copiado.'))
                .catch(() => setError('Não foi possível copiar o código.'));
            }}>Copiar código Pix</button>
            {payment.provider==='simulated' && <button className="primary" type="button" onClick={() => void simulate()}
              disabled={pending || usedSimulation}>Simular pagamento</button>}</div>
          </div>}
          {reservation.status==='pending' && !payment && <p>Acompanhe a solicitação por aqui.</p>}
          {!inTeam && ['pending','confirmed'].includes(reservation.status) && <div className="booking-manage">
            <button type="button" disabled={pending} onClick={() => void act({ kind:'reschedule' })}>Reagendar</button>
            <button type="button" disabled={pending} onClick={() => void act({ kind:'cancel' })}>Cancelar</button>
          </div>}
          {['cancelled','expired'].includes(reservation.status) && <button type="button" disabled={pending}
            onClick={() => void act({kind:'catalog'})}>Ver novos horários</button>}
        </section>}
        {note && <p className="feedback" role="status">{note}</p>}
        {error && <p className="feedback error" role="alert">{error} {token && <button type="button"
          onClick={() => void act({kind:'catalog'},true)}>Novo atendimento</button>}</p>}
      </section>
      <section id="appointment-help" className="booking-help" aria-labelledby="reception-title">
        <button className="booking-help-toggle" type="button" aria-expanded={showReception} aria-controls="appointment-conversation"
          onClick={() => showReception ? setShowReception(false) : help()}><span id="reception-title">Recepção da clínica</span>
          <span aria-hidden="true">{showReception ? '−' : '+'}</span></button>
        {showReception && <div id="appointment-conversation">
          <div className="transcript" role="region" tabIndex={0} aria-live="polite" aria-label="Conversa">
            <p className="bubble">{conversation?.message ?? 'Olá. Sou a recepção virtual da clínica.'}</p>
            {info?.messages.map(item => <div className={item.sender==='staff' ? 'staff-message' : ''} key={item.id}>
              {item.sender==='staff' && <span className="message-caption">Equipe da clínica</span>}
              <p className="bubble">{item.message}</p>
            </div>)}
          </div>
          <div className="booking-help-controls">
            {!inTeam && state!=='resolved' && <div className="quick" aria-label="Ações rápidas">{quickActions.map(item =>
              <button type="button" key={item.kind} disabled={pending} onClick={() => void act({kind:item.kind})}>{item.label}</button>)}</div>}
            {state!=='resolved' && <form className="composer" onSubmit={event => {
              event.preventDefault(); if (text.trim()) void act({kind:'text',text:text.trim()});
            }}><label className="sr-only" htmlFor="message">Mensagem</label>
              <input id="message" value={text} onChange={event => setText(event.target.value)}
                placeholder="Escreva sua mensagem" maxLength={500} required />
              <button className="primary" disabled={pending}>Enviar</button>
            </form>}
          </div>
        </div>}
      </section>
    </div>
  </main>;
}

function App() {
  const team = new URLSearchParams(location.search).has('equipe');
  const assets = import.meta.env.BASE_URL;
  const teamSurface = { '--aline-team-backdrop': 'url("'+assets+'aero-optical.webp")' } as CSSProperties;
  return <div className={team ? 'aline-team' : 'aline-public'} style={team ? teamSurface : undefined}>
    <header className="header"><div className="bar">
      {team ? <div className="brand"><img src={assets+'vistanology-mark.svg'} width="32" height="32" alt="" /><strong>Vista Saúde</strong></div>
        : <a href="./" className="brand"><strong>Aline Rodrigues</strong></a>}
      <span className="demo-label">Demonstração local</span>
    </div></header>
    {team ? <Suspense fallback={<main className="team"><p role="status">Carregando painel da equipe…</p></main>}><Team /></Suspense> : <Booking />}
    <footer className="footer">Dados, valores e pagamentos de teste.</footer>
  </div>;
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
