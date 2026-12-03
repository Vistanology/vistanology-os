import { useRef } from 'react';
import {
  Activity, Bell, CalendarDays, ClipboardCheck, Cross, FileBarChart, HeartPulse, History, House, ListRestart,
  Menu, MessageCircle, PanelLeftClose, PanelLeftOpen, RefreshCw, Settings, Stethoscope, UserPlus, Users, Wallet, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ClinicMode } from './clinic.js';
import type { Organization } from './api.js';
import { EstablishmentOrb, tones } from './optical/material.js';

export type Destination = [ClinicMode, string, LucideIcon];
export type NavigationGroup = [string, Destination[]];

export const clinicIcons = {
  doctor: Stethoscope, overview: House, onboarding: Cross, catalog: Stethoscope, schedule: ClipboardCheck, patients: Users,
  agenda: CalendarDays, insurance: HeartPulse, public: CalendarDays, waitlist: ListRestart, reception: Activity,
  returns: ListRestart, finance: Wallet, chat: MessageCircle, notices: Bell, reports: FileBarChart, audit: History,
  settings: Settings, team: Users, invitations: UserPlus,
} satisfies Record<ClinicMode, LucideIcon>;

const short: Partial<Record<ClinicMode, string>> = { overview: 'Início', notices: 'Avisos' };

export function ClinicNavigation({ groups, current, navigate, collapsed, onToggle, organization, onSwitch, onCentral, mobileOpen, onMobile }: {
  groups: NavigationGroup[]; current: ClinicMode; navigate: (mode: ClinicMode) => void;
  collapsed: boolean; onToggle: () => void;
  organization: Pick<Organization, 'name' | 'logoImage' | 'category' | 'roles'>;
  onSwitch: () => void; onCentral: () => void; mobileOpen: boolean; onMobile: (open: boolean) => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const all = groups.flatMap(([, items]) => items);
  const tone = all.some(([id]) => id === 'team') ? 'green' : 'violet';
  const quick = (['overview', 'agenda', 'reception', 'patients', 'notices'] as const)
    .flatMap(mode => all.filter(([id]) => id === mode)).slice(0, 4);
  function dismissSheet() {
    if (!sheet.current?.open) return;
    onMobile(false);
    sheet.current.close();
  }
  const render = ([id, label, Icon]: Destination, mobile = false) =>
    <button key={id} type="button" className={(mobile ? 'bn-item' : 'sd-item h-' + (tones[id] ?? 'slate')) + (current === id ? ' on' : '')}
      aria-current={current === id ? 'page' : undefined} aria-label={mobile && short[id] ? short[id] + ' · ' + label : label}
      title={collapsed && !mobile ? label : undefined} onClick={() => { dismissSheet(); navigate(id); }}>
      {mobile ? <Icon size={19} aria-hidden="true" /> : <span className="sd-ico"><Icon size={16} aria-hidden="true" /></span>}
      <span className={mobile ? undefined : 'grow sd-text'}>{mobile ? short[id] ?? label : label}</span>
    </button>;
  const renderMenu = () => groups.map(([group, items]) => items.length > 0 && <div key={group} className="sd-group">
    <p className="sd-label">{group}</p>{items.map(item => render(item))}
  </div>);
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const establishment = <div className="sd-estab">
    <EstablishmentOrb organization={organization} size={40} tone={tone} />
    <div className="grow sd-identity"><strong>{organization.name}</strong><p className="xs dim">{organization.roles.join(' · ') || 'Vínculo ativo'}</p></div>
    <button type="button" className="icon-btn sm plain" aria-label={'Alternar estabelecimento · ' + organization.name} onClick={() => { dismissSheet(); onSwitch(); }}><RefreshCw size={17} /></button>
  </div>;
  const back = <button type="button" className="sd-item h-aqua" onClick={() => { dismissSheet(); onCentral(); }}>
    <span className="sd-ico"><House size={16} aria-hidden="true" /></span><span className="sd-text">Voltar ao Aurora Hub</span></button>;
  return <>
    <aside className="glass clinic-sidebar" id="optical-sidebar">
      {establishment}
      <nav aria-label="Operação da clínica">{renderMenu()}</nav>
      <div className="sd-foot">{back}
        <button type="button" className="icon-btn sm plain sd-collapse" aria-label={collapsed ? 'Expandir navegação' : 'Recolher navegação'} onClick={onToggle}>
          <CollapseIcon aria-hidden="true" size={17} /></button>
      </div>
    </aside>
    <nav className="glass clinic-bottom" id="optical-bottomnav" aria-label="Navegação rápida da clínica"><div className="bn-row">
      {quick.map(item => render(item, true))}
      <button type="button" className="bn-item" aria-haspopup="dialog" aria-expanded={mobileOpen} onClick={() => onMobile(true)}>
        <Menu aria-hidden="true" size={19} /><span>Mais</span></button>
    </div></nav>
    {mobileOpen && <dialog className="glass optical-menu optical-clinic-menu" ref={node => {
      sheet.current = node;
      if (node && !node.open) node.showModal();
    }} aria-labelledby="clinic-sheet-title" onClose={() => onMobile(false)}>
      <header className="row optical-dialog-heading"><h2 id="clinic-sheet-title" className="grow">Módulos da clínica</h2>
        <button type="button" className="icon-btn" onClick={dismissSheet} aria-label="Fechar menu"><X aria-hidden="true" size={21} /></button></header>
      {establishment}<nav aria-label="Todos os módulos">{renderMenu()}</nav><div className="sd-foot">{back}</div>
    </dialog>}
  </>;
}
