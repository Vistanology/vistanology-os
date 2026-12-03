import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Bell, Building2, CalendarDays, FileBarChart2, HeartPulse, LayoutGrid, MessageCircle, Shield, Star, Stethoscope, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { request } from './api.js';
import type { Identity, Organization } from './api.js';
import type { ClinicMode } from './clinic.js';
import { PersonalAgenda } from './communication.js';
import { Inbox } from './invitations.js';
import { greetingName } from './greeting.js';
import { HeroArt } from './optical/hero-art.js';
import { EstablishmentOrb, Gel, Orb, tones, useOpticalClock } from './optical/material.js';

type ClinicAccess = {
  canUseAgenda: boolean; canViewPatients: boolean; canUseReception: boolean; canUseFinance: boolean;
  canUseChat: boolean; canUseReports: boolean; canAttend: boolean; canManageTeam: boolean;
  today?: { expected: number; waiting: number; completed: number } | null;
};
type Feed = {
  unread: number;
  notices: { id: string; organizationId: string; organizationName: string; category: string; event: string;
    resourceId: string; createdAt: string; readAt: string | null }[];
  activity: { id: string; organizationId: string; organizationName: string; action: string; createdAt: string }[];
};
type Destination = { mode: ClinicMode; resource: string };
type PersonalSection = 'organizations' | 'agenda' | 'notices' | 'invitations' | 'account' | 'platform';
const date = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const noticeNames: Record<string, string> = {
  'appointment.booked': 'Agendamento confirmado', 'appointment.requested': 'Pedido de agendamento',
  'appointment.approved': 'Pedido aprovado', 'appointment.cancelled': 'Agendamento cancelado',
  'chat.message': 'Nova mensagem', 'return.requested': 'Retorno solicitado',
  'reception.arrived': 'Paciente chegou', 'report.generated': 'Relatório mensal disponível',
  'clinic.schedule.requested': 'Mudança de horário solicitada', 'clinic.schedule.decided': 'Mudança de horário decidida',
  'clinic.schedule.extra.requested': 'Disponibilidade solicitada', 'clinic.schedule.extra.decided': 'Disponibilidade decidida',
};
const categoryNames: Record<string, string> = { reception: 'Recepção', agenda: 'Agenda', schedule: 'Horários da equipe',
  chat: 'Chat', finance: 'Financeiro', reports: 'Relatórios', commercial: 'Administração' };
const activityNames: Record<string, string> = {
  'organization.renamed': 'Nome do estabelecimento atualizado',
  'organization.invited': 'Convite criado', 'organization.invite-accepted': 'Convite aceito',
  'clinic.settings.updated': 'Configurações atualizadas', 'appointment.created': 'Agendamento registrado',
  'clinic.context.opened': 'Estabelecimento aberto', 'clinic.context.closed': 'Estabelecimento fechado',
  'clinic.schedule.extra.requested': 'Disponibilidade solicitada', 'clinic.schedule.extra.decided': 'Disponibilidade decidida',
  'clinic.schedule.requested': 'Mudança de horário solicitada', 'clinic.schedule.decided': 'Mudança de horário decidida',
};
const modules: { mode: ClinicMode; label: string; icon: LucideIcon; allowed: (clinic: ClinicAccess) => boolean }[] = [
  { mode: 'agenda', label: 'Agenda', icon: CalendarDays, allowed: c => c.canUseAgenda },
  { mode: 'patients', label: 'Pacientes', icon: Users, allowed: c => c.canViewPatients },
  { mode: 'reception', label: 'Recepção', icon: HeartPulse, allowed: c => c.canUseReception },
  { mode: 'doctor', label: 'Minha estação', icon: HeartPulse, allowed: c => c.canAttend },
  { mode: 'finance', label: 'Financeiro', icon: Wallet, allowed: c => c.canUseFinance },
  { mode: 'chat', label: 'Messenger', icon: MessageCircle, allowed: c => c.canUseChat },
  { mode: 'reports', label: 'Relatórios', icon: FileBarChart2, allowed: c => c.canUseReports },
];

