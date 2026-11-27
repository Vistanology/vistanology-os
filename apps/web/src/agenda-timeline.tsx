import type { CSSProperties } from 'react';
type Entry = { id: string; professionalId: string; patientName: string | null; serviceLabel: string; startsAt: string; endsAt: string; status: string; insurancePlanId: string | null };
export function AgendaTimeline({ rows, staff, zone, onSelect }: {
  rows: Entry[]; staff: { id: string; name: string }[]; zone: string; onSelect: (entry: Entry) => void;
}) {
  const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const minutes = (value: string) => { const [h, m] = clock.format(new Date(value)).split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };
  const entries = rows.filter((entry) => ['confirmed', 'pending'].includes(entry.status));
  const start = Math.min(8 * 60, ...entries.map((entry) => Math.floor(minutes(entry.startsAt) / 60) * 60));
  const end = Math.max(18 * 60, ...entries.map((entry) => Math.ceil(minutes(entry.endsAt) / 60) * 60));
  const hours = Array.from({ length: (end - start) / 60 }, (_, n) => start + n * 60);
  const now = minutes(new Date().toISOString());
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
  return <div className="timeline-scroll" aria-label="Grade diária por profissional">
    <div className="timeline" style={{ '--columns': Math.max(staff.length, 1) } as CSSProperties}>
      <div className="timeline-heading"><span>Horário</span>{staff.map((person) => <strong key={person.id}>{person.name}</strong>)}</div>
      <div className="timeline-layout">
        <div className="timeline-times">{hours.map((minute) => <time key={minute}>{String(Math.floor(minute / 60)).padStart(2, '0')}:00</time>)}</div>
        {staff.map((person) => <div className="timeline-lane" key={person.id} style={{ height: end - start }}>
          {hours.map((minute) => <div className="timeline-hour" key={minute} style={{ top: minute - start }} />)}
          {entries.filter((entry) => entry.professionalId === person.id).map((entry) => <button key={entry.id} type="button"
            className={'timeline-event event-' + entry.status} style={{ top: minutes(entry.startsAt) - start, minHeight: Math.max(32, minutes(entry.endsAt) - minutes(entry.startsAt)) }}
            onClick={() => onSelect(entry)} aria-label={clock.format(new Date(entry.startsAt)) + ' · ' + entry.patientName}>
            <strong>{clock.format(new Date(entry.startsAt))} · {entry.patientName ?? 'Paciente'}</strong>
            <span>{entry.serviceLabel} · {entry.insurancePlanId ? 'Convênio' : 'Particular'}</span>
            <small>{entry.status === 'pending' ? 'Aguardando aprovação' : 'Confirmado'}</small>
          </button>)}
          {entries.some((entry) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(entry.startsAt)) === today)
            && now >= start && now < end && <div className="timeline-now" style={{ top: now - start }} aria-label="Horário atual" />}
        </div>)}
      </div>
    </div>
  </div>;
}
