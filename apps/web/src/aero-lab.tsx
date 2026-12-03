import { useEffect, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { Download, Moon, RotateCcw, SlidersHorizontal, Sun, X } from 'lucide-react';
import { applyAppearance, useAppearance } from './appearance.js';
import { Gel, Orb } from './optical/material.js';

type Aero = { blur: number; glow: number; bubbles: number; motion: boolean; sound: boolean; solid: boolean; compact: boolean };
const fallback = '{"blur":9,"glow":25,"bubbles":1,"motion":true,"sound":false,"solid":false,"compact":false}';
const snapshot = () => document.documentElement.dataset.aero ?? fallback;
function subscribe(listener: () => void) {
  document.addEventListener('vista:aero-applied', listener);
  return () => document.removeEventListener('vista:aero-applied', listener);
}
export const useAero = () => JSON.parse(useSyncExternalStore(subscribe, snapshot)) as Aero;
export const applyAero = (value: Partial<Aero>) => document.dispatchEvent(new CustomEvent('vista:aero', { detail: value }));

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
  return <dialog className="aero-lab glass" aria-labelledby="aero-title" ref={node => { if (node && !node.open) node.showModal(); }} onClose={onClose}>
    <header className="aero-lab-heading">
      <div><img className="aero-brand" src="/aurora-optical-mark.svg" alt="Vistanology OS" width="32" height="32" /><h2 id="aero-title">Laboratório Aero</h2><p>Ajuste o ambiente ao vivo. Suas preferências ficam neste navegador.</p></div>
      <button type="button" className="icon-btn aero-close" aria-label="Fechar Laboratório Aero" onClick={event => event.currentTarget.closest('dialog')?.close()}><X size={20} aria-hidden="true" /></button>
    </header>
    <section className="glass card aero-lab-card" aria-labelledby="aero-theme-heading">
      <h3 id="aero-theme-heading" className="row"><Orb size={34}><SlidersHorizontal size={17} /></Orb>Aparência</h3>
      <fieldset className="aero-themes seg"><legend>Tema</legend>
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
      {switches.map(([key, name, description]) => <div className="aero-row" key={key}>
        <label htmlFor={'aero-' + key}><strong>{name}</strong><small id={'aero-description-' + key}>{description}</small></label>
        <input id={'aero-' + key} type="checkbox" role="switch" checked={aero[key]} aria-describedby={'aero-description-' + key}
          disabled={key === 'sound' && typeof AudioContext === 'undefined'} onChange={event => applyAero({ ...aero, [key]: event.target.checked })} />
      </div>)}
    </section>
    <section className="glass card aero-lab-card" aria-labelledby="aero-local-heading">
      <h3 id="aero-local-heading">Preferências locais</h3><p>O JSON contém somente os ajustes de aparência.</p>
      <div className="aero-actions">
        <Gel className="ghost" icon={RotateCcw} onClick={() => { applyAero({}); applyAppearance('system'); }}>Restaurar aparência</Gel>
        <Gel icon={Download} onClick={download}>Exportar preferências JSON</Gel>
      </div>
      <footer className="aero-about"><strong>Sobre o Aurora</strong><span>Vistanology OS · V1.2 Aurora</span></footer>
    </section>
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
  return <div id="optical-scene" aria-hidden="true">
    <div className="sky day" /><div className="sky night" />
    <div className="aurora a1" /><div className="aurora a2" /><div className="aurora a3" />
    <div className="cloud c1" /><div className="cloud c2" /><div className="cloud c3" />
    <div className="flare" /><div className="horizon" /><div className="horizon hzn2" />
    <div id="optical-bubbles" className="aero-atmosphere">
      {Array.from({ length: bubbles }, (_, index) => <i className="bubble" key={index}
        style={{ '--bubble-index': index, '--t': (19 + index * 2) + 's', '--dl': (-7 - index * 3) + 's' } as CSSProperties} />)}
    </div>
  </div>;
}
