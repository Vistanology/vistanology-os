import { describe, expect, it } from 'vitest';
import { overlapGroups } from '../apps/web/src/agenda-week.js';
import { greetingName } from '../apps/web/src/greeting.js';

describe('leitura operacional Aurora', () => {
  it('preserva todos os pacientes simultâneos sem subdividir a largura', () => {
    const entries = Array.from({ length: 12 }, (_, id) => ({ id, startsAt: '2026-11-30T12:00:00Z', endsAt: '2026-11-30T12:30:00Z' }));
    const groups = overlapGroups(entries);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.rows.map(row => row.id)).toEqual(entries.map(row => row.id));
    expect(entries).toHaveLength(12);
  });
  it('agrupa sobreposição encadeada e separa intervalos adjacentes', () => {
    const entries = [
      { id: 'c', startsAt: '2026-11-30T12:50:00Z', endsAt: '2026-11-30T13:00:00Z' },
      { id: 'a', startsAt: '2026-11-30T12:00:00Z', endsAt: '2026-11-30T12:30:00Z' },
      { id: 'b', startsAt: '2026-11-30T12:20:00Z', endsAt: '2026-11-30T12:50:00Z' },
    ];
    expect(overlapGroups(entries).map(group => group.rows.map(row => row.id))).toEqual([['a', 'b'], ['c']]);
    expect(entries[0]?.id).toBe('c');
  });
  it('usa o nome pessoal e remove pontuação duplicada de títulos', () => {
    expect(greetingName('Dra. Lia Demo')).toBe('Lia');
    expect(greetingName('Dr. Davi Demo')).toBe('Davi');
    expect(greetingName('Alex Jornada')).toBe('Alex');
    expect(greetingName(' Sol. Demo ')).toBe('Sol');
  });
});
