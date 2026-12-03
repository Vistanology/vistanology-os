import { useEffect, useState } from 'react';
import { ArrowRight, Bell, Building2, CalendarDays, FileBarChart2, HeartPulse, LayoutGrid, MessageCircle, Shield, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { request } from './api.js';
import type { Identity, Organization } from './api.js';
import type { ClinicMode } from './clinic.js';
import { PersonalAgenda } from './communication.js';
import { Inbox } from './invitations.js';
import { greetingName } from './greeting.js';

type ClinicAccess = {
  canUseAgenda: boolean; canViewPatients: boolean; canUseReception: boolean; canUseFinance: boolean;
  canUseChat: boolean; canUseReports: boolean; canAttend: boolean;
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

export function HubHome({ user, organizations, operator, recent, busy, onOpen, onSection, onNotice, onAccepted }: {
  user: Identity; organizations: Organization[] | null; operator: boolean; recent: Record<string, string>; busy: boolean;
  onOpen: (organization: Organization, destination?: Destination) => void;
  onSection: (section: PersonalSection) => void; onNotice: (organizationId: string) => void; onAccepted: () => void;
}) {
  const available = organizations?.filter(item => item.status === 'active' && item.products.includes('vista-saude')) ?? [];
  const [selectedId, setSelectedId] = useState('');
  const [accessResult, setAccess] = useState<{ organizationId: string; grants: ClinicAccess } | null>(null);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const selected = available.find(item => item.id === selectedId) ?? available[0];
  const access = accessResult && accessResult.organizationId === selected?.id ? accessResult.grants : null;
  const preview = [...(organizations ?? [])].sort((a, b) => {
    const active = Number(b.status === 'active' && b.products.includes('vista-saude')) - Number(a.status === 'active' && a.products.includes('vista-saude'));
    return active || Date.parse(recent[b.id] ?? '1970-01-01') - Date.parse(recent[a.id] ?? '1970-01-01') || a.name.localeCompare(b.name, 'pt-BR');
  }).slice(0, 4);
  useEffect(() => {
    if (selectedId || !available.length) return;
    const first = [...available].sort((a, b) => Date.parse(recent[b.id] ?? '1970-01-01') - Date.parse(recent[a.id] ?? '1970-01-01'))[0];
    if (first) setSelectedId(first.id);
  }, [available, recent, selectedId]);
  useEffect(() => {
    const control = new AbortController();
    request<Feed>('/account/hub', 'GET', undefined, control.signal).then(setFeed)
      .catch(() => { if (!control.signal.aborted) setError('Não foi possível carregar as novidades.'); });
    return () => control.abort();
  }, [version]);
  useEffect(() => {
    const control = new AbortController();
    setAccess(null);
    if (selected) request<ClinicAccess>('/organizations/' + selected.id + '/clinic', 'GET', undefined, control.signal)
      .then(value => { if (!control.signal.aborted) setAccess({ organizationId: selected.id, grants: value }); })
      .catch(() => { if (!control.signal.aborted) setError('O acesso ao aplicativo mudou. Atualize a central.'); });
    return () => control.abort();
  }, [selected?.id, version]);
  const open = (organization: Organization, destination?: Destination) => { if (!busy) onOpen(organization, destination); };
  const currentModules = access && selected ? modules.filter(item => item.allowed(access)) : [];
  return <div className="aurora-hub">
    <header className="hub-hero"><div><p className="eyebrow">Vistanology OS · Aurora Hub</p>
      <h1>Olá, {greetingName(user.name)}.</h1><p>Seu trabalho, seus estabelecimentos e o que vem a seguir.</p>
      <span>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date())}</span></div>
      <img src="/aurora-symbol.svg" alt="" aria-hidden="true" /></header>
    <div className="hub-summary" aria-label="Resumo pessoal">
      <div><Building2 aria-hidden="true" /><strong>{available.length}</strong><span>Estabelecimentos disponíveis</span></div>
      <div><Bell aria-hidden="true" /><strong>{feed?.unread ?? '—'}</strong><span>Notificações não lidas</span></div>
      <div><LayoutGrid aria-hidden="true" /><strong>{selected && !access ? '—' : currentModules.length + (selected ? 1 : 0) + (operator ? 1 : 0)}</strong><span>Atalhos disponíveis</span></div>
    </div>
    {error && <p role="alert" className="error">{error} <button type="button" onClick={() => { setError(''); setVersion(value => value + 1); }}>Atualizar</button></p>}
    <section className="hub-launcher" aria-label="Aplicativos habilitados"><div className="hub-section-title"><div><p className="eyebrow">Seu ambiente</p><h2>Aplicativos</h2></div>
      {available.length > 1 && <label>Estabelecimento<select value={selected?.id ?? ''} onChange={event => setSelectedId(event.target.value)}>
        {available.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}</div>
      {organizations === null && <p role="status">Carregando seus aplicativos…</p>}
      {organizations && !selected && !operator && <p>Não há aplicativos habilitados para esta conta no momento.</p>}
      <div className="hub-app-grid">
        {selected && access && <button type="button" className="hub-app hub-app-primary" disabled={busy} onClick={() => open(selected)}>
          <span className="hub-app-icon"><img src="/vista-saude-mark.svg" alt="" /></span><strong>Vista Saúde</strong><small>{selected.name}</small><ArrowRight aria-hidden="true" size={18} /></button>}
        {selected && !access && <p role="status">Conferindo permissões de {selected.name}…</p>}
        {selected && currentModules.map(({ mode, label, icon: Icon }) => <button key={mode} type="button" className="hub-app" disabled={busy}
          onClick={() => open(selected, { mode, resource: '' })}><Icon aria-hidden="true" /><strong>{label}</strong><small>Vista Saúde · {selected.name}</small></button>)}
        {operator && <button type="button" className="hub-app" aria-label="Abrir Administração Vistanology" onClick={() => onSection('platform')}><Shield aria-hidden="true" />
          <strong>Administração Vistanology</strong><small>Acesso global autorizado</small></button>}
      </div>
    </section>
    <div className="hub-columns">
      <section className="hub-panel" aria-label="Seus estabelecimentos"><div className="hub-section-title"><h2>Estabelecimentos</h2><button type="button" className="text-button" onClick={() => onSection('organizations')}>Ver todos <ArrowRight size={15} /></button></div>
        {organizations === null && <p role="status">Carregando estabelecimentos…</p>}
        {organizations?.length === 0 && <p>Você ainda não possui vínculos ativos.</p>}
        <ul className="hub-org-list">{preview.map(item => <li key={item.id}>
          <span className="hub-org-icon"><img src={item.logoImage ?? '/vista-saude-mark.svg'} alt="" /></span><div><strong>{item.name}</strong>
            <small>{item.roles.join(' · ') || 'Vínculo ativo'} · {item.status === 'active' ? 'Ativo' : item.status === 'suspended' ? 'Suspenso' : 'Encerrado'}</small></div>
          {item.status === 'active' && item.products.includes('vista-saude') && <button type="button" disabled={busy} onClick={() => open(item)} aria-label={'Abrir ' + item.name}><ArrowRight size={18} /></button>}
        </li>)}</ul></section>
      <section className="hub-panel" aria-label="Notificações recentes"><div className="hub-section-title"><h2>Notificações</h2><button type="button" className="text-button" onClick={() => onSection('notices')}>Ver central <ArrowRight size={15} /></button></div>
        {!feed && !error && <p role="status">Carregando notificações…</p>}
        {feed?.notices.length === 0 && <p>Nenhuma notificação recente.</p>}
        <ul className="hub-feed">{feed?.notices.slice(0, 4).map(item => <li key={item.id} className={item.readAt ? '' : 'hub-unread'}>
          <div><strong>{noticeNames[item.event] ?? categoryNames[item.category] ?? 'Notificação'}</strong><span>{item.organizationName} · {date(item.createdAt)}</span></div>
          <button type="button" className="text-button" onClick={() => onNotice(item.organizationId)}>Abrir</button>
        </li>)}</ul></section>
    </div>
    <div className="hub-columns hub-columns-lower">
      <section className="hub-panel" aria-label="Próximos compromissos"><PersonalAgenda compact onOpen={entry => {
        const organization = organizations?.find(item => item.id === entry.organizationId);
        if (organization) open(organization, { mode: 'doctor', resource: entry.id });
      }} /><button type="button" className="text-button" onClick={() => onSection('agenda')}>Ver todos os compromissos <ArrowRight size={15} /></button></section>
      <section className="hub-panel" aria-label="Convites pendentes"><Inbox compact onAccepted={onAccepted} />
        <button type="button" className="text-button" onClick={() => onSection('invitations')}>Abrir convites <ArrowRight size={15} /></button></section>
    </div>
    <section className="hub-panel hub-activity" aria-label="Atividade recente"><div className="hub-section-title"><div><p className="eyebrow">Ações da sua conta</p><h2>Atividade recente</h2></div></div>
      {!feed && !error && <p role="status">Carregando atividade…</p>}
      {feed?.activity.length === 0 && <p>Nenhuma ação recente nos estabelecimentos disponíveis.</p>}
      <ul className="hub-feed">{feed?.activity.map(item => <li key={item.id}><div><strong>{activityNames[item.action] ?? item.action}</strong>
        <span>{item.organizationName} · {date(item.createdAt)}</span></div></li>)}</ul>
    </section>
    <div className="hub-footer-links"><button type="button" onClick={() => onSection('account')}>Conta, segurança e preferências <ArrowRight size={16} /></button>
      <button type="button" onClick={() => onSection('notices')}>Preferências de notificações <ArrowRight size={16} /></button></div>
  </div>;
}
