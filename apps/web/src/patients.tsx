import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { PatientImport } from './patient-import.js';
import { reservationStatus } from './public-booking.js';

type Patient = { id: string; name: string; phone: string | null; email: string | null; externalCode: string | null };
type Collection = { items: Patient[]; hasNext: boolean; canEdit: boolean; canImport: boolean };
type HistoryEntry = { id: string; serviceLabel: string; startsAt: string; status: keyof typeof reservationStatus };

export function PatientsPanel({ organizationId, canViewHistory, timeZone }: {
  organizationId: string; canViewHistory: boolean; timeZone: string;
}) {
  const [patients, setPatients] = useState<Collection | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [canImport, setCanImport] = useState(false);
  const [form, setForm] = useState<Patient | 'new' | null>(null);
  const [creationKey, setCreationKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [historyPatient, setHistoryPatient] = useState<Patient | null>(null);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const path = '/organizations/' + organizationId + '/patients';

  useEffect(() => {
    const controller = new AbortController();
    setPatients(null);
    request<Collection>(path + '/search', 'POST', { search, page }, controller.signal).then((collection) => {
      setPatients(collection);
      setCanImport(collection.canImport);
    })
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os pacientes.'); });
    return () => controller.abort();
  }, [path, page, search, revision]);

  useEffect(() => {
    if (!historyPatient) return;
    const controller = new AbortController();
    request<HistoryEntry[]>(path + '/' + historyPatient.id + '/appointments', 'GET', undefined, controller.signal).then(setHistory)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar o histórico.'); });
    return () => controller.abort();
  }, [path, historyPatient]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setError('');
    setSearch(String(new FormData(event.currentTarget).get('search') ?? '').trim());
    setRevision((count) => count + 1);
  }

  function edit(item: Patient | 'new') {
    setForm(item);
    setMessage('');
    setError('');
    if (item === 'new') setCreationKey(crypto.randomUUID());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const data = {
      name: fields.get('name'), phone: fields.get('phone'), email: fields.get('email'), externalCode: fields.get('externalCode'),
    };
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (form === 'new') {
        await request(path, 'POST', { ...data, creationKey });
        setPage(1);
        setSearch(String(data.name ?? ''));
      } else if (form) {
        await request(path + '/' + form.id, 'PATCH', data);
      }
      setForm(null);
      setRevision((count) => count + 1);
      setMessage('Cadastro salvo.');
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? 'O identificador informado já está em uso neste estabelecimento.'
        : 'Não foi possível salvar. Confira os dados do paciente.');
    } finally {
      setBusy(false);
    }
  }

  const current = form === 'new' ? null : form;
  return <section className="clinic-section" aria-label="Pacientes">
    <h3>Pacientes</h3>
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status" className="notice">{message}</p>}
    {historyPatient ? <div>
      <h4>Histórico de {historyPatient.name}</h4>
      <button type="button" className="secondary" onClick={() => { setHistoryPatient(null); setHistory(null); setError(''); }}>Voltar para pacientes</button>
      {!history && !error && <p role="status">Carregando histórico…</p>}
      {history?.length === 0 && <p>Nenhum agendamento registrado.</p>}
      {!!history?.length && <ul className="organization-list" aria-label="Histórico de agendamentos">{history.map((entry) => <li key={entry.id}>
        <div><strong>{entry.serviceLabel}</strong>
          <span>{new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(entry.startsAt))}</span>
          <span>{reservationStatus[entry.status]}</span></div>
      </li>)}</ul>}
    </div> : form ? <form key={current?.id ?? creationKey} onSubmit={save}>
      <label>Nome do paciente<input name="name" defaultValue={current?.name} minLength={2} maxLength={140} required /></label>
      <label>Telefone<input name="phone" type="tel" defaultValue={current?.phone ?? ''} maxLength={35} /></label>
      <label>E-mail<input name="email" type="email" defaultValue={current?.email ?? ''} maxLength={254} /></label>
      <label>Identificador administrativo<input name="externalCode" defaultValue={current?.externalCode ?? ''} maxLength={40} /></label>
      <div className="clinic-actions"><button className="primary" disabled={busy}>Salvar cadastro</button>
        <button type="button" className="secondary" onClick={() => setForm(null)} disabled={busy}>Voltar para pacientes</button></div>
    </form> : <>
      <form key={search} className="patient-search" onSubmit={filter}>
        <label>Buscar paciente<input name="search" defaultValue={search} maxLength={100} /></label>
        <button className="secondary">Buscar</button>
      </form>
      {patients?.canEdit && <button type="button" className="secondary" onClick={() => edit('new')}>Cadastrar paciente</button>}
      {canImport && <PatientImport organizationId={organizationId} onComplete={() => setRevision((count) => count + 1)} />}
      {!patients && !error && <p role="status">Carregando pacientes…</p>}
      {patients?.items.length === 0 && <p>Nenhum paciente encontrado.</p>}
      {!!patients?.items.length && <ul className="organization-list" aria-label="Resultados de pacientes">
        {patients.items.map((patient) => <li key={patient.id}>
          <div><strong>{patient.name}</strong>
            {patient.externalCode && <span>{patient.externalCode}</span>}
            {patient.phone && <span>{patient.phone}</span>}
            {patient.email && <span>{patient.email}</span>}
          </div>
          <div className="clinic-actions">
            {canViewHistory && <button type="button" className="secondary" aria-label={'Histórico de ' + patient.name} onClick={() => {
              setError(''); setHistory(null); setHistoryPatient(patient);
            }}>Histórico</button>}
            {patients.canEdit && <button type="button" className="secondary" aria-label={'Editar ' + patient.name}
              onClick={() => edit(patient)}>Editar</button>}
          </div>
        </li>)}
      </ul>}
      {patients && (page > 1 || patients.hasNext) && <div className="clinic-actions">
        {page > 1 && <button type="button" className="secondary" onClick={() => setPage((number) => number - 1)}>Anterior</button>}
        {patients.hasNext && <button type="button" className="secondary" onClick={() => setPage((number) => number + 1)}>Próxima</button>}
      </div>}
    </>}
  </section>;
}
