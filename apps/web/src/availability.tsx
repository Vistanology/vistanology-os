import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';

type Kind = 'duration' | 'absence' | 'break';
type Proposal = {
  id: string; kind: Kind; reason: string; status: 'pending' | 'approved' | 'rejected'; previousMinutes: number | null;
  proposed: { day?: string; through?: string; weekday?: number; beginsAt?: string; endsAt?: string; serviceId?: string; minutes?: number };
  requester: string;
};
type Data = { entries: Proposal[]; canReview: boolean; services: { id: string; name: string; minutes: number }[] };
const types = { absence: 'Ausência ou férias', break: 'Intervalo', duration: 'Duração de serviço' };
const statuses = { pending: 'Pendente', approved: 'Aprovada', rejected: 'Recusada' };

export function AvailabilityChanges({ organizationId, canRequest }: { organizationId: string; canRequest: boolean }) {
  const path = '/organizations/' + organizationId + '/clinic/availability-changes';
  const [data, setData] = useState<Data>();
  const [kind, setKind] = useState<Kind>('absence');
  const [recurring, setRecurring] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const control = new AbortController();
    void request<Data>(path, 'GET', undefined, control.signal).then(setData).catch(() => {
      if (!control.signal.aborted) setError('Não foi possível carregar as propostas de disponibilidade.');
    });
    return () => control.abort();
  }, [path]);

  async function change(operation: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await operation(); setData(await request<Data>(path)); }
    catch (failure) { setError(failure instanceof ApiError ? failure.message : 'Não foi possível concluir a alteração.'); }
    finally { setBusy(false); }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const reason = fields.get('reason');
    const input = kind === 'absence' ? { kind, reason, day: fields.get('day'), through: fields.get('through') }
      : kind === 'duration' ? { kind, reason, serviceId: fields.get('serviceId'), minutes: Number(fields.get('minutes')) }
      : { kind, reason, day: recurring ? null : fields.get('day'), weekday: recurring ? Number(fields.get('weekday')) : null,
        beginsAt: fields.get('beginsAt'), endsAt: fields.get('endsAt') };
    void change(async () => { await request(path, 'POST', input); form.reset(); setRecurring(false); });
  }

  return <section className="clinic-section" aria-label="Alterações de disponibilidade">
    <h4>Ausências, intervalos e duração de serviços</h4>
    {error && <p className="error" role="alert">{error}</p>}
    {canRequest && <details><summary>Propor alteração de disponibilidade</summary>
      <form className="clinic-form" onSubmit={save}>
        <label>Tipo de proposta<select value={kind} onChange={(event) => { setKind(event.target.value as Kind); setRecurring(false); }}>
          {Object.entries(types).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
        {kind !== 'duration' && (kind === 'absence' || !recurring) &&
          <label>{kind === 'absence' ? 'Primeiro dia da ausência' : 'Dia do intervalo'}<input key={kind} name="day" type="date" required /></label>}
        {kind === 'absence' && <label>Último dia da ausência<input name="through" type="date" required /></label>}
        {kind === 'break' && <>
          <label><input type="checkbox" checked={recurring} onChange={(event) => setRecurring(event.target.checked)} /> Repetir semanalmente</label>
          {recurring && <label>Dia da semana para o intervalo<select name="weekday">
            {['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'].map((day, index) =>
              <option key={day} value={index + 1}>{day}</option>)}
          </select></label>}
          <label>Início do intervalo<input name="beginsAt" type="time" required /></label>
          <label>Fim do intervalo<input name="endsAt" type="time" required /></label>
        </>}
        {kind === 'duration' && <>
          <label>Serviço vinculado<select name="serviceId" required>
            <option value="">Selecione</option>
            {data?.services.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.minutes} min</option>)}
          </select></label>
          <label>Nova duração em minutos<input name="minutes" type="number" min={5} max={480} required /></label>
        </>}
        <label>Motivo da proposta<input name="reason" minLength={2} maxLength={240} required /></label>
        <button type="submit" disabled={busy}>Registrar proposta de disponibilidade</button>
      </form>
    </details>}
    {data?.entries.length === 0 && <p>Nenhuma proposta registrada.</p>}
    {!!data?.entries.length && <ul className="organization-list" aria-label="Propostas de disponibilidade">
      {data.entries.map((item) => <li key={item.id} className="schedule-entry"><div>
        <strong>{types[item.kind]} · {statuses[item.status]}</strong><span>{item.requester} · {item.reason}</span>
        {item.kind === 'duration' && <span>{item.previousMinutes} → {item.proposed.minutes} minutos</span>}
        {item.kind === 'absence' && <span>{item.proposed.day} até {item.proposed.through}</span>}
        {item.kind === 'break' && <span>{item.proposed.beginsAt}–{item.proposed.endsAt} · {item.proposed.day ?? 'Recorrente'}</span>}
      </div>{data.canReview && item.status === 'pending' && <div className="clinic-actions">
        <button type="button" disabled={busy} onClick={() => void change(() => request(path + '/' + item.id, 'PATCH', { decision: 'approved' }))}>Aprovar disponibilidade</button>
        <button type="button" disabled={busy} onClick={() => void change(() => request(path + '/' + item.id, 'PATCH', { decision: 'rejected' }))}>Recusar disponibilidade</button>
      </div>}</li>)}
    </ul>}
  </section>;
}
