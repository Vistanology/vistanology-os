import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { money } from './money.js';
import { DeviceNotices } from './pwa.js';

const labels = {
  reception: 'Recepção', agenda: 'Agenda', schedule: 'Horários da equipe', chat: 'Chat',
  finance: 'Financeiro', reports: 'Relatórios', commercial: 'Administração',
} as const;
export type NoticeCategory = keyof typeof labels;
const categories = Object.keys(labels) as NoticeCategory[];
const timestamp = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const messageFor = (failure: unknown) => failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.';

type Commitment = { id: string; organizationId: string; name: string; service: string; startsAt: string; timeZone: string };
export function PersonalAgenda({ compact = false, onOpen }: { compact?: boolean; onOpen?: (entry: Commitment) => void }) {
  const [entries, setEntries] = useState<Commitment[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const control = new AbortController();
    void request<Commitment[]>('/account/agenda', 'GET', undefined, control.signal).then(setEntries)
      .catch((failure) => { if (!control.signal.aborted) setError(messageFor(failure)); });
    return () => control.abort();
  }, []);
  if (compact) {
    return <section aria-label="Próximos compromissos" className="compact-commitments">
      <h2>Próximos compromissos</h2>
      {error && <p role="alert">{error}</p>}
      {entries === null && !error && <p role="status">Carregando…</p>}
      {entries?.length === 0 && <p>Nenhum compromisso confirmado.</p>}
      <ul className="list">{entries?.slice(0, 2).map(entry => <li key={entry.id}>
        <button type="button" className="an-row h-cyan" onClick={() => onOpen?.(entry)}>
          <time className="an-time" dateTime={entry.startsAt}>{new Date(entry.startsAt).toLocaleTimeString('pt-BR', {
            hour: '2-digit', minute: '2-digit', timeZone: entry.timeZone,
          })}</time>
          <span className="grow"><strong>{entry.service}</strong><small className="dim">{entry.name}</small></span>
          <span className="chip h-cyan">{new Date(entry.startsAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: entry.timeZone })}</span>
        </button>
      </li>)}</ul>
    </section>;
  }
  return <section><h1>Próximos compromissos</h1>
    {error && <p className="error" role="alert">{error}</p>}
    {entries === null && !error && <p role="status">Carregando…</p>}
    {entries?.length === 0 && <p>Nenhum compromisso confirmado para os próximos 90 dias.</p>}
    <ul className="organization-list">{entries?.map((entry) => <li key={entry.id}><div>
      <strong>{entry.service}</strong><span>{entry.name} · Profissional responsável</span>
      <time dateTime={entry.startsAt}>{new Date(entry.startsAt).toLocaleString('pt-BR', {
        dateStyle: 'short', timeStyle: 'short', timeZone: entry.timeZone,
      })}</time>
    </div>{onOpen && <button type="button" className="secondary" onClick={() => onOpen(entry)}>Abrir clínica</button>}</li>)}</ul>
  </section>;
}

export { ChatPanel } from './messenger.js';

export type Notice = { id: string; category: NoticeCategory; event: string; resourceId: string; createdAt: string; readAt: string | null };
type Notices = { entries: Notice[]; unread: number; preferences: { category: NoticeCategory; toast: boolean }[] };
const events: Record<string, string> = {
  'reception.arrived': 'Paciente chegou', 'return.requested': 'Retorno solicitado', 'appointment.booked': 'Novo agendamento',
  'appointment.requested': 'Novo pedido de agendamento', 'appointment.approved': 'Agendamento aprovado',
  'appointment.cancelled': 'Agendamento cancelado', 'clinic.schedule.requested': 'Mudança de horário solicitada',
  'clinic.schedule.decided': 'Solicitação de horário decidida', 'chat.message': 'Nova mensagem',
  'clinic.schedule.extra.requested': 'Proposta de disponibilidade registrada',
  'clinic.schedule.extra.decided': 'Proposta de disponibilidade decidida',
  'finance.claim_changed': 'Andamento de convênio atualizado', 'finance.refunded': 'Estorno registrado',
  'report.generated': 'Relatório mensal disponível', 'report.rebuilt': 'Relatório mensal revisado',
};
export const noticeLabel = (item: Notice) => events[item.event] ?? labels[item.category];

