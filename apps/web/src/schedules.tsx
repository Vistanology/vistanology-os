import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { AvailabilityChanges } from './availability.js';

type Change = {
  id: string; weekday: number; status: 'pending' | 'approved' | 'rejected';
  requestedByName: string; reason: string;
  previousOpensAt: string | null; previousClosesAt: string | null;
  proposedOpensAt: string; proposedClosesAt: string;
};
type Data = { canRequest: boolean; canReview: boolean; changes: Change[] };

const weekdays = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
const statuses = { pending: 'Pendente', approved: 'Aprovada', rejected: 'Recusada' };

function period(start: string | null, end: string | null) {
  return start && end ? start.slice(0, 5) + '–' + end.slice(0, 5) : 'Sem horário registrado';
}

export function SchedulePanel({ path, organizationId }: { path: string; organizationId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endpoint = path + '/schedule-changes';

  useEffect(() => {
    const controller = new AbortController();
    request<Data>(endpoint, 'GET', undefined, controller.signal).then(setData)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível acessar as solicitações.'); });
    return () => controller.abort();
  }, [endpoint]);

  async function save(operation: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await operation();
      setData(await request<Data>(endpoint));
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? 'Já existe uma solicitação pendente ou o horário mudou. Confira o histórico.'
        : 'Não foi possível concluir. Confira os dados e suas permissões.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const opensAt = String(fields.get('opensAt'));
    const closesAt = String(fields.get('closesAt'));
    if (opensAt >= closesAt) {
      setError('O fim precisa ser posterior ao início.');
      return;
    }
    void save(async () => {
      await request(endpoint, 'POST', { weekday: Number(fields.get('weekday')), opensAt, closesAt, reason: fields.get('reason') });
      form.reset();
    });
  }

  return <section className="clinic-section" aria-label="Mudanças de horário">
    <h3>Mudanças de horário</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Carregando solicitações…</p>}
    {data?.canRequest && <details className="invitation-form">
      <summary>Solicitar mudança no meu horário</summary>
      <form onSubmit={submit}>
        <label>Dia da semana<select name="weekday">{weekdays.map((day, index) =>
          <option key={day} value={index + 1}>{day}</option>)}</select></label>
        <label>Novo início<input name="opensAt" type="time" required /></label>
        <label>Novo fim<input name="closesAt" type="time" required /></label>
        <label>Motivo<input name="reason" required minLength={2} maxLength={400} /></label>
        <button className="primary" disabled={busy}>Registrar solicitação</button>
      </form>
    </details>}
    {data?.changes.length === 0 && <p>Nenhuma solicitação registrada.</p>}
    {!!data?.changes.length && <ul className="organization-list">
      {data.changes.map((change) => <li className="schedule-entry" key={change.id}>
        <div>
          <strong>{weekdays[change.weekday - 1]} · {statuses[change.status]}</strong>
          <span>{change.requestedByName} · {change.reason}</span>
          <span>Anterior {period(change.previousOpensAt, change.previousClosesAt)}</span>
          <span>Proposto {period(change.proposedOpensAt, change.proposedClosesAt)}</span>
        </div>
        {data.canReview && change.status === 'pending' && <div className="clinic-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() =>
            void save(() => request(endpoint + '/' + change.id, 'PATCH', { decision: 'approved' }))}>Aprovar</button>
          <button type="button" className="secondary" disabled={busy} onClick={() =>
            void save(() => request(endpoint + '/' + change.id, 'PATCH', { decision: 'rejected' }))}>Recusar</button>
        </div>}
      </li>)}
    </ul>}
    {data && <AvailabilityChanges organizationId={organizationId} canRequest={data.canRequest} />}
  </section>;
}
