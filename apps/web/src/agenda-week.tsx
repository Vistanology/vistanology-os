import { useState } from 'react';
import type { DragEvent } from 'react';

type Entry = { id: string; patientName: string | null; professionalId: string; serviceLabel: string; startsAt: string; endsAt: string; status: string; pendingReason?: string | null };
type Group = { start: number; end: number; rows: Entry[] };

// Connected overlap intervals form one readable group, never fractional patient columns.
export function overlapGroups<T extends { startsAt: string; endsAt: string }>(entries: T[]) {
  const groups: { start: number; end: number; rows: T[] }[] = [];
  for (const row of [...entries].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const start = Date.parse(row.startsAt);
    const end = Date.parse(row.endsAt);
    const previous = groups.at(-1);
    if (previous && start < previous.end) {
      previous.rows.push(row);
      previous.end = Math.max(previous.end, end);
    } else groups.push({ start, end, rows: [row] });
  }
  return groups;
}

export function AgendaWeek({ days, rows, staff, zone, onDay, onSelect, onMove }: {
  days: string[]; rows: Entry[]; staff: { id: string; name: string }[]; zone: string;
  onDay: (day: string) => void; onSelect: (entry: Entry, day: string) => void; onMove: (id: string, day: string) => void;
}) {
  const [selectedGroup, setSelectedGroup] = useState<{ day: string; group: Group } | null>(null);
  const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: zone });
  const minute = (instant: number | string) => {
    const [h = 0, m = 0] = clock.format(new Date(instant)).split(':').map(Number);
    return h * 60 + m;
  };
  const entries = rows.filter((row) => ['confirmed', 'pending'].includes(row.status));
  const start = Math.min(480, ...entries.map((row) => Math.floor(minute(row.startsAt) / 60) * 60));
  const end = Math.max(1080, ...entries.map((row) => Math.ceil(minute(row.endsAt) / 60) * 60));
  const hours = Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60);
  function drop(event: DragEvent, day: string) {
    const id = event.dataTransfer.getData('text/plain');
    if (!entries.some((row) => row.id === id && row.status === 'confirmed' && Date.parse(row.startsAt) > Date.now())) return;
    event.preventDefault();
    onMove(id, day);
  }
  return <>
    <p className="calendar-help">Horários simultâneos são agrupados. Abra o grupo para escolher um atendimento, ou filtre um profissional.</p>
    <div className="week-scroll" aria-label="Calendário semanal" tabIndex={0}>
      <div className="week-grid">
        <div className="week-axis"><span>Horário</span>{hours.map((hour) => <time key={hour}>{String(hour / 60).padStart(2, '0')}:00</time>)}</div>
        {days.map((day) => {
          const daily = entries.filter((row) => dateFormat.format(new Date(row.startsAt)) === day);
          return <div className="week-day" key={day} data-date={day} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }} onDrop={(event) => drop(event, day)}>
            <button type="button" className="week-day-heading" onClick={() => onDay(day)} aria-current={day === dateFormat.format(new Date()) ? 'date' : undefined}>
              <strong>{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(day + 'T12:00:00Z'))}</strong>
              <span>{daily.length} {daily.length === 1 ? 'atendimento' : 'atendimentos'}</span>
            </button>
            <div className="week-lane" style={{ height: (end - start) * 1.6 }}>
              {overlapGroups(daily).map((group) => {
                const row = group.rows[0]!;
                const multiple = group.rows.length > 1;
                return <button key={row.id} type="button" className={'calendar-booking week-event event-' + row.status + (multiple ? ' week-group' : '')}
                  aria-label={clock.format(new Date(group.start)) + ' · ' + (multiple ? group.rows.length + ' atendimentos simultâneos' : row.patientName ?? 'Paciente')}
                  style={{ top: (minute(group.start) - start) * 1.6, height: Math.max(44, (group.end - group.start) / 60000 * 1.6 - 2), left: 4, right: 4 }}
                  draggable={!multiple && row.status === 'confirmed' && Date.parse(row.startsAt) > Date.now()}
                  onDragStart={(event) => { event.dataTransfer.setData('text/plain', row.id); event.dataTransfer.effectAllowed = 'move'; }}
                  onClick={() => multiple ? setSelectedGroup({ day, group }) : onSelect(row, day)}>
                  <strong>{clock.format(new Date(group.start))} · {multiple ? group.rows.length + ' atendimentos' : row.patientName ?? 'Paciente'}</strong>
                  <span>{multiple ? 'Ver pacientes e profissionais' : staff.find((person) => person.id === row.professionalId)?.name}</span>
                </button>;
              })}
            </div>
          </div>;
        })}
      </div>
    </div>
    {selectedGroup && <dialog className="encounter-dialog week-group-dialog" aria-label="Atendimentos simultâneos"
      ref={(node) => { if (node && !node.open) node.showModal(); }} onCancel={(event) => { event.preventDefault(); setSelectedGroup(null); }}>
      <p className="eyebrow">{selectedGroup.day.split('-').reverse().join('/')}</p><h3>Atendimentos neste intervalo</h3>
      <ul className="agenda-chronology">{selectedGroup.group.rows.map((row) => <li key={row.id}>
        <button type="button" onClick={() => { onSelect(row, selectedGroup.day); setSelectedGroup(null); }}>
          <time>{clock.format(new Date(row.startsAt))}–{clock.format(new Date(row.endsAt))}</time>
          <strong>{row.patientName ?? 'Paciente'}</strong><span>{staff.find((person) => person.id === row.professionalId)?.name} · {row.serviceLabel}</span>
          <small>{row.status === 'pending' ? (row.pendingReason === 'payment_hold' ? 'Aguardando Pix' : 'Aprovação pendente') : 'Confirmado'}</small>
        </button>
      </li>)}</ul>
      <button type="button" className="secondary" onClick={() => setSelectedGroup(null)}>Fechar grupo</button>
    </dialog>}
  </>;
}
