import { useEffect, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { ApiError, request } from './api.js';
import { GuestWaitlist } from './waitlist.js';

type Branding = { accentColor: string | null; logoImage: string | null };
type Catalog = {
  branding: Branding | null;
  name: string; timeZone: string; careMode: 'particular' | 'insurance' | 'both';
  services: { serviceId: string; service: string; professionalId: string; professional: string }[];
  insurance: { planId: string; plan: string; provider: string; serviceId: string; professionalId: string }[];
};
type Status = 'pending' | 'confirmed' | 'cancelled' | 'expired';
type Booking = { status: Status; startsAt: string; approvalDeadline: string | null; manageToken: string };
type Reservation = {
  clinic: string; service: string; timeZone: string; startsAt: string; status: Status; canCancel: boolean;
  attendanceConfirmed: boolean; canConfirmAttendance: boolean; whatsappAllowed: boolean;
};

export const reservationStatus = { pending: 'Aguardando aprovação', confirmed: 'Confirmado', cancelled: 'Cancelado', expired: 'Expirado' };

function readable(instant: string, timeZone: string, date = true) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: date ? 'medium' : undefined, timeStyle: 'short' }).format(new Date(instant));
}

function publicError(error: unknown, fallback: string) {
  return error instanceof ApiError && error.status === 429 ? 'Aguarde um minuto e tente novamente.' : fallback;
}

function PublicShell({ children, branding }: { children: ReactNode; branding?: Branding | null }) {
  return <main className="public-shell" style={{ '--clinic-accent': branding?.accentColor ?? '#177988' } as CSSProperties}><section className="public-card">
    {branding?.logoImage && <img className="public-clinic-logo" src={branding.logoImage} alt="Logotipo da clínica" />}
    <div className="brand"><span className="brand-mark" aria-hidden="true" />Vista <strong>Saúde</strong></div>
    {children}
    <footer className="public-footer">Agendamento por Vista Saúde · Vistanology OS</footer>
  </section></main>;
}

