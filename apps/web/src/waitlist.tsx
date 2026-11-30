import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';

type Settings = { active: boolean; strategy: 'chronological' | 'simultaneous'; responseMinutes: number; minimumNoticeMinutes: number };
type Booking = { id: string; startsAt: string; service: string; patient: string | null };
type Entry = { id: string; appointmentId: string; desiredStart: string; original: string; createdAt: string; service: string; professionalName: string | null; status: 'waiting' | 'accepted' | 'cancelled'; patient: string | null };
type Offer = { entryId: string; token: string | null; status: 'pending' | 'accepted' | 'expired' | 'closed'; startsAt: string; expiresAt: string };
type WaitlistQuery = { search: string; status: string };
type WaitlistData = { settings: Settings; bookings: Booking[]; bookingHasMore: boolean; entries: Entry[]; offers: Offer[]; offerHistory: Offer[]; serverNow: string; pageInfo: { page: number; pageSize: number; hasNext: boolean }; timeZone: string; canConfigure: boolean };
type GuestData = { canJoin: boolean; desiredStart: string | null; offers: { token: string; startsAt: string; expiresAt: string }[] };

const labels = { waiting: 'Aguardando', accepted: 'Antecipado', cancelled: 'Encerrado' } as const;

function dateTime(date: string, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(date));
}

