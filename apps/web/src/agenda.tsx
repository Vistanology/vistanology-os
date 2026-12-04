import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CSSProperties, FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { WorkWindows } from './clinic-settings.js';
import { AgendaTimeline } from './agenda-timeline.js';
import { AgendaWeek } from './agenda-week.js';
import { AgendaMobile } from './agenda-mobile.js';
import { reservationStatus } from './public-booking.js';

type Option = { id: string; name: string };
type Appointment = {
  id: string; patientName: string | null; professionalId: string; serviceId: string; serviceLabel: string;
  startsAt: string; endsAt: string; status: keyof typeof reservationStatus; insurancePlanId: string | null;
  pendingReason: 'manual_approval' | 'payment_hold' | null;
};
type AgendaData = {
  hours: { professionalId: string; opensAt: string; closesAt: string }[];
  windows: { professionalId: string | null; type: 'block' | 'hours'; beginsAt: string; endsAt: string; reason: string }[];
  clinicHours: { opensAt: string; closesAt: string };
  rows: Appointment[]; staff: Option[]; services: (Option & { specialtyId: string })[];
  links: { serviceId: string; professionalId: string }[];
  blocks: { id: string; reason: string; professionalId: string | null }[];
  plans: (Option & { provider: string })[];
  insuranceLinks: { planId: string; serviceId: string; professionalId: string; authorizationRequired: boolean }[];
  careMode: 'particular' | 'insurance' | 'both';
  timeZone: string; canConfigure: boolean;
};
type Slot = { startsAt: string; endsAt: string };
type View = 'day' | 'week' | 'month' | 'list';
const views = { day: 'Diária', week: 'Semanal', month: 'Mensal', list: 'Lista' } as const;

function dayInZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return ['year', 'month', 'day'].map((part) => parts.find((entry) => entry.type === part)?.value).join('-');
}

function dateAt(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function range(day: string, view: View) {
  const date = new Date(day + 'T00:00:00Z');
  if (view === 'month') {
    const first = day.slice(0, 7) + '-01';
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    return { first, last };
  }
  if (view === 'week') {
    const monday = dateAt(day, -(date.getUTCDay() || 7) + 1);
    return { first: monday, last: dateAt(monday, 6) };
  }
  return { first: day, last: view === 'list' ? dateAt(day, 6) : day };
}

function time(instant: string, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(instant));
}

