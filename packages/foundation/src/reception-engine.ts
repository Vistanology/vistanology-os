import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { DatabaseCommands, DatabaseTransactions, Transaction } from './database.js';
import { publicPayment } from './pay.js';
import {
  bookPublic, cancelPublicReservation, catalogForPublic, movePublicReservation, publicBookingInput, publicToken,
  slotsForManagedReservation, slotsForPublic, viewPublicReservation,
} from './public-booking.js';
import { changeSchedulingHold, createSchedulingHold, holdTokenHash, newSchedulingSession, schedulingHold } from './scheduling.js';

export const receptionState = z.enum(['automated','waiting_customer','waiting_payment','waiting_professional','human','resolved']);
export const receptionAction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: z.string().trim().min(1).max(500) }),
  z.strictObject({ kind: z.enum(['catalog','status','payment','price','address','handoff','reschedule','cancel','confirm_cancel']) }),
  z.strictObject({ kind: z.literal('choice'), number: z.number().int().min(1).max(32) }),
  z.strictObject({ kind: z.literal('date'), date: z.iso.date() }),
  z.strictObject({ kind: z.literal('identity'), name: publicBookingInput.shape.name, phone: publicBookingInput.shape.phone, consent: z.literal(true) }),
]);
export type ReceptionAction = z.infer<typeof receptionAction>;
type Channel = 'web' | 'whatsapp';
type State = z.infer<typeof receptionState>;

const service = z.object({
  serviceId: z.uuid(), professionalId: z.uuid(), service: z.string(), professional: z.string(),
  bookingMode: z.enum(['payment_hold','standard','staff_review']).default('standard'),
});
const catalog = z.object({ name: z.string(), timeZone: z.string(), services: z.array(service) });
const context = z.object({
  session: publicToken, selected: service.optional(), day: z.iso.date().optional(), start: z.iso.datetime().optional(),
  menu: z.enum(['catalog','date','slots','identity','identity_phone','cancel','move_date','move_slots']).optional(),
  requestedDay: z.iso.date().optional(),
  customerName: publicBookingInput.shape.name.optional(),
  options: z.string().array().max(32).optional(),
  reservation: z.object({ kind: z.enum(['hold','standard']), token: publicToken }).optional(),
});
const chatData = z.object({
  id: z.uuid(), channel: z.enum(['web','whatsapp']), state: receptionState, context: z.string(), version: z.number().int(),
});
const replyData = z.object({
  message: z.string(), options: z.array(z.string()).optional(),
  input: z.enum(['date','identity','cancel']).optional(),
});
const reservationData = z.object({ status: z.enum(['pending','confirmed','cancelled','expired']), startsAt: z.coerce.date() });
type Context = z.infer<typeof context>;
type Reply = z.infer<typeof replyData>;
type Chat = z.infer<typeof chatData>;

function digest(token: string) {
  return createHash('sha256').update('vista-reception/capability\0').update(token).digest('hex');
}

function key(secret: string) {
  return createHmac('sha256', secret).update('vista-reception/context/v1').digest();
}