export function NoticePanel({ organizationId, onOpen, preferencesOnly = false }: {
  organizationId: string; onOpen?: (category: NoticeCategory, resource: string) => void; preferencesOnly?: boolean;
}) {
  const path = '/organizations/' + organizationId + '/notices';
  const [data, setData] = useState<Notices | null>(null);
  const [selected, setSelected] = useState<NoticeCategory | ''>('');
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = () => { void request<Notices>(path + (selected ? '?category=' + selected : ''))
      .then((entries) => { if (active) setData(entries); }).catch((failure) => { if (active) setError(messageFor(failure)); }); };
    load();
    const stream = new EventSource('/api/organizations/' + organizationId + '/reception/stream');
    stream.addEventListener('notices', load);
    const timer = setInterval(load, 12_000);
    return () => { active = false; stream.close(); clearInterval(timer); };
  }, [path, organizationId, selected, version]);

  async function update(action: 'read' | 'preferences', body: object) {
    setError('');
    try {
      await request(path + '/' + action, 'PATCH', body);
      setVersion((value) => value + 1);
    } catch (failure) { setError(messageFor(failure)); }
  }

  return <section className="clinic-section" aria-label="Notificações">
    <h3>{preferencesOnly ? 'Preferências da clínica' : 'Notificações'}</h3>
    {!preferencesOnly && <>
    <label>Categoria<select value={selected} onChange={(event) => setSelected(event.target.value as NoticeCategory | '')}>
      <option value="">Todas</option>{categories.map((key) => <option key={key} value={key}>{labels[key]}</option>)}
    </select></label>
    {error && <p className="error" role="alert">{error}</p>}
    {data && <p>{data.unread} não lidas {selected && 'nesta categoria'}</p>}
    <button className="secondary" type="button" onClick={() => void update('read', {})}>Marcar todas como lidas</button>
    </>}
    {preferencesOnly && error && <p className="error" role="alert">{error}</p>}
    <DeviceNotices organizationId={organizationId} />
    <details><summary>Preferências de avisos na tela</summary>
      {categories.map((key) => <label key={key}>
        <input type="checkbox" checked={data?.preferences.find((entry) => entry.category === key)?.toast ?? true}
          disabled={!data} onChange={(event) => void update('preferences', { category: key, toast: event.target.checked })} /> {labels[key]}
      </label>)}
    </details>
    {!preferencesOnly && <ul className="organization-list">
      {data?.entries.length === 0 && <li>Nenhum aviso disponível.</li>}
      {data?.entries.map((item) => <li key={item.id}>
        <div><strong>{noticeLabel(item)}</strong><time dateTime={item.createdAt}>{timestamp(item.createdAt)}</time></div>
        <div className="clinic-actions"><button type="button" onClick={() => {
          if (!item.readAt) void update('read', { id: item.id });
          onOpen?.(item.category, item.resourceId);
        }}>Abrir</button>
        {!item.readAt && <button type="button" className="secondary" onClick={() => void update('read', { id: item.id })}>Marcar como lida</button>}</div>
      </li>)}
    </ul>}
  </section>;
}

export function NoticeToast({ organizationId }: { organizationId: string }) {
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let valid = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const path = '/api/organizations/' + organizationId + '/reception/stream';
    const stream = new EventSource(path);
    stream.addEventListener('notices', (event: MessageEvent<string>) => {
      const [entry] = JSON.parse(event.data) as Notice[];
      if (!valid || !entry) return;
      setNotice(noticeLabel(entry));
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setNotice(''), 5000);
    });
    return () => { valid = false; stream.close(); if (timer) clearTimeout(timer); };
  }, [organizationId]);
  return notice ? <p className="notice status-toast" role="status">{notice}</p> : null;
}

type Metrics = Record<string, number> & { professionals: { name: string; booked: number; completed: number; bookedMinutes: number }[] };
type Report = { id: string; period: string; revision: number; timeZone: string; reason: string | null; metrics: Metrics };
const metrics = [
  ['booked', 'Agendamentos'], ['completed', 'Atendimentos concluídos'], ['cancelled', 'Cancelamentos'], ['absent', 'Faltas'],
  ['newPatients', 'Novos cadastros'], ['returns', 'Retornos'], ['direct', 'Particulares'], ['insurance', 'Por convênio'],
  ['bookedMinutes', 'Minutos reservados'], ['billedCents', 'Valor cobrado'], ['receivedCents', 'Caixa líquido'],
  ['pendingCents', 'Pendente da competência'], ['unbilledInsuranceCents', 'Convênios a faturar'],
] as const;

