import { useEffect, useState } from 'react';
import { Activity, ArrowRight, CalendarDays, CheckCircle2, Clock3, ListRestart, Wallet } from 'lucide-react';
import { request } from './api.js';
import { money } from './money.js';
import type { ClinicMode } from './clinic.js';

const stages: Record<string, string> = {
  expected: 'Confirmado', pending: 'Aguardando aprovação', waiting: 'Chegou', in_service: 'Em atendimento',
  completed: 'Concluído', cancelled: 'Cancelado', expired: 'Expirado', no_show: 'Falta',
};
type Visit = { id: string; patient: string; professional: string; service: string; starts_at: string; stage: string };
type Snapshot = { expected: number; waiting: number; active: number; completed: number; own: boolean };

export function ClinicOverview({ id, name, timeZone, firstName, today, logo, finance, returns, schedule, navigate, professionals }: {
  id: string; name: string; timeZone: string; firstName: string; today: Snapshot | null; logo: string | null;
  professionals: { id: string; name: string }[] | null;
  finance: boolean; returns: boolean; schedule: boolean; navigate: (mode: ClinicMode) => void;
}) {
  const [visits, setVisits] = useState<Visit[]>();
  const [failure, setFailure] = useState(false);
  const [pendingReturns, setPendingReturns] = useState<number>();
  const [pendingChanges, setPendingChanges] = useState<number>();
  const [balance, setBalance] = useState<number>();
  const base = '/organizations/' + id;
  const reception = Boolean(today);
  useEffect(() => {
    if (!reception) return;
    let inFlight: AbortController | undefined;
    const load = () => {
      inFlight?.abort();
      const control = new AbortController();
      inFlight = control;
      void request<{ rows: Visit[] }>(base + '/reception', 'GET', undefined, control.signal)
        .then(({ rows }) => { if (!control.signal.aborted) { setVisits(rows); setFailure(false); } })
        .catch(() => { if (!control.signal.aborted) setFailure(true); });
    };
    load();
    const stream = new EventSource('/api' + base + '/reception/stream');
    stream.addEventListener('reception', load);
    return () => { inFlight?.abort(); stream.close(); };
  }, [base, reception]);

  useEffect(() => {
    const control = new AbortController();
    if (returns) void request<{ rows: { appointmentId: string | null }[] }>(base + '/reception/returns', 'GET', undefined, control.signal)
      .then(({ rows }) => setPendingReturns(rows.filter((row) => !row.appointmentId).length)).catch(() => {});
    if (schedule) {
      void Promise.all([
        request<{ changes: { status: string }[] }>(base + '/clinic/schedule-changes', 'GET', undefined, control.signal),
        request<{ entries: { status: string }[] }>(base + '/clinic/availability-changes', 'GET', undefined, control.signal),
      ]).then(([{ changes }, { entries }]) => setPendingChanges([...changes, ...entries].filter((row) => row.status === 'pending').length)).catch(() => {});
    }
    if (finance) void request<{ summary: { balanceCents: number } }>(base + '/finance', 'GET', undefined, control.signal)
      .then(({ summary }) => setBalance(summary.balanceCents)).catch(() => {});
    return () => control.abort();
  }, [base, finance, returns, schedule]);

  const metrics = today && [
    { name: 'Previstos', value: visits?.filter((v) => ['expected', 'pending'].includes(v.stage)).length ?? today.expected, icon: CalendarDays, tone: 'blue' },
    { name: 'Aguardando', value: visits?.filter((v) => v.stage === 'waiting').length ?? today.waiting, icon: Clock3, tone: 'amber' },
    { name: 'Em atendimento', value: visits?.filter((v) => v.stage === 'in_service').length ?? today.active, icon: Activity, tone: 'violet' },
    { name: 'Concluídos', value: visits?.filter((v) => v.stage === 'completed').length ?? today.completed, icon: CheckCircle2, tone: 'green' },
  ];
  const next = visits?.filter((item) => ['expected', 'pending', 'waiting', 'in_service'].includes(item.stage)).slice(0, 6);
  const date = new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'full' }).format(new Date());
  const time = new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' });
  return <div className="overview">
    <div className="overview-heading">
      <div><p className="eyebrow">{date}</p><h2>Olá, {firstName}.</h2><p>Veja o dia de trabalho na {name}.</p></div>
      {logo && <img className="clinic-logo" src={logo} alt={'Logotipo de ' + name} />}
    </div>
    {today && <section aria-label={today.own ? 'Seus atendimentos de hoje' : 'Hoje na clínica'}>
      <div className="metric-grid">{metrics?.map(({ name: label, value, icon: Icon, tone }) => <div className="metric-card" key={label}>
        <span className={'metric-icon tone-' + tone}><Icon size={19} aria-hidden="true" /></span>
        <strong>{value}</strong><span>{label}</span>
      </div>)}</div>
    </section>}
    <div className="overview-columns">
      {reception && <section className="product-panel" aria-labelledby="upcoming-title">
        <header className="panel-heading"><div><h3 id="upcoming-title">{today?.own ? 'Minha fila de hoje' : 'Próximos atendimentos'}</h3>
          {visits && <p>{visits.filter((item) => item.stage === 'cancelled').length} cancelados hoje</p>}</div>
          <button className="text-button" type="button" onClick={() => navigate('reception')}>Abrir fila <ArrowRight size={16} aria-hidden="true" /></button>
        </header>
        {failure && <p className="error" role="alert">Não foi possível atualizar a fila.</p>}
        {!visits && !failure && <p role="status" className="empty-region">Carregando atendimentos…</p>}
        {next?.length === 0 && <p className="empty-region">Nenhum atendimento em aberto hoje.</p>}
        {!!next?.length && <ol className="overview-visits">{next.map((visit) => <li key={visit.id}>
          <time dateTime={visit.starts_at}>{time.format(new Date(visit.starts_at))}</time>
          <div><strong>{visit.patient}</strong><span>{visit.service} · {visit.professional}</span></div>
          <span className={'state-pill state-' + visit.stage}>{stages[visit.stage] ?? visit.stage}</span>
        </li>)}</ol>}
      </section>}
      <section className="product-panel" aria-labelledby="tasks-title">
        <header className="panel-heading"><h3 id="tasks-title">Pendências operacionais</h3></header>
        {returns && <button className="task-link" type="button" onClick={() => navigate('returns')}><ListRestart size={19} aria-hidden="true" />
          <span>Retornos a agendar</span><strong>{pendingReturns ?? '—'}</strong></button>}
        {schedule && <button className="task-link" type="button" onClick={() => navigate('schedule')}><Clock3 size={19} aria-hidden="true" />
          <span>Solicitações de horário</span><strong>{pendingChanges ?? '—'}</strong></button>}
        {finance && <button className="task-link" type="button" onClick={() => navigate('finance')}><Wallet size={19} aria-hidden="true" />
          <span>Saldo a receber</span><strong>{balance === undefined ? '—' : money(balance)}</strong></button>}
        {!returns && !schedule && !finance && <p className="empty-region">Confira seus avisos e compromissos na central.</p>}
      </section>
    </div>
    {professionals && <section className="product-panel professional-overview"><header className="panel-heading"><h3>Profissionais</h3></header><ul className="organization-list">{professionals.map((person) => <li key={person.id}>{person.name}</li>)}</ul></section>}
  </div>;
}
