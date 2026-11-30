import { useEffect, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';
import { GuestWaitlist } from './waitlist.js';
import { PublicShell,readable,publicError,reservationStatus } from './public-ui.js';
import type { Branding } from './public-ui.js';
export { PublicBooking } from './public-wizard.js';
export { reservationStatus } from './public-ui.js';
type Reservation = {
  clinic:string;service:string;professional:string;timeZone:string;startsAt:string;endsAt:string;approvalDeadline:string|null;
  status:keyof typeof reservationStatus;canCancel:boolean;attendanceConfirmed:boolean;canConfirmAttendance:boolean;whatsappAllowed:boolean;
  branding:Branding|null;selfServiceCutoffHours:number;insurance:{plan:string;provider:string}|null;
};

const readToken = () => window.location.hash.slice(1);
const subscribeToken = (listener: () => void) => { window.addEventListener('hashchange', listener); return () => window.removeEventListener('hashchange', listener); };
export function ReservationManagement() {
  const token = useSyncExternalStore(subscribeToken, readToken);
  return <ReservationDetails key={token} token={token} />;
}
function ReservationDetails({ token }: { token: string }) {
  const [booking, setBooking] = useState<Reservation | null>(null);
  const [message, setMessage] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [available, setAvailable] = useState<{ startsAt: string }[] | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newSlot, setNewSlot] = useState('');
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);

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
      setStale(true);
      setMessage(publicError(failure, 'Não foi possível confirmar o resultado do cancelamento. Atualize a reserva antes de tentar novamente.'));
    } finally { setBusy(false); }
  }

  async function findTimes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAvailable(null);
    setNewSlot('');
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
    const startsAt = newSlot;
    if (!startsAt) return;
    setBusy(true);
    setMessage('');
    try {
      await request('/public/reservations/move', 'POST', { token, day: newDate, startsAt });
      setBooking(await request<Reservation>('/public/reservations/view', 'POST', { token }));
      setRescheduling(false);
      setAvailable(null);
    } catch (failure) {
      setStale(true);
      setMessage(publicError(failure, 'Não foi possível confirmar o resultado do reagendamento. Atualize a reserva antes de tentar novamente.'));
    } finally { setBusy(false); }
  }

  async function updatePreference(kind: 'whatsapp' | 'attendance', allowed?: boolean) {
    setBusy(true);
    setMessage('');
    try {
      await request('/public/reservations/' + kind, 'POST', { token, allowed });
      setBooking(await request<Reservation>('/public/reservations/view', 'POST', { token }));
    } catch (failure) {
      setStale(true);
      setMessage(publicError(failure, 'Não foi possível atualizar a reserva.'));
    } finally { setBusy(false); }
  }

  async function refresh() {
    setBusy(true); setMessage('');
    try { setBooking(await request<Reservation>('/public/reservations/view', 'POST', { token })); setStale(false); setConfirmCancel(false); setRescheduling(false); setAvailable(null); }
    catch (failure) { setStale(true); setMessage(publicError(failure, 'A reserva não pôde ser consultada. O link pode ter expirado ou sido revogado.')); }
    finally { setBusy(false); }
  }

  return <PublicShell branding={booking?.branding}>
    <h1>Minha reserva</h1>
    {message && <p className="error" role="alert">{message}</p>}
    {!booking && !message && <p role="status">Carregando reserva…</p>}
    {booking && <><h2>{reservationStatus[booking.status]}</h2>
      {stale && <p className="patient-demo">O resumo abaixo pode estar desatualizado. Consulte o estado atual para continuar.</p>}
      <button type="button" className="secondary" disabled={busy} onClick={() => void refresh()}>Atualizar reserva</button>
      <p className="eyebrow">{booking.clinic}</p>
      <dl className="patient-reservation-summary"><div><dt>Atendimento</dt><dd>{booking.service}</dd></div><div><dt>Profissional</dt><dd>{booking.professional}</dd></div>
        <div><dt>Data e horário</dt><dd>{readable(booking.startsAt, booking.timeZone)}</dd></div><div><dt>Modalidade</dt><dd>{booking.insurance ? booking.insurance.provider + ' · ' + booking.insurance.plan : 'Particular'}</dd></div></dl>
      {booking.status === 'pending' && booking.approvalDeadline && <p className="patient-demo">A clínica precisa decidir até {readable(booking.approvalDeadline, booking.timeZone)}. Esta solicitação ainda não é uma consulta confirmada.</p>}
      {booking.status === 'expired' && <p>A solicitação expirou. Entre em contato com a clínica para consultar uma nova disponibilidade.</p>}
      {(booking.status === 'pending' || booking.status === 'confirmed') && <p className="patient-help">Alterações pelo link são permitidas até {booking.selfServiceCutoffHours} horas antes do atendimento. Após o limite, fale com a clínica.</p>}
      {booking.canCancel && !stale && !confirmCancel && !rescheduling && <div className="clinic-actions">
        <button type="button" className="secondary" onClick={() => setRescheduling(true)}>Reagendar reserva</button>
        <button type="button" className="secondary" onClick={() => setConfirmCancel(true)}>Cancelar reserva</button>
      </div>}
      {booking.canCancel && !stale && confirmCancel && <div className="clinic-actions">
        <p>Ao confirmar o cancelamento, o horário será liberado.</p>
        <button type="button" className="secondary" onClick={() => setConfirmCancel(false)} disabled={busy}>Manter a reserva</button>
        <button type="button" className="primary" onClick={() => void cancel()} disabled={busy}>Confirmar cancelamento</button>
      </div>}
      {booking.canCancel && !stale && rescheduling && <>
        <form onSubmit={findTimes}>
          <label>Nova data<input type="date" value={newDate} required disabled={busy} onChange={(event) => { setNewDate(event.target.value); setAvailable(null); setNewSlot(''); }} /></label>
          <button className="secondary" disabled={busy}>Consultar horários</button>
        </form>
        {available?.length === 0 && <p>Nenhum horário disponível nesta data.</p>}
        {!!available?.length && <form onSubmit={move}>
          <p>O horário atual só será alterado após a confirmação válida.</p>
          <div className="patient-time-options" role="group" aria-label="Novos horários disponíveis">{available.map(slot => <button type="button" className="secondary" key={slot.startsAt} aria-pressed={newSlot === slot.startsAt} disabled={busy} onClick={() => setNewSlot(slot.startsAt)}>{readable(slot.startsAt, booking.timeZone, false)}</button>)}</div>
          <button className="primary" disabled={busy || !newSlot}>Confirmar novo horário</button>
        </form>}
        <button type="button" className="secondary" disabled={busy} onClick={() => { setRescheduling(false); setAvailable(null); setMessage(''); }}>Voltar para reserva</button>
      </>}
      {booking.attendanceConfirmed && <p className="notice" role="status">Presença confirmada.</p>}
      {booking.canConfirmAttendance && !booking.attendanceConfirmed && <button type="button" className="secondary" disabled={busy || stale}
        onClick={() => void updatePreference('attendance')}>Confirmar presença</button>}
      {booking.status === 'confirmed' && !stale && <GuestWaitlist token={token} timeZone={booking.timeZone} />}
      <section className="settings-section" aria-label="Avisos simulados">
        <h2>Avisos simulados</h2>
        <p>{booking.whatsappAllowed ? 'Avisos de WhatsApp simulados habilitados.' : 'Avisos de WhatsApp simulados desabilitados.'}</p>
        <button type="button" className="secondary" disabled={busy || stale} onClick={() => void updatePreference('whatsapp', !booking.whatsappAllowed)}>
          {booking.whatsappAllowed ? 'Desativar avisos' : 'Ativar avisos simulados'}
        </button>
      </section>
    </>}
  </PublicShell>;
}