export function WaitlistPanel({ organizationId }: { organizationId: string }) {
  const [data, setData] = useState<WaitlistData | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState<WaitlistQuery>({search:'',status:'all'});
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [queryError, setQueryError] = useState(false);
  const [register, setRegister] = useState(false);
  const [now, setNow] = useState(Date.now());
  const clock = useRef({server:Date.now(),received:performance.now()});
  const path = '/organizations/' + organizationId + '/waitlist';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setQueryError(false);
    request<WaitlistData>(path + '/search', 'POST', {...applied,page}, controller.signal)
      .then(result => { if(!controller.signal.aborted){ setData(result); setLoading(false); clock.current={server:Date.parse(result.serverNow),received:performance.now()};setNow(clock.current.server); } })
      .catch(() => { if (!controller.signal.aborted) { setError('Não foi possível carregar a lista de espera.'); setLoading(false); setQueryError(true); } });
    return () => controller.abort();
  }, [path, refresh, page, applied]);
  useEffect(() => { const timer=window.setInterval(()=>setNow(clock.current.server+performance.now()-clock.current.received),15000); return ()=>window.clearInterval(timer); },[]);

  async function submit(event: FormEvent<HTMLFormElement>, mode: 'settings' | 'entry') {
    event.preventDefault();
    const form=event.currentTarget, fields = new FormData(form);
    const configuration = {
      active: fields.has('active'), strategy: fields.get('strategy'),
      responseMinutes: Number(fields.get('limit')), minimumNoticeMinutes: Number(fields.get('notice')),
    };
    const entry = { appointmentId: fields.get('appointmentId'), day: fields.get('day'), time: fields.get('time') };
    setBusy(true); setError(''); setMessage('');
    try {
      await request(path + (mode === 'settings' ? '/settings' : ''), mode === 'settings' ? 'PUT' : 'POST', mode === 'settings' ? configuration : entry);
      if(mode==='entry'){
        setRegister(false); setPage(1); setSearch(''); setStatus('all'); setApplied({search:'',status:'all'});
      } else {
        const disclosure=form.closest('details');if(disclosure){disclosure.open=false;disclosure.querySelector('summary')?.focus();}
        setRefresh(value=>value+1);
      }
      setMessage(mode === 'settings' ? 'Configuração salva.' : 'Horário desejado registrado. O agendamento original foi mantido.');
    } catch {
      setError(mode === 'settings' ? 'Confira os prazos e a estratégia.' : 'Escolha um horário anterior compatível com a consulta.');
    } finally { setBusy(false); }
  }

  return <section className="clinic-section waitlist-panel" aria-label="Lista de espera">
    <div className="section-heading"><div><p className="eyebrow">Antecipações</p><h3>Lista de espera</h3></div>
      <button type="button" className="secondary" disabled={busy || loading} onClick={() => {setError('');setRefresh(value=>value+1);}}>Atualizar lista</button></div>
    <p>O horário confirmado fica reservado até uma oferta ser aceita e validada. Entrar na lista não cancela a consulta.</p>
    {error && !register && <p className="error" role="alert">{error}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {loading && <p role="status">Carregando lista de espera…</p>}
    {queryError && <button type="button" className="secondary" onClick={()=>{setError('');setRefresh(value=>value+1);}}>Tentar novamente</button>}
    {data && <>
      <div className="waitlist-policy"><strong>{data.settings.active?'Antecipação habilitada':'Novas antecipações pausadas'}</strong>
        <span>{data.settings.strategy==='chronological'?'Ordem de entrada':'Oferta simultânea'} · resposta em {data.settings.responseMinutes} min · antecedência mínima de {data.settings.minimumNoticeMinutes} min</span></div>
      <form className="waitlist-filters" aria-label="Buscar na lista de espera" onSubmit={event=>{
        event.preventDefault();setPage(1);setError('');setApplied({search,status});
      }}>
        <label>Buscar paciente na lista<input type="search" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)} /></label>
        <label>Situação da antecipação<select value={status} onChange={event=>setStatus(event.target.value)}>
          <option value="all">Todas</option><option value="waiting">Aguardando</option><option value="accepted">Antecipadas</option><option value="cancelled">Encerradas</option>
        </select></label><button type="submit" className="secondary" disabled={busy||loading}>Aplicar busca</button>
      </form>
      <div className="clinic-actions"><button type="button" className="primary" disabled={busy||loading||queryError||!data.settings.active||!data.bookings.length}
        onClick={()=>{setError('');setRegister(true);}}>Registrar horário desejado</button></div>
      {!loading&&!queryError&&<><p className="result-count">Página {data.pageInfo.page} · {data.entries.length} {data.entries.length===1?'registro':'registros'} nesta página · mais recentes primeiro</p>
        {!data.entries.length&&<p>Nenhum registro encontrado. Revise a busca e a situação.</p>}
        {!!data.entries.length&&<ul className="waitlist-entries" aria-label="Entradas da lista de espera">{data.entries.map(entry=>{
          const history=data.offerHistory.filter(offer=>offer.entryId===entry.id);
          const offers=data.offers.filter(offer=>offer.entryId===entry.id&&offer.status==='pending');
          return <li className="waitlist-entry" key={entry.id}>
            <header><div><strong>{entry.patient??'Paciente'}</strong><span>{entry.service}</span><span>{entry.professionalName??'Profissional restrito ou indisponível'}</span></div><span className={'waitlist-state waitlist-'+entry.status}>{entry.status==='waiting'&&offers.length?'Oferta enviada':labels[entry.status]}</span></header>
            <dl className="waitlist-dates"><div><dt>Horário confirmado</dt><dd>{dateTime(entry.original,data.timeZone)}</dd></div>
              <div><dt>Horário desejado</dt><dd>{dateTime(entry.desiredStart,data.timeZone)}</dd></div></dl>
            <p className="result-count">Solicitado em {dateTime(entry.createdAt,data.timeZone)}</p>
            {offers.map(offer=>{
              const minutes=Math.max(0,Math.ceil((Date.parse(offer.expiresAt)-now)/60000));
              return <div className="waitlist-offer" key={offer.startsAt+offer.expiresAt}><div><strong>Oferta: {dateTime(offer.startsAt,data.timeZone)}</strong>
                <span>Resposta até {dateTime(offer.expiresAt,data.timeZone)}</span>
                <span>{minutes>0?'Cerca de '+minutes+' min para responder':'Prazo estimado atingido. Atualize a lista.'}</span></div>
                {offer.token&&<a className="public-link" href={'/oferta#'+offer.token} target="_blank" rel="noopener noreferrer">Abrir link da oferta</a>}
              </div>;
            })}
            {!!history.length&&<details className="waitlist-history"><summary>Histórico de ofertas · {history.length}</summary><ul>{history.map((offer,index)=><li key={index}><strong>{offer.status==='expired'?'Oferta expirada':offer.status==='accepted'?'Oferta aceita':'Oferta encerrada'}</strong><span>{dateTime(offer.startsAt,data.timeZone)} · resposta até {dateTime(offer.expiresAt,data.timeZone)}</span></li>)}</ul></details>}
            {entry.status==='waiting'&&!offers.length&&<p className="waitlist-awaiting">Sem oferta disponível. O horário confirmado permanece reservado.</p>}
          </li>;
        })}</ul>}
        {(page>1||data.pageInfo.hasNext)&&<div className="clinic-actions">
          <button type="button" className="secondary" disabled={busy||page===1} onClick={()=>{setPage(value=>value-1);window.scrollTo({top:0});}}>Página anterior</button>
          <button type="button" className="secondary" disabled={busy||!data.pageInfo.hasNext} onClick={()=>{setPage(value=>value+1);window.scrollTo({top:0});}}>Próxima página</button>
        </div>}
      </>}
      {data.canConfigure&&<details className="invitation-form"><summary>Configurar lista de espera</summary>
        <form onSubmit={event=>void submit(event,'settings')}>
          <fieldset className="choices"><legend>Ativação</legend><label><input name="active" type="checkbox" defaultChecked={data.settings.active}/>Habilitar antecipação</label></fieldset>
          <label>Estratégia<select name="strategy" defaultValue={data.settings.strategy}><option value="chronological">Ordem de entrada</option><option value="simultaneous">Oferta simultânea</option></select></label>
          <label>Prazo de resposta em minutos<input name="limit" type="number" min={5} max={1440} defaultValue={data.settings.responseMinutes} required/></label>
          <label>Antecedência mínima em minutos<input name="notice" type="number" min={1} max={43200} defaultValue={data.settings.minimumNoticeMinutes} required/></label>
          <button className="primary" disabled={busy}>Salvar lista de espera</button>
        </form>
      </details>}
      {register&&<dialog className="waitlist-register" aria-label="Registrar horário desejado" ref={node=>{if(node&&!node.open)node.showModal();}}
        onCancel={event=>{event.preventDefault();if(!busy)setRegister(false);}}>
        <button type="button" className="secondary" disabled={busy} onClick={()=>setRegister(false)}>Voltar à lista</button>
        <h3>Solicitar antecipação</h3><p>A consulta atual continua garantida. A equipe registrará o horário pretendido.</p>
        {error&&<p role="alert" className="error">{error}</p>}
        <p className="result-count">Próximos {data.bookings.length} confirmados da busca.{data.bookingHasMore?' Há mais agendamentos; refine a busca por paciente.':''}</p>
        <form onSubmit={event=>void submit(event,'entry')}>
          <label>Agendamento confirmado<select name="appointmentId" required><option value="">Selecionar</option>{data.bookings.map(booking=><option key={booking.id} value={booking.id}>{booking.patient??'Paciente'} · {booking.service} · {dateTime(booking.startsAt,data.timeZone)}</option>)}</select></label>
          <label>Data desejada<input name="day" type="date" required/></label>
          <label>Horário desejado<input name="time" type="time" required/></label>
          <button className="primary" disabled={busy}>Entrar na lista de espera</button>
        </form>
      </dialog>}
    </>}
  </section>;
}