export function ReportsPanel({ organizationId, initialReport }: { organizationId: string; initialReport?: string }) {
  const path = '/organizations/' + organizationId + '/reports';
  const [data, setData] = useState<{ entries: Report[]; canRebuild: boolean } | null>(null);
  const [selected, setSelected] = useState(initialReport ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    void request<typeof data>(path, 'GET', undefined, control.signal).then(setData)
      .catch((failure) => { if (!control.signal.aborted) setError(messageFor(failure)); });
    return () => control.abort();
  }, [path]);
  const report = data?.entries.find((entry) => entry.id === selected) ?? data?.entries[0];

  async function rebuild(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true); setError('');
    try {
      const result = await request<{ id: string }>(path, 'POST', { period: String(fields.get('period')) + '-01', reason: fields.get('reason') });
      setData(await request(path));
      setSelected(result.id); form.reset();
    } catch (failure) { setError(messageFor(failure)); }
    finally { setBusy(false); }
  }

  return <section className="clinic-section" aria-label="Relatórios mensais">
    <h3>Relatórios mensais</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {data?.entries.length === 0 && <p>Os relatórios são gerados após o encerramento do mês no fuso da clínica.</p>}
    {report && <>
      <label>Competência e versão<select value={report.id} onChange={(event) => setSelected(event.target.value)}>
        {data?.entries.map((entry) => <option key={entry.id} value={entry.id}>{entry.period.slice(0, 7)} · Versão {entry.revision}</option>)}
      </select></label>
      {report.reason && <p>{report.reason}</p>}
      <dl className="report-metrics">{metrics.map(([key, label]) => <div key={key}><dt>{label}</dt>
        <dd>{key.endsWith('Cents') ? money(report.metrics[key] ?? 0) : report.metrics[key]}</dd></div>)}</dl>
      <h4>Distribuição por profissional</h4>
      <ul className="organization-list">{report.metrics.professionals.map((p, index) => <li key={p.name + index}><div><strong>{p.name}</strong>
        <span>{p.booked} agendados · {p.completed} concluídos · {p.bookedMinutes} min</span></div></li>)}</ul>
      <div className="clinic-actions">{['pdf', 'xlsx', 'csv'].map((format) =>
        <a key={format} className="secondary" href={'/api' + path + '/' + report.id + '/' + format}>Baixar {format.toUpperCase()}</a>)}</div>
    </>}
    {data?.canRebuild && <form className="clinic-form" onSubmit={(event) => void rebuild(event)}>
      <h4>Reconstruir relatório</h4>
      <label>Mês encerrado<input name="period" type="month" required /></label>
      <label>Justificativa<input name="reason" minLength={8} maxLength={300} required /></label>
      <button type="submit" disabled={busy}>Gerar versão</button>
    </form>}
  </section>;
}

type Audit = { id: string; actorId: string | null; actorKind: string; action: string; resourceId: string; createdAt: string; correlationId: string };
const clinicAuditLabels: Record<string, string> = {
  'clinic.context.opened': 'Ambiente da clínica acessado', 'clinic.context.closed': 'Ambiente da clínica encerrado',
  'organization.renamed': 'Nome do estabelecimento alterado',
  'appointment.created': 'Agendamento criado', 'appointment.booked': 'Atendimento agendado',
  'appointment.rescheduled': 'Agendamento remarcado', 'appointment.cancelled': 'Agendamento cancelado',
  'appointment.requested': 'Reserva solicitada', 'appointment.expired': 'Reserva expirada',
  'clinic.onboarding.updated': 'Implantação da clínica atualizada',
  'reception.arrived': 'Chegada registrada', 'reception.no_show': 'Falta registrada',
  'reception.started': 'Atendimento iniciado', 'reception.completed': 'Atendimento finalizado',
  'patient.created': 'Paciente cadastrado', 'patient.updated': 'Cadastro do paciente atualizado', 'patient.imported': 'Pacientes importados',
  'return.booked': 'Retorno agendado', 'report.exported': 'Relatório exportado', 'report.generated': 'Relatório mensal gerado',
};
const auditLabel = (action: string) => clinicAuditLabels[action] ?? 'Operação clínica registrada';
const auditSearch = (value: string) => value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '').trim();
export function AuditPanel({ organizationId }: { organizationId: string }) {
  const [entries, setEntries] = useState<Audit[] | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const control = new AbortController();
    void request<Audit[]>('/organizations/' + organizationId + '/audit', 'GET', undefined, control.signal).then(setEntries)
      .catch((failure) => { if (!control.signal.aborted) setError(messageFor(failure)); });
    return () => control.abort();
  }, [organizationId]);
  return <section className="clinic-section"><h3>Auditoria administrativa</h3>
    <label>Filtrar por ação<input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
    {error && <p className="error" role="alert">{error}</p>}
    {entries === null && !error && <p role="status">Carregando auditoria…</p>}
    {entries?.length === 0 && <p role="status">Nenhuma ação registrada.</p>}
    <ul className="organization-list" aria-label="Eventos de auditoria">{entries?.filter(entry =>
      auditSearch(entry.action + ' ' + auditLabel(entry.action)).includes(auditSearch(filter))).map((entry) =>
      <li key={entry.id}><div><strong>{auditLabel(entry.action)}</strong><time dateTime={entry.createdAt}>{timestamp(entry.createdAt)}</time>
        <span>Autor {entry.actorId ?? (entry.actorKind === 'system' ? 'Sistema' : 'Canal público')}</span>
        <details><summary>Detalhes técnicos</summary><p>Evento <code>{entry.action}</code></p><p>Recurso {entry.resourceId}</p><p>Correlação {entry.correlationId}</p></details></div></li>)}</ul>
  </section>;
}
