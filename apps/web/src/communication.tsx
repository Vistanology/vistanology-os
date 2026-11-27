import { useEffect, useRef, useState } from 'react';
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
export function PersonalAgenda({ compact = false }: { compact?: boolean }) {
  const [entries, setEntries] = useState<Commitment[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const control = new AbortController();
    void request<Commitment[]>('/account/agenda', 'GET', undefined, control.signal).then(setEntries)
      .catch((failure) => { if (!control.signal.aborted) setError(messageFor(failure)); });
    return () => control.abort();
  }, []);
  return <section>{compact ? <h2>Próximos compromissos</h2> : <h1>Próximos compromissos</h1>}
    {error && <p className="error" role="alert">{error}</p>}
    {entries === null && !error && <p role="status">Carregando…</p>}
    {entries?.length === 0 && <p>Nenhum compromisso confirmado para os próximos 90 dias.</p>}
    <ul className="organization-list">{(compact ? entries?.slice(0, 3) : entries)?.map((entry) => <li key={entry.id}><div>
      <strong>{entry.service}</strong><span>{entry.name}</span>
      <time dateTime={entry.startsAt}>{new Date(entry.startsAt).toLocaleString('pt-BR', {
        dateStyle: 'short', timeStyle: 'short', timeZone: entry.timeZone,
      })}</time>
    </div></li>)}</ul>
  </section>;
}

type Chat = { id: string; title: string | null; people: string[]; unread: number };
type ChatData = { people: { id: string; name: string }[]; threads: Chat[] };
type Message = { id: string; sequence: number; senderId: string; message: string; createdAt: string };
type History = { entries: Message[]; before: number | null };

export function ChatPanel({ organizationId, initialThread, accountId }: { organizationId: string; initialThread?: string; accountId: string }) {
  const [data, setData] = useState<ChatData | null>(null);
  const [thread, setThread] = useState(initialThread ?? '');
  const [history, setHistory] = useState<History>({ entries: [], before: null });
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [group, setGroup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const pending = useRef<string | null>(null);
  const path = '/organizations/' + organizationId + '/chat';

  useEffect(() => {
    let valid = true;
    const sync = () => { void request<ChatData>(path).then((result) => { if (valid) setData(result); })
      .catch((failure) => { if (valid) setError(messageFor(failure)); }); };
    sync();
    const id = setInterval(sync, 8000);
    return () => { valid = false; clearInterval(id); };
  }, [path]);

  useEffect(() => {
    if (!thread) return;
    let valid = true;
    const sync = async () => {
      try {
        const result = await request<History>(path + '/' + thread + '?query=' + encodeURIComponent(search));
        if (!valid) return;
        setHistory((previous) => {
          const earliest = result.entries[0]?.sequence;
          if (earliest === undefined || previous.entries.length <= result.entries.length) return result;
          return { entries: [...previous.entries.filter((message) => message.sequence < earliest), ...result.entries], before: previous.before };
        });
        const last = result.entries.at(-1);
        if (!search && last) await request(path + '/' + thread + '/read', 'PATCH', { through: last.sequence });
      } catch (failure) {
        if (valid) setError(messageFor(failure));
      }
    };
    void sync();
    const id = setInterval(() => void sync(), 4000);
    return () => { valid = false; clearInterval(id); };
  }, [path, thread, search]);

  function open(id: string) {
    setHistory({ entries: [], before: null }); setSearch(''); setError(''); setDraft(''); pending.current = null; setThread(id);
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true); setError('');
    try {
      const saved = await request<{ id: string }>(path, 'POST', { people: fields.getAll('people'), title: group ? fields.get('title') : null });
      setData(await request<ChatData>(path));
      form.reset(); open(saved.id);
    } catch (failure) { setError(messageFor(failure)); }
    finally { setBusy(false); }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      pending.current ??= crypto.randomUUID();
      await request(path + '/' + thread, 'POST', { message: draft, key: pending.current });
      pending.current = null;
      setDraft('');
      setSearch('');
      setHistory(await request<History>(path + '/' + thread));
    } catch (failure) { setError(messageFor(failure)); }
    finally { setBusy(false); }
  }

  async function loadEarlier() {
    try {
      const older = await request<History>(path + '/' + thread + '?before=' + history.before + '&query=' + encodeURIComponent(search));
      setHistory((current) => ({ entries: [...older.entries, ...current.entries], before: older.before }));
    } catch (failure) { setError(messageFor(failure)); }
  }

  const person = (id: string) => data?.people.find((p) => p.id === id)?.name ?? 'Membro da equipe';
  const name = (item: Chat) => item.title ?? item.people.map(person).join(' · ');
  return <section className="clinic-section" aria-label="Chat interno">
    <h3>Chat interno</h3>
    <p>Use este espaço para combinar a rotina da equipe. Registre informações clínicas em um ambiente apropriado.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <details><summary>Nova conversa</summary>
      <form className="clinic-form" onSubmit={(event) => void create(event)}>
        <label><input type="checkbox" checked={group} onChange={(event) => setGroup(event.target.checked)} /> Grupo</label>
        {group && <label>Nome do grupo<input name="title" minLength={2} maxLength={100} required /></label>}
        <label>Participantes<select key={String(group)} name="people" multiple={group} required>
          {!group && <option value="">Selecione</option>}
          {data?.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <button type="submit" disabled={busy}>Abrir conversa</button>
      </form>
    </details>
    <div className={'chat-workspace' + (thread ? ' chat-open-thread' : '')}><aside className="chat-threads"><ul className="organization-list" aria-label="Conversas">
      {!data?.threads.length && <li>Nenhuma conversa disponível.</li>}
      {data?.threads.map((item) => <li key={item.id}><div><strong>{name(item)}</strong>{item.unread > 0 && <span>{item.unread} não lidas</span>}</div>
        <button type="button" onClick={() => open(item.id)} disabled={busy || item.id === thread}>Ver mensagens</button></li>)}
    </ul></aside>
    {!thread && <div className="chat-empty"><h4>Sua equipe, em sintonia.</h4><p>Selecione uma conversa para acompanhar a rotina.</p></div>}
    {thread && <section aria-label="Mensagens da conversa" className="chat-conversation">
      <button className="text-button chat-back" type="button" onClick={() => setThread('')}>Voltar às conversas</button>
      <h4>{data?.threads.find((item) => item.id === thread) && name(data.threads.find((item) => item.id === thread)!)}</h4>
      <label>Buscar nesta conversa
        <input type="search" value={search} maxLength={100} onChange={(event) => { setHistory({ entries: [], before: null }); setSearch(event.target.value); }} />
      </label>
      {history.before && <button type="button" className="secondary" onClick={() => void loadEarlier()}>Mensagens anteriores</button>}
      <ol className="chat-messages">
        {history.entries.map((item) => <li className={item.senderId === accountId ? 'chat-own' : ''} key={item.id}><div><strong>{person(item.senderId)}</strong><time dateTime={item.createdAt}>{timestamp(item.createdAt)}</time>
          <p className="chat-text">{item.message}</p></div></li>)}
      </ol>
      {history.entries.length === 0 && <p>Nenhuma mensagem encontrada.</p>}
      <form className="clinic-form" onSubmit={(event) => void send(event)}>
        <label>Mensagem<textarea value={draft} onChange={(event) => { pending.current = null; setDraft(event.target.value); }} maxLength={2000} required /></label>
        <button type="submit" disabled={busy || !draft.trim()}>{busy ? 'Enviando…' : 'Enviar mensagem'}</button>
      </form>
    </section>}
    </div>
  </section>;
}

