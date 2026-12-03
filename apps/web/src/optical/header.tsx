import type { ReactNode, RefObject } from 'react';
import { Bell, Building2, ChevronDown, House, List, Moon, Search, Sun, Volume2, VolumeX } from 'lucide-react';
import { Orb, useOpticalClock } from './material.js';

export function OpticalHeader({ user, clinicName, inClinic, night, sound, unread, accountTrigger, account, onCentral, onClinic, onSearch, onNotices, onNavigation, onTheme, onSound }: {
  user: string; clinicName?: string; inClinic: boolean; night: boolean; sound: boolean; unread?: number;
  accountTrigger: RefObject<HTMLElement | null>; account: ReactNode;
  onCentral: () => void; onClinic: () => void; onSearch: () => void; onNotices: () => void;
  onNavigation: () => void; onTheme: () => void; onSound: () => void;
}) {
  const { date, time } = useOpticalClock();
  const initials = user.trim().split(/\s+/).filter(Boolean).map(part => part[0]).filter((_, i, parts) => i === 0 || i === parts.length - 1).join('').toUpperCase();
  return <header id="optical-topbar">
    <button type="button" className="icon-btn burger" onClick={onNavigation} aria-label="Abrir menu"><List size={19} /></button>
    <button type="button" className="tb-logo" onClick={onCentral} aria-label="Voltar à central Vistanology OS">
      <span className="logo-orb"><img src="/aurora-optical-mark.svg" alt="" /></span><span className="logo-word">Vistanology</span><span className="os-chip">OS</span>
    </button>
    <nav className="tb-seg" aria-label="Ambientes"><div className="seg">
      <button type="button" className={'seg-btn' + (!inClinic ? ' on' : '')} aria-current={!inClinic ? 'page' : undefined} onClick={onCentral}><House size={15} />Central</button>
      <button type="button" className={'seg-btn' + (inClinic ? ' on' : '')} aria-current={inClinic ? 'page' : undefined} onClick={onClinic}><Building2 size={15} />Clínica</button>
    </div></nav>
    <div className="tb-right">
      <time className="tb-clock mono" title={date}>{time}</time>
      <button type="button" className="tb-search" onClick={onSearch} aria-label={clinicName ? 'Trocar estabelecimento · ' + clinicName : 'Abrir busca de estabelecimentos'} aria-keyshortcuts="Control+k Meta+k"><Search size={16} /><span>Buscar…</span><kbd>Ctrl K</kbd></button>
      <button type="button" className="icon-btn" data-action="toggle-sound" onClick={onSound} aria-label="Sons da interface" aria-pressed={sound}>
        {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </button>
      <button type="button" className="icon-btn" onClick={onTheme} aria-label={night ? 'Mudar para tema claro' : 'Mudar para tema escuro'}>{night ? <Sun size={17} /> : <Moon size={17} />}</button>
      <button type="button" className="icon-btn" onClick={onNotices} aria-label="Notificações"><Bell size={17} />
        {!!unread && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      <details className="account-menu optical-account" onClick={event => {
        if (event.target instanceof Element && event.target.closest('button')) event.currentTarget.open = false;
      }}>
        <summary ref={accountTrigger} className="avatar-chip"><span className="sr-only">Menu da conta </span>
          <Orb size={32}>{initials}</Orb><span className="av-name">{user}</span><ChevronDown className="chev dim" size={14} />
        </summary>
        <div className="account-menu-items">{account}</div>
      </details>
    </div>
  </header>;
}