function encrypt(secret: string, capability: string, data: Context) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), nonce);
  cipher.setAAD(Buffer.from(capability));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function decrypt(secret: string, capability: string, value: string) {
  const bytes = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key(secret), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  cipher.setAAD(Buffer.from(capability));
  return context.parse(JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')));
}

const welcome = 'Olá. Sou a recepção virtual da clínica. Você pode consultar procedimentos, marcar um horário ou pedir atendimento da equipe.';
const dateMenus = ['date','slots','move_date','move_slots'];

function normalized(text: string) { return text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase(); }

function understand(action: ReceptionAction, data: Context, channel: Channel): ReceptionAction {
  if (action.kind !== 'text') return action;
  const text = normalized(action.text);
  if (/^\d{1,2}$/.test(text) && Number(text) >= 1 && Number(text) <= 32) return { kind: 'choice', number: Number(text) };
  if (z.iso.date().safeParse(text).success) return { kind: 'date', date: text };
  if (/^(confirmar cancelamento|sim,? cancelar)[.!]?$/.test(text)) return { kind: 'confirm_cancel' };
  if (/\b(dor|sintoma|contraindicacao|gravida|diagnostico|tratamento indicado|posso fazer|recomenda)\b/.test(text)) return { kind: 'handoff' };
  if (/\b(humano|atendente|falar com|profissional)\b/.test(text) || text==='aline') return { kind: 'handoff' };
  if (/\b(reagendar|remarcar|mudar (?:o )?horario)\b/.test(text)) return { kind: 'reschedule' };
  if (/\b(cancelar|desistir)\b/.test(text)) return { kind: 'cancel' };
  if (/\b(pix|paguei|pagamento|pagar|sinal)\b/.test(text)) return { kind: 'payment' };
  if (/\b(consulta[r]? meu|meu agendamento|minha reserva|status|confirmou)\b/.test(text)) return { kind: 'status' };
  if (/\b(preco|valor|quanto custa)\b/.test(text)) return { kind: 'price' };
  if (/\b(onde|endereco|localizacao)\b/.test(text)) return { kind: 'address' };
  if (channel==='whatsapp' && dateMenus.includes(data.menu ?? '')) {
    const date = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[.!]?$/.exec(text);
    if (date) {
      const iso = date[3]+'-'+date[2]?.padStart(2,'0')+'-'+date[1]?.padStart(2,'0');
      if (z.iso.date().safeParse(iso).success) return { kind:'date',date:iso };
    }
  }
  if (/\b(marcar|agendar|horarios?|procedimentos?|catalogo|servicos?)\b/.test(text)) return { kind: 'catalog' };
  if (channel==='whatsapp' && data.menu==='identity_phone' && data.customerName && /^[+\d().\s-]{8,32}$/.test(action.text)) {
    const parsed = receptionAction.safeParse({ kind:'identity',name:data.customerName,phone:action.text,consent:true });
    if (parsed.success) return parsed.data;
  }
  if (data.menu === 'identity') {
    const [name, phone, extra] = action.text.split('|').map(s => s.trim());
    if (!extra && name && phone) {
      const parsed = receptionAction.safeParse({ kind: 'identity', name, phone, consent: true });
      if (parsed.success) return parsed.data;
    }
  }
  return action;
}

function relativeDay(text: string, timeZone: string, now = new Date()) {
  const phrase = normalized(text);
  const offset = /\bdepois de amanha\b/.test(phrase) ? 2 : /\bamanha\b/.test(phrase) ? 1 : /\bhoje\b/.test(phrase) ? 0 : undefined;
  if (offset===undefined) return undefined;
  const clinicDay = new Intl.DateTimeFormat('sv-SE',{ timeZone,year:'numeric',month:'2-digit',day:'2-digit' }).format(now);
  const day = new Date(clinicDay+'T00:00:00Z');
  day.setUTCDate(day.getUTCDate()+offset);
  return day.toISOString().slice(0,10);
}

export async function openReception(db: DatabaseTransactions, slug: string, channel: Channel, secret: string) {
  const token = randomBytes(32).toString('base64url');
  const capability = digest(token);
  return db.transaction(async tx => {
    const session = await newSchedulingSession(tx, channel);
    const { rows: [row] } = await tx.execute(sql`select vista_private.reception_chat_start(
      ${slug},${capability},${channel},${encrypt(secret, capability, { session })}) as id`);
    if (!row?.id) throw new AccessError('unavailable');
    return { id: z.uuid().parse(row.id), token, state: 'automated' as const, message: welcome };
  });
}

async function lockedConversation(tx: Transaction, slug: string, capability: string, channel: Channel) {
  const { rows: [row] } = await tx.execute(sql`select vista_private.reception_chat_context(${slug},${capability}) as chat`);
  if (!row?.chat) throw new AccessError('unavailable');
  const chat = chatData.parse(row.chat);
  if (chat.channel !== channel) throw new AccessError('unavailable');
  return chat;
}

async function currentReservation(db: DatabaseCommands, data: Context, trace: string) {
  if (!data.reservation) return null;
  const { token, kind } = data.reservation;
  if (kind === 'standard') return { reservation: reservationData.parse(await viewPublicReservation(db, token)), payment: null };
  const reservation = await schedulingHold(db, token);
  try {
    return { reservation, payment: await publicPayment(db, token, data.session, false, trace) };
  } catch (error) {
    if (!(error instanceof AccessError)) throw error;
    return { reservation, payment: null };
  }
}

export async function readReception(db: DatabaseTransactions, slug: string, token: string, channel: Channel, secret: string, trace: string) {
  const capability = digest(token);
  return db.transaction(async tx => {
    const chat = await lockedConversation(tx, slug, capability, channel);
    const data = decrypt(secret, capability, chat.context);
    const { rows: [history] } = await tx.execute(sql`select vista_private.reception_chat_public_history(
      ${chat.id},${capability}) as messages`);
    const current = await currentReservation(tx, data, trace);
    const messages = z.array(z.object({ id: z.uuid(), created_at: z.coerce.date(),
      sender: z.enum(['virtual','staff']), message: z.string() })).parse(history?.messages ?? []);
    const procedure = data.selected;
    const publishedPrice = procedure && !current ? (await publicInfo(tx,slug,procedure.serviceId))?.price ?? null : null;
    return { id: chat.id, state: chat.state, step:data.menu ?? null, serverTime: new Date().toISOString(), reservation: current?.reservation ?? null,
      payment: current?.payment ?? null, messages, selection: procedure
        ? { service:procedure.service, professional:procedure.professional, bookingMode:procedure.bookingMode, publishedPrice,
          startsAt:data.menu==='identity' ? data.start : undefined } : null };
  });
}

function statusMessage(result: Awaited<ReturnType<typeof currentReservation>>) {
  if (!result) return 'Ainda não há uma reserva nesta conversa.';
  switch (result.reservation.status) {
    case 'confirmed': return 'Seu horário está confirmado.';
    case 'cancelled': return 'Sua reserva está cancelada.';
    case 'expired': return 'O prazo da reserva terminou. Você pode consultar novos horários.';
  }
  if (!result.payment) return 'Sua solicitação aguarda a clínica.';
  if (result.payment.state === 'review') return 'O financeiro precisa conciliar seu pagamento. Peça atendimento da equipe.';
  if (result.payment.provider === 'manual_pix') return 'O sinal está aguardando conferência da equipe no extrato.';
  if (result.payment.checkout || result.payment.pix) return 'O sinal está disponível. A confirmação aparece aqui após a verificação do pagamento.';
  if (['failed','submission_unknown'].includes(result.payment.state)) return 'A equipe precisa verificar a emissão do sinal.';
  return 'Estamos preparando o sinal para sua pré-reserva.';
}

async function publicInfo(tx: Transaction, slug: string, procedure: string | null) {
  const { rows: [row] } = await tx.execute(sql`select vista_private.reception_public_info(${slug},${procedure}) as info`);
  return z.object({ address: z.string().nullable(), price: z.number().int().nullable() }).nullable().parse(row?.info ?? null);
}

async function act(tx: Transaction, slug: string, chat: Chat, data: Context, action: ReceptionAction,
  request: { key: string; secret: string; network: string; trace: string },
): Promise<{ state: State; reply: Reply }> {
  const say = (message: string, state: State = chat.state, options?: string[], input?: Reply['input']) =>
    ({ state, reply: { message, options, input } });
  if (chat.state === 'resolved') return say('Este atendimento foi encerrado.');
  if (chat.state === 'human') return say('', 'human');
  if (action.kind === 'handoff') return say('Encaminhei o atendimento à equipe da clínica.', 'waiting_professional');
  if (chat.state === 'waiting_professional') return say('A equipe da clínica recebeu a solicitação.');

  if (action.kind === 'status' || action.kind === 'payment') {
    const present = await currentReservation(tx, data, request.trace);
    const state = present?.reservation.status === 'pending' && present.payment ? 'waiting_payment' : 'automated';
    return say(statusMessage(present), state);
  }
  if (action.kind === 'address' || action.kind === 'price') {
    const info = await publicInfo(tx, slug, data.selected?.serviceId ?? null);
    if (action.kind === 'address') return say(info?.address ?? 'Peça o endereço à equipe da clínica.');
    const cost = info?.price;
    return say(typeof cost === 'number' ? new Intl.NumberFormat('pt-BR',{ style:'currency',currency:'BRL' }).format(cost / 100)
      : 'Escolha um procedimento para consultar o preço. A equipe informa os valores indisponíveis aqui.');
  }
  if (action.kind === 'catalog') {
    const present = await currentReservation(tx, data, request.trace);
    if (present && ['confirmed','pending'].includes(present.reservation.status)) return say(statusMessage(present));
    const available = catalog.parse(await catalogForPublic(tx, slug)).services.slice(0,32);
    if (!available.length) return say('A equipe pode verificar os procedimentos oferecidos.');
    delete data.reservation;
    delete data.selected;
    delete data.customerName;
    delete data.start;
    delete data.day;
    delete data.requestedDay;
    data.menu = 'catalog';
    data.options = available.map(s => s.serviceId + ':' + s.professionalId);
    return say('Escolha um procedimento e um profissional.', 'waiting_customer',
      available.map(s => s.service + ' · ' + s.professional));
  }

  if (action.kind === 'cancel' || action.kind === 'reschedule') {
    const current = await currentReservation(tx, data, request.trace);
    if (!current || !['pending','confirmed'].includes(current.reservation.status)) return say(statusMessage(current));
    if (data.reservation?.kind === 'hold' && current.reservation.status === 'confirmed') {
      return say('A equipe pode verificar alterações e a política do sinal desta reserva.', 'waiting_professional');
    }
    data.menu = action.kind === 'cancel' ? 'cancel' : 'move_date';
    return action.kind === 'cancel' ? say('Você confirma o cancelamento?', 'waiting_customer', undefined, 'cancel')
      : say('Informe a nova data.', 'waiting_customer', undefined, 'date');
  }
  if (action.kind === 'confirm_cancel' && data.menu === 'cancel' && data.reservation) {
    if (data.reservation.kind === 'hold') await changeSchedulingHold(tx, data.reservation.token, request.trace);
    else await cancelPublicReservation(tx, data.reservation.token, request.trace);
    delete data.menu;
    return say('Sua reserva foi cancelada.', 'automated');
  }
  if (action.kind === 'choice' && data.menu === 'catalog') {
    const choice = data.options?.[action.number - 1];
    const matches = catalog.parse(await catalogForPublic(tx, slug)).services
      .find(s => s.serviceId + ':' + s.professionalId === choice);
    if (!matches) return say('Escolha um dos procedimentos da lista.');
    data.selected = matches;
    if (matches.bookingMode === 'staff_review') return say('A equipe precisa revisar este procedimento antes de agendar.', 'waiting_professional');
    data.menu = 'date';
    if (data.requestedDay) {
      const date = data.requestedDay;
      delete data.requestedDay;
      return offerSlots(date,matches);
    }
    return say('Informe a data desejada.', 'waiting_customer', undefined, 'date');
  }
  async function offerSlots(date: string, selected: z.infer<typeof service>) {
    const moving = data.menu === 'move_date' || data.menu === 'move_slots';
    const options = moving && data.reservation?.kind === 'standard'
      ? await slotsForManagedReservation(tx, data.reservation.token, date)
      : await slotsForPublic(tx, slug, { day:date, ...selected });
    const { timeZone } = catalog.parse(await catalogForPublic(tx, slug));
    const formatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone });
    data.day = date;
    data.options = options.slice(0,32).map(s => s.startsAt.toISOString());
    data.menu = moving ? 'move_slots' : 'slots';
    return data.options.length
      ? say('Escolha um horário disponível.', 'waiting_customer', options.slice(0,32).map(s => formatter.format(s.startsAt)))
      : say('Sem horários disponíveis nesta data. Informe outra data.', 'waiting_customer', undefined, 'date');
  }
  if (action.kind === 'date' && data.selected && dateMenus.includes(data.menu ?? '')) return offerSlots(action.date,data.selected);
  if (action.kind === 'choice' && (data.menu === 'slots' || data.menu === 'move_slots') && data.day) {
    const choice = data.options?.[action.number - 1];
    if (!choice) return say('Escolha um dos horários da lista.');
    if (data.menu === 'move_slots' && data.reservation) {
      if (data.reservation.kind === 'hold') await changeSchedulingHold(tx, data.reservation.token, request.trace, { day: data.day, startsAt: choice });
      else await movePublicReservation(tx, data.reservation.token, data.day, choice, request.trace);
      delete data.menu;
      return say('O horário foi alterado.', data.reservation.kind === 'hold' ? 'waiting_payment' : 'automated');
    }
    data.start = choice;
    data.menu = 'identity';
    return chat.channel==='whatsapp' ? say('Qual é o seu nome para a reserva?', 'waiting_customer')
      : say('Preencha seus dados para reservar o horário.', 'waiting_customer', undefined, 'identity');
  }
  if (action.kind==='text' && chat.channel==='whatsapp' && data.menu==='identity') {
    const name = publicBookingInput.shape.name.safeParse(action.text);
    if (!name.success || !/^[\p{L}\p{M}][\p{L}\p{M}\s'.’-]+$/u.test(name.data)) return say('Informe seu nome para a reserva.');
    data.customerName = name.data;
    data.menu = 'identity_phone';
    return say('Agora, qual é seu telefone com DDD para contato sobre o agendamento?', 'waiting_customer');
  }
  if (action.kind==='text' && chat.channel==='whatsapp' && data.menu==='identity_phone') {
    return say('Envie seu telefone com DDD para contato sobre o agendamento.');
  }
  if (action.kind === 'identity' && (data.menu==='identity' || data.menu==='identity_phone') && data.start && data.day && data.selected && !data.reservation) {
    const input = { name: action.name, phone: action.phone, email: null, day: data.day, startsAt: data.start,
      serviceId: data.selected.serviceId, professionalId: data.selected.professionalId };
    delete data.customerName;
    if (data.selected.bookingMode === 'payment_hold') {
      const result = await createSchedulingHold(tx, slug, input, request.key, {
        channel: chat.channel, session: data.session, network: request.network,
      }, request.secret, request.trace);
      data.reservation = { kind: 'hold', token: result.reservation.manageToken };
      const payment = await publicPayment(tx, data.reservation.token, data.session, true, request.trace);
      delete data.menu;
      const amount = new Intl.NumberFormat('pt-BR',{ style:'currency',currency:'BRL' }).format(payment.amountCents / 100);
      return say('Pré-reserva criada. O sinal é de ' + amount + '. Confira o prazo e acompanhe o pagamento aqui.', 'waiting_payment');
    }
    const result = await bookPublic(tx, slug, { ...input, creationKey: request.key }, request.secret, request.trace);
    data.reservation = { kind: 'standard', token: result.manageToken };
    delete data.menu;
    return say(result.status === 'confirmed' ? 'Seu horário está confirmado.' : 'Sua solicitação aguarda a clínica.', 'automated');
  }
  if (action.kind==='text' && chat.channel==='whatsapp' && /^(oi|ola|bom dia|boa tarde|boa noite)\b/.test(normalized(action.text))) return say(welcome);
  if (chat.channel==='whatsapp' && dateMenus.includes(data.menu ?? '')) {
    return say('Qual dia funciona para você? Posso buscar horários para amanhã ou para uma data que você indicar.',
      'waiting_customer',undefined,'date');
  }
  return say('Posso consultar procedimentos, verificar sua reserva ou chamar a equipe. Use as opções da conversa.');
}

export async function receptionTurn(db: DatabaseTransactions, slug: string, token: string, channel: Channel, action: ReceptionAction,
  request: { key: string; secret: string; network: string; trace: string },
) {
  const capability = digest(token);
  const inputDigest = createHmac('sha256', request.secret).update(JSON.stringify(action)).digest('hex');
  return db.transaction(async tx => {
    const chat = await lockedConversation(tx, slug, capability, channel);
    const data = decrypt(request.secret, capability, chat.context);
    const { rows: [previous] } = await tx.execute(sql`select vista_private.reception_chat_replay(
      ${chat.id},${capability},${request.key}) as prior`);
    if (previous?.prior) {
      const prior = z.object({ inputDigest: z.string(), response: replyData }).parse(previous.prior);
      if (prior.inputDigest !== inputDigest) throw new ClinicConflict('Esta mensagem já foi identificada com outro conteúdo.', 'message_idempotency_conflict');
      return { state: chat.state, ...(chat.state === 'human' ? { message: '' } : prior.response), step:data.menu ?? null, replayed: true };
    }
    const instruction = understand(action, data, channel);
    let result: Awaited<ReturnType<typeof act>>;
    let savedData = structuredClone(data);
    try {
      result = await tx.transaction(async inner => {
        let next = instruction;
        let requestedDay: string|undefined;
        if (channel==='whatsapp' && action.kind==='text' && (instruction.kind==='text' || instruction.kind==='catalog') &&
          (instruction.kind==='catalog' || dateMenus.includes(data.menu ?? '')) &&
          /\b(hoje|amanha)\b/.test(normalized(action.text))) {
          const available = catalog.parse(await catalogForPublic(inner,slug));
          requestedDay = relativeDay(action.text,available.timeZone);
          if (requestedDay && data.selected && dateMenus.includes(data.menu ?? '')) next = { kind:'date',date:requestedDay };
        }
        const outcome = await act(inner, slug, chat, savedData, next, request);
        if (requestedDay && next.kind==='catalog' && savedData.menu==='catalog') savedData.requestedDay = requestedDay;
        if (savedData.reservation && savedData.reservation.token!==data.reservation?.token) {
          const booking = savedData.reservation.kind==='hold' ? holdTokenHash(savedData.reservation.token)
            : createHash('sha256').update(savedData.reservation.token).digest('hex');
          const { rows:[row] } = await inner.execute(sql`select vista_private.reception_link_booking(
            ${chat.id},${capability},${booking}) as linked`);
          if (row?.linked!==true) throw new Error('A associação da reserva à conversa falhou.');
        }
        return outcome;
      });
    } catch (error) {
      savedData = data;
      if (!(error instanceof AccessError || error instanceof ClinicConflict)) throw error;
      result = { state: chat.state, reply: { message: 'A ação ficou indisponível. Verifique os horários ou fale com a equipe.' } };
    }
    const identifying = instruction.kind==='identity' || (action.kind==='text' && ['identity','identity_phone'].includes(data.menu ?? ''));
    const label = identifying ? 'Identificação fornecida' : action.kind==='text' ? action.text : action.kind;
    const { rows: [row] } = await tx.execute(sql`select vista_private.reception_chat_turn(
      ${chat.id},${capability},${chat.version},${result.state},${encrypt(request.secret,capability,savedData)},${request.key},
      ${inputDigest},${label},${JSON.stringify(result.reply)}::jsonb,${request.trace}) as saved`);
    if (row?.saved !== true) throw new AccessError('unavailable');
    return { state: result.state, ...result.reply, step:savedData.menu ?? null, replayed: false };
  });
}
