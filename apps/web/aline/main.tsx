import { StrictMode, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { appointmentTime, brl, frontDesk, localDay, request, viewLabels } from './api.js';
import type { Action, Conversation, ConversationView, Reply } from './api.js';
import { Team } from './team.js';
import './style.css';

type Stored = { conversation: Conversation; prompt?: Reply };
const sessionKey = 'vista.aline.demo.session';

function restore(): Stored | undefined {
  try {
    const value = sessionStorage.getItem(sessionKey);
    return value ? JSON.parse(value) as Stored : undefined;
  } catch { return undefined; }
}

const actions = [
  { kind:'catalog', label:'Ver procedimentos' }, { kind:'status', label:'Minha reserva' },
  { kind:'address', label:'Endereço' }, { kind:'handoff', label:'Falar com a equipe' },
] as const;

function Reception() {
  const [stored,setStored] = useState(restore);
  const [info,setInfo] = useState<ConversationView>();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const [text,setText] = useState('');
  const [note,setNote] = useState('');
  const [today,setToday] = useState(Date.now());
  const [offset,setOffset] = useState(0);
  const [usedSimulation,setUsedSimulation] = useState(false);
  const retry = useRef<{ action:Action; key:string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const conversation = stored?.conversation;
  const token = conversation?.token;
  const prompt = stored?.prompt;
  const state = info?.state ?? prompt?.state ?? conversation?.state;
  const payment = info?.payment;
  const reservation = info?.reservation;

  function save(value: Stored) {
    setStored(value);
    sessionStorage.setItem(sessionKey,JSON.stringify(value));
  }
  async function refresh(capability: string) {
    const view = await request<ConversationView>(frontDesk + '/view','POST',{ token:capability });
    setInfo(view);
    setOffset(Date.parse(view.serverTime)-Date.now());
  }
  useEffect(() => {
    if (!token) return;
    let active = true;
    async function check() {
      try {
        const data = await request<ConversationView>(frontDesk + '/view','POST',{ token });
        if (active) {
          setInfo(data);
          setOffset(Date.parse(data.serverTime)-Date.now());
        }
      } catch (failure) {
        if (active) setError((failure as Error).message);
      }
    }
    void check();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check();
    },3500);
    return () => { active = false; window.clearInterval(timer); };
  },[token]);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(Date.now()),1000);
    return () => window.clearInterval(timer);
  },[]);
  const seen = info?.messages.at(-1)?.id;
  useEffect(() => { bottom.current?.scrollIntoView({ block:'nearest' }); },[seen]);

  async function send(action: Action) {
    if (!conversation || pending) return;
    setPending(true); setError(''); setNote('');
    const saved = retry.current;
    const key = saved && JSON.stringify(saved.action)===JSON.stringify(action) ? saved.key : crypto.randomUUID();
    retry.current = { action,key };
    try {
      const result = await request<Reply>(frontDesk + '/messages','POST',{ token:conversation.token,key,action });
      retry.current = null;
      save({ conversation,prompt:result });
      if (action.kind==='text') setText('');
      await refresh(conversation.token);
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  }

  async function begin() {
    setPending(true); setError(''); setInfo(undefined);
    try {
      const next = await request<Conversation>(frontDesk + '/start','POST',{});
      save({ conversation:next });
      setUsedSimulation(false);
      retry.current = null;
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  }

  async function simulate() {
    if (!token) return;
    setPending(true); setNote(''); setError('');
    try {
      await request('/api/local/aline-demo/simulate-payment','POST',{ token });
      setUsedSimulation(true);
      setNote('Simulação enviada. A confirmação aparece após a verificação financeira.');
      await refresh(token);
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(false); }
  }

  function identity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void send({ kind:'identity',name:String(fields.get('name')),phone:String(fields.get('phone')),consent:true });
  }

  const remaining = payment ? Math.max(0,Math.ceil((Date.parse(payment.holdDeadline)-today-offset)/1000)) : 0;
  return (
    <main className="layout">
      <section className="intro">
        <p className="overline">AGENDA ONLINE</p>
        <h1>Seu próximo<br className="desktop" /> atendimento.</h1>
        <p>Escolha um procedimento, encontre um horário e acompanhe sua reserva com a recepção da clínica.</p>
        {!conversation && <button className="primary intro-action" type="button" onClick={() => void begin()} disabled={pending}>
          {pending ? 'Abrindo recepção…' : 'Iniciar atendimento'}
        </button>}
        {reservation && <aside className="summary" aria-label="Sua reserva">
          <p className="overline">SUA RESERVA</p>
          <h2>{viewLabels[reservation.status] ?? reservation.status}</h2>
          {info?.selection && <p className="summary-service"><strong>{info.selection.service}</strong> · {info.selection.professional}</p>}
          <p>{appointmentTime(reservation.startsAt)}</p>
          {typeof reservation.priceCents==='number' && <div className="detail"><span>Valor total</span>
            <strong>{brl(reservation.priceCents)}</strong></div>}
          {payment && <div className="detail"><span>Sinal</span><strong>{brl(payment.amountCents)}</strong></div>}
          {payment && reservation.status==='pending' && <div className="detail"><span>Prazo restante</span><strong>{Math.floor(remaining/60)} min {remaining%60} s</strong></div>}
          {payment && typeof reservation.priceCents==='number' && <div className="detail">
            <span>{payment.state==='received' ? 'Saldo restante' : 'Saldo após o sinal'}</span>
            <strong>{brl(Math.max(0,reservation.priceCents-payment.amountCents))}</strong></div>}
          {reservation.status==='confirmed' && payment && <p className="notice hint">Alterações após o sinal são atendidas pela equipe.</p>}
          {payment?.state==='received' && <p className="notice">Recebimento registrado no Vista Pay.</p>}
        </aside>}
      </section>
      <section className="panel reception" aria-labelledby="reception-title">
        <div className="panel-heading">
          <span className="monogram" aria-hidden="true">AR</span>
          <div><h2 id="reception-title">Recepção da clínica</h2><p>{state ? viewLabels[state] : 'Agendamento e atendimento'}</p></div>
        </div>
        <div className="transcript" aria-live="polite">
          <p className="bubble">{conversation?.message ?? 'Olá. Quando quiser, inicie o atendimento para consultar procedimentos e horários.'}</p>
          {info?.messages.map(item => <div className={item.sender==='staff' ? 'staff-message' : ''} key={item.id}>
            {item.sender==='staff' && <span className="message-caption">Equipe da clínica</span>}
            <p className="bubble">{item.message}</p>
          </div>)}
          <div ref={bottom} />
        </div>
        {conversation && <div className="controls">
          {payment?.checkout && remaining>0 && <section className="checkout-card" aria-label="Pagamento do sinal">
            <div><strong>Checkout InfinitePay</strong><p>Pix ou cartão na página da InfinitePay. Confira o recebedor antes de pagar.</p></div>
            <a className="primary external" href={payment.checkout.url} target="_blank" rel="noreferrer">Abrir checkout</a>
          </section>}
          {payment?.manualPix && remaining>0 && <div className="pix">
            <strong>Pix com conferência da equipe</strong><span>{payment.manualPix}</span>
          </div>}
          {payment?.pix && remaining>0 && <div className="pix">
            <strong>{payment.environment==='local' ? 'Pix simulado' : 'Pix do sinal'}</strong>
            {payment.environment!=='local' && <img alt="QR Code Pix do sinal" width="160" height="160"
              src={'data:image/png;base64,' + payment.pix.imageBase64} />}
            <button type="button" onClick={() => void navigator.clipboard.writeText(payment.pix!.copyPaste)
              .then(() => setNote('Pix Copia e Cola copiado.')).catch(() => setError('Não foi possível copiar o código.'))}>Copiar código Pix</button>
            {payment.provider==='simulated' && <button className="primary" type="button" onClick={() => void simulate()}
              disabled={pending || usedSimulation}>Simular pagamento</button>}
          </div>}
          {!['human','resolved'].includes(state ?? '') && <>
            {prompt?.options && <div className="options" role="group" aria-label="Opções disponíveis">
              {prompt.options.map((option,index) => <button key={option} type="button" disabled={pending}
                onClick={() => void send({ kind:'choice',number:index+1 })}>{option}</button>)}
            </div>}
            {prompt?.input==='date' && <form className="inline" onSubmit={event => {
              event.preventDefault();
              const date = String(new FormData(event.currentTarget).get('date'));
              void send({ kind:'date',date });
            }}><label>Data desejada<input name="date" type="date" required defaultValue={localDay(3)} min={localDay()} /></label>
              <button className="primary" disabled={pending}>Consultar horários</button>
            </form>}
            {prompt?.input==='identity' && <form className="identity" onSubmit={identity}>
              <label>Nome<input name="name" autoComplete="name" required minLength={2} maxLength={120} /></label>
              <label>Telefone<input name="phone" type="tel" autoComplete="tel" required minLength={8} maxLength={32} /></label>
              <label className="consent"><input type="checkbox" required /> Autorizo usar estes dados para agendar meu atendimento.</label>
              <button className="primary" disabled={pending}>Reservar horário</button>
            </form>}
            {prompt?.input==='cancel' && <button type="button" onClick={() => void send({ kind:'confirm_cancel' })} disabled={pending}>
              Confirmar cancelamento
            </button>}
            <div className="quick" aria-label="Ações rápidas">
              {actions.map(item => <button type="button" key={item.kind} disabled={pending}
                onClick={() => void send({kind:item.kind})}>{item.label}</button>)}
              {reservation && ['pending','confirmed'].includes(reservation.status) && <>
                <button type="button" onClick={() => void send({ kind:'reschedule' })} disabled={pending}>Reagendar</button>
                <button type="button" onClick={() => void send({ kind:'cancel' })} disabled={pending}>Cancelar</button>
              </>}
            </div>
          </>}
          {state!=='resolved' && <form className="composer" onSubmit={event => {
            event.preventDefault();
            if (text.trim()) void send({ kind:'text',text:text.trim() });
          }}>
            <label className="sr-only" htmlFor="message">Mensagem</label>
            <input id="message" value={text} onChange={event => setText(event.target.value)} placeholder="Escreva sua mensagem" maxLength={500} required />
            <button className="primary" disabled={pending}>Enviar</button>
          </form>}
        </div>}
        {note && <p className="feedback" role="status">{note}</p>}
        {error && <p className="feedback error" role="alert">{error} {token && <button type="button" onClick={() => void begin()}>Novo atendimento</button>}</p>}
      </section>
    </main>
  );
}

function App() {
  const team = new URLSearchParams(location.search).has('equipe');
  return <>
    <header className="header"><div className="bar">
      <a href="/aline/" className="brand"><span aria-hidden="true">AR</span><strong>Aline Rodrigues</strong></a>
      <nav aria-label="Áreas da demonstração">
        <a href="/aline/" aria-current={team ? undefined : 'page'}>Agendamento</a>
        <a href="/aline/?equipe=1" aria-current={team ? 'page' : undefined}>Painel da equipe</a>
      </nav>
    </div></header>
    {team ? <Team /> : <Reception />}
    <footer className="footer">Demonstração local · Dados, valores e pagamentos de teste.</footer>
  </>;
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
