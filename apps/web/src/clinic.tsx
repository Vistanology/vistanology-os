import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { AgendaPanel } from './agenda.js';
import { ClinicNavigation, clinicIcons } from './clinic-navigation.js';
import type { NavigationGroup } from './clinic-navigation.js';
import { ClinicOverview } from './clinic-overview.js';
import { AuditPanel, ChatPanel, NoticePanel, NoticeToast, ReportsPanel } from './communication.js';
import type { NoticeCategory } from './communication.js';
import { BookingSettings } from './booking-settings.js';
import { ClinicSettingsPanel } from './clinic-settings.js';
import { SettingsCenter, type SettingsDestination } from './settings-center.js';
import { InsurancePanel } from './insurance.js';
import { FinancePanel } from './finance.js';
import { currencyInput, money } from './money.js';
import { Onboarding } from './onboarding.js';
import { PatientsPanel } from './patients.js';
import { ReceptionPanel } from './reception.js';
import { SchedulePanel } from './schedules.js';
import { TeamPanel } from './team.js';
import { WaitlistPanel } from './waitlist.js';
import { CreateInvitation } from './invitations.js';

type Specialty = { id: string; name: string };
type Service = { id: string; name: string; specialtyId: string; durationMinutes: number; active: boolean; priceCents: number | null };
type ClinicData = {
  organization: { id: string; name: string; timeZone: string };
  today: { expected: number; waiting: number; active: number; completed: number; own: boolean } | null;
  canConfigure: boolean;
  canManageSettings: boolean;
  canManageTeam: boolean;
  accentColor: string | null;
  logoImage: string | null;
  canAccessSchedule: boolean;
  canViewPatients: boolean;
  canUseAgenda: boolean;
  canUseReception: boolean;
  canAttend: boolean;
  canUseFinance: boolean;
  canUseChat: boolean;
  canEnableOnline: boolean;
  canUseWaitlist: boolean;
  canUseReports: boolean;
  canUseAudit: boolean;
  configured: boolean;
  setup: { step: number } | null;
  specialties: Specialty[];
  services: Service[];
  professionals: { id: string; name: string }[] | null;
};

export type ClinicMode = 'overview' | 'onboarding' | 'catalog' | 'schedule' | 'patients' | 'agenda' | 'insurance' | 'public'
  | 'doctor' | 'waitlist' | 'reception' | 'finance' | 'chat' | 'notices' | 'reports' | 'audit' | 'settings' | 'team' | 'returns' | 'invitations';
export const noticeDestination: Record<NoticeCategory, ClinicMode> = {
  reception: 'reception', agenda: 'agenda', schedule: 'schedule', chat: 'chat',
  finance: 'finance', reports: 'reports', commercial: 'overview',
};

