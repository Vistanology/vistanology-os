import { useEffect, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { Download, Moon, RotateCcw, Sun, X } from 'lucide-react';
import { applyAppearance, useAppearance } from './appearance.js';

type Aero = { blur: number; glow: number; bubbles: number; motion: boolean; sound: boolean; solid: boolean; compact: boolean };
const fallback = '{"blur":9,"glow":25,"bubbles":1,"motion":true,"sound":false,"solid":false,"compact":false}';
const snapshot = () => document.documentElement.dataset.aero ?? fallback;
function subscribe(listener: () => void) {
  document.addEventListener('vista:aero-applied', listener);
  return () => document.removeEventListener('vista:aero-applied', listener);
}
const useAero = () => JSON.parse(useSyncExternalStore(subscribe, snapshot)) as Aero;
const applyAero = (value: Partial<Aero>) => document.dispatchEvent(new CustomEvent('vista:aero', { detail: value }));

const sliders = [
  ['blur', 'Intensidade do vidro', 'Desfoque das superfícies de vidro', 24, ' px'],
  ['glow', 'Brilho da aurora', 'Intensidade da luz no fundo', 100, '%'],
  ['bubbles', 'Bolhas ambiente', 'Quantidade de bolhas em suspensão', 8, ''],
] as const;
const switches = [
  ['motion', 'Animações', 'Movimento ambiente e transições'],
  ['sound', 'Sons da interface', 'Sinal suave ao acionar botões'],
  ['solid', 'Transparência reduzida', 'Superfícies sólidas para facilitar a leitura'],
  ['compact', 'Densidade compacta', 'Mais informação nas listas e tabelas'],
] as const;

export function AeroLab({ onClose }: { onClose: () => void }) {
  const aero = useAero();
  const theme = useAppearance();
  function download() {
    const file = new Blob([JSON.stringify({ theme, ...aero }, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vistanology-aparencia.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <dialog className="aero-lab" aria-labelledby="aero-title" ref={node => { if (node && !node.open) node.showModal(); }} onClose={onClose}>
    <header className="aero-lab-heading">
      <div><img className="aero-brand" src="/vistanology-mark.svg" alt="Vistanology OS" width="32" height="32" /><h2 id="aero-title">Laboratório Aero</h2><p>Ajuste o ambiente ao vivo. Suas preferências ficam neste navegador.</p></div>
      <button type="button" className="secondary aero-close" aria-label="Fechar Laboratório Aero" onClick={event => event.currentTarget.closest('dialog')?.close()}><X size={20} aria-hidden="true" /></button>
    </header>
    <section className="aero-lab-card" aria-labelledby="aero-theme-heading">
      <h3 id="aero-theme-heading">Aparência</h3>
      <fieldset className="aero-themes"><legend>Tema</legend>
        {([['light', 'Aero Dia', Sun], ['night', 'Aurora Noite', Moon], ['system', 'Automático']] as const).map(([value, label, Icon]) =>
          <label key={value}><input type="radio" name="aero-theme" checked={theme === value} onChange={() => applyAppearance(value)} />
            {Icon && <Icon size={18} aria-hidden="true" />}{label}</label>)}
      </fieldset>
      {sliders.map(([key, name, description, max, suffix]) => <div className="aero-row aero-range" key={key}>
        <label htmlFor={'aero-' + key}><strong>{name}</strong><small id={'aero-description-' + key}>{description}</small></label>
        <span aria-hidden="true" className="aero-value">{aero[key]}{suffix}</span>
        <input id={'aero-' + key} type="range" min="0" max={max} value={aero[key]} aria-describedby={'aero-description-' + key}
          aria-valuetext={aero[key] + suffix} onChange={event => applyAero({ ...aero, [key]: event.target.valueAsNumber })} />
      </div>)}
    </section>
    <section className="aero-lab-card" aria-labelledby="aero-comfort-heading">
      <h3 id="aero-comfort-heading">Conforto e leitura</h3>
      {switches.map(([key, name, description]) => <div className="aero-row" key={key}>
        <label htmlFor={'aero-' + key}><strong>{name}</strong><small id={'aero-description-' + key}>{description}</small></label>
        <input id={'aero-' + key} type="checkbox" role="switch" checked={aero[key]} aria-describedby={'aero-description-' + key}
          disabled={key === 'sound' && typeof AudioContext === 'undefined'} onChange={event => applyAero({ ...aero, [key]: event.target.checked })} />
      </div>)}
    </section>
    <section className="aero-lab-card" aria-labelledby="aero-local-heading">
      <h3 id="aero-local-heading">Preferências locais</h3><p>O JSON contém somente os ajustes de aparência.</p>
      <div className="aero-actions">
        <button type="button" className="secondary" onClick={() => { applyAero({}); applyAppearance('system'); }}><RotateCcw size={16} aria-hidden="true" /> Restaurar aparência</button>
        <button type="button" className="secondary" onClick={download}><Download size={16} aria-hidden="true" /> Exportar preferências JSON</button>
      </div>
    </section>
    <footer className="aero-about"><strong>Sobre o Aurora</strong><span>Vistanology OS · V1.2 Aurora</span></footer>
  </dialog>;
}

export function AeroAtmosphere() {
  const { bubbles, sound } = useAero();
  useEffect(() => {
    if (!sound || typeof AudioContext === 'undefined') return;
    let audio: AudioContext | undefined;
    function click(event: MouseEvent) {
      if (!event.isTrusted || !(event.target instanceof Element) || !event.target.closest('button:not([disabled]), summary')) return;
      audio ??= new AudioContext();
      const context = audio;
      void context.resume().then(() => {
        if (context.state !== 'running') return;
        const tone = context.createOscillator();
        const volume = context.createGain();
        const now = context.currentTime;
        tone.frequency.setValueAtTime(620, now);
        tone.frequency.exponentialRampToValueAtTime(430, now + 0.1);
        volume.gain.setValueAtTime(0.035, now);
        volume.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        tone.connect(volume).connect(context.destination);
        tone.start(now);
        tone.stop(now + 0.11);
      }).catch(() => {});
    }
    document.addEventListener('click', click);
    return () => { document.removeEventListener('click', click); void audio?.close().catch(() => {}); };
  }, [sound]);
  return <div className="aero-atmosphere" aria-hidden="true">
    {Array.from({ length: bubbles }, (_, index) => <i key={index} style={{ '--bubble-index': index } as CSSProperties} />)}
  </div>;
}
