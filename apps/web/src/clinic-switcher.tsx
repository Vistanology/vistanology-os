import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, Mail, Search, X } from 'lucide-react';
import type { Organization } from './api.js';
import { EstablishmentOrb, Gel, Orb } from './optical/material.js';

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

export function ClinicSwitcher({ organizations, activeId, busy, onSelect, onClose, onDirectory, onInvitations }: {
  organizations: Organization[]; activeId: string; busy: boolean;
  onSelect: (organization: Organization) => void; onClose: () => void; onDirectory: () => void; onInvitations: () => void;
}) {
  const [search, setSearch] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const entries = organizations.filter(entry => entry.status === 'active' && entry.products.includes('vista-saude') && normalize(entry.name).includes(normalize(search)));
  useLayoutEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return <dialog className="glass drawer optical-picker" aria-label="Trocar estabelecimento" ref={dialog}
    onClose={onClose} onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.currentTarget.close();
    }}>
    <header className="row optical-dialog-heading"><Orb size={44}><Building2 size={21} /></Orb>
      <div className="grow"><h2>Seus estabelecimentos</h2><p className="dim">Seu cargo muda em cada um</p></div>
      <button type="button" className="icon-btn" aria-label="Fechar seletor" onClick={() => dialog.current?.close()}><X size={20} /></button></header>
    <div className="optical-picker-body">
      <label className="optical-picker-search"><Search size={18} aria-hidden="true" /><span>Buscar estabelecimento</span>
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <ul className="list">{entries.map(entry => <li key={entry.id} className="lrow">
        <EstablishmentOrb organization={entry} size={44} />
        <div className="grow"><strong>{entry.name}</strong><p className="xs dim">{entry.roles.join(' · ') || 'Vínculo ativo'}</p></div>
        <Gel icon={ArrowRight} className="sm" disabled={busy} aria-label={'Abrir ' + entry.name}
          aria-current={activeId === entry.id ? 'true' : undefined} onClick={() => onSelect(entry)}>{activeId === entry.id ? 'Em uso' : 'Entrar'}</Gel>
      </li>)}</ul>
      {!entries.length && <p role="status">Nenhum estabelecimento encontrado.</p>}
    </div>
    <footer className="row optical-dialog-footer"><Gel icon={Mail} className="ghost sm" onClick={onInvitations}>Ver convites</Gel>
      <Gel icon={Building2} className="ghost sm" onClick={onDirectory}>Gerenciar vínculos</Gel></footer>
  </dialog>;
}
