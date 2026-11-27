import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';

type Stage = 'pending' | 'cancelled' | 'expired' | 'expected' | 'waiting' | 'in_service' | 'completed' | 'no_show';
type Visit = {
  id: string; patient: string; professional: string; service: string; starts_at: string;
  arrival: string | null; opened: string | null; stopped: string | null;
  stage: Stage; own_booked: boolean; medical: boolean; insured: boolean;
};
type Queue = { rows: Visit[]; today: string; day: string; timeZone: string; canCheckIn: boolean; canAttend: boolean };
type Notice = { id: string; event: string; createdAt?: string };
type Return = {
  id: string; targetDate: string; billing: 'free' | 'charged' | 'insurance' | 'review'; examReview: boolean;
  minutes: number; appointmentId: string | null; professionalId: string; serviceId: string; service: string;
  insurancePlanId: string | null; patient: string | null;
};
type Slot = { startsAt: string };

const stages: Record<Stage, string> = {
  pending: 'Aguardando aprovação', cancelled: 'Cancelado', expired: 'Expirado', expected: 'Esperado',
  waiting: 'Aguardando atendimento', in_service: 'Em atendimento', completed: 'Concluído', no_show: 'Falta registrada',
};
const messages: Record<string, string> = {
  'reception.arrived': 'Há uma nova chegada na recepção.',
  'reception.started': 'Um atendimento foi iniciado.',
  'reception.completed': 'Um atendimento foi concluído.',
};
const billingLabels = { free: 'Gratuito', charged: 'Cobrado', insurance: 'Convênio', review: 'Em revisão' };

function clock(value: string, zone: string) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}
function civil(value: string) { return value.split('-').reverse().join('/'); }

