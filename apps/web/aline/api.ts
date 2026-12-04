import type { ReceptionAction } from '../../../packages/foundation/src/reception-engine.js';

export const demoSlug = 'vista-aline-demo';
export const frontDesk = '/api/public/v1/clinics/' + demoSlug + '/reception';
export const organizationApi = (organization: string) => '/api/organizations/' + organization;

export type Action = ReceptionAction;
export type Message = { id: string; sender: 'staff' | 'virtual'; message: string; created_at: string };
type Step = 'catalog' | 'date' | 'slots' | 'identity' | 'identity_phone' | 'cancel' | 'move_date' | 'move_slots';
export type Reply = { state: string; step: Step|null; message: string; options?: string[]; input?: 'date' | 'identity' | 'cancel' };
export type Conversation = { id: string; token: string; state: string; message: string };
export type BookingView = { status: string; startsAt: string; timeZone?: string; priceCents?: number|null };
export type Payment = {
  id: string; provider: string; environment: string; state: string; amountCents: number; holdDeadline: string;
  manualPix: string | null; checkout: { url: string; expiresAt: string } | null; pix: { copyPaste: string; imageBase64: string; expiresAt: string } | null;
};
export type ConversationView = {
  id: string; state: string; step: Step|null; reservation: BookingView | null; payment: Payment | null; messages: Message[]; serverTime: string;
  selection: { service:string;professional:string;bookingMode:'payment_hold'|'standard'|'staff_review';publishedPrice:number|null;startsAt?:string }|null;
};

export const viewLabels: Record<string,string> = {
  automated:'Recepção virtual',waiting_customer:'Aguardando sua resposta',waiting_payment:'Aguardando sinal',
  waiting_professional:'Aguardando equipe',human:'Atendimento humano',resolved:'Encerrado',
  pending:'Pré-reserva',confirmed:'Confirmado',cancelled:'Cancelado',expired:'Expirado',received:'Recebido',
  review:'Em conciliação',requested:'Solicitado',payable:'Disponível',issuing:'Em emissão',failed:'Indisponível',
  submission_unknown:'Em análise',refunded:'Devolvido',refund_pending:'Devolução pendente',
};
export const brl = (cents: number) => new Intl.NumberFormat('pt-BR',{ style:'currency',currency:'BRL' }).format(cents/100);
export const zone = 'America/Sao_Paulo';
export function localDay(offset = 0) {
  let date = new Date(Date.now()+offset*86_400_000);
  if (offset) while ([0,6].includes(date.getUTCDay())) date = new Date(date.valueOf()+86_400_000);
  return new Intl.DateTimeFormat('sv-SE',{ timeZone:zone,dateStyle:'short' }).format(date);
}
export function appointmentTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR',{timeZone:zone,dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
}
export async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const result = await fetch(path,{ method,credentials:'same-origin',cache:'no-store',
    headers:body ? { 'Content-Type':'application/json' } : undefined,body:body ? JSON.stringify(body) : undefined });
  if (!result.ok) {
    const detail = await result.json().catch(() => ({})) as { message?:string };
    throw new Error(detail.message ?? (result.status===401 ? 'Entre na conta da equipe.' :
      result.status===429 ? 'Aguarde um minuto antes de tentar novamente.' : 'Esta ação está indisponível. Confira e tente novamente.'));
  }
  return (await result.json()) as T;
}
