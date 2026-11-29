import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';

type Chat = { id: string; title: string | null; people: string[]; unread: number };
type ChatData = { people: { id: string; name: string }[]; threads: Chat[] };
type Message = { id: string; sequence: number; senderId: string; message: string; createdAt: string };
type History = { entries: Message[]; before: number | null };
const empty = (): History => ({ entries: [], before: null });
const failureMessage = (failure: unknown) => failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.';
const merge = (entries: Message[]) => [...new Map(entries.map(entry => [entry.id, entry])).values()].sort((a, b) => a.sequence - b.sequence);

export function ChatPanel({ organizationId, initialThread, accountId, timeZone }: {
  organizationId: string; initialThread?: string; accountId: string; timeZone: string;
}) {
  const [data, setData] = useState<ChatData | null>(null);
  const [thread, setThread] = useState(initialThread ?? '');
  const [history, setHistory] = useState<History>(empty);
  const [search, setSearch] = useState('');
  const [threadSearch, setThreadSearch] = useState('');
  const [error, setError] = useState('');
  const [group, setGroup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [earlierBusy, setEarlierBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef<string | null>(null);
  const epoch = useRef(0);
  const queryEpoch = useRef(0);
  const reads = useRef(new Set<AbortController>());
  const viewport = useRef<HTMLDivElement>(null);
  const scroll = useRef<{ mode: 'bottom' | 'prepend'; height?: number; top?: number } | null>(null);
  const path = '/organizations/' + organizationId + '/chat';
  const clock = new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' });
  const calendarDate = new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'long' });
  const person = (id: string) => id === accountId ? 'Você' : data?.people.find(entry => entry.id === id)?.name ?? 'Membro da equipe';
  const name = (item: Chat) => item.title ?? item.people.map(person).join(' · ');

  useEffect(() => () => { epoch.current++; for (const control of reads.current) control.abort(); }, []);
  useEffect(() => {
    const control = new AbortController();
    let loading = false;
    const sync = async () => {
      if (loading) return;
      loading = true;
      try {
        const result = await request<ChatData>(path, 'GET', undefined, control.signal);
        if (!control.signal.aborted) setData(result);
      } catch (failure) { if (!control.signal.aborted) setError(failureMessage(failure)); }
      finally { loading = false; }
    };
    void sync();
    const timer = window.setInterval(() => void sync(), 8000);
    return () => { control.abort(); window.clearInterval(timer); };
  }, [path]);
  useEffect(() => {
    if (!thread) return;
    const control = new AbortController();
    const generation = epoch.current;
    const queryGeneration = queryEpoch.current;
    let running = false;
    setLoading(true);
    const sync = async () => {
      if (running) return;
      running = true;
      try {
        const result = await request<History>(path + '/' + thread + '?query=' + encodeURIComponent(search), 'GET', undefined, control.signal);
        if (control.signal.aborted || generation !== epoch.current || queryGeneration !== queryEpoch.current) return;
        const node = viewport.current;
        if (!node || node.scrollHeight - node.scrollTop - node.clientHeight < 70) scroll.current = { mode: 'bottom' };
        setHistory(previous => {
          const first = result.entries[0]?.sequence;
          const older = !search && first !== undefined ? previous.entries.filter(entry => entry.sequence < first) : [];
          return { entries: merge([...older, ...result.entries]), before: older.length ? previous.before : result.before };
        });
        setLoading(false);
        const last = result.entries.at(-1);
        if (!search && last) await request(path + '/' + thread + '/read', 'PATCH', { through: last.sequence }, control.signal);
      } catch (failure) {
        if (!control.signal.aborted && generation === epoch.current && queryGeneration === queryEpoch.current) {
          setLoading(false); setError(failureMessage(failure));
          if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) setHistory(empty());
        }
      } finally { running = false; }
    };
    void sync();
    const timer = window.setInterval(() => void sync(), 4000);
    return () => { control.abort(); window.clearInterval(timer); };
  }, [path, thread, search]);
  useLayoutEffect(() => {
    const node = viewport.current;
    const target = scroll.current;
    if (node && target) {
      node.scrollTop = target.mode === 'bottom' ? node.scrollHeight : (target.top ?? 0) + node.scrollHeight - (target.height ?? 0);
      scroll.current = null;
    }
  }, [history]);

  function open(id: string) {
    epoch.current++; queryEpoch.current++;
    for (const control of reads.current) control.abort();
    reads.current.clear();
    setHistory(empty()); setSearch(''); setError(''); setDraft(''); setBusy(false); setEarlierBusy(false);
    pending.current = null; scroll.current = { mode: 'bottom' }; setThread(id);
  }
  function changeSearch(value: string) {
    if (value === search) return;
    queryEpoch.current++;
    for (const control of reads.current) control.abort();
    reads.current.clear();
    setEarlierBusy(false); setHistory(empty()); setSearch(value);
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const generation = epoch.current;
    setBusy(true); setError('');
    try {
      const saved = await request<{ id: string }>(path, 'POST', { people: fields.getAll('people'), title: group ? fields.get('title') : null });
      const overview = await request<ChatData>(path);
      if (generation !== epoch.current) return;
      setData(overview); form.reset(); const disclosure = form.closest('details'); if (disclosure) disclosure.open = false; open(saved.id);
    } catch (failure) { if (generation === epoch.current) setError(failureMessage(failure)); }
    finally { if (generation === epoch.current) setBusy(false); }
  }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const generation = epoch.current;
    const submittedQuery = queryEpoch.current;
    setBusy(true); setError('');
    try {
      pending.current ??= crypto.randomUUID();
      await request(path + '/' + thread, 'POST', { message: draft, key: pending.current });
      if (generation !== epoch.current) return;
      pending.current = null; setDraft('');
      if (submittedQuery !== queryEpoch.current) return;
      changeSearch('');
      const queryGeneration = queryEpoch.current;
      const latest = await request<History>(path + '/' + thread);
      if (generation !== epoch.current || queryGeneration !== queryEpoch.current) return;
      scroll.current = { mode: 'bottom' }; setHistory(latest);
    } catch (failure) { if (generation === epoch.current) setError(failureMessage(failure)); }
    finally { if (generation === epoch.current) setBusy(false); }
  }
  async function loadEarlier() {
    if (earlierBusy || !history.before) return;
    const generation = epoch.current;
    const queryGeneration = queryEpoch.current;
    const control = new AbortController();
    reads.current.add(control); setEarlierBusy(true);
    try {
      const older = await request<History>(path + '/' + thread + '?before=' + history.before + '&query=' + encodeURIComponent(search), 'GET', undefined, control.signal);
      if (control.signal.aborted || generation !== epoch.current || queryGeneration !== queryEpoch.current) return;
      scroll.current = { mode: 'prepend', height: viewport.current?.scrollHeight, top: viewport.current?.scrollTop };
      setHistory(current => ({ entries: merge([...older.entries, ...current.entries]), before: older.before }));
    } catch (failure) { if (!control.signal.aborted && generation === epoch.current) setError(failureMessage(failure)); }
    finally { reads.current.delete(control); if (generation === epoch.current && queryGeneration === queryEpoch.current) setEarlierBusy(false); }
  }
  const conversation = data?.threads.find(item => item.id === thread);
  return <section className="clinic-section messenger" aria-label="Chat interno">
    <div className="messenger-title"><div><p className="eyebrow">Vista Messenger</p><h3>Chat interno</h3></div><details><summary>Nova conversa</summary>
      <form className="clinic-form" onSubmit={event => void create(event)}>
        <label><input type="checkbox" checked={group} onChange={event => setGroup(event.target.checked)} /> Grupo</label>
        {group && <label>Nome do grupo<input name="title" minLength={2} maxLength={100} required /></label>}
        <label>Participantes<select key={String(group)} name="people" multiple={group} required>{!group && <option value="">Selecione</option>}{data?.people.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
        <button type="submit" disabled={busy}>Abrir conversa</button>
      </form>
    </details></div>
    <p className="messenger-guidance">Combine a rotina da equipe. Evite informações clínicas sensíveis.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <div className={'chat-workspace' + (thread ? ' chat-open-thread' : '')}>
      <aside className="chat-threads"><label>Buscar conversa<input type="search" value={threadSearch} onChange={event => setThreadSearch(event.target.value)} /></label>
        <ul className="organization-list" aria-label="Conversas">{!data?.threads.length && <li>Nenhuma conversa disponível.</li>}
          {data?.threads.filter(item => name(item).toLocaleLowerCase('pt-BR').includes(threadSearch.trim().toLocaleLowerCase('pt-BR'))).map(item => <li key={item.id}>
            <div><strong>{name(item)}</strong>{item.unread > 0 && <span>{item.unread} não lidas</span>}</div>
            <button type="button" aria-current={item.id === thread ? 'true' : undefined} onClick={() => open(item.id)} disabled={busy || item.id === thread}>Ver mensagens</button>
          </li>)}</ul>
      </aside>
      {!thread && <div className="chat-empty"><h4>Sua equipe, em sintonia.</h4><p>Selecione uma conversa para acompanhar a rotina.</p></div>}
      {thread && <section aria-label="Mensagens da conversa" className="chat-conversation">
        <header className="messenger-header"><button className="text-button chat-back" type="button" onClick={() => open('')}>Voltar às conversas</button>
          <h4>{conversation ? name(conversation) : 'Conversa'}</h4><label>Buscar nesta conversa<input type="search" value={search} maxLength={100} onChange={event => changeSearch(event.target.value)} /></label></header>
        <div className="messenger-history" ref={viewport} tabIndex={0} aria-label="Histórico de mensagens">
          {history.before && <button type="button" className="secondary" disabled={earlierBusy} onClick={() => void loadEarlier()}>{earlierBusy ? 'Carregando…' : 'Mensagens anteriores'}</button>}
          {loading && <p role="status">Carregando mensagens…</p>}
          <ol className="chat-messages">{history.entries.map((item, index) => {
            const day = calendarDate.format(new Date(item.createdAt));
            const previous = history.entries[index - 1];
            return <Fragment key={item.id}>{(!previous || calendarDate.format(new Date(previous.createdAt)) !== day) && <li className="chat-date">{day}</li>}
              <li className={item.senderId === accountId ? 'chat-own' : ''}><div><strong>{person(item.senderId)}</strong><time dateTime={item.createdAt}>{clock.format(new Date(item.createdAt))}</time><p className="chat-text">{item.message}</p></div></li></Fragment>;
          })}</ol>
          {!loading && !history.entries.length && <p>Nenhuma mensagem encontrada.</p>}
        </div>
        <form className="messenger-composer" onSubmit={event => void send(event)}><label>Mensagem<textarea value={draft} disabled={busy} onChange={event => { pending.current = null; setDraft(event.target.value); }} maxLength={2000} required /></label>
          <button className="primary" type="submit" disabled={busy || !draft.trim()}>{busy ? 'Enviando…' : 'Enviar mensagem'}</button></form>
      </section>}
    </div>
  </section>;
}
