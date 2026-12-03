import { useRef, useState } from 'react';
import {
  Activity, Bell, CalendarDays, ClipboardCheck, Cross, FileBarChart, HeartPulse, History, House, ListRestart,
  Menu, MessageCircle, PanelLeftClose, PanelLeftOpen, Settings, Stethoscope, UserPlus, Users, Wallet, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ClinicMode } from './clinic.js';

export type Destination = [ClinicMode, string, LucideIcon];
export type NavigationGroup = [string, Destination[]];

export const clinicIcons = {
  doctor: Stethoscope, overview: House, onboarding: Cross, catalog: Stethoscope, schedule: ClipboardCheck, patients: Users,
  agenda: CalendarDays, insurance: HeartPulse, public: CalendarDays, waitlist: ListRestart, reception: Activity,
  returns: ListRestart, finance: Wallet, chat: MessageCircle, notices: Bell, reports: FileBarChart, audit: History,
  settings: Settings, team: Users, invitations: UserPlus,
} satisfies Record<ClinicMode, LucideIcon>;

const short: Partial<Record<ClinicMode, string>> = { overview: 'Início', notices: 'Avisos' };

export function ClinicNavigation({ groups, current, navigate, collapsed, onToggle }: {
  groups: NavigationGroup[]; current: ClinicMode; navigate: (mode: ClinicMode) => void;
  collapsed: boolean; onToggle: () => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const all = groups.flatMap(([, items]) => items);
  const quick = (['overview', 'agenda', 'reception', 'patients', 'notices'] as const)
    .flatMap((mode) => all.filter(([id]) => id === mode)).slice(0, 4);
  const render = ([id, label, Icon]: Destination, mobile = false) =>
    <button key={id} type="button" aria-current={current === id ? 'page' : undefined} aria-label={mobile && short[id] ? short[id] + ' · ' + label : label}
      title={collapsed && !mobile ? label : undefined} onClick={() => { sheet.current?.close(); navigate(id); }}>
      <Icon aria-hidden="true" size={18} /><span>{mobile ? short[id] ?? label : label}</span>
    </button>;
  const menu = groups.map(([group, items]) => items.length > 0 && <div key={group} className="clinic-nav-group">
    <p>{group}</p>{items.map((item) => render(item))}
  </div>);
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return <>
    <aside className="clinic-sidebar">
      <div className="clinic-sidebar-title"><Activity aria-hidden="true" size={22} /><strong>Vista Saúde</strong>
        <button type="button" className="icon-button" aria-label={collapsed ? 'Expandir navegação' : 'Recolher navegação'} onClick={onToggle}>
          <CollapseIcon aria-hidden="true" size={17} />
        </button>
      </div>
      <nav aria-label="Operação da clínica">{menu}</nav>
    </aside>
    <nav className="clinic-bottom" aria-label="Navegação rápida da clínica">
      {quick.map((item) => render(item, true))}
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setOpen(true); sheet.current?.showModal(); }}>
        <Menu aria-hidden="true" size={19} /><span>Mais</span>
      </button>
    </nav>
    <dialog className="clinic-sheet" ref={sheet} aria-labelledby="clinic-sheet-title" onClose={() => setOpen(false)}>
      <header><h2 id="clinic-sheet-title">Módulos da clínica</h2>
        <button type="button" className="icon-button" onClick={() => sheet.current?.close()} aria-label="Fechar menu"><X aria-hidden="true" size={21} /></button>
      </header>
      <nav aria-label="Todos os módulos">{menu}</nav>
    </dialog>
  </>;
}
