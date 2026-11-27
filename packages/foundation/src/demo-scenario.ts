import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Auth } from './auth.js';
import type { Database } from './database.js';
import { demo, fixtureIdentity, seedDemo } from './seed.js';
import * as schema from './schema.js';

const people = [
  { name: 'Médica Sintética Nina', email: 'nina@vista-demo.test', role: 'professional', specialty: 'Medicina', key: 'medicina', service: 'Consulta médica', price: 15500 },
  { name: 'Dentista Sintético Davi', email: 'davi@vista-demo.test', role: 'professional', specialty: 'Odontologia', key: 'odontologia', service: 'Avaliação odontológica', price: 12500 },
  { name: 'Fisioterapeuta Sintética Bia', email: 'bia@vista-demo.test', role: 'professional', specialty: 'Fisioterapia', key: 'fisioterapia', service: 'Sessão de fisioterapia', price: 10000 },
  { name: 'Gerente Sintético Leo', email: 'leo@vista-demo.test', role: 'manager' },
  { name: 'Recepcionista Sintética Sol', email: 'sol@vista-demo.test', role: 'reception' },
] as const;

function key(value: string) {
  const h = createHash('sha256').update('vista-demo:' + value).digest('hex');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
}
function required<T>(value: T | undefined, subject: string): T {
  if (value === undefined) throw new Error('O cenário não encontrou ' + subject + '.');
  return value;
}

