import { useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Organization } from './api.js';

export function ClinicSwitcher({ organizations, activeId, busy, onSelect, onClose }: {
  organizations: Organization[]; activeId: string; busy: boolean;
  onSelect: (organization: Organization) => void; onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  const entries = organizations.filter(entry => entry.products.includes('vista-saude') && normalize(entry.name).includes(normalize(search)));
  return <dialog className="clinic-picker" aria-label="Trocar estabelecimento" ref={node => { if (node && !node.open) node.showModal(); }}
    onClose={onClose} onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.currentTarget.close();
      }
    }}>
    <header><h2>Seus estabelecimentos</h2><button type="button" className="icon-button" aria-label="Fechar seletor" onClick={event => event.currentTarget.closest('dialog')?.close()}><X size={20} /></button></header>
    <label className="picker-search"><Search size={18} aria-hidden="true" /><span>Buscar estabelecimento</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
    <ul>{entries.map(entry => <li key={entry.id}><button type="button" disabled={busy} aria-current={activeId === entry.id ? 'true' : undefined}
      aria-label={'Abrir ' + entry.name + ' · ' + (entry.roles.join(' · ') || 'Vínculo ativo') + (activeId === entry.id ? ' · Em uso' : '')} onClick={() => onSelect(entry)}>
      <img src={entry.logoImage ?? '/vista-saude-mark.svg'} alt="" /><span><strong>{entry.name}</strong><small>{entry.roles.join(' · ') || 'Vínculo ativo'}</small></span>
      {activeId === entry.id && <small>Em uso</small>}
    </button></li>)}</ul>
    {!entries.length && <p role="status">Nenhum estabelecimento encontrado.</p>}
  </dialog>;
}