export function AgendaPanel({ organizationId, timeZone, specialties }: { organizationId: string; timeZone: string; specialties: Option[] }) {
  const [day, setDay] = useState(() => dayInZone(new Date(), timeZone));
  const [view, setView] = useState<View>('day');
  const [professionalFilter, setProfessionalFilter] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('');
  const [agenda, setAgenda] = useState<AgendaData | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [booking, setBooking] = useState<Appointment | 'new' | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [destination, setDestination] = useState<string>();
  const [approving, setApproving] = useState<Appointment | null>(null);
  const base = '/organizations/' + organizationId + '/agenda';
  const { first, last } = range(day, view);

  useEffect(() => {
    if (!day) return;
    const controller = new AbortController();
    setAgenda(null);
    request<AgendaData>(base + '?day=' + first + '&through=' + last, 'GET', undefined, controller.signal).then(setAgenda)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar a agenda.'); });
    return () => controller.abort();
  }, [base, day, first, last, refresh]);

  function shiftPeriod(direction: number) {
    const current = new Date(day + 'T12:00:00Z');
    if (view === 'month') { current.setUTCDate(1); current.setUTCMonth(current.getUTCMonth() + direction); }
    else current.setUTCDate(current.getUTCDate() + direction * (view === 'week' || view === 'list' ? 7 : 1));
    setDay(current.toISOString().slice(0, 10)); setError(''); setMessage('');
  }

  function refreshDay(date?: string) {
    if (date) setDay(date);
    setError('');
    setRefresh((count) => count + 1);
  }

  async function mutate(operation: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await operation();
      setMessage(success);
      refreshDay();
      setCancelling(null);
      setApproving(null);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? 'Este dia possui atendimentos ou o horário está indisponível.'
        : 'Não foi possível concluir. Confira os dados e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  function saveLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutate(() => request(base + '/links', 'POST', { professionalId: fields.get('professionalId'), serviceId: fields.get('serviceId') }),
      'Serviço vinculado ao profissional.');
  }

  function saveBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutate(() => request(base + '/blocks', 'POST', { day, professionalId: fields.get('professionalId') || null, reason: fields.get('reason') }),
      'Bloqueio registrado.');
  }

  function openBooking(item: Appointment, date?: string) {
    setSelected(null);
    setCancelling(null);
    setError('');
    if (item.pendingReason === 'payment_hold') { setBooking(null); setApproving(null); setSelected(item); return; }
    if (item.status === 'pending') { setBooking(null); setApproving(item); return; }
    setApproving(null);
    if (item.status !== 'confirmed' || Date.parse(item.startsAt) <= Date.now()) { setBooking(null); return; }
    setDestination(date);
    setBooking(item);
  }

  const rows = agenda?.rows.filter((item) => (!professionalFilter || item.professionalId === professionalFilter)
    && (!specialtyFilter || agenda.services.find((service) => service.id === item.serviceId)?.specialtyId === specialtyFilter)) ?? [];
  const calendar = view === 'week' || view === 'month';
  const days = Array.from({ length: (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1 }, (_, offset) => dateAt(first, offset));
  return <section className="clinic-section" aria-label="Agenda">
    <div className="agenda-toolbar"><div className="agenda-title-row"><h3>Agenda</h3><div className="calendar-navigation">
      <button type="button" className="icon-button" aria-label="Período anterior" onClick={() => shiftPeriod(-1)}><ChevronLeft size={19} aria-hidden="true" /></button>
      <button type="button" className="secondary" onClick={() => { setDay(dayInZone(new Date(), timeZone)); setError(''); setMessage(''); }}>Hoje</button>
      <button type="button" className="icon-button" aria-label="Próximo período" onClick={() => shiftPeriod(1)}><ChevronRight size={19} aria-hidden="true" /></button>
    </div></div>
    <div className="agenda-heading">
      <label>Data da agenda<input type="date" value={day} onChange={(event) => {
        const date = event.target.value;
        if (date) { setDay(date); setBooking(null); setCancelling(null); setApproving(null); setError(''); setMessage(''); }
      }} /></label>
      <label>Visualização<select value={view} onChange={(event) => {
        setView(event.target.value as View); setBooking(null); setCancelling(null); setApproving(null);
      }}>{Object.entries(views).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      {!!agenda?.links.length && !booking && <button type="button" className="primary" onClick={() => { setDestination(undefined); setBooking('new'); }}>Novo agendamento</button>}
    </div>
    {agenda && <details className="agenda-filters"><summary>Filtros{professionalFilter || specialtyFilter ? ' · Ativos' : ''}</summary><div className="agenda-heading">
      <label>Filtrar por profissional<select value={professionalFilter} onChange={(event) => setProfessionalFilter(event.target.value)}>
        <option value="">Todos</option>{agenda.staff.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {!!specialties.length && <label>Filtrar por especialidade<select value={specialtyFilter} onChange={(event) => setSpecialtyFilter(event.target.value)}>
        <option value="">Todas</option>{specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
    </div></details>}</div>
    {error && !cancelling && !approving && <p className="error" role="alert">{error}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {!agenda && !error && <p role="status">Carregando agenda…</p>}
    {!agenda && error && <button type="button" className="secondary" onClick={() => refreshDay()}>Tentar novamente</button>}
    {selected && agenda && <dialog className="encounter-dialog appointment-dialog" aria-label="Detalhes do agendamento" ref={(node) => { if (node && !node.open) node.showModal(); }}
      onCancel={(event) => { event.preventDefault(); setSelected(null); }}>
      <p className="eyebrow">Agendamento</p><h4>{selected.patientName ?? 'Paciente'}</h4>
      <p className="appointment-detail-time">{dayInZone(new Date(selected.startsAt), timeZone).split('-').reverse().join('/')} · {time(selected.startsAt, timeZone)}–{time(selected.endsAt, timeZone)}</p>
      <dl className="appointment-facts"><dt>Procedimento</dt><dd>{selected.serviceLabel}</dd><dt>Profissional</dt><dd>{agenda.staff.find((person) => person.id === selected.professionalId)?.name ?? 'Profissional'}</dd>
        <dt>Situação</dt><dd>{selected.status === 'pending' && selected.pendingReason === 'payment_hold' ? 'Aguardando Pix' : reservationStatus[selected.status]}</dd><dt>Modalidade</dt><dd>{selected.insurancePlanId ? 'Convênio' : 'Particular'}</dd></dl>
      <div className="clinic-actions">
        {selected.status === 'confirmed' && selected.pendingReason !== 'payment_hold' && Date.parse(selected.startsAt) > Date.now() && <>
          <button type="button" className="primary" onClick={() => { setDay(dayInZone(new Date(selected.startsAt), timeZone)); setView('day'); openBooking(selected); }}>Reagendar</button>
          <button type="button" className="secondary" onClick={() => { setCancelling(selected); setSelected(null); }}>Cancelar agendamento</button></>}
        {selected.status === 'pending' && selected.pendingReason !== 'payment_hold' && <button type="button" className="primary" onClick={() => { setApproving(selected); setSelected(null); }}>Aprovar reserva</button>}
        <button type="button" className="secondary" onClick={() => setSelected(null)}>Fechar detalhes</button>
      </div>
    </dialog>}
    {agenda && booking && <BookingForm key={booking === 'new' ? 'new' : booking.id} base={base} organizationId={organizationId} agenda={agenda} selected={booking} day={day}
      destinationDay={destination} onClose={() => { setDestination(undefined); setBooking(null); }} onSaved={(date) => { setDestination(undefined); setBooking(null); setMessage('Agendamento salvo.'); refreshDay(date); }} />}
    {agenda && view === 'week' && <div className="agenda-desktop"><AgendaWeek days={days} rows={rows} staff={agenda.staff} zone={timeZone}
      onDay={(date) => { setDay(date); setView('day'); }}
      onSelect={(entry) => { const item = rows.find((row) => row.id === entry.id); if (item) setSelected(item); }}
      onMove={(id, date) => { const item = rows.find((row) => row.id === id); if (item) { setDay(date); setView('day'); openBooking(item, date); } }} /></div>}
    {agenda && view === 'month' && <div className="calendar-days" aria-label="Calendário mensal">{days.map((date) => {
      const entries = rows.filter((item) => dayInZone(new Date(item.startsAt), timeZone) === date && ['confirmed', 'pending'].includes(item.status));
      const position = date === first ? { '--first-calendar-day': new Date(date + 'T00:00:00Z').getUTCDay() || 7 } as CSSProperties : undefined;
      return <div className="calendar-day" key={date} style={position} data-date={date}>
        <button type="button" className="secondary" onClick={() => { setDay(date); setView('day'); }}>
          <strong>{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'numeric' })
            .format(new Date(date + 'T00:00:00Z'))}</strong><span>{entries.length} {entries.length === 1 ? 'atendimento' : 'atendimentos'}</span>
        </button>

      </div>;
    })}</div>}
    {agenda && view === 'day' && <div className="agenda-desktop"><AgendaTimeline rows={rows} day={day} hours={agenda.hours} windows={agenda.windows} blocks={agenda.blocks} clinicHours={agenda.clinicHours} staff={agenda.staff.filter((person) => !professionalFilter || person.id === professionalFilter)} zone={timeZone}
      onSelect={(entry) => { const record = rows.find((row) => row.id === entry.id); if (record) setSelected(record); }} /></div>}
    {agenda && (view === 'day' || view === 'week') && <AgendaMobile days={view === 'week' ? days : [day]} day={day} rows={rows} staff={agenda.staff} zone={timeZone}
      onDay={date => setDay(date)} onSelect={entry => { const record = rows.find(row => row.id === entry.id); if (record) setSelected(record); }} />}
    {agenda && !calendar && rows.length === 0 && <p>Nenhum agendamento neste período.</p>}
    {!calendar && !!rows.length && <details className="agenda-history" open={view === 'list' || !!message || rows.some((entry) => entry.status === 'pending' || entry.status === 'confirmed' && Date.parse(entry.startsAt) > Date.now())}>
      <summary>Ações e histórico dos agendamentos · {rows.length}</summary><ul aria-label="Agendamentos" className={view === 'day' ? 'organization-list appointment-actions-list' : 'organization-list'}>
      {rows.map((entry) => <li key={entry.id} className="schedule-entry">
        <div>{view === 'list' && <span>{dayInZone(new Date(entry.startsAt), timeZone).split('-').reverse().join('/')}</span>}
          <strong>{time(entry.startsAt, timeZone)} · {entry.patientName ?? 'Paciente'}</strong>
          <span>{entry.serviceLabel} · {agenda?.staff.find((person) => person.id === entry.professionalId)?.name ?? 'Profissional'}</span>
          <span>{entry.status === 'pending' && entry.pendingReason === 'payment_hold' ? 'Aguardando Pix' : reservationStatus[entry.status]} · {entry.insurancePlanId ? 'Convênio' : 'Particular'}</span></div>
        {entry.status === 'confirmed' && entry.pendingReason !== 'payment_hold' && new Date(entry.startsAt) > new Date() && <div className="clinic-actions">
          <button type="button" className="secondary" onClick={() => openBooking(entry)}>Reagendar</button>
          <button type="button" className="secondary" onClick={() => { setBooking(null); setCancelling(entry); }}>Cancelar agendamento</button>
        </div>}
        {entry.status === 'pending' && entry.pendingReason !== 'payment_hold' && <div className="clinic-actions">
          <button type="button" className="secondary" onClick={() => { setApproving(entry); setBooking(null); setCancelling(null); }}>Aprovar reserva</button>
          <button type="button" className="secondary" onClick={() => { setApproving(null); setCancelling(entry); setBooking(null); }}>Recusar reserva</button>
        </div>}
      </li>)}
    </ul></details>}
    {cancelling && <dialog className="encounter-dialog" aria-label="Cancelar agendamento" ref={(node) => { if (node && !node.open) node.showModal(); }} onCancel={(event) => { event.preventDefault(); if (!busy) setCancelling(null); }}><h4>Cancelar agendamento</h4><p>{cancelling.patientName} · {time(cancelling.startsAt, timeZone)}</p><form onSubmit={(event) => {
      event.preventDefault();
      const reason = new FormData(event.currentTarget).get('reason');
      void mutate(() => request(base + '/appointments/' + cancelling.id + '/cancel', 'POST', { reason }), 'Agendamento cancelado.');
    }}>
      {error && <p className="error" role="alert">{error}</p>}
      <label>Motivo do cancelamento<input name="reason" required minLength={2} maxLength={240} /></label>
      <div className="clinic-actions"><button className="primary" disabled={busy}>Confirmar cancelamento</button>
        <button type="button" className="secondary" onClick={() => setCancelling(null)}>Manter agendamento</button></div>
    </form></dialog>}
    {approving && <dialog className="encounter-dialog" aria-label="Aprovar reserva" ref={(node) => { if (node && !node.open) node.showModal(); }} onCancel={(event) => { event.preventDefault(); if (!busy) setApproving(null); }}><h4>Aprovar reserva</h4><p>{approving.patientName} · {time(approving.startsAt, timeZone)}</p><form onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void mutate(() => request(base + '/appointments/' + approving.id + '/approve', 'POST', {
        eligibilityVerified: fields.has('eligibilityVerified'), authorizationRef: String(fields.get('authorizationRef') ?? '') || undefined,
      }), 'Reserva aprovada.');
    }}>
      {error && <p className="error" role="alert">{error}</p>}
      {approving.insurancePlanId && <>
        <fieldset className="choices"><legend>Verificação do convênio</legend>
          <label><input type="checkbox" name="eligibilityVerified" required />Elegibilidade conferida com a operadora</label>
        </fieldset>
        <label>Referência da autorização<input name="authorizationRef" maxLength={100} required={agenda?.insuranceLinks.some((rule) =>
          rule.planId === approving.insurancePlanId && rule.professionalId === approving.professionalId &&
          rule.serviceId === approving.serviceId && rule.authorizationRequired)} /></label>
      </>}
      <div className="clinic-actions">
        <button className="primary" disabled={busy}>Confirmar aprovação</button>
        <button type="button" className="secondary" onClick={() => setApproving(null)}>Voltar para agenda</button>
      </div>
    </form></dialog>}
    {view === 'day' && agenda?.canConfigure && <>
      {!!agenda.staff.length && !!agenda.services.length && <details className="invitation-form">
        <summary>Vincular serviço a profissional</summary>
        <form onSubmit={saveLink}>
          <label>Profissional para serviço<select name="professionalId">{agenda.staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <label>Serviço a vincular<select name="serviceId">{agenda.services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
          <button className="primary" disabled={busy}>Vincular serviço</button>
        </form>
      </details>}
      <details className="invitation-form">
        <summary>Bloquear o dia selecionado</summary>
        <form onSubmit={saveBlock}>
          <label>Escopo do bloqueio<select name="professionalId"><option value="">Clínica inteira</option>
            {agenda.staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <label>Motivo do bloqueio<input name="reason" minLength={2} maxLength={240} required /></label>
          <button className="primary" disabled={busy}>Registrar bloqueio</button>
        </form>
      </details>
    </>}
    {view === 'day' && agenda && <WorkWindows path={base} day={day} professionals={agenda.staff}
      canConfigure={agenda.canConfigure} onSaved={() => refreshDay()} />}
    {view === 'day' && !!agenda?.blocks.length && <ul className="organization-list" aria-label="Bloqueios">
      {agenda.blocks.map((block) => <li key={block.id}><div><strong>{block.reason}</strong><span>
        {block.professionalId ? agenda.staff.find((person) => person.id === block.professionalId)?.name ?? 'Profissional' : 'Clínica inteira'}
      </span></div>
        {agenda.canConfigure && <button type="button" className="secondary" disabled={busy} onClick={() =>
          void mutate(() => request(base + '/blocks/' + block.id, 'DELETE'), 'Bloqueio removido.')}>Remover bloqueio</button>}
      </li>)}
    </ul>}
  </section>;
}

function BookingForm({ base, organizationId, agenda, selected, day, destinationDay, onClose, onSaved }: {
  base: string; organizationId: string; agenda: AgendaData; selected: Appointment | 'new'; day: string;
  destinationDay?: string; onClose: () => void; onSaved: (day: string) => void;
}) {
  const previous = selected === 'new' ? null : selected;
  const [date, setDate] = useState(() => destinationDay ?? (previous ? dayInZone(new Date(previous.startsAt), agenda.timeZone) : day));
  const [serviceId, setServiceId] = useState(previous?.serviceId ?? '');
  const [professionalId, setProfessionalId] = useState(previous?.professionalId ?? '');
  const [insurancePlanId, setInsurancePlanId] = useState(previous?.insurancePlanId ?? '');
  const [patientOptions, setPatientOptions] = useState<Option[]>([]);
  const [patientQuery, setPatientQuery] = useState('');
  const [patientSearch, setPatientSearch] = useState('');
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (previous) return;
    const controller = new AbortController();
    request<{ items: Option[] }>('/organizations/' + organizationId + '/patients/search', 'POST', { search: patientSearch }, controller.signal)
      .then(({ items }) => setPatientOptions(items))
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os pacientes.'); });
    return () => controller.abort();
  }, [organizationId, previous, patientSearch]);

  useEffect(() => {
    setSlots(null);
    if (!serviceId || !professionalId || !date || (!insurancePlanId && agenda.careMode === 'insurance')) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ day: date, serviceId, professionalId });
    if (insurancePlanId) query.set('insurancePlanId', insurancePlanId);
    if (previous) query.set('appointmentId', previous.id);
    request<Slot[]>(base + '/slots?' + query, 'GET', undefined, controller.signal)
      .then((options) => setSlots(options.filter((slot) => slot.startsAt !== previous?.startsAt)))
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os horários.'); });
    return () => controller.abort();
  }, [agenda.careMode, base, date, professionalId, serviceId, insurancePlanId, previous, refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const startsAt = fields.get('startsAt');
    setBusy(true);
    setError('');
    try {
      if (previous) {
        await request(base + '/appointments/' + previous.id + '/reschedule', 'POST', { day: date, startsAt });
      } else {
        await request(base + '/appointments', 'POST', {
          day: date, startsAt, serviceId, professionalId, patientId: fields.get('patientId'), creationKey: key,
          insurancePlanId: insurancePlanId || undefined,
          eligibilityVerified: fields.has('eligibilityVerified'),
          authorizationRef: String(fields.get('authorizationRef') ?? '').trim() || undefined,
        });
      }
      onSaved(date);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? 'O horário ficou indisponível. Escolha outro horário.'
        : 'Não foi possível salvar o agendamento.');
      setRefresh((count) => count + 1);
    } finally {
      setBusy(false);
    }
  }

  const conditions = agenda.insuranceLinks.filter((link) => link.planId === insurancePlanId);
  const matches = insurancePlanId ? agenda.links.filter((link) => conditions.some((rule) =>
    rule.serviceId === link.serviceId && rule.professionalId === link.professionalId)) : agenda.links;
  const options = agenda.staff.filter((person) => matches.some((link) => link.serviceId === serviceId && link.professionalId === person.id));
  const authorizationRequired = conditions.some((rule) => rule.serviceId === serviceId && rule.professionalId === professionalId && rule.authorizationRequired);
  return <dialog className="encounter-dialog booking-dialog" aria-label={previous ? 'Reagendamento' : 'Agendamento'} ref={(node) => { if (node && !node.open) node.showModal(); }}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}><h4>{previous ? 'Reagendar atendimento' : 'Novo agendamento'}</h4><form onSubmit={save} aria-label={previous ? 'Reagendar' : 'Novo agendamento'}>
    <label>Data do atendimento<input type="date" value={date} required onChange={(event) => { setError(''); setDate(event.target.value); }} /></label>
    {!previous && <>
      <div className="agenda-heading">
        <label>Nome ou código do paciente<input value={patientQuery} onChange={(event) => setPatientQuery(event.target.value)} maxLength={100} /></label>
        <button type="button" className="secondary" onClick={() => setPatientSearch(patientQuery.trim())}>Buscar paciente</button>
      </div>
      <label>Paciente<select name="patientId" required><option value="">Selecionar</option>
        {patientOptions.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      {agenda.careMode !== 'particular' && <label>Modalidade<select value={insurancePlanId} required={agenda.careMode === 'insurance'} onChange={(event) => {
        setInsurancePlanId(event.target.value); setServiceId(''); setProfessionalId('');
      }}><option value="">{agenda.careMode === 'insurance' ? 'Selecione um plano' : 'Particular'}</option>
        {agenda.plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.provider} · {plan.name}</option>)}</select></label>}
      <label>Serviço<select value={serviceId} required onChange={(event) => { setServiceId(event.target.value); setProfessionalId(''); }}>
        <option value="">Selecionar</option>{agenda.services.filter((service) => matches.some((link) => link.serviceId === service.id))
          .map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
      <label>Profissional<select value={professionalId} required onChange={(event) => setProfessionalId(event.target.value)}>
        <option value="">Selecionar</option>{options.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      {insurancePlanId && <fieldset className="choices"><legend>Confirmação administrativa</legend>
        <label><input name="eligibilityVerified" type="checkbox" required />Elegibilidade conferida com a operadora</label>
      </fieldset>}
      {authorizationRequired && <label>Referência da autorização<input name="authorizationRef" minLength={2} maxLength={100} required /></label>}
    </>}
    {error && <p role="alert" className="error">{error}</p>}
    {slots?.length === 0 && <p>Nenhum horário disponível para esta seleção.</p>}
    {slots && slots.length > 0 && <label>Horário disponível<select name="startsAt" required>
      {slots.map((slot) => <option key={slot.startsAt} value={slot.startsAt}>{time(slot.startsAt, agenda.timeZone)}</option>)}
    </select></label>}
    <div className="clinic-actions">
      <button className="primary" disabled={busy || !slots?.length}>{previous ? 'Confirmar reagendamento' : 'Confirmar agendamento'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Voltar para agenda</button>
    </div>
  </form></dialog>;
}