type Notice = { id: string; category: NoticeCategory; event: string; resourceId: string; createdAt: string; readAt: string | null };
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
const noticeLabel = (item: Notice) => events[item.event] ?? labels[item.category];

export function NoticePanel({ organizationId, onOpen }: {
  organizationId: string; onOpen: (category: NoticeCategory, resource: string) => void;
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
    <h3>Notificações</h3>
    <label>Categoria<select value={selected} onChange={(event) => setSelected(event.target.value as NoticeCategory | '')}>
      <option value="">Todas</option>{categories.map((key) => <option key={key} value={key}>{labels[key]}</option>)}
    </select></label>
    {error && <p className="error" role="alert">{error}</p>}
    {data && <p>{data.unread} não lidas {selected && 'nesta categoria'}</p>}
    <button className="secondary" type="button" onClick={() => void update('read', {})}>Marcar todas como lidas</button>
    <DeviceNotices organizationId={organizationId} />
    <details><summary>Preferências de avisos na tela</summary>
      {categories.map((key) => <label key={key}>
        <input type="checkbox" checked={data?.preferences.find((entry) => entry.category === key)?.toast ?? true}
          onChange={(event) => void update('preferences', { category: key, toast: event.target.checked })} /> {labels[key]}
      </label>)}
    </details>
    <ul className="organization-list">
      {data?.entries.length === 0 && <li>Nenhum aviso disponível.</li>}
      {data?.entries.map((item) => <li key={item.id}>
        <div><strong>{noticeLabel(item)}</strong><time dateTime={item.createdAt}>{timestamp(item.createdAt)}</time></div>
        <div className="clinic-actions"><button type="button" onClick={() => {
          if (!item.readAt) void update('read', { id: item.id });
          onOpen(item.category, item.resourceId);
        }}>Abrir</button>
        {!item.readAt && <button type="button" className="secondary" onClick={() => void update('read', { id: item.id })}>Marcar como lida</button>}</div>
      </li>)}
    </ul>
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
    {entries?.length === 0 && <p>Nenhuma ação registrada.</p>}
    <ul className="organization-list">{entries?.filter((entry) => entry.action.includes(filter.toLowerCase().trim())).map((entry) =>
      <li key={entry.id}><div><strong>{entry.action}</strong><time dateTime={entry.createdAt}>{timestamp(entry.createdAt)}</time>
        <span>Autor {entry.actorId ?? (entry.actorKind === 'system' ? 'Sistema' : 'Canal público')}</span>
        <details><summary>Identificadores</summary><p>Recurso {entry.resourceId}</p><p>Correlação {entry.correlationId}</p></details></div></li>)}</ul>
  </section>;
}
