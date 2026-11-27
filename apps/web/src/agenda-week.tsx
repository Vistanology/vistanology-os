import type { DragEvent } from 'react';

type Entry = { id: string; patientName: string | null; professionalId: string; serviceLabel: string; startsAt: string; endsAt: string; status: string };
export function AgendaWeek({ days, rows, staff, zone, onDay, onSelect, onMove }: {
  days: string[]; rows: Entry[]; staff: { id: string; name: string }[]; zone: string;
  onDay: (day: string) => void; onSelect: (entry: Entry, day: string) => void; onMove: (id: string, day: string) => void;
}) {
  const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: zone });
  const minute = (instant: string) => {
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
  return <div className="week-scroll" aria-label="Calendário semanal">
    <div className="week-grid">
      <div className="week-axis"><span>Horário</span>{hours.map((hour) => <time key={hour}>{String(hour / 60).padStart(2, '0')}:00</time>)}</div>
      {days.map((day) => {
        const daily = entries.filter((row) => dateFormat.format(new Date(row.startsAt)) === day).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
        // Each overlap group shares its available width, including simultaneous professionals.
        const placed: { row: Entry; column: number; columns: number }[] = [];
        let group: typeof placed = [];
        let groupEnd = 0;
        const flush = () => {
          const columns = Math.max(1, ...group.map((entry) => entry.column + 1));
          group.forEach((entry) => { entry.columns = columns; placed.push(entry); });
          group = [];
        };
        for (const row of daily) {
          if (Date.parse(row.startsAt) >= groupEnd) flush();
          let column = 0;
          while (group.some((entry) => entry.column === column && Date.parse(entry.row.endsAt) > Date.parse(row.startsAt))) column++;
          group.push({ row, column, columns: 1 });
          groupEnd = Math.max(group.length === 1 ? 0 : groupEnd, Date.parse(row.endsAt));
        }
        flush();
        return <div className="week-day" key={day} data-date={day} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }} onDrop={(event) => drop(event, day)}>
          <button type="button" className="week-day-heading" onClick={() => onDay(day)} aria-current={day === dateFormat.format(new Date()) ? 'date' : undefined}>
            <strong>{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(day + 'T12:00:00Z'))}</strong>
            <span>{daily.length} {daily.length === 1 ? 'atendimento' : 'atendimentos'}</span>
          </button>
          <div className="week-lane" style={{ height: end - start }}>
            {placed.map(({ row, column, columns }) => <button key={row.id} type="button" className={'calendar-booking week-event event-' + row.status}
              aria-label={clock.format(new Date(row.startsAt)) + ' · ' + (row.patientName ?? 'Paciente')}
              title={clock.format(new Date(row.startsAt)) + '–' + clock.format(new Date(row.endsAt)) + ' · ' + row.patientName + ' · ' + row.serviceLabel + ' · ' + staff.find((person) => person.id === row.professionalId)?.name}
              style={{ top: minute(row.startsAt) - start, height: Math.max(28, (Date.parse(row.endsAt) - Date.parse(row.startsAt)) / 60000),
                left: 'calc(' + column / columns * 100 + '% + 2px)', width: 'calc(' + 100 / columns + '% - 4px)' }}
              draggable={row.status === 'confirmed' && Date.parse(row.startsAt) > Date.now()}
              onDragStart={(event) => { event.dataTransfer.setData('text/plain', row.id); event.dataTransfer.effectAllowed = 'move'; }}
              onClick={() => onSelect(row, day)}>
              <strong>{clock.format(new Date(row.startsAt))} · {row.patientName ?? 'Paciente'}</strong>
              <span>{staff.find((person) => person.id === row.professionalId)?.name}</span>
              <small>{row.status === 'pending' ? 'Aprovação pendente' : row.serviceLabel}</small>
            </button>)}
          </div>
        </div>;
      })}
    </div>
  </div>;
}
