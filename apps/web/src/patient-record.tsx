import { useEffect, useState } from 'react';
import { request } from './api.js';
import { reservationStatus } from './public-booking.js';

type Section = 'profile' | 'appointments' | 'history' | 'returns' | 'insurance' | 'finance';
type RecordData = {
  patient: { id: string; name: string; phone: string | null; email: string | null; externalCode: string | null };
  organization: string; canAgenda: boolean; canFinance: boolean; hasNext: boolean; page: number;
  nextAppointment: { label: string; at: string; status: string } | null;
  items: { id: string; label: string; at: string; status: string; detail: string | null }[];
  finance: null | { pageInfo: { hasNext: boolean; matched: number }; summary: { billedCents: number; netReceivedCents: number; balanceCents: number; unknownAmountCount: number };
    items: { id: string; amountCents: number | null; receivedCents: number; balanceCents: number | null; dueDate: string | null }[] };
};
const labels: Record<Section, string> = { profile: 'Cadastro', appointments: 'Agendamentos', history: 'Histórico administrativo', returns: 'Retornos', insurance: 'Convênios utilizados', finance: 'Financeiro' };
const actions: Record<string, string> = { ...reservationStatus, booked: 'Agendado', rescheduled: 'Remarcado', requested: 'Solicitado', approved: 'Aprovado', attendance_confirmed: 'Presença confirmada', account: 'Equipe', public: 'Paciente pelo link público', system: 'Sistema', free: 'Gratuito', charged: 'Cobrado', insurance: 'Convênio', review: 'Revisão' };
const money = (cents: number | null) => cents === null ? 'Valor a definir' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

export function PatientRecord({ organizationId, patientId, timeZone, canViewHistory, onBack, onFinance }: {
  organizationId: string; patientId: string; timeZone: string; canViewHistory: boolean; onBack: () => void; onFinance: (patient: { id: string; name: string }) => void;
}) {
  const [section, setSection] = useState<Section>('profile');
  const [period, setPeriod] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RecordData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    request<RecordData>('/organizations/' + organizationId + '/patients/' + patientId + '/administrative/search', 'POST', { section, period, page }, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setData(value); setLoading(false); } })
      .catch(() => { if (!controller.signal.aborted) { setError('Não foi possível carregar esta seção.'); setLoading(false); } });
    return () => controller.abort();
  }, [organizationId, patientId, section, period, page, revision]);
  function change(next: Section) { setSection(next); setPage(1); }
  const date = (value: string) => value.length === 10 ? value.split('-').reverse().join('/') : new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  return <div className="patient-detail">
    <p className="eyebrow">Ficha administrativa · {data?.organization}</p>
    <h4>{data?.patient.name ?? 'Paciente'}</h4>
    <button type="button" className="secondary" onClick={onBack}>Voltar para pacientes</button>
    {data && <div className="module-tabs" aria-label="Seções da ficha">{(Object.keys(labels) as Section[]).filter(key => key === 'profile' || (key === 'finance' ? data.canFinance : data.canAgenda && canViewHistory)).map(key =>
      <button key={key} type="button" aria-pressed={section === key} onClick={() => change(key)}>{labels[key]}</button>)}</div>}
    {section === 'appointments' && <label>Período dos agendamentos<select value={period} onChange={event => { setPeriod(event.target.value); setPage(1); }}>
      <option value="all">Todos</option><option value="upcoming">Próximos</option><option value="past">Anteriores</option>
    </select></label>}
    {loading ? <p role="status">Carregando ficha…</p> : error ? <><p role="alert" className="error">{error}</p><button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Tentar novamente</button></> : data && <>
      {section === 'profile' ? <><h5>Visão geral e contatos</h5>{data.canAgenda && (data.nextAppointment ? <p>Próximo atendimento: <strong>{data.nextAppointment.label}</strong> · {date(data.nextAppointment.at)} · {actions[data.nextAppointment.status] ?? data.nextAppointment.status}</p> : <p>Nenhum próximo atendimento registrado.</p>)}<dl className="appointment-facts"><dt>Identificador</dt><dd>{data.patient.externalCode ?? 'Não informado'}</dd><dt>Telefone</dt><dd>{data.patient.phone ?? 'Não informado'}</dd><dt>E-mail</dt><dd>{data.patient.email ?? 'Não informado'}</dd></dl><p>Contatos fornecidos no cadastro. Não há comprovação de titularidade por WhatsApp nesta demonstração.</p></>
        : section === 'finance' && data.finance ? <>
          <button type="button" className="secondary" onClick={() => onFinance(data.patient)}>Abrir operações financeiras deste paciente</button>
          <p>Somente registros deste paciente, por identificador. Totais de toda a seleção · {data.finance.pageInfo.matched} obrigação(ões).</p>
          <dl className="appointment-facts"><dt>Cobrado</dt><dd>{money(data.finance.summary.billedCents)}</dd><dt>Recebido líquido</dt><dd>{money(data.finance.summary.netReceivedCents)}</dd><dt>Saldo</dt><dd>{money(data.finance.summary.balanceCents)}</dd><dt>Valores a definir</dt><dd>{data.finance.summary.unknownAmountCount}</dd></dl>
          {data.finance.items.length === 0 && <p>Nenhum registro financeiro para este paciente.</p>}
          <ul className="organization-list" aria-label="Financeiro do paciente">{data.finance.items.map(item => <li key={item.id}><div><strong>{money(item.amountCents)}</strong><span>Recebido: {money(item.receivedCents)} · Saldo: {money(item.balanceCents)}</span><span>Vencimento: {item.dueDate ? date(item.dueDate) : 'Não definido'}</span></div></li>)}</ul>
        </> : <>
          {section === 'insurance' && <p>Uso registrado em agendamentos, inclusive cancelados. Não comprova vínculo permanente ou cobertura atual.</p>}
          {data.items.length === 0 && <p>{section === 'appointments' ? 'Nenhum agendamento registrado.' : 'Nenhum registro nesta seção.'}</p>}
          <ul className="organization-list" aria-label={labels[section]}>{data.items.map(item => <li key={item.id}><div><strong>{item.label}</strong><span>{date(item.at)}</span><span>{actions[item.status] ?? item.status}</span>{item.detail && <span>{actions[item.detail] ?? item.detail}</span>}</div></li>)}</ul>
        </>}
      {section !== 'profile' && <div className="clinic-actions"><span>Página {page}</span>{page > 1 && <button type="button" className="secondary" onClick={() => setPage(value => value - 1)}>Anterior</button>}{(data.finance?.pageInfo.hasNext ?? data.hasNext) && <button type="button" className="secondary" onClick={() => setPage(value => value + 1)}>Próxima</button>}</div>}
    </>}
  </div>;
}
