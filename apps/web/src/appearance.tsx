import { useSyncExternalStore } from 'react';
type Appearance = 'light' | 'night' | 'system';
const read = () => document.documentElement.dataset.appearancePreference ?? 'system';
const subscribe = (listener: () => void) => {
  document.addEventListener('vista:appearance-applied', listener);
  return () => document.removeEventListener('vista:appearance-applied', listener);
};
export function applyAppearance(value: Appearance) {
  try { localStorage.setItem('vistanology:appearance', value); } catch { /* Applies for this page when storage is unavailable. */ }
  document.documentElement.dataset.appearancePreference = value;
  document.dispatchEvent(new Event('vista:appearance'));
}
const effective = () => document.documentElement.dataset.appearance === 'night' ? 'night' : 'light';
export const useEffectiveAppearance = () => useSyncExternalStore(subscribe, effective);
export const useAppearance = () => useSyncExternalStore(subscribe, read);
export function AppearancePreference() {
  const preference = useAppearance();
  return <label className="appearance-preference">Aparência<select value={preference} onChange={event => {
    applyAppearance(event.target.value as Appearance);
  }}><option value="light">Aurora Light</option><option value="night">Aurora Night</option><option value="system">Automática · sistema</option></select></label>;
}
