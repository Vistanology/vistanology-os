import { useEffect, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Building2, Leaf, Sparkles, Stethoscope } from 'lucide-react';
import type { Organization } from '../api.js';
import type { ClinicMode } from '../clinic.js';

export const tones: Partial<Record<ClinicMode, string>> = {
  agenda: 'blue', reception: 'cyan', patients: 'green', doctor: 'violet', finance: 'amber',
  chat: 'rose', returns: 'teal', notices: 'amber', team: 'violet', reports: 'blue',
};

export function Orb({ children, tone = 'aqua', size = 40 }: { children: ReactNode; tone?: string; size?: number }) {
  return <span className={'orb h-' + tone} style={{ '--os': size + 'px' } as CSSProperties} aria-hidden="true">{children}</span>;
}

export function Gel({ icon: Icon, className = '', children, ...button }: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon }) {
  return <button type="button" className={'gel ' + className} {...button}>{Icon && <Icon size={16} aria-hidden="true" />}<span>{children}</span></button>;
}

export function EstablishmentOrb({ organization, size, tone }: { organization: Pick<Organization, 'logoImage' | 'category'>; size: number; tone?: string }) {
  const PracticeIcon = tone === 'green' ? Leaf : tone === 'violet' ? Sparkles : organization.category === 'autonomo' ? Stethoscope : Building2;
  return <Orb tone={tone ?? (organization.category === 'autonomo' ? 'violet' : 'aqua')} size={size}>
    {organization.logoImage ? <img src={organization.logoImage} alt="" /> : <PracticeIcon size={Math.round(size * .47)} />}
  </Orb>;
}

export function useOpticalClock(timeZone?: string) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const date = now.toLocaleDateString('pt-BR', { dateStyle: 'full', timeZone });
  return {
    date: date.charAt(0).toUpperCase() + date.slice(1),
    time: now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone }),
  };
}

export function HeartTrace() {
  const path = 'M0,60' + Array.from({ length: 4 }, (_, index) => {
    const x = index * 300;
    return ` L${x + 126},60 L${x + 136},42 L${x + 148},80 L${x + 160},16 L${x + 174},98 L${x + 186},60 L${x + 300},60`;
  }).join('');
  return <svg className="ecg" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
    <path d={path} fill="none" stroke="var(--aqua)" strokeWidth="1.5" strokeOpacity=".45" />
  </svg>;
}