export function ReceptionPanel({ organizationId, canBookReturns, services, initialTab = 'queue' }: {
  organizationId: string; canBookReturns: boolean; services: { id: string; name: string }[]; initialTab?: 'queue' | 'returns';
}) {
  const base = '/organizations/' + organizationId + '/reception';
  const [queue, setQueue] = useState<Queue | null>(null);
  const [day, setDay] = useState('');
  const [filter, setFilter] = useState<Stage | ''>('');
  const [search, setSearch] = useState('');
  const [professional, setProfessional] = useState('');
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [finishing, setFinishing] = useState<Visit | null>(null);
  const [tab, setTab] = useState<'queue' | 'returns' | 'notices'>(initialTab);
  const [notifications, setNotifications] = useState<Notice[] | null>(null);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request<Queue>(base + (day ? '?day=' + day : ''), 'GET', undefined, controller.signal).then(setQueue)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar a recepção.'); });
    return () => controller.abort();
  }, [base, day, revision]);
  useEffect(() => {
    const stream = new EventSource('/api' + base + '/stream');
    stream.addEventListener('reception', (event: MessageEvent<string>) => {
      const latest = (JSON.parse(event.data) as Notice[]).at(-1);
      if (latest) setToast(messages[latest.event] ?? 'A recepção foi atualizada.');
      setRevision((value) => value + 1);
    });
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { stream.close(); window.clearInterval(timer); };
  }, [base]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function act(visit: Visit, action: string, body?: object) {
    setError('');
    setBusy(true);
    try {
      await request(base + '/' + visit.id + '/' + action, 'POST', body);
      setFinishing(null);
      setRevision((value) => value + 1);
    } catch {
      setError('A ação não pôde ser concluída. Atualize a fila e confira o estado do atendimento.');
    } finally {
      setBusy(false);
    }
  }

  async function readNotices() {
    setTab('notices');
    setError('');
    try { setNotifications(await request<Notice[]>(base + '/notices')); }
    catch { setError('Não foi possível carregar os avisos de recepção.'); }
  }

  const professionals = [...new Set(queue?.rows.map((visit) => visit.professional) ?? [])];
  const priority: Record<Stage, number> = { waiting: 0, in_service: 1, expected: 2, pending: 3, no_show: 4, cancelled: 5, expired: 6, completed: 7 };
  const rows = queue?.rows.filter((visit) => (!filter || visit.stage === filter)
    && (!professional || visit.professional === professional)
    && visit.patient.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')))
    .sort((a, b) => priority[a.stage] - priority[b.stage] || Date.parse(a.starts_at) - Date.parse(b.starts_at)) ?? [];
  return <section className="clinic-section" aria-label="Recepção">
    <h3>Recepção</h3>
    <div className="clinic-actions">
      <button type="button" className="secondary" aria-pressed={tab === 'queue'} onClick={() => setTab('queue')}>Fila do dia</button>
      {canBookReturns && <button type="button" className="secondary" aria-pressed={tab === 'returns'} onClick={() => setTab('returns')}>Retornos</button>}
      <button type="button" className="secondary" aria-pressed={tab === 'notices'} onClick={() => void readNotices()}>Avisos</button>
    </div>
    {toast && <p className="notice" role="status">{toast}</p>}
    {error && !finishing && <p className="error" role="alert">{error}</p>}
    {tab === 'returns' && <ReturnPanel base={base} organizationId={organizationId} services={services} />}
    {tab === 'notices' && <ul className="organization-list" aria-label="Avisos de recepção">
      {notifications?.length === 0 && <li>Nenhum aviso registrado.</li>}
      {notifications?.map((entry) => <li key={entry.id}>{messages[entry.event] ?? 'A recepção foi atualizada.'}</li>)}
    </ul>}
    {tab === 'queue' && <>
      {queue && <div className="reception-status-tabs" aria-label="Filtrar fila por etapa">{(['expected', 'waiting', 'in_service', 'completed', 'cancelled', 'no_show'] as const).map((stage) => <button key={stage} type="button" aria-pressed={filter === stage} onClick={() => setFilter(filter === stage ? '' : stage)}><strong>{queue.rows.filter((visit) => visit.stage === stage).length}</strong><span>{stages[stage]}</span></button>)}</div>}
      <details className="reception-filter-panel"><summary>Data e filtros · {civil(day || queue?.today || '')}</summary><div className="agenda-heading">
        <label>Data da recepção<input type="date" value={day || queue?.today || ''} onChange={(event) => {
          setDay(event.target.value); setFinishing(null); setError('');
        }} /></label>
        <label>Buscar na fila<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome do paciente" /></label>
        <label>Profissional na recepção<select value={professional} onChange={(event) => setProfessional(event.target.value)}>
          <option value="">Todos</option>{professionals.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label>Situação<select value={filter} onChange={(event) => setFilter(event.target.value as Stage | '')}>
          <option value="">Todas</option>{Object.entries(stages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <button type="button" className="secondary" onClick={() => { setRevision((value) => value + 1); setError(''); }}>Atualizar fila</button>
      </div></details>
      {!queue && !error && <p role="status">Carregando fila…</p>}
      {!!queue && rows.length === 0 && <p>Nenhum atendimento nesta seleção.</p>}
      {!!queue && !!rows.length && <ul className="organization-list reception-queue" aria-label="Fila da recepção">
        {rows.map((visit) => <li className={'schedule-entry visit-' + visit.stage} key={visit.id}>
          <time className="visit-time" dateTime={visit.starts_at}>{clock(visit.starts_at, queue.timeZone)}</time>
          <div><strong>{visit.patient}</strong><span className={'state-pill state-' + visit.stage}>{stages[visit.stage]}</span>
            <span>{clock(visit.starts_at, queue.timeZone)} · {visit.professional} · {visit.service}</span>
            {visit.stage === 'expected' && new Date(visit.starts_at).getTime() < now && queue.day === queue.today && <span>Horário já iniciado</span>}
            {visit.arrival && <span>Chegada {clock(visit.arrival, queue.timeZone)}{visit.stage === 'waiting' &&
              ' · ' + Math.max(0, Math.floor((now - new Date(visit.arrival).getTime()) / 60000)) + ' min de espera'}</span>}
            {visit.opened && <span>Início {clock(visit.opened, queue.timeZone)}{visit.stage === 'in_service' && ' · ' + Math.max(0, Math.floor((now - Date.parse(visit.opened)) / 60000)) + ' min em atendimento'}</span>}
            {visit.stopped && <span>Fim {clock(visit.stopped, queue.timeZone)}</span>}
          </div>
          <div className="clinic-actions">
            {queue.canCheckIn && queue.day === queue.today && visit.stage === 'expected' && <>
              <button type="button" className="secondary" disabled={busy} onClick={() => void act(visit, 'arrival', { absence: false })}>Registrar chegada</button>
              {new Date(visit.starts_at).getTime() <= now && <button type="button" className="secondary" disabled={busy}
                onClick={() => void act(visit, 'arrival', { absence: true })}>Registrar falta</button>}
            </>}
            {queue.canAttend && visit.own_booked && visit.stage === 'waiting' && <button type="button" className="primary" disabled={busy}
              onClick={() => void act(visit, 'start')}>Iniciar atendimento</button>}
            {queue.canAttend && visit.own_booked && visit.stage === 'in_service' && <button type="button" className="primary" disabled={busy}
              onClick={() => setFinishing(visit)}>Finalizar atendimento</button>}
          </div>
        </li>)}
      </ul>}
      {finishing && <FinishForm key={finishing.id} visit={finishing} busy={busy} failure={error} onCancel={() => setFinishing(null)}
        onFinish={(body) => void act(finishing, 'complete', body)} />}
    </>}
  </section>;
}

function FinishForm({ visit, busy, onFinish, onCancel, failure }: {
  visit: Visit; busy: boolean; failure: string; onFinish: (body: object) => void; onCancel: () => void;
}) {
  const [unit, setUnit] = useState('none');
  const [exam, setExam] = useState(false);
  return <dialog className="encounter-dialog" aria-label="Encerrar atendimento" ref={(node) => { if (node && !node.open) node.showModal(); }} onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}><form aria-label="Finalização do atendimento" onSubmit={(event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    onFinish({ return: unit === 'none' ? null : {
      unit, ...(unit === 'date' ? { date: fields.get('date') } : { span: Number(fields.get('span')) }),
      billing: fields.get('billing'), minutes: Number(fields.get('minutes')), examReview: exam,
    } });
  }}>
    <p className="eyebrow">Conclusão do atendimento</p><h4>{visit.patient}</h4>
    <p className="encounter-context">{visit.professional} · {visit.service}</p>
    {failure && <p className="error" role="alert">{failure}</p>}
    <label>Indicação de retorno<select value={unit} onChange={(event) => { setUnit(event.target.value); setExam(false); }}>
      <option value="none">Sem retorno</option><option value="days">Em dias</option><option value="weeks">Em semanas</option>
      <option value="months">Em meses</option><option value="date">Data específica</option>
    </select></label>
    {unit !== 'none' && <>
      {unit === 'date' ? <label>Data recomendada<input name="date" type="date" required /></label>
        : <label>Quantidade<input name="span" type="number" min={1} max={365} required /></label>}
      <label>Classificação administrativa<select name="billing" defaultValue="review">
        <option value="review">Pendente de revisão</option><option value="free">Gratuito</option><option value="charged">Cobrado</option>
        {visit.insured && <option value="insurance">Convênio</option>}
      </select></label>
      <label>Duração sugerida em minutos<input name="minutes" type="number" min={5} max={480} defaultValue={30} required /></label>
      {visit.medical && <fieldset className="choices"><legend>Continuidade médica</legend>
        <label><input type="checkbox" checked={exam} onChange={(event) => setExam(event.target.checked)} />Retorno para apresentação de exames</label>
      </fieldset>}
      {exam && <p className="notice">Revise a possibilidade de nova cobrança com o responsável antes de agendar.</p>}
    </>}
    <div className="clinic-actions">
      <button className="primary" disabled={busy}>Concluir atendimento</button>
      <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Voltar para a fila</button>
    </div>
  </form></dialog>;
}

function ReturnPanel({ base, organizationId, services }: { base: string; organizationId: string; services: { id: string; name: string }[] }) {
  const [queue, setQueue] = useState<{ rows: Return[]; timeZone: string } | null>(null);
  const [selected, setSelected] = useState<Return | null>(null);
  const [date, setDate] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request<{ rows: Return[]; timeZone: string }>(base + '/returns', 'GET', undefined, controller.signal).then(setQueue)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os retornos.'); });
    return () => controller.abort();
  }, [base]);

  function query(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setError('');
    setSlots(null);
    const query = new URLSearchParams({ day: date, serviceId, professionalId: selected.professionalId });
    if (selected.billing === 'insurance' && selected.insurancePlanId) query.set('insurancePlanId', selected.insurancePlanId);
    request<Slot[]>('/organizations/' + organizationId + '/agenda/slots?' + query).then(setSlots)
      .catch(() => setError('Não foi possível consultar os horários.'));
  }

  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    const insurancePlanId = selected.billing === 'insurance' ? selected.insurancePlanId ?? undefined : undefined;
    setBusy(true);
    setError('');
    try {
      await request(base + '/returns/' + selected.id + '/book', 'POST', {
        day: date, serviceId, startsAt: form.get('startsAt'), insurancePlanId,
        eligibilityVerified: form.has('eligibilityVerified'), authorizationRef: String(form.get('authorizationRef') ?? '').trim() || undefined,
      });
      setQueue(await request<{ rows: Return[]; timeZone: string }>(base + '/returns'));
      setSelected(null);
      setSlots(null);
    } catch { setError('Confira a disponibilidade e as condições administrativas do retorno.'); }
    finally { setBusy(false); }
  }

  return <section className="settings-section" aria-label="Retornos solicitados">
    <h4>Retornos solicitados</h4>
    {error && <p className="error" role="alert">{error}</p>}
    {queue?.rows.length === 0 && <p>Nenhum retorno solicitado.</p>}
    {!!queue?.rows.length && <ul className="organization-list">{queue.rows.map((row) => <li key={row.id} className="schedule-entry">
      <div><strong>{row.patient} · {row.appointmentId ? 'Agendado' : 'Pendente'}</strong>
        <span>{row.service} · {civil(row.targetDate)} · {row.minutes} min sugeridos · {billingLabels[row.billing]}</span>
        {row.examReview && <span>Retorno de exames. Revise a cobrança.</span>}</div>
      {!row.appointmentId && <button type="button" className="secondary" onClick={() => {
        setSelected(row); setDate(row.targetDate); setServiceId(row.serviceId); setSlots(null); setError('');
      }}>Agendar retorno</button>}
    </li>)}</ul>}
    {selected && <>
      <form onSubmit={query}>
        <label>Data do retorno<input type="date" value={date} required onChange={(event) => { setDate(event.target.value); setSlots(null); }} /></label>
        <label>Serviço do retorno<select value={serviceId} required onChange={(event) => { setServiceId(event.target.value); setSlots(null); }}>
          {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
        <button className="secondary">Consultar horário</button>
      </form>
      {slots?.length === 0 && <p>Nenhum horário nesta data. Consulte um dia próximo.</p>}
      {!!slots?.length && queue && <form onSubmit={(event) => void book(event)}>
        <label>Horário do retorno<select name="startsAt">{slots.map((slot) =>
          <option key={slot.startsAt} value={slot.startsAt}>{clock(slot.startsAt, queue.timeZone)}</option>)}</select></label>
        {selected.billing === 'insurance' && <>
          <fieldset className="choices"><legend>Convênio</legend>
            <label><input type="checkbox" name="eligibilityVerified" required />Elegibilidade conferida</label>
          </fieldset>
          <label>Referência da autorização<input name="authorizationRef" maxLength={100} /></label>
        </>}
        <button className="primary" disabled={busy}>Confirmar retorno</button>
      </form>}
    </>}
  </section>;
}
