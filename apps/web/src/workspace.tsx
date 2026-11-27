import { useEffect, useState } from 'react';
import { request } from './api.js';
import type { Identity, Organization } from './api.js';
import { AccountPanel } from './account.js';
import { ClinicPanel, noticeDestination } from './clinic.js';
import type { ClinicMode } from './clinic.js';
import { NoticePanel, PersonalAgenda } from './communication.js';
import { PlatformPanel, SubscriptionPanel } from './platform.js';
import { CreateInvitation, Inbox } from './invitations.js';

type Detail = Omit<Organization, 'products'> & { canInvite: boolean };
const sections = [['organizations', 'Estabelecimentos'], ['account', 'Conta'], ['invitations', 'Convites'], ['notices', 'Notificações'], ['agenda', 'Compromissos'], ['platform', 'Administração Vistanology']] as const;

export function Workspace({ user, onLogout, onProfile }: {
  user: Identity; onLogout: () => void; onProfile: (user: Identity) => void;
}) {
  const [organizations, setOrganizations] = useState<Organization[] | null>(null);
  const [active, setActive] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [noticeOrg, setNoticeOrg] = useState('');
  const [subscription, setSubscription] = useState<string | null>(null);
  const [operator, setOperator] = useState(false);
  const [initial, setInitial] = useState<{ mode: ClinicMode; resource: string }>();
  const [reload, setReload] = useState(0);
  const [section, setSection] = useState<typeof sections[number][0]>(() =>
    new URLSearchParams(location.search).get('central') === 'avisos' ? 'notices' : 'organizations');

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const openNotices = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (typeof data === 'object' && data !== null && 'type' in data && data.type === 'open-notices') setSection('notices');
    };
    navigator.serviceWorker.addEventListener('message', openNotices);
    return () => navigator.serviceWorker.removeEventListener('message', openNotices);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    request<Organization[]>('/organizations', 'GET', undefined, controller.signal)
      .then(setOrganizations)
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Não foi possível carregar seus estabelecimentos.');
      });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    void request<{ allowed: boolean }>('/platform/access', 'GET', undefined, controller.signal)
      .then((result) => setOperator(result.allowed)).catch(() => {});
    return () => controller.abort();
  }, []);

  async function recordExit() {
    if (active) await request('/organizations/' + active.id + '/clinic/context', 'POST', { event: 'closed' }).catch(() => {});
  }

  async function open(organization: Organization, destination?: { mode: ClinicMode; resource: string }) {
    setActive(null);
    setLoadError('');
    setBusy(true);
    try {
      const clinic = await request<Detail>('/organizations/' + organization.id);
      await request('/organizations/' + organization.id + '/clinic/context', 'POST', { event: 'opened' });
      setActive(clinic);
      setInitial(destination);
      setSection('organizations');
    } catch {
      setLoadError('Este estabelecimento não está disponível para sua conta.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setLoadError('');
    try {
      await recordExit();
      await request('/auth/sign-out', 'POST');
      onLogout();
    } catch {
      setLoadError('Não foi possível sair da conta. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={'workspace' + (section === 'organizations' && active && !subscription ? ' workspace-clinic' : ' workspace-os')}>
      <header className="workspace-header">
        <div className="brand"><span className="brand-mark" aria-hidden="true" />Vistanology <strong>OS</strong></div>
        <button type="button" onClick={() => void signOut()} disabled={busy}>Sair</button>
      </header>
      <nav className="workspace-navigation" aria-label="Central pessoal">
        {sections.filter(([id]) => id !== 'platform' || operator).map(([id, label]) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined}
          onClick={() => { setSection(id); setLoadError(''); }} disabled={busy}>{label}</button>)}
      </nav>
      <main className="workspace-content">
        {section === 'account' && <AccountPanel user={user} onProfile={onProfile} />}
        {section === 'invitations' && <Inbox onAccepted={() => setReload((number) => number + 1)} />}
        {section === 'agenda' && <PersonalAgenda />}
        {section === 'platform' && operator && <PlatformPanel />}
        {section === 'notices' && <>
          <h1>Central de notificações</h1>
          <label>Estabelecimento<select value={noticeOrg} onChange={(event) => setNoticeOrg(event.target.value)}>
            <option value="">Selecione</option>
            {organizations?.filter((entry) => entry.products.includes('vista-saude')).map((entry) =>
              <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>
          {noticeOrg && <NoticePanel key={noticeOrg} organizationId={noticeOrg} onOpen={(category, resource) => {
            const organization = organizations?.find((entry) => entry.id === noticeOrg);
            if (organization) void open(organization, { mode: noticeDestination[category], resource });
          }} />}
        </>}
        {section === 'organizations' && subscription && <SubscriptionPanel key={subscription} organizationId={subscription}
          onClose={() => setSubscription(null)} />}
        {section === 'organizations' && !active && !subscription && <>
        <div className="os-welcome"><p className="eyebrow">Vistanology OS · Seu espaço de trabalho</p>
          <h1>Olá, {user.name.split(' ')[0]}.</h1><p>Escolha seu ambiente e cuide do que importa.</p>
          <span>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date())}</span>
        </div>
        <h2 className="os-environments-title">Meus estabelecimentos</h2>
        {organizations === null && !loadError && <p role="status">Carregando estabelecimentos…</p>}
        {organizations === null && loadError && <button type="button" onClick={() => { setLoadError(''); setReload(reload + 1); }}>Tentar novamente</button>}
        {organizations?.length === 0 && <p className="notice">Sua conta ainda não tem acesso a um estabelecimento.</p>}
        {!!organizations?.length && (
          <ul className="organization-list os-environments" aria-label="Estabelecimentos disponíveis">
            {organizations.map((organization) => {
              const enabled = organization.products.includes('vista-saude');
              return <li key={organization.id}>
                <div className="environment-identity"><span className="app-tile" aria-hidden="true">V</span><strong>{organization.name}</strong>
                  <span>{enabled ? 'Vista Saúde' : 'Acesso indisponível'}</span></div>
                <div className="clinic-actions">
                  {enabled && <button type="button" className="organization-action" disabled={busy}
                    aria-label={'Abrir ' + organization.name} onClick={() => void open(organization)}>Abrir</button>}
                  {organization.canManageSubscription && <button type="button" className="secondary" disabled={busy}
                    onClick={() => setSubscription(organization.id)}>Assinatura e recuperação</button>}
                </div>
              </li>;
            })}
          </ul>
        )}
        </>}
        {section === 'organizations' && active && !subscription && <section className="active-organization" aria-label="Estabelecimento em uso">
          <button className="secondary" type="button" onClick={() => { void recordExit(); setActive(null); }}>Trocar estabelecimento</button>
          <h1>{active.name}</h1>
          <p className="clinic-context-label">Seu ambiente de trabalho</p>
          {organizations?.find((entry) => entry.id === active.id)?.canManageSubscription &&
            <button className="secondary" type="button" onClick={() => setSubscription(active.id)}>Assinatura e recuperação</button>}
          <ClinicPanel key={'clinic-' + active.id} organizationId={active.id} initial={initial} firstName={user.name.split(' ')[0] ?? user.name} accountId={user.id} onSettings={(details) => {
            setActive({ ...active, ...details });
            setOrganizations((entries) => entries?.map((entry) => entry.id === details.id ? { ...entry, ...details } : entry) ?? null);
          }} />
          {active.canInvite && <CreateInvitation key={'invite-' + active.id} organizationId={active.id} />}
        </section>}
        {loadError && <p role="alert" className="error">{loadError}</p>}
      </main>
    </div>
  );
}