export async function seedFullDemo(db: Database, auth: Auth, password: string) {
  const baseline = await seedDemo(db, auth, password);
  const cali = required(baseline.ids[demo.cali.slug], 'Cali Saúde');
  const miss = required(baseline.ids[demo.missFortune.slug], 'Miss Fortune Saúde');
  const identities: ((typeof people)[number] & { id: string })[] = [];
  for (const person of people) identities.push({ ...person, id: await fixtureIdentity(db, auth, person, password) });

  await db.transaction(async (tx) => {
    const { rows: [clock] } = await tx.execute<{ today: string; previous: string; upcoming: string }>(sql`
      select (statement_timestamp() at time zone 'America/Sao_Paulo')::date::text as today,
        (date_trunc('month',statement_timestamp() at time zone 'America/Sao_Paulo') - interval '1 month')::date::text as previous,
        (date_trunc('week',statement_timestamp() at time zone 'America/Sao_Paulo') + interval '7 days')::date::text as upcoming`);
    if (!clock) throw new Error('O relógio da demonstração não está disponível.');
    const timestamp = (day: string, local: string) => new Date(day + 'T' + local + ':00-03:00');
    const nextDays = (day: string, days: number) => new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);
    const historicalDay = nextDays(clock.previous, 6);
    const pastStart = timestamp(historicalDay, '09:00');

    for (const org of [cali, miss]) {
      await tx.update(schema.organizations).set({ createdAt: timestamp(clock.previous, '00:00') })
        .where(and(eq(schema.organizations.id, org), sql`${schema.organizations.createdAt} > ${timestamp(clock.previous, '00:00').toISOString()}`));
      await tx.insert(schema.clinicSettings).values({ organizationId: org, step: 7, completedAt: new Date(),
        ownerPractices: org === cali, careMode: org === cali ? 'both' : 'particular', approval: org === cali ? 'manual' : 'automatic',
        opensAt: '08:00', closesAt: '17:00', address: 'Endereço sintético para demonstração', accentColor: org === cali ? '#087d84' : '#355b7e',
      }).onConflictDoNothing();
      await tx.insert(schema.publicBookingSettings).values({ organizationId: org, active: org === cali, minimumNoticeMinutes: 60 })
        .onConflictDoNothing();
    }

    const staff = async (organizationId: string, userId: string, roleCode?: string) => {
      await tx.insert(schema.memberships).values({ organizationId, userId }).onConflictDoNothing();
      const [membership] = await tx.select().from(schema.memberships).where(and(eq(schema.memberships.organizationId, organizationId), eq(schema.memberships.userId, userId)));
      const member = required(membership, 'vínculo');
      if (roleCode) {
        const [role] = await tx.select().from(schema.roles).where(and(eq(schema.roles.organizationId, organizationId), eq(schema.roles.code, roleCode)));
        await tx.insert(schema.membershipRoles).values({ organizationId, membershipId: member.id, roleId: required(role, 'cargo').id }).onConflictDoNothing();
      }
      return member.id;
    };
    const serviceFor = async (organizationId: string, membershipId: string, specialty: string, specialtyKey: string, name: string, priceCents: number) => {
      await tx.insert(schema.professionalProfiles).values({ organizationId, membershipId }).onConflictDoNothing();
      for (const weekday of [1, 2, 3, 4, 5]) {
        await tx.insert(schema.professionalHours).values({ organizationId, membershipId, weekday, opensAt: '09:00', closesAt: '16:00' })
          .onConflictDoNothing();
      }
      await tx.insert(schema.specialties).values({ organizationId, key: specialtyKey, name: specialty }).onConflictDoNothing();
      const [category] = await tx.select().from(schema.specialties).where(and(eq(schema.specialties.organizationId, organizationId), eq(schema.specialties.key, specialtyKey)));
      const specialtyId = required(category, 'especialidade').id;
      await tx.insert(schema.services).values({ organizationId, specialtyId, key: specialtyKey + '-demo', name, durationMinutes: 30, priceCents }).onConflictDoNothing();
      const [service] = await tx.select().from(schema.services).where(and(eq(schema.services.organizationId, organizationId),
        eq(schema.services.specialtyId, specialtyId), eq(schema.services.key, specialtyKey + '-demo')));
      await tx.insert(schema.professionalServices).values({ organizationId, professionalId: membershipId, serviceId: required(service, 'serviço').id,
        publicEnabled: organizationId === cali }).onConflictDoNothing();
      return required(service, 'serviço');
    };

    const caliOwner = await staff(cali, baseline.professional);
    const otherProfessional = await staff(miss, baseline.professional);
    const primaryService = await serviceFor(cali, caliOwner, 'Medicina', 'medicina', 'Consulta médica', 15500);
    const otherService = await serviceFor(miss, otherProfessional, 'Medicina', 'medicina', 'Consulta administrativa', 13000);
    const demoProfessionals: { membershipId: string; userId: string; service: typeof primaryService }[] = [];
    for (const person of identities) {
      const member = await staff(cali, person.id, person.role);
      if ('specialty' in person) demoProfessionals.push({ membershipId: member, userId: person.id,
        service: await serviceFor(cali, member, person.specialty, person.key, person.service, person.price) });
    }

    await tx.insert(schema.insuranceProviders).values({ id: key('provider'), organizationId: cali, name: 'Convênio Ilustrativo Vista', key: 'ilustrativo-vista' })
      .onConflictDoNothing();
    await tx.insert(schema.insurancePlans).values({ id: key('plan'), organizationId: cali, providerId: key('provider'),
      name: 'Plano de demonstração', key: 'demo' }).onConflictDoNothing();
    await tx.insert(schema.insuranceEligibility).values({ organizationId: cali, planId: key('plan'), professionalId: caliOwner,
      serviceId: primaryService.id, amountCents: 9800, expectedDays: 30, authorizationRequired: false }).onConflictDoNothing();
    await tx.insert(schema.waitlistSettings).values({ organizationId: cali, active: true, strategy: 'chronological', responseMinutes: 30,
      minimumNoticeMinutes: 60 }).onConflictDoNothing();

    for (const [label, org, suffix] of [['Cali', cali, 'cali'], ['Fortune', miss, 'fortune']] as const) {
      for (let index = 1; index <= 5; index++) {
        const item = suffix + '-' + index;
        await tx.insert(schema.patients).values({ id: key(item), organizationId: org, name: 'Paciente Sintético ' + label + ' ' + index,
          externalCode: 'CENARIO-' + index, creationKey: key(item + ':patient'), createdAt: pastStart }).onConflictDoNothing();
      }
    }

    const appointment = async (input: {
      label: string; organizationId: string; patientId: string; professionalId: string; serviceId: string; serviceLabel: string;
      start: Date; status?: 'confirmed' | 'pending' | 'cancelled'; insurance?: boolean; professionalUserId?: string;
    }) => {
      const id = key(input.label);
      await tx.insert(schema.appointments).values({ id, organizationId: input.organizationId, patientId: input.patientId,
        professionalId: input.professionalId, professionalUserId: input.professionalUserId ?? baseline.professional, serviceId: input.serviceId, serviceLabel: input.serviceLabel,
        startsAt: input.start, endsAt: new Date(input.start.getTime() + 30 * 60_000), status: input.status ?? 'confirmed',
        creationKey: key(input.label + ':creation'), approvalDeadline: input.status === 'pending' ? new Date(Date.now() + 2 * 3_600_000) : null,
        insurancePlanId: input.insurance ? key('plan') : null, insuranceAmountCents: input.insurance ? 9800 : null,
        insuranceExpectedDays: input.insurance ? 30 : null, createdAt: pastStart,
      }).onConflictDoNothing();
      const [saved] = await tx.select({ id: schema.appointments.id }).from(schema.appointments).where(eq(schema.appointments.id, id));
      return saved?.id;
    };
    const common = { organizationId: cali, professionalId: caliOwner, serviceId: primaryService.id, serviceLabel: primaryService.name };
    const completed = await appointment({ ...common, label: 'completed:' + historicalDay, patientId: key('cali-1'), start: pastStart });
    const insured = await appointment({ ...common, label: 'insured:' + historicalDay, patientId: key('cali-2'), start: timestamp(historicalDay, '10:00'), insurance: true });
    await appointment({ ...common, label: 'cancelled:' + historicalDay, patientId: key('cali-3'), start: timestamp(historicalDay, '11:00'), status: 'cancelled' });
    const awaiting = await appointment({ ...common, label: 'check-in:' + clock.today, patientId: key('cali-4'), start: timestamp(clock.today, '09:00') });
    const waitlisted = await appointment({ ...common, label: 'waitlist:' + clock.upcoming, patientId: key('cali-5'), start: timestamp(clock.upcoming, '11:00') });
    await appointment({ ...common, label: 'approval:' + clock.upcoming, patientId: key('cali-3'), start: timestamp(clock.upcoming, '10:30'), status: 'pending' });
    await appointment({ label: 'miss:' + clock.upcoming, organizationId: miss, professionalId: otherProfessional, patientId: key('fortune-1'),
      serviceId: otherService.id, serviceLabel: otherService.name, start: timestamp(clock.upcoming, '13:00') });

    if (awaiting) await tx.insert(schema.receptionCheckIns).values({
      organizationId: cali, appointmentId: awaiting, actorId: baseline.receptionist,
    }).onConflictDoNothing();
    for (const [id, instant, pay] of [[completed, pastStart, true], [insured, timestamp(historicalDay, '10:00'), false]] as const) {
      if (!id) continue;
      const finished = new Date(instant.getTime() + 30 * 60_000);
      await tx.insert(schema.receptionCheckIns).values({ organizationId: cali, appointmentId: id,
        actorId: baseline.receptionist, arrivedAt: instant }).onConflictDoNothing();
      await tx.insert(schema.administrativeEncounters).values({ organizationId: cali, appointmentId: id, professionalUserId: baseline.professional,
        startedAt: instant, startedBy: baseline.professional, completedAt: finished, completedBy: baseline.professional }).onConflictDoNothing();
      if (pay) await tx.insert(schema.returnRequests).values({ id: key('return:' + historicalDay), organizationId: cali, encounterId: id,
        targetDate: nextDays(clock.today, 42), suggestedMinutes: 30, billing: 'free', createdAt: finished }).onConflictDoNothing();
      const { rows: [obligation] } = await tx.execute<{ id: string }>(sql`
        select vista_private.ensure_financial_obligation(${cali},${id},${finished.toISOString()}) as id`);
      if (pay && obligation?.id) await tx.insert(schema.financialEntries).values({ organizationId: cali, obligationId: obligation.id,
        actorId: baseline.professional, type: 'receipt', amountCents: 6500, method: 'Pix', effectiveDate: historicalDay,
        creationKey: key('receipt:' + historicalDay), recordedAt: finished }).onConflictDoNothing();
    }
    if (waitlisted) await tx.insert(schema.waitlistEntries).values({ id: key('waiting:' + clock.upcoming), organizationId: cali,
      appointmentId: waitlisted, desiredStart: timestamp(clock.upcoming, '10:00') }).onConflictDoNothing();

    // Persisted, repeatable activity for the current day, across real demo memberships.
    for (const [index, person] of demoProfessionals.entries()) {
      for (const [slot, hour] of ['09:00', '10:00', '14:00'].entries()) {
        const start = timestamp(clock.today, hour);
        const id = await appointment({ label: 'renaissance:' + clock.today + ':' + person.userId + ':' + slot,
          organizationId: cali, professionalId: person.membershipId, professionalUserId: person.userId,
          patientId: key('cali-' + ((index + slot) % 5 + 1)), serviceId: person.service.id, serviceLabel: person.service.name, start });
        if (!id || start.getTime() > Date.now()) continue;
        if (slot === 2) continue;
        await tx.insert(schema.receptionCheckIns).values({ organizationId: cali, appointmentId: id, actorId: baseline.receptionist,
          arrivedAt: new Date(start.getTime() - 10 * 60_000) }).onConflictDoNothing();
        if (slot === 0 || index === 0) {
          const finished = slot === 0 ? new Date(start.getTime() + 30 * 60_000) : null;
          if (finished && finished.getTime() > Date.now()) continue;
          await tx.insert(schema.administrativeEncounters).values({ organizationId: cali, appointmentId: id,
            professionalUserId: person.userId, startedAt: start, startedBy: person.userId,
            completedAt: finished, completedBy: finished ? person.userId : null }).onConflictDoNothing();
          if (finished) {
            const { rows: [bill] } = await tx.execute<{ id: string }>(sql`
              select vista_private.ensure_financial_obligation(${cali},${id},${finished.toISOString()}) as id`);
            if (bill?.id && index !== 2) await tx.insert(schema.financialEntries).values({ organizationId: cali,
              obligationId: bill.id, actorId: baseline.receptionist, type: 'receipt',
              amountCents: index === 0 ? person.service.priceCents ?? 0 : 5000, method: 'Pix', effectiveDate: clock.today,
              creationKey: key('renaissance-receipt:' + id), recordedAt: finished }).onConflictDoNothing();
          }
        }
      }
    }

    const thread = key('sync-thread');
    await tx.insert(schema.conversations).values({ id: thread, organizationId: cali, title: 'Rotina da recepção' }).onConflictDoNothing();
    for (const userId of [baseline.professional, baseline.receptionist]) {
      await tx.insert(schema.conversationParticipants).values({ organizationId: cali, conversationId: thread, userId }).onConflictDoNothing();
    }
    await tx.insert(schema.conversationMessages).values({ organizationId: cali, conversationId: thread, senderId: baseline.receptionist,
      message: 'Os horários de demonstração desta semana estão atualizados.', creationKey: key('sync-message') }).onConflictDoNothing();
    await tx.execute(sql`select vista_private.build_monthly_report(${cali},${clock.previous},null,${key('report:' + clock.previous)})`);
  });
}