export function PublicBooking({ slug }: { slug: string }) {
  const path = '/public/clinics/' + slug;
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [date, setDate] = useState('');
  const [service, setService] = useState('');
  const [professional, setProfessional] = useState('');
  const [plan, setPlan] = useState('');
  const [slots, setSlots] = useState<{ startsAt: string }[] | null>(null);
  const [completed, setCompleted] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [creationKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    const controller = new AbortController();
    request<Catalog>(path, 'GET', undefined, controller.signal).then(setCatalog)
      .catch(() => { if (!controller.signal.aborted) setError('O agendamento online deste estabelecimento está indisponível.'); });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    setSlots(null);
    if (!date || !service || !professional) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ day: date, serviceId: service, professionalId: professional });
    if (plan) query.set('insurancePlanId', plan);
    request<{ startsAt: string }[]>(path + '/slots?' + query, 'GET', undefined, controller.signal).then(setSlots)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível consultar os horários.'); });
    return () => controller.abort();
  }, [date, path, plan, professional, refresh, service]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await request<Booking>(path + '/appointments', 'POST', {
        name: data.get('name'), phone: data.get('phone'), email: data.get('email'),
        startsAt: data.get('startsAt'), day: date, serviceId: service, professionalId: professional,
        creationKey, insurancePlanId: plan || undefined,
      });
      setCompleted(result);
    } catch (failure) {
      setError(publicError(failure, 'Não foi possível reservar o horário. Confira os dados e a disponibilidade.'));
      setRefresh((count) => count + 1);
    } finally {
      setBusy(false);
    }
  }

  if (!catalog) return <PublicShell><h1>Agendamento online</h1>
    {error ? <p className="error" role="alert">{error}</p> : <p role="status">Carregando estabelecimento…</p>}
  </PublicShell>;
  if (completed) return <PublicShell branding={catalog.branding}>
    <h1>{reservationStatus[completed.status]}</h1>
    <p>{catalog.name} · {readable(completed.startsAt, catalog.timeZone)}</p>
    {completed.approvalDeadline && completed.status === 'pending' && <p>A clínica tem até {readable(completed.approvalDeadline, catalog.timeZone)} para decidir.</p>}
    <a className="public-link" href={'/reserva#' + completed.manageToken}>Gerenciar minha reserva</a>
    <p className="summary">Guarde o link de gerenciamento para consultar esta reserva.</p>
  </PublicShell>;

  const planOptions = [...new Map(catalog.insurance.map((entry) => [entry.planId, entry])).values()];
  const terms = catalog.insurance.filter((entry) => entry.planId === plan);
  const matches = plan ? catalog.services.filter((entry) => terms.some((term) =>
    term.serviceId === entry.serviceId && term.professionalId === entry.professionalId)) : catalog.services;
  const serviceOptions = [...new Map(matches.map((entry) => [entry.serviceId, entry])).values()];
  const professionals = matches.filter((entry) => entry.serviceId === service);

  return <PublicShell branding={catalog.branding}>
    <h1>{catalog.name}</h1><p className="summary">Agendamento online</p>
    {error && <p className="error" role="alert">{error}</p>}
    {!catalog.services.length ? <p>Nenhum serviço está disponível para agendamento online.</p> : <form onSubmit={submit}>
      <fieldset className="booking-step"><legend><span>1</span> Escolha seu atendimento</legend>
      {catalog.careMode !== 'particular' && <label>Modalidade<select value={plan} required={catalog.careMode === 'insurance'}
        onChange={(event) => { setPlan(event.target.value); setService(''); setProfessional(''); setError(''); }}>
        <option value="">{catalog.careMode === 'insurance' ? 'Selecionar plano' : 'Particular'}</option>
        {planOptions.map((entry) => <option key={entry.planId} value={entry.planId}>{entry.provider} · {entry.plan}</option>)}
      </select></label>}
      <label>Serviço<select value={service} required disabled={catalog.careMode === 'insurance' && !plan}
        onChange={(event) => { setService(event.target.value); setProfessional(''); setError(''); }}>
        <option value="">Selecionar</option>{serviceOptions.map((entry) => <option key={entry.serviceId} value={entry.serviceId}>{entry.service}</option>)}
      </select></label>
      <label>Profissional<select value={professional} required disabled={!service}
        onChange={(event) => { setProfessional(event.target.value); setError(''); }}>
        <option value="">Selecionar</option>{professionals.map((entry) => <option key={entry.professionalId} value={entry.professionalId}>{entry.professional}</option>)}
      </select></label>
      <label>Data do atendimento<input type="date" value={date} required disabled={!professional}
        onChange={(event) => { setDate(event.target.value); setError(''); }} /></label>
      </fieldset>
      {slots?.length === 0 && <p>Nenhum horário está disponível nesta data.</p>}
      {date && professional && !slots && !error && <p role="status">Consultando horários…</p>}
      {!!slots?.length && <>
        <fieldset className="booking-step"><legend><span>2</span> Horário e contato</legend>
        <label>Horário<select name="startsAt" required>{slots.map((slot) =>
          <option key={slot.startsAt} value={slot.startsAt}>{readable(slot.startsAt, catalog.timeZone, false)}</option>)}</select></label>
        <label>Nome<input name="name" autoComplete="name" required minLength={2} maxLength={140} /></label>
        <label>Telefone<input name="phone" type="tel" autoComplete="tel" required maxLength={35} /></label>
        <label>E-mail (opcional)<input name="email" type="email" autoComplete="email" maxLength={254} /></label>
        </fieldset>
        {plan && <p className="notice">A clínica verificará a elegibilidade do convênio antes de confirmar.</p>}
        <button className="primary" disabled={busy}>{busy ? 'Aguarde…' : 'Reservar horário'}</button>
      </>}
    </form>}
  </PublicShell>;
}

