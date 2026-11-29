// Preview of PostgreSQL's civil date + interval convention. The server remains authoritative.
export function recommendedDate(today: string, unit: string, span: number, explicit = ''): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || unit === 'none') return null;
  if (unit === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(explicit) ? explicit : null;
  if (!Number.isInteger(span) || span < 1 || span > 365) return null;
  const value = new Date(today + 'T12:00:00Z');
  if (unit === 'months') {
    const day = value.getUTCDate();
    value.setUTCDate(1);
    value.setUTCMonth(value.getUTCMonth() + span);
    const last = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate();
    value.setUTCDate(Math.min(day, last));
  } else if (unit === 'days' || unit === 'weeks') value.setUTCDate(value.getUTCDate() + span * (unit === 'weeks' ? 7 : 1));
  else return null;
  return value.toISOString().slice(0, 10);
}
