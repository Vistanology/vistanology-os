import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';

type Settings = { active: boolean; strategy: 'chronological' | 'simultaneous'; responseMinutes: number; minimumNoticeMinutes: number };
type Booking = { id: string; startsAt: string; service: string; patient: string | null };
type Entry = { id: string; appointmentId: string; desiredStart: string; original: string; status: 'waiting' | 'accepted' | 'cancelled'; patient: string | null };
type Offer = { entryId: string; token: string; startsAt: string; expiresAt: string };
type WaitlistData = { settings: Settings; bookings: Booking[]; entries: Entry[]; offers: Offer[]; timeZone: string; canConfigure: boolean };
type GuestData = { canJoin: boolean; desiredStart: string | null; offers: Offer[] };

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
  const path = '/organizations/' + organizationId + '/waitlist';

  useEffect(() => {
    const controller = new AbortController();
    request<WaitlistData>(path, 'GET', undefined, controller.signal).then(setData)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar a lista de espera.'); });
    return () => controller.abort();
  }, [path, refresh]);

  async function submit(event: FormEvent<HTMLFormElement>, mode: 'settings' | 'entry') {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const configuration = {
      active: fields.has('active'), strategy: fields.get('strategy'),
      responseMinutes: Number(fields.get('limit')), minimumNoticeMinutes: Number(fields.get('notice')),
    };
    const entry = { appointmentId: fields.get('appointmentId'), day: fields.get('day'), time: fields.get('time') };
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request(path + (mode === 'settings' ? '/settings' : ''), mode === 'settings' ? 'PUT' : 'POST', mode === 'settings' ? configuration : entry);
      setData(await request<WaitlistData>(path));
      setMessage(mode === 'settings' ? 'Configuração salva.' : 'Horário desejado registrado. O agendamento original foi mantido.');
    } catch {
      setError(mode === 'settings' ? 'Confira os prazos e a estratégia.' : 'Escolha um horário anterior compatível com a consulta.');
    } finally { setBusy(false); }
  }

  return <section className="clinic-section" aria-label="Lista de espera">
    <h3>Lista de espera</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {!data && !error && <p role="status">Carregando lista de espera…</p>}
    {data && <>
      <button type="button" className="secondary" disabled={busy} onClick={() => setRefresh((value) => value + 1)}>Atualizar lista</button>
      {data.canConfigure && <details className="invitation-form"><summary>Configurar lista de espera</summary>
        <form onSubmit={(event) => void submit(event, 'settings')}>
          <fieldset className="choices"><legend>Ativação</legend>
            <label><input name="active" type="checkbox" defaultChecked={data.settings.active} />Habilitar antecipação</label>
          </fieldset>
          <label>Estratégia<select name="strategy" defaultValue={data.settings.strategy}>
            <option value="chronological">Ordem de entrada</option><option value="simultaneous">Oferta simultânea</option>
          </select></label>
          <label>Prazo de resposta em minutos<input name="limit" type="number" min={5} max={1440} defaultValue={data.settings.responseMinutes} required /></label>
          <label>Antecedência mínima em minutos<input name="notice" type="number" min={1} max={43200} defaultValue={data.settings.minimumNoticeMinutes} required /></label>
          <button className="primary" disabled={busy}>Salvar lista de espera</button>
        </form>
      </details>}
      {!!data.bookings.length && data.settings.active && <details className="invitation-form"><summary>Registrar horário desejado</summary>
        <form onSubmit={(event) => void submit(event, 'entry')}>
          <label>Agendamento confirmado<select name="appointmentId" required><option value="">Selecionar</option>
            {data.bookings.map((booking) => <option key={booking.id} value={booking.id}>{booking.patient} · {booking.service} · {dateTime(booking.startsAt, data.timeZone)}</option>)}
          </select></label>
          <label>Data desejada<input name="day" type="date" required /></label>
          <label>Horário desejado<input name="time" type="time" required /></label>
          <button className="primary" disabled={busy}>Entrar na lista de espera</button>
        </form>
      </details>}
      {!data.entries.length && <p>Ninguém está na lista de espera.</p>}
      {!!data.entries.length && <ul className="organization-list" aria-label="Entradas da lista de espera">{data.entries.map((entry) => {
        const offers = data.offers.filter((offer) => offer.entryId === entry.id);
        return <li className="schedule-entry" key={entry.id}><div>
          <strong>{entry.patient} · {labels[entry.status]}</strong>
          <span>Desejado {dateTime(entry.desiredStart, data.timeZone)}</span>
          <span>Agendamento atual {dateTime(entry.original, data.timeZone)}</span>
          {offers.map((offer) => <span key={offer.token}>Oferta até {dateTime(offer.expiresAt, data.timeZone)} · <a className="public-link"
            href={'/oferta#' + offer.token} target="_blank" rel="noopener noreferrer">Abrir link da oferta</a></span>)}
        </div></li>;
      })}</ul>}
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
