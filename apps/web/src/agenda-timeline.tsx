import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
type Entry = { id: string; professionalId: string; patientName: string | null; serviceLabel: string; startsAt: string; endsAt: string; status: string; insurancePlanId: string | null };
export function AgendaTimeline({ rows, staff, zone, onSelect, day, hours: workingHours, windows, blocks, clinicHours }: {
  day: string; hours: { professionalId: string; opensAt: string; closesAt: string }[];
  windows: { professionalId: string | null; type: 'block' | 'hours'; beginsAt: string; endsAt: string; reason: string }[];
  blocks: { professionalId: string | null; reason: string }[]; clinicHours: { opensAt: string; closesAt: string };
  rows: Entry[]; staff: { id: string; name: string }[]; zone: string; onSelect: (entry: Entry) => void;
}) {
  const [instant, setInstant] = useState(Date.now);
  useEffect(() => { const timer = window.setInterval(() => setInstant(Date.now()), 30_000); return () => window.clearInterval(timer); }, []);
  const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const minutes = (value: string) => { const [h, m] = clock.format(new Date(value)).split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };
  const entries = rows.filter((entry) => ['confirmed', 'pending'].includes(entry.status));
  const start = Math.min(8 * 60, ...entries.map((entry) => Math.floor(minutes(entry.startsAt) / 60) * 60));
  const end = Math.max(18 * 60, ...entries.map((entry) => Math.ceil(minutes(entry.endsAt) / 60) * 60));
  const hours = Array.from({ length: (end - start) / 60 }, (_, n) => start + n * 60);
  const now = minutes(new Date(instant).toISOString());
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(instant));
  const civilMinute = (value: string) => { const [h = 0, m = 0] = value.split(':').map(Number); return h * 60 + m; };
  return <><p className="timeline-key">Faixas de trabalho e intervalos da clínica. Consulte os horários disponíveis ao agendar.</p><div className="timeline-scroll" aria-label="Grade diária por profissional">
    <div className="timeline" style={{ '--columns': Math.max(staff.length, 1) } as CSSProperties}>
      <div className="timeline-heading"><span>Horário</span>{staff.map((person) => <strong key={person.id}>{person.name}</strong>)}</div>
      <div className="timeline-layout">
        <div className="timeline-times">{hours.map((minute) => <time key={minute}>{String(Math.floor(minute / 60)).padStart(2, '0')}:00</time>)}</div>
        {staff.map((person) => {
          const regular = workingHours.find((entry) => entry.professionalId === person.id);
          const exceptional = windows.find((entry) => entry.professionalId === person.id && entry.type === 'hours');
          const blocked = blocks.find((entry) => !entry.professionalId || entry.professionalId === person.id);
          const opens = Math.max(start, civilMinute(clinicHours.opensAt), exceptional ? civilMinute(exceptional.beginsAt) : regular ? civilMinute(regular.opensAt) : end);
          const closes = Math.min(end, civilMinute(clinicHours.closesAt), exceptional ? civilMinute(exceptional.endsAt) : regular ? civilMinute(regular.closesAt) : start);
          return <div className="timeline-lane" key={person.id} style={{ height: end - start }}>
          {blocked || closes <= opens ? <div className="timeline-unavailable" style={{ top: 0, height: end - start }}><span>{blocked?.reason ?? 'Sem faixa de trabalho'}</span></div> : <>
            {opens > start && <div className="timeline-unavailable" style={{ top: 0, height: opens - start }}><span>Fora da faixa</span></div>}
            {closes < end && <div className="timeline-unavailable" style={{ top: closes - start, height: end - closes }}><span>Fora da faixa</span></div>}
          </>}
          {windows.filter((entry) => entry.type === 'block' && (!entry.professionalId || entry.professionalId === person.id)).map((entry, index) => {
            const begins = Math.max(start, civilMinute(entry.beginsAt));
            const finishes = Math.min(end, civilMinute(entry.endsAt));
            return finishes > begins && <div className="timeline-unavailable timeline-break" key={index} style={{ top: begins - start, height: finishes - begins }}><span>{entry.reason}</span></div>;
          })}
          {hours.map((minute) => <div className="timeline-hour" key={minute} style={{ top: minute - start }} />)}
          {entries.filter((entry) => entry.professionalId === person.id).map((entry) => <button key={entry.id} type="button"
            className={'timeline-event event-' + entry.status + (Date.parse(entry.endsAt) - Date.parse(entry.startsAt) < 45 * 60000 ? ' event-compact' : '')} style={{ top: minutes(entry.startsAt) - start, height: Math.max(24, (Date.parse(entry.endsAt) - Date.parse(entry.startsAt)) / 60000) }}
            title={clock.format(new Date(entry.startsAt)) + ' · ' + entry.patientName + ' · ' + entry.serviceLabel}
            onClick={() => onSelect(entry)} aria-label={clock.format(new Date(entry.startsAt)) + ' · ' + entry.patientName}>
            <strong>{clock.format(new Date(entry.startsAt))} · {entry.patientName ?? 'Paciente'}</strong>
            <span>{entry.serviceLabel} · {entry.insurancePlanId ? 'Convênio' : 'Particular'}</span>
            <small>{entry.status === 'pending' ? 'Aguardando aprovação' : 'Confirmado'}</small>
          </button>)}
          {day === today
            && now >= start && now < end && <div className="timeline-now" style={{ top: now - start }} aria-label="Horário atual" />}
        </div>; })}
      </div>
    </div>
  </div></>;
}
