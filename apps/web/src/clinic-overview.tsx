import { useEffect, useState } from 'react';
import { Activity, ArrowRight, Bell, CalendarDays, CheckCircle2, Clock3, ListRestart, Sparkles, Star, Stethoscope, Users, Wallet } from 'lucide-react';
import { request } from './api.js';
import { money } from './money.js';
import type { ClinicMode } from './clinic.js';
import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Gel, HeartTrace, Orb, useOpticalClock } from './optical/material.js';
import { noticeLabel } from './communication.js';
import type { Notice } from './communication.js';

const stages: Record<string, string> = {
  expected: 'Confirmado', pending: 'Aguardando aprovação', payment_hold: 'Aguardando Pix', waiting: 'Chegou', in_service: 'Em atendimento',
  completed: 'Concluído', cancelled: 'Cancelado', expired: 'Expirado', no_show: 'Falta',
};
type Visit = { id: string; patient: string; professional: string; service: string; starts_at: string; stage: string };
type Snapshot = { expected: number; waiting: number; active: number; completed: number; own: boolean };

export function ClinicOverview({ id, name, timeZone, firstName, today, roles, finance, returns, schedule, destinations, navigate, professionals }: {
  id: string; name: string; timeZone: string; firstName: string; today: Snapshot | null; roles: string[]; destinations: ClinicMode[];
  professionals: { id: string; name: string }[] | null;
  finance: boolean; returns: boolean; schedule: boolean; navigate: (mode: ClinicMode) => void;
}) {
  const [visits, setVisits] = useState<Visit[]>();
  const [failure, setFailure] = useState(false);
  const [pendingReturns, setPendingReturns] = useState<number>();
  const [pendingChanges, setPendingChanges] = useState<number>();
  const [balance, setBalance] = useState<number>();
  const [weekly, setWeekly] = useState<number[]>();
  const [notices, setNotices] = useState<Notice[]>();
  const base = '/organizations/' + id;
  const reception = Boolean(today);
  const own = Boolean(today?.own);
  const hasAgenda = destinations.includes('agenda');
  const clock = useOpticalClock(timeZone);
  const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });
  const day = dayFormat.format(new Date());
  useEffect(() => {
    if (!reception) return;
    let inFlight: AbortController | undefined;
    const load = () => {
      inFlight?.abort();
      const control = new AbortController();
      inFlight = control;
      void request<{ rows: Visit[] }>(base + '/reception' + (own ? '?own=1' : ''), 'GET', undefined, control.signal)
        .then(({ rows }) => { if (!control.signal.aborted) { setVisits(rows); setFailure(false); } })
        .catch(() => { if (!control.signal.aborted) setFailure(true); });
    };
    load();
    const stream = new EventSource('/api' + base + '/reception/stream');
    stream.addEventListener('reception', load);
    return () => { inFlight?.abort(); stream.close(); };
  }, [base, own, reception]);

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

  useEffect(() => {
    const control = new AbortController();
    const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' });
    if (hasAgenda && !own) {
      const days = weekDays(day);
      void request<{ rows: { startsAt: string; status: 'pending' | 'confirmed' | 'cancelled' | 'expired' }[] }>(
        base + '/agenda?' + new URLSearchParams({ day: days[0]!, through: day }), 'GET', undefined, control.signal)
        .then(({ rows }) => {
          if (control.signal.aborted) return;
          const counts = new Map(days.map(value => [value, 0]));
          for (const row of rows) {
            if (row.status !== 'confirmed') continue;
            const date = localDay.format(new Date(row.startsAt));
            if (counts.has(date)) counts.set(date, (counts.get(date) ?? 0) + 1);
          }
          setWeekly([...counts.values()]);
        }).catch(() => {});
    }
    void request<{ entries: Notice[] }>(base + '/notices', 'GET', undefined, control.signal)
      .then(({ entries }) => { if (!control.signal.aborted) setNotices(entries.slice(0, 2)); }).catch(() => {});
    return () => control.abort();
  }, [base, day, hasAgenda, own, timeZone]);

  const metrics = today && [
    { name: 'Previstos', value: visits?.filter((v) => ['expected', 'pending', 'payment_hold'].includes(v.stage)).length ?? today.expected, icon: CalendarDays, tone: 'blue' },
    { name: 'Aguardando', value: visits?.filter((v) => v.stage === 'waiting').length ?? today.waiting, icon: Clock3, tone: 'amber' },
    { name: 'Em atendimento', value: visits?.filter((v) => v.stage === 'in_service').length ?? today.active, icon: Activity, tone: 'violet' },
    { name: 'Concluídos', value: visits?.filter((v) => v.stage === 'completed').length ?? today.completed, icon: CheckCircle2, tone: 'green' },
  ];
  const next = visits?.filter((item) => ['expected', 'pending', 'payment_hold', 'waiting', 'in_service'].includes(item.stage)).slice(0, 6);
  const time = new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' });
  const actions: [ClinicMode, string, LucideIcon][] = [
    ['agenda', 'Abrir agenda', CalendarDays], ['reception', 'Ir para recepção', Users], ['patients', 'Consultar pacientes', Users],
    destinations.includes('team') ? ['team', 'Gerenciar equipe', Sparkles] : ['doctor', 'Minha estação', Stethoscope],
  ];
  const queue = destinations.includes('reception') ? 'reception' : destinations.includes('doctor') ? 'doctor' : null;
  const rawStatus = visits && [...new Set(visits.map(visit => visit.stage))].map(stage => ({
    name: stages[stage] ?? stage,
    color: statusColors[stage] ?? '#64748b',
    count: visits.filter(visit => visit.stage === stage).length,
  }));
  let edge = 0;
  const segments = rawStatus?.map(({ color, count }) => {
    const start = edge;
    edge += count / (visits?.length || 1) * 100;
    return color + ' ' + start + '% ' + edge + '%';
  }).join(', ');
  return <div className="optical-dashboard">
    <section className="glass hero">
      <HeartTrace />
      <div className="row wrap"><span className="date-pill"><span className="live-dot" />{name} · {clock.date}</span>
        {!!roles.length && <span className="chip h-aqua">{destinations.includes('team') ? <Star size={13} aria-hidden="true" /> : <Stethoscope size={13} aria-hidden="true" />}
          Seu cargo · {roles.join(' · ')}</span>}</div>
      <h2 className="hello">Olá, <span className="grad-text">{firstName}</span>.</h2><p className="hello-sub">Seu dia de trabalho, em um só lugar.</p>
      <div className="hero-actions">{actions.filter(([mode]) => destinations.includes(mode)).map(([mode, label, Icon], index) =>
        <Gel key={mode} icon={Icon} className={index === 0 ? '' : 'ghost'} onClick={() => navigate(mode)}>{label}</Gel>)}</div>
    </section>
    {metrics && <section className="grid g12 dashboard-band" aria-label={own ? 'Seus atendimentos de hoje' : 'Hoje na clínica'}>
      {metrics.map(({ name: label, value, icon: Icon, tone }, i) => <div className={'glass kpi sp3' + (tone === 'amber' && value > 0 ? ' hot' : '')} key={label}>
        <Orb tone={tone} size={48}><Icon size={22} /></Orb><div><strong className="kpi-num">{value}</strong>
          <p className="kpi-label">{label}</p><p className="kpi-sub">{['No dia', 'Na recepção', 'Em andamento', 'Finalizados hoje'][i]}</p></div></div>)}
    </section>}
    <div className="grid g12 dashboard-band">
      {reception && <section className="glass card sp7" aria-labelledby="upcoming-title">
        <header className="card-head"><div><h3 id="upcoming-title" className="ch-title">{own ? 'Minha fila de hoje' : 'Próximos atendimentos'}</h3><p className="ch-sub">Fila viva da recepção</p></div>
          {queue && <div className="ch-actions"><Gel className="ghost sm" icon={ArrowRight} onClick={() => navigate(queue)}>Abrir fila</Gel></div>}</header>
        {failure && <p className="error" role="alert">Não foi possível atualizar a fila.</p>}
        {!visits && !failure && <p role="status">Carregando atendimentos…</p>}
        {next?.length === 0 && <div className="lrow"><Orb tone="green" size={34}><CheckCircle2 size={17} /></Orb>
          <div><strong>Fila em dia</strong><p className="lr-sub">Nenhum atendimento em aberto hoje.</p></div></div>}
        {!!next?.length && <ol className="list">{next.map(visit => <li className="lrow" key={visit.id}>
          <time className="lr-time" dateTime={visit.starts_at}>{time.format(new Date(visit.starts_at))}</time>
          <Orb size={34} tone="cyan"><Users size={16} /></Orb>
          <div className="grow"><strong className="lr-name">{visit.patient}</strong><p className="lr-sub">{visit.service} · {visit.professional}</p></div>
          <span className={'chip h-' + (visit.stage === 'waiting' ? 'amber' : visit.stage === 'in_service' ? 'violet' : 'cyan')}><span className="dot" />{stages[visit.stage] ?? visit.stage}</span>
        </li>)}</ol>}
      </section>}
      <section className={'glass card ' + (reception ? 'sp5' : 'sp12')} aria-labelledby="tasks-title">
        <header className="card-head"><div><h3 id="tasks-title" className="ch-title">Pendências operacionais</h3><p className="ch-sub">O que pede sua atenção</p></div></header>
        <div className="list">
          {returns && <button type="button" className="pend-row" onClick={() => navigate('returns')}><Orb tone="teal" size={36}><ListRestart size={17} /></Orb>
            <span className="grow b">Retornos a agendar</span><strong className="pend-val">{pendingReturns ?? '—'}</strong></button>}
          {schedule && <button type="button" className="pend-row" onClick={() => navigate('schedule')}><Orb tone="cyan" size={36}><Clock3 size={17} /></Orb>
            <span className="grow b">Solicitações de horário</span><strong className="pend-val">{pendingChanges ?? '—'}</strong></button>}
          {finance && <button type="button" className="pend-row" onClick={() => navigate('finance')}><Orb tone="amber" size={36}><Wallet size={17} /></Orb>
            <span className="grow b">Saldo a receber</span><strong className="pend-val">{balance === undefined ? '—' : money(balance)}</strong></button>}
          {!returns && !schedule && !finance && <p>Confira seus avisos e compromissos na central.</p>}
        </div>
      </section>
      {hasAgenda && !own && <section className={'glass card ' + (reception ? 'sp7' : 'sp12')}>
        <header className="card-head"><div><h3 className="ch-title">Semana em movimento</h3><p className="ch-sub">Agendamentos confirmados · últimos 7 dias</p></div></header>
        {weekly ? <ul className="optical-week">{weekDays(day).map((value, index) => {
          const count = weekly[index] ?? 0;
          return <li key={value}><b>{count}</b><span aria-hidden="true" style={{ '--bar': (count / Math.max(1, ...weekly) * 100) + '%' } as CSSProperties} />
            <time dateTime={value}>{new Date(value + 'T12:00:00Z').toLocaleDateString('pt-BR', { timeZone: 'UTC', weekday: 'short' })}</time></li>;
        })}</ul> : <p className="dim">Resumo semanal indisponível.</p>}
      </section>}
      {reception && <section className={'glass card ' + (hasAgenda && !own ? 'sp5' : 'sp12')}>
        <header className="card-head"><div><h3 className="ch-title">Status do dia</h3><p className="ch-sub">Distribuição da fila de atendimento</p></div></header>
        {rawStatus?.length ? <div className="optical-status"><div className="optical-donut" style={{ '--segments': segments } as CSSProperties} aria-hidden="true"><b>{visits?.length}</b></div>
          <ul className="list">{rawStatus.map(item => <li className="row" key={item.name}><i style={{ background: item.color }} aria-hidden="true" /><span>{item.name}</span><strong>{item.count}</strong></li>)}</ul>
        </div> : <p>{visits ? 'Nenhum atendimento registrado hoje.' : 'Distribuição ainda indisponível.'}</p>}
      </section>}
      <section className="glass card sp12"><header className="card-head"><div><h3 className="ch-title">Avisos da clínica</h3><p className="ch-sub">Atualizações da equipe</p></div>
        <div className="ch-actions"><Gel className="ghost sm" icon={ArrowRight} onClick={() => navigate('notices')}>Ver avisos</Gel></div></header>
        {notices?.length ? <ul className="list">{notices.map(notice => <li className="lrow" key={notice.id}><Orb tone="amber" size={34}><Bell size={16} /></Orb>
          <strong>{noticeLabel(notice)}</strong></li>)}</ul> : <p>{notices ? 'Nenhum aviso recente.' : 'Avisos indisponíveis.'}</p>}
      </section>
      {professionals && <section className="glass card sp12"><header className="card-head"><h3 className="ch-title">Profissionais</h3></header>
        <ul className="list">{professionals.map(person => <li className="lrow" key={person.id}>{person.name}</li>)}</ul></section>}
    </div>
  </div>;
}

const statusColors: Record<string, string> = { completed: '#10b981', in_service: '#8b5cf6', waiting: '#f59e0b', expected: '#2563eb', pending: '#06b6d4', payment_hold: '#f59e0b', cancelled: '#ef4444' };
function weekDays(day: string) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(day + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + index - 6);
    return date.toISOString().slice(0, 10);
  });
}