export function ClinicPanel({ organizationId, initial, onSettings, firstName, accountId, canInvite, onDirtyChange, confirmLeave, onAccount, onSubscription, roles, organizationCategory, onSwitch, onCentral, mobileNavigation, onMobileNavigation }: {
  organizationId: string; canInvite: boolean; initial?: { mode: ClinicMode; resource: string };
  firstName: string; accountId: string; roles: string[]; organizationCategory: string;
  onSwitch: () => void; onCentral: () => void; mobileNavigation: boolean; onMobileNavigation: (open: boolean) => void;
  onDirtyChange: (state: { dirty: boolean; busy: boolean }) => void; confirmLeave: () => boolean; onAccount: () => void; onSubscription?: () => void;
  onSettings: (details: { id: string; name: string; timeZone: string }) => void;
}) {
  const [clinic, setClinic] = useState<ClinicData | null>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<ClinicMode>(initial?.mode ?? 'overview');
  const [patientFinance, setPatientFinance] = useState<{ id: string; name: string } | null>(null);
  const [resource, setResource] = useState(initial?.resource);
  const [retries, setRetries] = useState(0);
  const [setupCompleted, setSetupCompleted] = useState(false);
  const setupConfirmation = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!setupCompleted || mode !== 'overview') return;
    setupConfirmation.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [mode, setupCompleted]);
  const preference = 'vista.nav.collapsed.' + accountId;
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(preference) === '1');
  const path = '/organizations/' + organizationId + '/clinic';

  useEffect(() => {
    const controller = new AbortController();
    request<ClinicData>(path, 'GET', undefined, controller.signal).then(setClinic)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar a clínica.'); });
    return () => controller.abort();
  }, [path, retries]);

  async function refresh() {
    const updated = await request<ClinicData>(path);
    setClinic(updated);
    if (updated.configured && mode === 'onboarding') {
      setSetupCompleted(true);
      setMode('overview');
    }
  }

  if (error) return <><p role="alert" className="error">{error}</p>
    <button className="secondary" type="button" onClick={() => { setError(''); setRetries((count) => count + 1); }}>Tentar novamente</button></>;
  if (!clinic) return <p role="status">Carregando Vista Saúde…</p>;

  const needsSetup = Boolean(clinic.canConfigure && clinic.setup && !clinic.configured);
  const groups: NavigationGroup[] = [
    ['Operação', [
      ['overview', 'Visão da clínica', clinicIcons.overview],
      ...(clinic.canUseAgenda ? [['agenda', 'Agenda', clinicIcons.agenda], ['returns', 'Retornos', clinicIcons.returns], ['waitlist', 'Lista de espera', clinicIcons.waitlist]] as NavigationGroup[1] : []),
      ...(clinic.canAttend ? [['doctor', 'Minha estação', clinicIcons.doctor]] as NavigationGroup[1] : []),
      ...(clinic.canUseReception ? [['reception', 'Recepção', clinicIcons.reception]] as NavigationGroup[1] : []),
      ...(clinic.canViewPatients ? [['patients', 'Pacientes', clinicIcons.patients]] as NavigationGroup[1] : []),
    ].filter(([id]) => id !== 'waitlist' || clinic.canUseWaitlist) as NavigationGroup[1]],
    ['Gestão', [
      ['catalog', 'Catálogo de atendimento', clinicIcons.catalog],
      ...(clinic.canManageTeam ? [['team', 'Equipe e cargos', clinicIcons.team]] as NavigationGroup[1] : []),
      ...(canInvite ? [['invitations', 'Convidar pessoas', clinicIcons.invitations]] as NavigationGroup[1] : []),
      ...(clinic.canConfigure ? [['insurance', 'Convênios', clinicIcons.insurance]] as NavigationGroup[1] : []),
      ...(clinic.canUseFinance ? [['finance', 'Financeiro', clinicIcons.finance]] as NavigationGroup[1] : []),
      ...(clinic.canUseReports ? [['reports', 'Relatórios mensais', clinicIcons.reports]] as NavigationGroup[1] : []),
    ]],
    ['Comunicação', [
      ['notices', 'Avisos da clínica', clinicIcons.notices],
      ...(clinic.canUseChat ? [['chat', 'Chat interno', clinicIcons.chat]] as NavigationGroup[1] : []),
    ]],
    ['Administração', [
      ...(needsSetup ? [['onboarding', clinic.setup?.step === 1 ? 'Configurar clínica' : 'Retomar configuração', clinicIcons.onboarding]] as NavigationGroup[1] : []),
      ...(clinic.canAccessSchedule ? [['schedule', 'Mudanças de horário', clinicIcons.schedule]] as NavigationGroup[1] : []),
      ...(clinic.canUseAudit ? [['audit', 'Auditoria', clinicIcons.audit]] as NavigationGroup[1] : []),
      ['settings', 'Configurações do estabelecimento', clinicIcons.settings],
      ...(clinic.canEnableOnline ? [['public', 'Agendamento online', clinicIcons.public]] as NavigationGroup[1] : []),
    ]],
  ];
  const destination = groups.flatMap(([, entries]) => entries).find(([id]) => id === mode);
  const screen = destination?.[0] ?? 'overview';
  function navigate(next: ClinicMode) {
    if (next === mode) return;
    if (!confirmLeave()) return;
    setPatientFinance(null);
    setResource(undefined);
    setMode(next);
  }

  const settingsDescriptions: Partial<Record<ClinicMode, string>> = {
    catalog: 'Especialidades, serviços, duração e valores.', schedule: 'Escalas, expediente e revisão de mudanças.',
    team: 'Profissionais, vínculos, cargos e permissões.', insurance: 'Operadoras, planos e condições aceitas.',
    finance: 'Formas de pagamento e recebimento antecipado.', public: 'Publicação, prazos e política do link público.',
    returns: 'Pedidos e agendamento de retornos.', waitlist: 'Preferências, antecipações e ofertas da lista.',
    chat: 'Conversas internas e participação.', notices: 'Preferências de notificações desta clínica.', audit: 'Histórico autorizado de operações.',
  };
  const settingsDestinations: SettingsDestination[] = groups.flatMap(([, entries]) => entries)
    .filter(([id]) => settingsDescriptions[id]).map(([id, label]) => ({ id, label: id === 'team' ? 'Equipe, cargos e permissões' : label,
      description: settingsDescriptions[id]!, open: () => navigate(id) }));
  settingsDestinations.push({ id: 'security', label: 'Segurança da sua conta', description: 'Conta pessoal e revogação das suas sessões.', open: onAccount });
  if (onSubscription) settingsDestinations.push({ id: 'subscription', label: 'Assinatura e contrato', description: 'Produtos, contrato e recuperação comercial do estabelecimento.', open: onSubscription });

  if (screen === 'onboarding' && needsSetup && clinic.setup) return <div className="clinic-panel clinic-setup">
    <header className="setup-intro"><div><p className="eyebrow">Vista Saúde · Primeiro dia</p><h2>Prepare seu estabelecimento.</h2><p>Etapas concluídas ficam salvas para você retomar.</p></div>
      <button type="button" className="secondary" onClick={() => navigate('overview')}>Voltar à clínica</button></header>
    <Onboarding organization={clinic.organization} step={clinic.setup.step} onSaved={refresh} />
  </div>;

  return <div className={'clinic-panel clinic optical-clinic' + (collapsed ? ' clinic-collapsed' : '')}
    style={clinic.accentColor ? { '--clinic-accent': clinic.accentColor } as CSSProperties : undefined}>
    <NoticeToast organizationId={organizationId} />
    <ClinicNavigation organization={{ name: clinic.organization.name, logoImage: clinic.logoImage, category: organizationCategory, roles }}
      onSwitch={onSwitch} onCentral={onCentral} mobileOpen={mobileNavigation} onMobile={onMobileNavigation} groups={groups} current={screen} navigate={navigate} collapsed={collapsed} onToggle={() => {
      setCollapsed(!collapsed); localStorage.setItem(preference, collapsed ? '0' : '1');
    }} />
    <div className={'clinic-body content' + (screen === 'overview' ? ' optical-dashboard-body' : ' optical-legacy')}>
      <p className="clinic-breadcrumb crumb"><span>Vista Saúde</span><span aria-hidden="true">/</span>{destination?.[1] ?? 'Visão da clínica'}</p>
      {screen === 'overview' && setupCompleted && <section className="product-panel setup-next" aria-labelledby="setup-next-title">
        <h3 id="setup-next-title" tabIndex={-1} ref={setupConfirmation}>Configuração inicial concluída</h3>
        <p>Cadastre os serviços e organize a equipe antes dos primeiros agendamentos.</p>
        <div className="clinic-actions">
          <button className="primary" type="button" onClick={() => navigate('catalog')}>Cadastrar serviços</button>
          {clinic.canManageTeam && <button className="secondary" type="button" onClick={() => navigate('team')}>Organizar equipe</button>}
        </div>
      </section>}
      {screen === 'overview' && <ClinicOverview id={organizationId} name={clinic.organization.name} timeZone={clinic.organization.timeZone}
        firstName={firstName} today={clinic.today} roles={roles} professionals={clinic.professionals} finance={clinic.canUseFinance}
        returns={clinic.canUseAgenda} schedule={clinic.canAccessSchedule}
        destinations={groups.flatMap(([, items]) => items).map(([id]) => id)} navigate={navigate} />}
      {screen === 'overview' && clinic.today?.own && clinic.canAttend && <div className="optical-legacy">
        <ReceptionPanel organizationId={organizationId} ownOnly canBookReturns={false} services={clinic.services} /></div>}
    {screen === 'doctor' && clinic.canAttend && <ReceptionPanel organizationId={organizationId} ownOnly canBookReturns={false} services={clinic.services} />}
    {screen === 'onboarding' && needsSetup && clinic.setup &&
      <Onboarding organization={clinic.organization} step={clinic.setup.step} onSaved={refresh} />}
    {screen === 'settings' && <SettingsCenter canManageProfile={clinic.canManageSettings} destinations={settingsDestinations}>
    {clinic.canManageSettings && <ClinicSettingsPanel organizationId={organizationId} onDirtyChange={onDirtyChange} onSaved={async (details) => {
      onSettings(details);
      await refresh();
    }} />}
    </SettingsCenter>}
    {screen === 'team' && clinic.canManageTeam && <TeamPanel organizationId={organizationId} />}
    {screen === 'catalog' && <Catalog clinic={clinic} path={path} onSaved={refresh} />}
    {screen === 'schedule' && <SchedulePanel path={path} organizationId={organizationId} />}
    {screen === 'patients' && <PatientsPanel organizationId={organizationId} canViewHistory={clinic.canUseAgenda}
      timeZone={clinic.organization.timeZone} onFinance={patient => { setPatientFinance(patient); setResource(undefined); setMode('finance'); }} />}
    {screen === 'agenda' && <AgendaPanel organizationId={organizationId} timeZone={clinic.organization.timeZone} specialties={clinic.specialties} />}
    {screen === 'insurance' && <InsurancePanel organizationId={organizationId} />}
    {screen === 'public' && <BookingSettings organizationId={organizationId} />}
    {screen === 'waitlist' && <WaitlistPanel organizationId={organizationId} />}
    {(screen === 'reception' || screen === 'returns') && <ReceptionPanel key={screen} initialTab={screen === 'returns' ? 'returns' : 'queue'} organizationId={organizationId} canBookReturns={clinic.canUseAgenda} services={clinic.services} />}
    {screen === 'finance' && <FinancePanel key={patientFinance?.id ?? 'all'} organizationId={organizationId} patientScope={patientFinance} onClearScope={() => setPatientFinance(null)} />}
    {screen === 'invitations' && canInvite && <section className="clinic-section" aria-label="Convites do estabelecimento">
      <h3>Convidar pessoas</h3><p>O convite vincula uma conta verificada a este estabelecimento com o cargo escolhido.</p>
      <CreateInvitation organizationId={organizationId} expanded />
    </section>}
    {screen === 'notices' && <NoticePanel organizationId={organizationId} onOpen={(category, id) => {
      setResource(id); setMode(noticeDestination[category]);
    }} />}
    {screen === 'chat' && clinic.canUseChat && <ChatPanel organizationId={organizationId} initialThread={resource} accountId={accountId} timeZone={clinic.organization.timeZone} />}
    {screen === 'reports' && clinic.canUseReports && <ReportsPanel organizationId={organizationId} initialReport={resource} />}
    {screen === 'audit' && clinic.canUseAudit && <AuditPanel organizationId={organizationId} />}
    </div>
  </div>;
}

