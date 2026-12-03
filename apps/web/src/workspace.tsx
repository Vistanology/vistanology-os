import { useEffect, useRef, useState } from 'react';
import { request } from './api.js';
import type { Identity, Organization } from './api.js';
import { AccountPanel } from './account.js';
import { ClinicPanel } from './clinic.js';
import type { ClinicMode } from './clinic.js';
import { PersonalAgenda } from './communication.js';
import { SubscriptionPanel } from './platform.js';
import { ControlCenter } from './control-center.js';
import { HubHome } from './hub-home.js';
import { HubNotices } from './hub-notices.js';
import { Inbox } from './invitations.js';
import { ClinicSwitcher } from './clinic-switcher.js';
import { greetingName } from './greeting.js';
import { applyAppearance, AppearancePreference, useEffectiveAppearance } from './appearance.js';
import { AeroAtmosphere, AeroLab, applyAero, useAero } from './aero-lab.js';
import { Bell, Building2, CalendarDays, House, Menu } from 'lucide-react';
import { OpticalHeader } from './optical/header.js';

type Detail = Omit<Organization, 'products'> & { canInvite: boolean };
const sections = [['home', 'Início'], ['organizations', 'Estabelecimentos'], ['agenda', 'Compromissos'], ['notices', 'Notificações'], ['invitations', 'Convites'], ['account', 'Conta'], ['platform', 'Administração Vistanology']] as const;

