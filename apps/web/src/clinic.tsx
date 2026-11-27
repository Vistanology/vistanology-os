import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { AgendaPanel } from './agenda.js';
import { AuditPanel, ChatPanel, NoticePanel, NoticeToast, ReportsPanel } from './communication.js';
import type { NoticeCategory } from './communication.js';
import { BookingSettings } from './booking-settings.js';
import { ClinicSettingsPanel } from './clinic-settings.js';
import { InsurancePanel } from './insurance.js';
import { FinancePanel } from './finance.js';
import { currencyInput, money } from './money.js';
import { Onboarding } from './onboarding.js';
import { PatientsPanel } from './patients.js';
import { ReceptionPanel } from './reception.js';
import { SchedulePanel } from './schedules.js';
import { TeamPanel } from './team.js';
import { WaitlistPanel } from './waitlist.js';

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
  | 'waitlist' | 'reception' | 'finance' | 'chat' | 'notices' | 'reports' | 'audit' | 'settings' | 'team';
export const noticeDestination: Record<NoticeCategory, ClinicMode> = {
  reception: 'reception', agenda: 'agenda', schedule: 'schedule', chat: 'chat',
  finance: 'finance', reports: 'reports', commercial: 'overview',
};

export function ClinicPanel({ organizationId, initial, onSettings }: {
  organizationId: string; initial?: { mode: ClinicMode; resource: string };
  onSettings: (details: { id: string; name: string; timeZone: string }) => void;
}) {
  const [clinic, setClinic] = useState<ClinicData | null>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<ClinicMode>(initial?.mode ?? 'overview');
  const [resource, setResource] = useState(initial?.resource);
  const [retries, setRetries] = useState(0);
  const more = useRef<HTMLDetailsElement>(null);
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
    if (updated.configured && mode === 'onboarding') setMode('overview');
  }

  if (error) return <><p role="alert" className="error">{error}</p>
    <button className="secondary" type="button" onClick={() => { setError(''); setRetries((count) => count + 1); }}>Tentar novamente</button></>;
  if (!clinic) return <p role="status">Carregando Vista Saúde…</p>;

  const needsSetup = clinic.canConfigure && clinic.setup && !clinic.configured;
  return <div className="clinic-panel" style={clinic.accentColor ? { '--clinic-accent': clinic.accentColor } as CSSProperties : undefined}>
    <NoticeToast organizationId={organizationId} />
    <nav className="clinic-tools" aria-label="Operação da clínica">
      <div className="clinic-actions">
        {mode !== 'overview' && <button className="secondary" type="button" onClick={() => setMode('overview')}>Visão da clínica</button>}
        {clinic.canViewPatients && mode !== 'patients' && <button className="secondary" type="button" onClick={() => setMode('patients')}>Pacientes</button>}
        {clinic.canUseAgenda && mode !== 'agenda' && <button className="secondary" type="button" onClick={() => setMode('agenda')}>Agenda</button>}
        {clinic.canUseReception && mode !== 'reception' && <button className="secondary" type="button" onClick={() => setMode('reception')}>Recepção</button>}
        {clinic.canUseFinance && mode !== 'finance' && <button className="secondary" type="button" onClick={() => setMode('finance')}>Financeiro</button>}
      </div>
      <details ref={more}>
        <summary>Mais funções da clínica</summary>
        <div className="clinic-actions" onClick={(event) => {
          if (event.target instanceof HTMLButtonElement && more.current) more.current.open = false;
        }}>
          {needsSetup && mode !== 'onboarding' && <button className="secondary" type="button" onClick={() => setMode('onboarding')}>
            {clinic.setup?.step === 1 ? 'Configurar clínica' : 'Retomar configuração'}
          </button>}
          {mode !== 'notices' && <button className="secondary" type="button" onClick={() => setMode('notices')}>Avisos da clínica</button>}
          {clinic.canUseChat && mode !== 'chat' && <button className="secondary" type="button" onClick={() => { setResource(undefined); setMode('chat'); }}>Chat interno</button>}
          {clinic.canUseReports && mode !== 'reports' && <button className="secondary" type="button" onClick={() => { setResource(undefined); setMode('reports'); }}>Relatórios mensais</button>}
          {clinic.canUseAudit && mode !== 'audit' && <button className="secondary" type="button" onClick={() => setMode('audit')}>Auditoria</button>}
          {clinic.canManageTeam && mode !== 'team' && <button className="secondary" type="button" onClick={() => setMode('team')}>Equipe e cargos</button>}
          {clinic.canManageSettings && mode !== 'settings' && <button className="secondary" type="button" onClick={() => setMode('settings')}>Configurações do estabelecimento</button>}
          {mode !== 'catalog' && <button className="secondary" type="button" onClick={() => setMode('catalog')}>Catálogo de atendimento</button>}
          {clinic.canAccessSchedule && mode !== 'schedule' && <button className="secondary" type="button" onClick={() => setMode('schedule')}>Mudanças de horário</button>}
          {clinic.canUseWaitlist && mode !== 'waitlist' && <button className="secondary" type="button" onClick={() => setMode('waitlist')}>Lista de espera</button>}
          {clinic.canConfigure && mode !== 'insurance' && <button className="secondary" type="button" onClick={() => setMode('insurance')}>Convênios</button>}
          {clinic.canEnableOnline && mode !== 'public' && <button className="secondary" type="button" onClick={() => setMode('public')}>Agendamento online</button>}
        </div>
      </details>
    </nav>
    {mode === 'overview' && <div className="clinic-section">
      {clinic.logoImage && <img className="clinic-logo" src={clinic.logoImage} alt={'Logotipo de ' + clinic.organization.name} />}
      {clinic.today && <section aria-label={clinic.today.own ? 'Seus atendimentos de hoje' : 'Hoje na clínica'}>
        <h3>{clinic.today.own ? 'Seus atendimentos de hoje' : 'Hoje na clínica'}</h3>
        <div className="clinic-measures">
          <div><strong>{clinic.today.expected}</strong><span>Previstos</span></div>
          <div><strong>{clinic.today.waiting}</strong><span>Aguardando</span></div>
          <div><strong>{clinic.today.active}</strong><span>Em atendimento</span></div>
          <div><strong>{clinic.today.completed}</strong><span>Concluídos</span></div>
        </div>
      </section>}
      <h3>Estrutura do estabelecimento</h3>
      <div className="clinic-measures">
        <div><strong>{clinic.specialties.length}</strong><span>Especialidades</span></div>
        <div><strong>{clinic.services.filter((service) => service.active).length}</strong><span>Serviços ativos</span></div>
        {clinic.professionals && <div><strong>{clinic.professionals.length}</strong><span>Profissionais</span></div>}
      </div>
      {clinic.professionals && clinic.professionals.length > 0 && <section aria-labelledby="professionals-heading">
        <h3 id="professionals-heading">Profissionais</h3>
        <ul className="organization-list">{clinic.professionals.map((person) => <li key={person.id}>{person.name}</li>)}</ul>
      </section>}
    </div>}
    {mode === 'onboarding' && needsSetup && clinic.setup &&
      <Onboarding organization={clinic.organization} step={clinic.setup.step} onSaved={refresh} />}
    {mode === 'settings' && clinic.canManageSettings && <ClinicSettingsPanel organizationId={organizationId} onSaved={async (details) => {
      onSettings(details);
      await refresh();
    }} />}
    {mode === 'team' && clinic.canManageTeam && <TeamPanel organizationId={organizationId} />}
    {mode === 'catalog' && <Catalog clinic={clinic} path={path} onSaved={refresh} />}
    {mode === 'schedule' && <SchedulePanel path={path} organizationId={organizationId} />}
    {mode === 'patients' && <PatientsPanel organizationId={organizationId} canViewHistory={clinic.canUseAgenda}
      timeZone={clinic.organization.timeZone} />}
    {mode === 'agenda' && <AgendaPanel organizationId={organizationId} timeZone={clinic.organization.timeZone} specialties={clinic.specialties} />}
    {mode === 'insurance' && <InsurancePanel organizationId={organizationId} />}
    {mode === 'public' && <BookingSettings organizationId={organizationId} />}
    {mode === 'waitlist' && <WaitlistPanel organizationId={organizationId} />}
    {mode === 'reception' && <ReceptionPanel organizationId={organizationId} canBookReturns={clinic.canUseAgenda} services={clinic.services} />}
    {mode === 'finance' && <FinancePanel organizationId={organizationId} />}
    {mode === 'notices' && <NoticePanel organizationId={organizationId} onOpen={(category, id) => {
      setResource(id); setMode(noticeDestination[category]);
    }} />}
    {mode === 'chat' && clinic.canUseChat && <ChatPanel organizationId={organizationId} initialThread={resource} />}
    {mode === 'reports' && clinic.canUseReports && <ReportsPanel organizationId={organizationId} initialReport={resource} />}
    {mode === 'audit' && clinic.canUseAudit && <AuditPanel organizationId={organizationId} />}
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
    {clinic.canConfigure && <div className="catalog-forms">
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
    </div>}
  </div>;
}
