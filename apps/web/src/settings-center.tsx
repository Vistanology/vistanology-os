import type { ReactNode } from 'react';
export type SettingsDestination = { id: string; label: string; description: string; open: () => void };

export function SettingsCenter({ canManageProfile, destinations, children }: {
  canManageProfile: boolean; destinations: SettingsDestination[]; children: ReactNode;
}) {
  return <div className="settings-center">
    {canManageProfile ? children : <section className="clinic-section"><h3>Configurações do estabelecimento</h3><p>As opções abaixo correspondem às suas permissões neste estabelecimento.</p></section>}
    <section className="clinic-section" aria-label="Central de configurações especializadas"><h3>Mais configurações</h3>
      <p>Acesse cada configuração no módulo responsável.</p>
      <ul className="settings-destinations">{destinations.map(entry => <li key={entry.id}><button type="button" className="secondary" onClick={entry.open}><strong>{entry.label}</strong><span>{entry.description}</span></button></li>)}</ul>
    </section>
  </div>;
}