export function Workspace({ user, onLogout, onProfile }: {
  user: Identity; onLogout: () => void; onProfile: (user: Identity) => void;
}) {
  const [switcher, setSwitcher] = useState(false);
  const [aeroLab, setAeroLab] = useState(false);
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const [unread, setUnread] = useState<number>();
  const theme = useEffectiveAppearance();
  const aero = useAero();
  useEffect(() => {
    const onSearch = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setSwitcher(true);
      }
    };
    window.addEventListener('keydown', onSearch);
    return () => window.removeEventListener('keydown', onSearch);
  }, []);
  const accountTrigger = useRef<HTMLElement>(null);
  const [unsaved, setUnsaved] = useState({ dirty: false, busy: false });
  function confirmLeave() { return !unsaved.busy && (!unsaved.dirty || window.confirm('Há alterações de configurações não salvas. Deseja descartá-las e continuar?')); }
  useEffect(() => {
    if (!unsaved.dirty && !unsaved.busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const openRequest = useRef<AbortController | null>(null);
  const personalNav = useRef<HTMLElement>(null);
  useEffect(() => () => openRequest.current?.abort(), []);
  const [organizations, setOrganizations] = useState<Organization[] | null>(null);
  const [organizationSearch, setOrganizationSearch] = useState('');
  const [directoryLimit, setDirectoryLimit] = useState(24);
  const [active, setActive] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [noticeOrg, setNoticeOrg] = useState('');
  const [subscription, setSubscription] = useState<string | null>(null);
  const [operator, setOperator] = useState(false);
  const [initial, setInitial] = useState<{ mode: ClinicMode; resource: string }>();
  const [reload, setReload] = useState(0);
  const recentKey = 'vistanology:recent:' + user.id;
  const [recent, setRecent] = useState<Record<string, string>>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(recentKey) ?? '{}');
      return stored && typeof stored === 'object' ? Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && Number.isFinite(Date.parse(entry[1])))) : {};
    } catch { return {}; }
  });
  const [section, setSection] = useState<typeof sections[number][0]>(() =>
    new URLSearchParams(location.search).get('central') === 'avisos' ? 'notices' : 'home');

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const openNotices = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (typeof data === 'object' && data !== null && 'type' in data && data.type === 'open-notices') central('notices');
    };
    navigator.serviceWorker.addEventListener('message', openNotices);
    return () => navigator.serviceWorker.removeEventListener('message', openNotices);
  }, [unsaved]);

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

  async function recordExit(signal?: AbortSignal) {
    if (active) await request('/organizations/' + active.id + '/clinic/context', 'POST', { event: 'closed' }, signal).catch(() => {});
  }

  async function open(organization: Organization, destination?: { mode: ClinicMode; resource: string }) {
    if (!confirmLeave()) return;
    openRequest.current?.abort();
    const controller = new AbortController();
    openRequest.current = controller;
    setActive(null);
    setLoadError('');
    setBusy(true);
    try {
      await recordExit(controller.signal);
      if (controller.signal.aborted) return;
      const clinic = await request<Omit<Detail, 'roles' | 'category'>>('/organizations/' + organization.id, 'GET', undefined, controller.signal);
      await request('/organizations/' + organization.id + '/clinic/context', 'POST', { event: 'opened' }, controller.signal);
      if (controller.signal.aborted) return;
      setActive({ ...clinic, roles: organization.roles, category: organization.category });
      const updated = { ...recent, [clinic.id]: new Date().toISOString() };
      setRecent(updated);
      try { localStorage.setItem(recentKey, JSON.stringify(updated)); } catch { /* Recent navigation is optional. */ }
      setInitial(destination);
      setSection('organizations');
    } catch {
      if (controller.signal.aborted) return;
      setLoadError('Este estabelecimento não está disponível para sua conta.');
    } finally {
      if (openRequest.current === controller) setBusy(false);
    }
  }

  async function signOut() {
    if (!confirmLeave()) return;
    openRequest.current?.abort();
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

  const inClinic = section === 'organizations' && active !== null && !subscription;
  const activeId = active?.id;
  useEffect(() => { window.scrollTo(0, 0); }, [section, activeId]);
  useEffect(() => {
    const navigation = personalNav.current;
    const current = navigation?.querySelector<HTMLButtonElement>('[aria-current="page"]');
    if (!navigation || !current || navigation.scrollWidth <= navigation.clientWidth) return;
    const edge = navigation.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.right > edge.right - 18) navigation.scrollLeft += item.right - edge.right + 18;
    else if (item.left < edge.left) navigation.scrollLeft += item.left - edge.left;
  }, [section, inClinic, operator]);
  const matchingOrganizations = organizations?.filter(entry =>
    (entry.name + ' ' + entry.slug + ' ' + entry.roles.join(' ')).toLocaleLowerCase('pt-BR').includes(organizationSearch.trim().toLocaleLowerCase('pt-BR'))) ?? [];
  function central(next: typeof section) {
    if (!confirmLeave()) return;
    openRequest.current?.abort();
    void recordExit();
    setActive(null); setSubscription(null); setSection(next); setLoadError('');
  }

  const openNotices = () => { setNoticeOrg(inClinic ? active.id : ''); central('notices'); };
  const showNavigation = () => setMobileNavigation(true);
  const navigation = <nav ref={personalNav} className={'workspace-navigation optical-personal-nav' + (section === 'home' ? ' optical-personal-nav-home' : '')} aria-label="Central pessoal">
          {sections.filter(([id]) => id !== 'platform' || operator).map(([id, label]) => <button key={id} type="button" aria-current={section === id ? 'page' : undefined}
            onClick={() => central(id)} disabled={busy}>{label}</button>)}
        </nav>;

  return (
    <div className={'workspace optical' + (inClinic ? ' workspace-clinic' : ' workspace-os')}
      data-optical-theme={theme} data-optical-motion={aero.motion} data-optical-solid={aero.solid} data-optical-compact={aero.compact}>
      <AeroAtmosphere />
      <OpticalHeader user={user.name} clinicName={inClinic ? active.name : undefined} inClinic={inClinic} night={theme === 'night'} sound={aero.sound} unread={unread}
        accountTrigger={accountTrigger} onCentral={() => central('home')} onClinic={() => { if (!inClinic) setSwitcher(true); }}
        onSearch={() => setSwitcher(true)} onNavigation={showNavigation} onNotices={openNotices}
        onTheme={() => applyAppearance(theme === 'night' ? 'light' : 'night')} onSound={() => applyAero({ ...aero, sound: !aero.sound })}
        account={<><strong>{user.name}</strong><AppearancePreference />
          <button type="button" onClick={() => setAeroLab(true)}>Laboratório Aero</button>
          <button type="button" onClick={() => central('account')}>Minha conta e sessões</button>
          <button type="button" onClick={() => central('home')}>Central Vistanology OS</button>
          {inClinic && organizations?.find(entry => entry.id === active.id)?.canManageSubscription && <button type="button" onClick={() => { if (confirmLeave()) setSubscription(active.id); }}>Assinatura e recuperação</button>}
          <button type="button" onClick={() => void signOut()} disabled={busy}>Sair</button></>}
      />
      <main id="optical-main" className="workspace-content">
        {!inClinic && section !== 'home' && navigation}
        {section === 'home' && <HubHome user={user} organizations={organizations} operator={operator} recent={recent} busy={busy}
          onOpen={(organization, destination) => void open(organization, destination)} onSection={central} onUnread={setUnread}
          onShowEstablishments={() => setSwitcher(true)}
          onNotice={(organizationId) => { setNoticeOrg(organizationId); central('notices'); }}
          onAccepted={() => setReload(number => number + 1)} />}
        {section === 'home' && navigation}
        {!inClinic && section !== 'home' && <div className="optical-legacy">
        {section === 'account' && <AccountPanel user={user} onProfile={onProfile} />}
        {section === 'invitations' && <Inbox onAccepted={() => setReload((number) => number + 1)} />}
        {section === 'agenda' && <PersonalAgenda onOpen={entry => {
          const organization = organizations?.find(item => item.id === entry.organizationId);
          if (organization) void open(organization, { mode: 'doctor', resource: entry.id });
        }} />}
        {section === 'platform' && operator && <ControlCenter />}
        {section === 'notices' && <HubNotices organizations={organizations} initialOrganizationId={noticeOrg}
          onOpen={(organization, destination) => void open(organization, destination)} />}
        {section === 'organizations' && subscription && <SubscriptionPanel key={subscription} organizationId={subscription}
          onClose={() => setSubscription(null)} />}
        {section === 'organizations' && !active && !subscription && <>
        <div className="hub-directory-heading"><p className="eyebrow">Seus vínculos</p><h1>Meus estabelecimentos</h1><p>Escolha uma clínica para abrir o Vista Saúde ou consultar a assinatura autorizada.</p></div>
        {!!organizations?.length && <div className="hub-directory-tools"><label>Buscar estabelecimento<input value={organizationSearch} maxLength={120}
          onChange={event => { setOrganizationSearch(event.target.value); setDirectoryLimit(24); }} /></label>
          <span>{matchingOrganizations.length} {matchingOrganizations.length === 1 ? 'estabelecimento' : 'estabelecimentos'} nesta seleção</span></div>}
        {organizations === null && !loadError && <p role="status">Carregando estabelecimentos…</p>}
        {organizations === null && loadError && <button type="button" onClick={() => { setLoadError(''); setReload(reload + 1); }}>Tentar novamente</button>}
        {organizations?.length === 0 && <p className="notice">Sua conta ainda não tem acesso a um estabelecimento.</p>}
        {!!organizations?.length && matchingOrganizations.length === 0 && <p>Nenhum estabelecimento encontrado.</p>}
        {matchingOrganizations.length > 0 && (
          <ul className="organization-list os-environments" aria-label="Estabelecimentos disponíveis">
            {matchingOrganizations.slice(0, directoryLimit).map((organization) => {
              const enabled = organization.products.includes('vista-saude');
              return <li key={organization.id}>
                <div className="environment-identity"><span className="app-tile" aria-hidden="true"><img src={organization.logoImage ?? '/vista-saude-mark.svg'} alt="" /></span><strong>{organization.name}</strong>
                  <span>{organization.status === 'suspended' ? 'Suspenso' : organization.status === 'closed' ? 'Encerrado' : enabled ? 'Vista Saúde' : 'Acesso indisponível'} · {organization.category === 'clinica_pequena' ? 'Clínica' : organization.category === 'autonomo' ? 'Profissional autônomo' : 'Estabelecimento de saúde'}</span>
                  <span className="environment-role">{organization.roles.length ? organization.roles.join(' · ') : 'Vínculo ativo'}</span>
                  {recent[organization.id] && <small className="environment-recent">Último acesso {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(recent[organization.id]!))}</small>}</div>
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
        {matchingOrganizations.length > directoryLimit && <button type="button" className="secondary hub-more" onClick={() => setDirectoryLimit(value => value + 24)}>Mostrar mais estabelecimentos</button>}
        </>}
        </div>}
        {section === 'organizations' && active && !subscription && <section className="active-organization" aria-label="Estabelecimento em uso">
          <h1 className="visually-hidden">{active.name}</h1>
          <ClinicPanel key={'clinic-' + active.id} organizationId={active.id} roles={active.roles} organizationCategory={active.category} onSwitch={() => setSwitcher(true)} onCentral={() => central('home')}
            mobileNavigation={mobileNavigation} onMobileNavigation={setMobileNavigation} canInvite={active.canInvite} initial={initial} firstName={greetingName(user.name)} accountId={user.id} onDirtyChange={setUnsaved} confirmLeave={confirmLeave} onAccount={() => central('account')}
            onSubscription={organizations?.find(entry => entry.id === active.id)?.canManageSubscription ? () => { if (confirmLeave()) setSubscription(active.id); } : undefined} onSettings={(details) => {
            setActive(current => current?.id === details.id ? { ...current, ...details } : current);
            setOrganizations((entries) => entries?.map((entry) => entry.id === details.id ? { ...entry, ...details } : entry) ?? null);
          }} />
        </section>}
        {loadError && <p role="alert" className="error">{loadError}</p>}
      </main>
      {!inClinic && <nav className="glass" id="optical-bottomnav" aria-label="Navegação móvel"><div className="bn-row">
        <button type="button" className={'bn-item' + (section === 'home' ? ' on' : '')} onClick={() => central('home')}><House size={19} /> Central</button>
        <button type="button" className="bn-item" onClick={() => setSwitcher(true)}><Building2 size={19} /> Clínica</button>
        <button type="button" className={'bn-item' + (section === 'agenda' ? ' on' : '')} onClick={() => central('agenda')}><CalendarDays size={19} /> Agenda</button>
        <button type="button" className={'bn-item' + (section === 'notices' ? ' on' : '')} onClick={openNotices}><Bell size={19} /> Avisos</button>
        <button type="button" className="bn-item" onClick={showNavigation}><Menu size={19} /> Mais</button>
      </div></nav>}
      {!inClinic && mobileNavigation && <dialog className="glass optical-menu" aria-label="Central pessoal"
        ref={node => { if (node && !node.open) node.showModal(); }} onClose={() => setMobileNavigation(false)}>
        <h2>Central pessoal</h2>
        <div className="list">{sections.filter(([id]) => id !== 'platform' || operator).map(([id, label]) =>
          <button key={id} type="button" className="lrow" onClick={() => { setMobileNavigation(false); central(id); }}>{label}</button>)}
          <button type="button" className="lrow" onClick={() => { setMobileNavigation(false); setAeroLab(true); }}>Laboratório Aero</button>
          <button type="button" className="gel ghost sm" onClick={event => event.currentTarget.closest('dialog')?.close()}>Fechar</button>
        </div>
      </dialog>}
      {aeroLab && <AeroLab onClose={() => { setAeroLab(false); accountTrigger.current?.focus(); }} />}
      {switcher && <ClinicSwitcher organizations={organizations ?? []} activeId={active?.id ?? ''} busy={busy} onDirectory={() => { setSwitcher(false); central('organizations'); }}
        onInvitations={() => { setSwitcher(false); central('invitations'); }} onClose={() => setSwitcher(false)} onSelect={target => {
        setSwitcher(false);
        if (target.id !== active?.id) void open(target);
      }} />}
    </div>
  );
}
