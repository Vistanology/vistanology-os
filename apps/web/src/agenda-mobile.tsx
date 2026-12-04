type Entry = { id: string; patientName: string | null; professionalId: string; startsAt: string; endsAt: string; serviceLabel: string; status: string; pendingReason?: string | null };
export function AgendaMobile({ days, day, rows, staff, zone, onDay, onSelect }: {
  days: string[]; day: string; rows: Entry[]; staff: { id: string; name: string }[]; zone: string;
  onDay: (day: string) => void; onSelect: (entry: Entry) => void;
}) {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: zone });
  const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const entries = rows.filter(row => date.format(new Date(row.startsAt)) === day).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return <div className="agenda-mobile">
    {days.length > 1 && <div className="agenda-day-strip" aria-label="Dias da semana">{days.map(value => <button key={value} type="button" aria-pressed={value === day} onClick={() => onDay(value)}>
      <span>{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' }).format(new Date(value + 'T12:00:00Z'))}</span><strong>{Number(value.slice(-2))}</strong>
      <small>{rows.filter(row => date.format(new Date(row.startsAt)) === value && ['confirmed', 'pending'].includes(row.status)).length} ag.</small>
    </button>)}</div>}
    <h4>{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(day + 'T12:00:00Z'))}</h4>
    {!entries.length && <p>Nenhum agendamento neste dia.</p>}
    <ul className="agenda-chronology" aria-label="Atendimentos do dia">{entries.map(row => <li key={row.id}><button type="button" onClick={() => onSelect(row)}>
      <time>{clock.format(new Date(row.startsAt))}–{clock.format(new Date(row.endsAt))}</time>
      <strong>{row.patientName ?? 'Paciente'}</strong><span>{staff.find(person => person.id === row.professionalId)?.name}</span>
      <span>{row.serviceLabel}</span><small>{row.status === 'pending' && row.pendingReason === 'payment_hold' ? 'Aguardando Pix' : ({ confirmed: 'Confirmado', pending: 'Aprovação pendente', cancelled: 'Cancelado', completed: 'Concluído', no_show: 'Falta', expired: 'Expirado' } as Record<string, string>)[row.status] ?? row.status}</small>
    </button></li>)}</ul>
  </div>;
}
