import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { currencyInput, money } from './money.js';

type ClaimStage = 'unbilled' | 'sent' | 'awaiting' | 'denied' | 'review' | 'cancelled';
type Obligation = {
  id: string; appointmentId: string; payer: 'direct' | 'insurance'; expectedCents: number | null; amountCents: number | null;
  dueDate: string | null; receivedCents: number; balanceCents: number | null; claimStage: ClaimStage | null; claimRef: string | null;
};
type Booking = { id: string; patient: string; service: string; obligation_id: string | null; review_required: boolean };
type Dashboard = {
  items: Obligation[]; reservations: Booking[]; today: string; methods: string[];
  custom: { name: string; active: boolean }[]; prepaymentAllowed: boolean; canReceive: boolean; canAdjust: boolean;
};
type Ledger = {
  entries: { id: string; type: 'receipt' | 'refund'; amountCents: number; method: string; effectiveDate: string; reason: string | null }[];
  adjustments: { id: string; previousAmountCents: number | null; amountCents: number | null; stage: ClaimStage | null; reason: string }[];
};
type Action = 'receipt' | 'refund' | 'price' | 'claim';

const claimLabels: Record<ClaimStage, string> = {
  unbilled: 'A faturar', sent: 'Enviado à operadora', awaiting: 'Aguardando recebimento',
  denied: 'Glosado', review: 'Em revisão', cancelled: 'Cancelado',
};
const actionLabels: Record<Action, string> = {
  receipt: 'Registrar recebimento', refund: 'Registrar estorno', price: 'Ajustar valor cobrado', claim: 'Atualizar faturamento',
};

function paymentStatus(item: Obligation) {
  if (item.amountCents === null) return 'Valor a definir';
  if (item.amountCents === 0) return 'Gratuito';
  if (item.balanceCents === 0) return 'Recebido';
  if (item.receivedCents > 0) return 'Recebido parcialmente';
  return 'Pendente';
}