export function GuestWaitlist({ token, timeZone }: { token: string; timeZone: string }) {
  const [status, setStatus] = useState<GuestData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/public/reservations/waitlist';

  useEffect(() => {
    const controller = new AbortController();
    request<GuestData>(path + '/view', 'POST', { token }, controller.signal).then(setStatus)
      .catch(() => {});
    return () => controller.abort();
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      await request(path, 'POST', { token, day: data.get('day'), time: data.get('time') });
      setStatus(await request<GuestData>(path + '/view', 'POST', { token }));
    } catch {
      setError('Escolha um horário anterior compatível. Sua reserva atual foi mantida.');
    } finally { setBusy(false); }
  }

  if (!status?.canJoin && !status?.offers.length) return null;
  return <details className="invitation-form">
    <summary>Antecipar atendimento</summary>
    {error && <p className="error" role="alert">{error}</p>}
    {status?.desiredStart && <p className="notice">Horário desejado {dateTime(status.desiredStart, timeZone)}. Sua reserva atual foi mantida.</p>}
    {status?.offers.map((offer) => <p key={offer.token}>
      <a href={'/oferta#' + offer.token}>Ver oferta de {dateTime(offer.startsAt, timeZone)}</a>
    </p>)}
    {status?.canJoin && <form onSubmit={submit}>
      <label>Data desejada<input name="day" type="date" required /></label>
      <label>Horário desejado<input name="time" type="time" required /></label>
      <button className="primary" disabled={busy}>Salvar horário desejado</button>
    </form>}
  </details>;
}

export function PublicOffer() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [offer, setOffer] = useState<{ clinic: string; service: string; timeZone: string; desiredStart: string; expiresAt: string; status: string } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request<NonNullable<typeof offer>>('/public/offers/view', 'POST', { token }, controller.signal).then(setOffer)
      .catch(() => { if (!controller.signal.aborted) setError('A oferta está indisponível ou expirou.'); });
    return () => controller.abort();
  }, [token]);

  async function accept() {
    setError('');
    setBusy(true);
    try {
      await request('/public/offers/accept', 'POST', { token });
      setMessage('Antecipação confirmada.');
      setOffer((current) => current ? { ...current, status: 'accepted' } : null);
    } catch {
      setError('A oferta não pôde ser confirmada. Seu horário original foi mantido.');
    } finally { setBusy(false); }
  }

  return <main className="public-shell"><section className="public-card">
    <div className="brand"><span className="brand-mark" aria-hidden="true" />Vista <strong>Saúde</strong></div>
    <h1>Oferta de antecipação</h1>
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status" className="notice">{message}</p>}
    {!offer && !error && <p role="status">Carregando oferta…</p>}
    {offer && <><h2>{offer.clinic}</h2><p>{offer.service} · {dateTime(offer.desiredStart, offer.timeZone)}</p>
      {offer.status === 'pending' ? <><p>Resposta até {dateTime(offer.expiresAt, offer.timeZone)}.</p>
        <button type="button" className="primary" disabled={busy} onClick={() => void accept()}>Confirmar antecipação</button></>
        : !message && <p>{offer.status === 'accepted' ? 'Antecipação confirmada.' : 'A oferta já foi encerrada.'}</p>}
    </>}
  </section></main>;
}