function Catalog({ clinic, path, onSaved }: { clinic: ClinicData; path: string; onSaved: () => Promise<void> }) {
  const [edit, setEdit] = useState<Service | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function save(event: FormEvent<HTMLFormElement>, kind: 'specialty' | 'service') {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (kind === 'specialty') {
        await request(path + '/specialties', 'POST', { name: data.get('name') });
      } else {
        const destination = path + '/services' + (edit ? '/' + edit.id : '');
        await request(destination, edit ? 'PATCH' : 'POST', {
          name: data.get('name'), specialtyId: data.get('specialtyId'), durationMinutes: Number(data.get('duration')),
          priceCents: currencyInput(data.get('price')),
        });
        setEdit(null);
      }
      form.reset();
      await onSaved();
      setNotice(kind === 'specialty' ? 'Especialidade salva.' : 'Serviço salvo.');
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? 'Já existe um serviço com esse nome nesta especialidade.'
        : 'Não foi possível salvar. Confira os dados e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="clinic-section">
    <h3>Especialidades e serviços</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {clinic.specialties.length > 0 && <ul className="specialty-list" aria-label="Especialidades">
      {clinic.specialties.map((specialty) => <li key={specialty.id}>{specialty.name}</li>)}
    </ul>}
    {clinic.services.length === 0 && <p>Nenhum serviço registrado.</p>}
    {clinic.services.length > 0 && <ul className="organization-list" aria-label="Serviços">
      {clinic.services.map((service) => <li key={service.id}>
        <div><strong>{service.name}</strong><span>{service.durationMinutes} min{service.priceCents !== null && ' · ' + money(service.priceCents)}</span></div>
        {clinic.canConfigure && <button type="button" className="secondary" disabled={busy}
          aria-label={'Editar ' + service.name} onClick={() => setEdit(service)}>Editar</button>}
      </li>)}
    </ul>}
    {clinic.canConfigure && <details className="module-disclosure" open={!!edit || clinic.services.length === 0}><summary>{edit ? 'Editar serviço' : 'Adicionar especialidade ou serviço'}</summary><div className="catalog-forms">
      <form onSubmit={(event) => void save(event, 'specialty')} aria-label="Nova especialidade">
        <label>Nome da especialidade<input name="name" required minLength={2} maxLength={100} /></label>
        <button className="primary" disabled={busy}>Adicionar especialidade</button>
      </form>
      {clinic.specialties.length > 0 && <form key={edit?.id ?? 'new'} onSubmit={(event) => void save(event, 'service')} aria-label="Serviço">
        <label>Nome do serviço<input name="name" defaultValue={edit?.name} required minLength={2} maxLength={100} /></label>
        <label>Especialidade do serviço<select name="specialtyId" defaultValue={edit?.specialtyId} required>
          {clinic.specialties.map((specialty) => <option key={specialty.id} value={specialty.id}>{specialty.name}</option>)}
        </select></label>
        <label>Duração em minutos<input name="duration" type="number" min={5} max={480} defaultValue={edit?.durationMinutes ?? 30} required /></label>
        <label>Valor particular em reais<input name="price" type="number" step="0.01" min={0} max={100000}
          defaultValue={edit?.priceCents === null || edit?.priceCents === undefined ? '' : (edit.priceCents / 100).toFixed(2)} /></label>
        <button className="primary" disabled={busy}>{edit ? 'Salvar serviço' : 'Adicionar serviço'}</button>
        {edit && <button className="secondary" type="button" onClick={() => setEdit(null)}>Cancelar edição</button>}
      </form>}
    </div></details>}
  </div>;
}