export function HubHome({ user, organizations, operator, recent, busy, onOpen, onSection, onNotice, onAccepted, onShowEstablishments, onUnread }: {
  user: Identity; organizations: Organization[] | null; operator: boolean; recent: Record<string, string>; busy: boolean;
  onOpen: (organization: Organization, destination?: Destination) => void;
  onSection: (section: PersonalSection) => void; onNotice: (organizationId: string) => void; onAccepted: () => void; onShowEstablishments: () => void; onUnread: (value: number) => void;
}) {
  const available = organizations?.filter(item => item.status === 'active' && item.products.includes('vista-saude')) ?? [];
  const clock = useOpticalClock();
  const [selectedId, setSelectedId] = useState('');
  const [accessById, setAccess] = useState<Record<string, ClinicAccess>>({});
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const selected = available.find(item => item.id === selectedId) ?? available[0];
  const access = selected ? accessById[selected.id] : undefined;
  const preview = useMemo(() => [...(organizations ?? [])].sort((a, b) => {
    const active = Number(b.status === 'active' && b.products.includes('vista-saude')) - Number(a.status === 'active' && a.products.includes('vista-saude'));
    return active || Date.parse(recent[b.id] ?? '1970-01-01') - Date.parse(recent[a.id] ?? '1970-01-01') || a.name.localeCompare(b.name, 'pt-BR');
  }).slice(0, 2), [organizations, recent]);
  const accessIds = [...new Set([selected?.id, ...preview.filter(item => item.status === 'active' && item.products.includes('vista-saude')).map(item => item.id)].filter(Boolean))].sort().join(',');
  useEffect(() => {
    if (selectedId || !available.length) return;
    const first = [...available].sort((a, b) => Date.parse(recent[b.id] ?? '1970-01-01') - Date.parse(recent[a.id] ?? '1970-01-01'))[0];
    if (first) setSelectedId(first.id);
  }, [available, recent, selectedId]);
  useEffect(() => {
    const control = new AbortController();
    request<Feed>('/account/hub', 'GET', undefined, control.signal).then(value => { if (!control.signal.aborted) { setFeed(value); onUnread(value.unread); } })
      .catch(() => { if (!control.signal.aborted) setError('Não foi possível carregar as novidades.'); });
    return () => control.abort();
  }, [onUnread, version]);
  useEffect(() => {
    const control = new AbortController();
    if (!accessIds) return () => control.abort();
    setAccess({});
    for (const id of accessIds.split(',')) {
      request<ClinicAccess>('/organizations/' + id + '/clinic', 'GET', undefined, control.signal)
        .then(value => { if (!control.signal.aborted) setAccess(current => ({ ...current, [id]: value })); })
        .catch(() => { if (!control.signal.aborted) setError('O acesso ao aplicativo mudou. Atualize a central.'); });
    }
    return () => control.abort();
  }, [accessIds, version]);
  const open = (organization: Organization, destination?: Destination) => { if (!busy) onOpen(organization, destination); };
  const currentModules = access && selected ? modules.filter(item => item.allowed(access)) : [];
  return <div className="shell optical-hub">
    <header className="glass hub-hero">
      <HeroArt />
      <span className="date-pill"><span className="live-dot" />{clock.date} · <span className="mono">{clock.time}</span></span>
      <h1 className="hello">Olá, <span className="grad-text">{greetingName(user.name)}</span>.</h1>
      <p className="hello-sub">Escolha onde você quer trabalhar hoje. Seu cargo e seus aplicativos acompanham o estabelecimento.</p>
      <div className="hero-kicker">Aurora · O cuidado em movimento</div>
    </header>
    <div className="sect"><h2 className="sect-t">Seu contexto</h2><span className="sect-line" />
      <Gel icon={ArrowUpRight} className="ghost sm" onClick={onShowEstablishments}>Ver todos</Gel></div>
    {error && <p role="alert" className="error">{error} <Gel className="ghost sm" onClick={() => { setError(''); setVersion(value => value + 1); }}>Atualizar</Gel></p>}
    <section className="hub-grid" aria-label="Seus estabelecimentos">
      {organizations === null && <p role="status">Carregando estabelecimentos…</p>}
      {organizations?.length === 0 && <article className="glass card">Você ainda não possui vínculos ativos.</article>}
      {preview.map(item => {
        const managesClinic = accessById[item.id]?.canManageTeam || item.canManageSubscription;
        const enabled = item.status === 'active' && item.products.includes('vista-saude');
        const metrics = accessById[item.id]?.today;
        const tone = managesClinic ? 'green' : 'violet';
        return <article className={'glass estab-card h-' + tone} key={item.id}>
          <div className="ec-head"><EstablishmentOrb organization={item} size={56} tone={tone} /><div className="grow"><h3 className="ec-name">{item.name}</h3>
            <p className="ec-type">{item.category === 'autonomo' ? 'Profissional autônomo' : 'Estabelecimento de saúde'} · {item.status === 'active' ? 'Ativo' : item.status === 'suspended' ? 'Suspenso' : 'Encerrado'}</p></div></div>
          <span className="role-chip">{managesClinic ? <Star size={14} aria-hidden="true" /> : <Stethoscope size={14} aria-hidden="true" />}{item.roles.join(' · ') || 'Vínculo ativo'}</span>
          {metrics && <div className="ec-stats">
            <div className="ec-stat"><b>{metrics.expected}</b><span>Previstos</span></div>
            <div className="ec-stat"><b>{metrics.waiting}</b><span>Aguardando</span></div>
            <div className="ec-stat"><b>{metrics.completed}</b><span>Concluídos</span></div>
          </div>}
          {enabled && <div className="ec-cta"><Gel icon={ArrowRight} className={'lg ' + (managesClinic ? 'success' : '')} disabled={busy}
            aria-label={'Abrir ' + item.name} onClick={() => open(item)}>{managesClinic ? 'Gerenciar minha clínica' : 'Acessar minha rotina'}</Gel></div>}
          <span className="shine" />
        </article>;
      })}
      <aside className="glass agora">
        <div><div className="row agora-label"><span className="live-dot" /><span className="xs b dim">Agora</span></div>
          <div className="agora-clock grad-text">{clock.time}</div><p className="agora-date">{clock.date}</p></div>
        <div><PersonalAgenda compact onOpen={entry => {
          const organization = available.find(item => item.id === entry.organizationId);
          if (organization) open(organization, { mode: 'doctor', resource: entry.id });
        }} /><button type="button" className="lrow" onClick={() => onSection('notices')}><Orb tone="amber" size={30}><Bell size={15} /></Orb>
          <strong className="grow">Notificações</strong><span className="chip h-amber">{feed ? feed.unread + ' não lidas' : '—'}</span></button></div>
      </aside>
    </section>
    <div className="hub-stats" aria-label="Resumo pessoal">
      <button type="button" className="glass stat-pill" onClick={onShowEstablishments}><Orb size={44}><Building2 size={20} /></Orb><span><strong className="sp-num">{organizations ? available.length : '—'}</strong><span className="sp-label">Estabelecimentos disponíveis</span></span></button>
      <button type="button" className="glass stat-pill" onClick={() => onSection('notices')}><Orb size={44} tone="amber"><Bell size={20} /></Orb><span><strong className="sp-num">{feed?.unread ?? '—'}</strong><span className="sp-label">Notificações não lidas</span></span></button>
      <a className="glass stat-pill" href="#optical-apps"><Orb size={44} tone="green"><LayoutGrid size={20} /></Orb><span><strong className="sp-num">{selected && !access ? '—' : currentModules.length + (selected ? 1 : 0) + (operator ? 1 : 0)}</strong><span className="sp-label">Atalhos disponíveis</span></span></a>
    </div>
    <section id="optical-apps" aria-label="Aplicativos habilitados"><div className="sect"><h2 className="sect-t">Acesso rápido</h2><span className="sect-line" />
      {available.length > 1 && <label className="optical-target">Estabelecimento<select value={selected?.id ?? ''} onChange={event => setSelectedId(event.target.value)}>
        {available.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}</div>
      {organizations === null && <p role="status">Carregando seus aplicativos…</p>}
      {organizations && !selected && !operator && <p>Não há aplicativos habilitados para esta conta no momento.</p>}
      {selected && !access && <p role="status">Conferindo permissões de {selected.name}…</p>}
      <div className="apps-grid">
        {selected && access && <button type="button" className="glass app-tile" disabled={busy} onClick={() => open(selected)}>
          <span className="app-orb orb h-aqua"><img src="/vista-saude-mark.svg" alt="" /></span>
          <span className="app-refl orb h-aqua" aria-hidden="true"><img src="/vista-saude-mark.svg" alt="" /></span>
          <strong className="app-name">Vista Saúde</strong><small className="app-cap">{selected.name}</small><span className="shine" /></button>}
        {selected && currentModules.map(({ mode, label, icon: Icon }) => <button key={mode} type="button" className="glass app-tile" disabled={busy}
          onClick={() => open(selected, { mode, resource: '' })}>
          <span className={'app-orb orb h-' + (tones[mode] ?? 'aqua')}><Icon size={28} aria-hidden="true" /></span>
          <span className={'app-refl orb h-' + (tones[mode] ?? 'aqua')} aria-hidden="true"><Icon size={28} /></span>
          <strong className="app-name">{label}</strong><small className="app-cap">Vista Saúde · {selected.name}</small><span className="shine" />
        </button>)}
        {operator && <button type="button" className="glass app-tile" aria-label="Abrir Administração Vistanology" onClick={() => onSection('platform')}>
          <span className="app-orb orb h-violet"><Shield size={28} aria-hidden="true" /></span><span className="app-refl orb h-violet" aria-hidden="true"><Shield size={28} /></span>
          <strong className="app-name">Administração Vistanology</strong><small className="app-cap">Acesso global autorizado</small><span className="shine" /></button>}
      </div>
    </section>
    <div className="hub-columns optical-hub-secondary">
      <section className="glass card hub-panel" aria-label="Notificações recentes"><div className="hub-section-title"><h2>Notificações</h2><button type="button" className="text-button" onClick={() => onSection('notices')}>Ver central <ArrowRight size={15} /></button></div>
        {!feed && !error && <p role="status">Carregando notificações…</p>}
        {feed?.notices.length === 0 && <p>Nenhuma notificação recente.</p>}
        <ul className="hub-feed">{feed?.notices.slice(0, 4).map(item => <li key={item.id} className={item.readAt ? '' : 'hub-unread'}>
          <div><strong>{noticeNames[item.event] ?? categoryNames[item.category] ?? 'Notificação'}</strong><span>{item.organizationName} · {date(item.createdAt)}</span></div>
          <button type="button" className="text-button" onClick={() => onNotice(item.organizationId)}>Abrir</button>
        </li>)}</ul></section>
      <section className="glass card hub-panel" aria-label="Convites pendentes"><Inbox compact onAccepted={onAccepted} />
        <button type="button" className="text-button" onClick={() => onSection('invitations')}>Abrir convites <ArrowRight size={15} /></button></section>
    </div>
    <section className="glass card hub-panel hub-activity" aria-label="Atividade recente"><div className="hub-section-title"><div><p className="eyebrow">Ações da sua conta</p><h2>Atividade recente</h2></div></div>
      {!feed && !error && <p role="status">Carregando atividade…</p>}
      {feed?.activity.length === 0 && <p>Nenhuma ação recente nos estabelecimentos disponíveis.</p>}
      <ul className="hub-feed">{feed?.activity.map(item => <li key={item.id}><div><strong>{activityNames[item.action] ?? item.action}</strong>
        <span>{item.organizationName} · {date(item.createdAt)}</span></div></li>)}</ul>
    </section>
    <div className="hub-footer-links"><button type="button" onClick={() => onSection('account')}>Conta, segurança e preferências <ArrowRight size={16} /></button>
      <button type="button" onClick={() => onSection('notices')}>Preferências de notificações <ArrowRight size={16} /></button></div>
  </div>;
}
