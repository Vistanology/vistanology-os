import type { CSSProperties, ReactNode } from 'react';
import { AppearancePreference } from './appearance.js';
import { ApiError } from './api.js';

export type Branding = { accentColor: string | null; logoImage: string | null };
export const reservationStatus = { pending:'Aguardando aprovação',confirmed:'Confirmado',cancelled:'Cancelado',expired:'Expirado' };
export type BookingResult = { status:keyof typeof reservationStatus;startsAt:string;approvalDeadline:string|null;manageToken:string };
export function readable(instant:string,timeZone:string,date=true){
  return new Intl.DateTimeFormat('pt-BR',{timeZone,dateStyle:date?'medium':undefined,timeStyle:'short'}).format(new Date(instant));
}
export function publicError(error:unknown,fallback:string){
  return error instanceof ApiError&&error.status===429?'Aguarde um minuto e tente novamente.':fallback;
}
export function PublicShell({children,branding,compact=false}:{children:ReactNode;branding?:Branding|null;compact?:boolean}){
  return <main className={'public-shell public-experience'+(compact?' patient-compact':'')} style={{'--clinic-accent':branding?.accentColor??'#177988'} as CSSProperties}>
    <a className="public-skip" href="#public-content">Ir para o agendamento</a>
    <section className="public-card">
      <header className="patient-header"><div className="patient-brand">
        <img src={branding?.logoImage??'/vista-saude-mark.svg'} alt={branding?.logoImage?'Logotipo da clínica':''}/>
        <span>Vista <strong>Saúde</strong><small>Agendamento online</small></span></div>
        <details className="patient-appearance"><summary>Aparência</summary><AppearancePreference/></details>
      </header>
      <div id="public-content">{children}</div>
      <footer className="public-footer">Tecnologia Vistanology · Vista Saúde</footer>
    </section>
  </main>;
}
