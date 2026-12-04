import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
type Entry = { id: string; professionalId: string; patientName: string | null; serviceLabel: string; startsAt: string; endsAt: string; status: string; pendingReason?: string | null; insurancePlanId: string | null };
export function AgendaTimeline({ rows, staff, zone, onSelect, day, hours: workingHours, windows, blocks, clinicHours }: {
  day: string; hours: { professionalId: string; opensAt: string; closesAt: string }[];
  windows: { professionalId: string | null; type: 'block' | 'hours'; beginsAt: string; endsAt: string; reason: string }[];
  blocks: { professionalId: string | null; reason: string }[]; clinicHours: { opensAt: string; closesAt: string };
  rows: Entry[]; staff: { id: string; name: string }[]; zone: string; onSelect: (entry: Entry) => void;
}) {
  const [instant, setInstant] = useState(Date.now);
  const [scale, setScale] = useState(1.6);
  const viewport = useRef<HTMLDivElement>(null);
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
  const next = entries.filter(entry => Date.parse(entry.endsAt) > instant).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const first = [...entries].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const target = day === today ? next ? minutes(next.startsAt) : now : first ? minutes(first.startsAt) : start;
  const initialTarget = useRef(target);
  initialTarget.current = target;
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = Math.max(0, (initialTarget.current - start - 45) * scale);
  }, [day, scale, start]);
  return <><div className="timeline-tools"><label>Escala de horários<select value={scale} onChange={event => setScale(Number(event.target.value))}>
    <option value={1}>Compacta</option><option value={1.6}>Normal</option><option value={2.4}>Ampliada</option>
  </select></label><button type="button" className="secondary" onClick={() => {
    if (viewport.current) viewport.current.scrollTop = Math.max(0, (target - start - 45) * scale);
  }}>Ir ao próximo horário</button></div><p className="timeline-key">Faixas de trabalho e intervalos da clínica. Consulte os horários disponíveis ao agendar.</p><div ref={viewport} className="timeline-scroll" style={{ '--hour-height': 60 * scale + 'px' } as CSSProperties} tabIndex={0} aria-label="Grade diária por profissional">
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
          return <div className="timeline-lane" key={person.id} style={{ height: (end - start) * scale }}>
          {blocked || closes <= opens ? <div className="timeline-unavailable" style={{ top: 0, height: (end - start) * scale }}><span>{blocked?.reason ?? 'Sem faixa de trabalho'}</span></div> : <>
            {opens > start && <div className="timeline-unavailable" style={{ top: 0, height: (opens - start) * scale }}><span>Fora da faixa</span></div>}
            {closes < end && <div className="timeline-unavailable" style={{ top: (closes - start) * scale, height: (end - closes) * scale }}><span>Fora da faixa</span></div>}
          </>}
          {windows.filter((entry) => entry.type === 'block' && (!entry.professionalId || entry.professionalId === person.id)).map((entry, index) => {
            const begins = Math.max(start, civilMinute(entry.beginsAt));
            const finishes = Math.min(end, civilMinute(entry.endsAt));
            return finishes > begins && <div className="timeline-unavailable timeline-break" key={index} style={{ top: (begins - start) * scale, height: (finishes - begins) * scale }}><span>{entry.reason}</span></div>;
          })}
          {hours.map((minute) => <div className="timeline-hour" key={minute} style={{ top: (minute - start) * scale }} />)}
          {entries.filter((entry) => entry.professionalId === person.id).map((entry) => <button key={entry.id} type="button"
            className={'timeline-event event-' + entry.status + (Date.parse(entry.endsAt) - Date.parse(entry.startsAt) < 45 * 60000 ? ' event-compact' : '')} style={{ top: (minutes(entry.startsAt) - start) * scale, height: Math.max(24, (Date.parse(entry.endsAt) - Date.parse(entry.startsAt)) / 60000 * scale - 2) }}
            title={clock.format(new Date(entry.startsAt)) + ' · ' + entry.patientName + ' · ' + entry.serviceLabel}
            onClick={() => onSelect(entry)} aria-label={clock.format(new Date(entry.startsAt)) + ' · ' + entry.patientName}>
            <strong>{clock.format(new Date(entry.startsAt))} · {entry.patientName ?? 'Paciente'}</strong>
            <span>{entry.serviceLabel} · {entry.insurancePlanId ? 'Convênio' : 'Particular'}</span>
            <small>{entry.status === 'pending' ? (entry.pendingReason === 'payment_hold' ? 'Aguardando Pix' : 'Aguardando aprovação') : 'Confirmado'}</small>
          </button>)}
          {day === today
            && now >= start && now < end && <div className="timeline-now" style={{ top: (now - start) * scale }} aria-hidden="true" />}
        </div>; })}
      </div>
    </div>
  </div></>;
}