export function FinancePanel({ organizationId }: { organizationId: string }) {
  const base = '/organizations/' + organizationId + '/finance';
  const [data, setData] = useState<Dashboard | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [mode, setMode] = useState<Action | null>(null);
  const [creationKey, setCreationKey] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [dueFrom, setDueFrom] = useState('');
  const [dueThrough, setDueThrough] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request<Dashboard>(base, 'GET', undefined, controller.signal).then(setData)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar o financeiro.'); });
    return () => controller.abort();
  }, [base]);
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    request<Ledger>(base + '/' + selectedId, 'GET', undefined, controller.signal).then(setLedger)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar o histórico financeiro.'); });
    return () => controller.abort();
  }, [base, selectedId]);

  async function perform(operation: () => Promise<unknown>, success: string, ledgerId?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
      setData(await request<Dashboard>(base));
      if (ledgerId) setLedger(await request<Ledger>(base + '/' + ledgerId));
      setMode(null);
      setNotice(success);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? 'Confira o saldo, a data e o estado do lançamento.'
        : 'Não foi possível concluir a operação financeira.');
    } finally { setBusy(false); }
  }

  function select(id: string) {
    setSelectedId(id);
    setLedger(null);
    setMode(null);
    setError('');
  }

  function begin(action: Action) {
    setMode(action);
    setCreationKey(crypto.randomUUID());
    setError('');
    setNotice('');
  }

  function submit(event: FormEvent<HTMLFormElement>, obligation: Obligation, action: Action) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const amountCents = currencyInput(fields.get('amount'));
    if (action !== 'claim' && amountCents === null) { setError('Informe um valor monetário válido.'); return; }
    const reason = String(fields.get('reason') ?? '');
    const body = action === 'claim' ? { stage: fields.get('stage'), reference: fields.get('reference'), reason }
      : action === 'price' ? { amountCents, reason }
      : action === 'receipt' ? { amountCents, method: fields.get('method'), effectiveDate: fields.get('date'), creationKey }
      : { amountCents, receiptId: fields.get('receiptId'), reason, effectiveDate: fields.get('date'), creationKey };
    void perform(() => request(base + '/' + obligation.id + '/' + action,
      action === 'claim' || action === 'price' ? 'PUT' : 'POST', body), 'Registro financeiro atualizado.', obligation.id);
  }

  const item = data?.items.find((entry) => entry.id === selectedId);
  const appointment = data?.reservations.find((entry) => entry.id === item?.appointmentId);
  const visible = data?.items.filter((entry) => (filter === 'all' || filter === entry.payer)
    && (status === 'all' || status === paymentStatus(entry))
    && (!dueFrom || !!entry.dueDate && entry.dueDate >= dueFrom)
    && (!dueThrough || !!entry.dueDate && entry.dueDate <= dueThrough)
    && (data.reservations.find((booking) => booking.id === entry.appointmentId)?.patient ?? '').toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR').trim())) ?? [];
  const canPrep = data?.prepaymentAllowed && data.canReceive;
  const pending = data?.reservations.filter((entry) => !entry.obligation_id) ?? [];

  return <section className="clinic-section" aria-label="Financeiro">
    <h3>Financeiro administrativo</h3>
    {data && <div className="metric-grid finance-summary">
      <div className="metric-card"><strong>{money(visible.reduce((sum, row) => sum + (row.amountCents ?? 0), 0))}</strong><span>Valor cobrado · registros exibidos</span></div>
      <div className="metric-card"><strong>{money(visible.reduce((sum, row) => sum + row.receivedCents, 0))}</strong><span>Recebido líquido</span></div>
      <div className="metric-card"><strong>{money(visible.reduce((sum, row) => sum + (row.balanceCents ?? 0), 0))}</strong><span>Saldo a receber</span></div>
    </div>}
    {error && !item && <p role="alert" className="error">{error}</p>}
    {notice && !item && <p role="status" className="notice">{notice}</p>}
    {!data && !error && <p role="status">Carregando financeiro…</p>}
    {data && <>
      {item && <dialog className="finance-detail" aria-label="Detalhes da obrigação" ref={(node) => { if (node && !node.open) node.showModal(); }}
        onCancel={(event) => { event.preventDefault(); if (!busy) select(''); }} >
        <button className="secondary" type="button" onClick={() => select('')} disabled={busy}>Voltar a obrigações</button>
        <h4>{appointment?.patient ?? 'Atendimento'}</h4>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status" className="notice">{notice}</p>}
        <div className="clinic-measures">
          <div><strong>{money(item.amountCents)}</strong><span>Cobrado</span></div>
          <div><strong>{money(item.receivedCents)}</strong><span>Recebido</span></div>
          <div><strong>{money(item.balanceCents)}</strong><span>Pendente</span></div>
        </div>
        <p>{appointment?.service} · {paymentStatus(item)}{item.claimStage && ' · ' + claimLabels[item.claimStage]}</p>
        {appointment?.review_required && <p className="notice">Confira a classificação do retorno antes de cobrar.</p>}
        <div className="clinic-actions">
          {data.canReceive && (item.balanceCents ?? 0) > 0 && <button type="button" className="primary" onClick={() => begin('receipt')}>{actionLabels.receipt}</button>}
          {data.canAdjust && <>
            <button type="button" className="secondary" onClick={() => begin('price')}>{actionLabels.price}</button>
            {!!ledger?.entries.some((entry) => entry.type === 'receipt') && <button type="button" className="secondary" onClick={() => begin('refund')}>{actionLabels.refund}</button>}
            {item.claimStage && <button type="button" className="secondary" onClick={() => begin('claim')}>{actionLabels.claim}</button>}
          </>}
        </div>
        {mode && <form key={mode + creationKey} aria-label={actionLabels[mode]} onSubmit={(event) => submit(event, item, mode)}>
          {mode === 'claim' ? <>
            <label>Etapa do faturamento<select name="stage" defaultValue={item.claimStage ?? undefined}>
              {Object.entries(claimLabels).map(([stage, name]) => <option key={stage} value={stage}>{name}</option>)}
            </select></label>
            <label>Referência administrativa<input name="reference" maxLength={100} defaultValue={item.claimRef ?? ''} /></label>
          </> : <label>{mode === 'price' ? 'Novo valor cobrado em reais' : 'Valor em reais'}
            <input name="amount" type="number" min={mode === 'price' ? '0' : '0.01'} max="100000" step="0.01" required /></label>}
          {mode === 'receipt' && <label>Forma de pagamento<select name="method">{data.methods.map((method) => <option key={method}>{method}</option>)}</select></label>}
          {mode === 'refund' && <label>Recebimento a estornar<select name="receiptId" required>{ledger?.entries.filter((entry) => entry.type === 'receipt').map((entry) =>
            <option key={entry.id} value={entry.id}>{money(entry.amountCents)} · {entry.method} · {entry.effectiveDate}</option>)}</select></label>}
          {(mode === 'receipt' || mode === 'refund') && <label>Data efetiva<input type="date" name="date" max={data.today} defaultValue={data.today} required /></label>}
          {mode !== 'receipt' && <label>Justificativa<input name="reason" required minLength={2} maxLength={240} /></label>}
          <button className="primary" disabled={busy}>Confirmar {mode === 'receipt' ? 'recebimento' : mode === 'refund' ? 'estorno' : 'alteração'}</button>
        </form>}
        <h4>Histórico financeiro</h4>
        {!ledger && !error && <p role="status">Carregando histórico…</p>}
        {ledger?.entries.length === 0 && <p>Nenhum recebimento registrado.</p>}
        {!!ledger?.entries.length && <ul className="organization-list" aria-label="Lançamentos">{ledger.entries.map((entry) =>
          <li key={entry.id}><div><strong>{entry.type === 'receipt' ? 'Recebimento' : 'Estorno'} · {money(entry.amountCents)}</strong>
            <span>{entry.method} · {entry.effectiveDate}</span>{entry.reason && <span>{entry.reason}</span>}</div></li>)}</ul>}
        {!!ledger?.adjustments.length && <ul className="organization-list" aria-label="Ajustes">{ledger.adjustments.map((change) =>
          <li key={change.id}><div><strong>{change.stage ? claimLabels[change.stage] : money(change.previousAmountCents) + ' → ' + money(change.amountCents)}</strong>
            <span>{change.reason}</span></div></li>)}</ul>}
      </dialog>}
      <>
        <div className="finance-filters"><label>Buscar paciente no financeiro<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome do paciente" /></label>
        <label>Modalidade financeira<select value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">Todas</option><option value="direct">Particular</option><option value="insurance">Convênio</option>
        </select></label>
        <label>Situação do pagamento<select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">Todas</option>{['Pendente', 'Recebido parcialmente', 'Recebido', 'Gratuito', 'Valor a definir'].map((label) => <option key={label}>{label}</option>)}
        </select></label>
        <label>Vencimento a partir de<input type="date" value={dueFrom} max={dueThrough || undefined} onChange={(event) => setDueFrom(event.target.value)} /></label>
        <label>Vencimento até<input type="date" value={dueThrough} min={dueFrom || undefined} onChange={(event) => setDueThrough(event.target.value)} /></label></div>
        <p className="result-count">{visible.length} obrigações nesta seleção</p>
        {visible.length === 0 && <p>Nenhuma obrigação encontrada. Revise os filtros.</p>}
        {!!visible.length && <div className="data-table-scroll"><table className="finance-table" aria-label="Obrigações financeiras">
          <thead><tr><th>Paciente / serviço</th><th>Modalidade</th><th>Vencimento</th><th>Cobrado</th><th>Recebido</th><th>Saldo</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>{visible.map((entry) => {
            const booking = data.reservations.find((candidate) => candidate.id === entry.appointmentId);
            return <tr key={entry.id}><td data-label="Paciente"><strong>{booking?.patient ?? 'Atendimento'}</strong><span>{booking?.service}</span></td>
              <td data-label="Modalidade">{entry.payer === 'direct' ? 'Particular' : 'Convênio'}</td>
              <td data-label="Vencimento">{entry.dueDate?.split('-').reverse().join('/') ?? 'Sem vencimento'}</td>
              <td data-label="Cobrado" className="money-cell">{money(entry.amountCents)}</td><td data-label="Recebido" className="money-cell">{money(entry.receivedCents)}</td>
              <td data-label="Saldo" className="money-cell">{money(entry.balanceCents)}</td><td data-label="Situação"><span className={'payment-pill' + (entry.balanceCents === 0 ? ' payment-settled' : '')}>{paymentStatus(entry)}</span>
                {entry.claimStage && <span>{claimLabels[entry.claimStage]}</span>}</td>
              <td><button type="button" className="text-button" onClick={() => select(entry.id)}>Detalhes financeiros</button></td></tr>;
          })}</tbody></table></div>}
        {canPrep && !!pending.length && <details className="invitation-form"><summary>Preparar recebimento antecipado</summary>
          <form onSubmit={(event) => {
            event.preventDefault();
            const appointmentId = new FormData(event.currentTarget).get('appointmentId');
            void perform(async () => { const result = await request<{ id: string }>(base + '/prepare', 'POST', { appointmentId }); select(result.id); },
              'Obrigação preparada.');
          }}>
            <label>Agendamento para pagamento antecipado<select name="appointmentId">{pending.map((entry) =>
              <option key={entry.id} value={entry.id}>{entry.patient} · {entry.service}</option>)}</select></label>
            <button className="primary" disabled={busy}>Preparar obrigação</button>
          </form>
        </details>}
        {data.canAdjust && <details className="invitation-form"><summary>Configurações de recebimento</summary>
          <form onSubmit={(event) => {
            event.preventDefault();
            const prepaymentAllowed = new FormData(event.currentTarget).has('prepaymentAllowed');
            void perform(() => request(base + '/policy', 'PUT', { prepaymentAllowed }), 'Política salva.');
          }}>
            <fieldset className="choices"><legend>Recebimentos</legend>
              <label><input type="checkbox" name="prepaymentAllowed" defaultChecked={data.prepaymentAllowed} />Permitir recebimento antes do atendimento</label>
            </fieldset>
            <button className="primary" disabled={busy}>Salvar política</button>
          </form>
          <form onSubmit={(event) => {
            event.preventDefault();
            const name = new FormData(event.currentTarget).get('name');
            void perform(() => request(base + '/methods', 'PUT', { name, active: true }), 'Forma de pagamento salva.');
          }}>
            <label>Nova forma de pagamento<input name="name" minLength={2} maxLength={80} required /></label>
            <button className="primary" disabled={busy}>Adicionar forma de pagamento</button>
          </form>
          {data.custom.map((method) => <p key={method.name}>{method.name} · <button type="button" className="secondary" disabled={busy}
            onClick={() => void perform(() => request(base + '/methods', 'PUT', { name: method.name, active: !method.active }),
              'Forma de pagamento atualizada.')}>{method.active ? 'Desativar' : 'Ativar'}</button></p>)}
        </details>}
      </>
    </>}
  </section>;
}