export function ReservationManagement() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [booking, setBooking] = useState<Reservation | null>(null);
  const [message, setMessage] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [available, setAvailable] = useState<{ startsAt: string }[] | null>(null);
  const [newDate, setNewDate] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request<Reservation>('/public/reservations/view', 'POST', { token }, controller.signal).then(setBooking)
      .catch(() => { if (!controller.signal.aborted) setMessage('A reserva está indisponível ou o link expirou.'); });
    return () => controller.abort();
  }, [token]);

  async function cancel() {
    setBusy(true);
    setMessage('');
    try {
      await request('/public/reservations/cancel', 'POST', { token });
      setBooking(await request<Reservation>('/public/reservations/view', 'POST', { token }));
      setConfirmCancel(false);
    } catch (failure) {
      setMessage(publicError(failure, 'O cancelamento online está indisponível. Entre em contato com a clínica.'));
    } finally { setBusy(false); }
  }

  async function findTimes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAvailable(null);
    setMessage('');
    setBusy(true);
    try {
      setAvailable(await request<{ startsAt: string }[]>('/public/reservations/slots', 'POST', { token, day: newDate }));
    } catch (failure) {
      setMessage(publicError(failure, 'Não foi possível consultar os horários.'));
    } finally { setBusy(false); }
  }

  async function move(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const startsAt = new FormData(event.currentTarget).get('startsAt');
    setBusy(true);
    setMessage('');
    try {
      await request('/public/reservations/move', 'POST', { token, day: newDate, startsAt });
      setBooking(await request<Reservation>('/public/reservations/view', 'POST', { token }));
      setRescheduling(false);
      setAvailable(null);
    } catch (failure) {
      setMessage(publicError(failure, 'Não foi possível reagendar. O horário original continua reservado.'));
    } finally { setBusy(false); }
  }

  async function updatePreference(kind: 'whatsapp' | 'attendance', allowed?: boolean) {
    setBusy(true);
    setMessage('');
    try {
      await request('/public/reservations/' + kind, 'POST', { token, allowed });
      setBooking(await request<Reservation>('/public/reservations/view', 'POST', { token }));
    } catch (failure) {
      setMessage(publicError(failure, 'Não foi possível atualizar a reserva.'));
    } finally { setBusy(false); }
  }

  return <PublicShell>
    <h1>Minha reserva</h1>
    {message && <p className="error" role="alert">{message}</p>}
    {!booking && !message && <p role="status">Carregando reserva…</p>}
    {booking && <><h2>{reservationStatus[booking.status]}</h2>
      <p>{booking.clinic} · {booking.service}</p><p>{readable(booking.startsAt, booking.timeZone)}</p>
      {booking.canCancel && !confirmCancel && !rescheduling && <div className="clinic-actions">
        <button type="button" className="secondary" onClick={() => setRescheduling(true)}>Reagendar reserva</button>
        <button type="button" className="secondary" onClick={() => setConfirmCancel(true)}>Cancelar reserva</button>
      </div>}
      {booking.canCancel && confirmCancel && <div className="clinic-actions">
        <button type="button" className="secondary" onClick={() => setConfirmCancel(false)} disabled={busy}>Manter a reserva</button>
        <button type="button" className="primary" onClick={() => void cancel()} disabled={busy}>Confirmar cancelamento</button>
      </div>}
      {booking.canCancel && rescheduling && <>
        <form onSubmit={findTimes}>
          <label>Nova data<input type="date" value={newDate} required onChange={(event) => { setNewDate(event.target.value); setAvailable(null); }} /></label>
          <button className="secondary" disabled={busy}>Consultar horários</button>
        </form>
        {available?.length === 0 && <p>Nenhum horário disponível nesta data.</p>}
        {!!available?.length && <form onSubmit={move}>
          <label>Novo horário<select name="startsAt">{available.map((slot) =>
            <option key={slot.startsAt} value={slot.startsAt}>{readable(slot.startsAt, booking.timeZone, false)}</option>)}</select></label>
          <button className="primary" disabled={busy}>Confirmar novo horário</button>
        </form>}
        <button type="button" className="secondary" disabled={busy} onClick={() => { setRescheduling(false); setAvailable(null); setMessage(''); }}>Voltar para reserva</button>
      </>}
      {booking.attendanceConfirmed && <p className="notice" role="status">Presença confirmada.</p>}
      {booking.canConfirmAttendance && !booking.attendanceConfirmed && <button type="button" className="secondary" disabled={busy}
        onClick={() => void updatePreference('attendance')}>Confirmar presença</button>}
      {booking.status === 'confirmed' && <GuestWaitlist token={token} timeZone={booking.timeZone} />}
      <section className="settings-section" aria-label="Avisos simulados">
        <h2>Avisos simulados</h2>
        <p>{booking.whatsappAllowed ? 'Avisos de WhatsApp simulados habilitados.' : 'Avisos de WhatsApp simulados desabilitados.'}</p>
        <button type="button" className="secondary" disabled={busy} onClick={() => void updatePreference('whatsapp', !booking.whatsappAllowed)}>
          {booking.whatsappAllowed ? 'Desativar avisos' : 'Ativar avisos simulados'}
        </button>
      </section>
    </>}
  </PublicShell>;
}
