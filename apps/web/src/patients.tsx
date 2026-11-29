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
  const [sort, setSort] = useState('name');
  const [detailTab, setDetailTab] = useState<'profile' | 'appointments'>('profile');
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
    request<Collection>(path + '/search', 'POST', { search, page, sort }, controller.signal).then((collection) => {
      setPatients(collection);
      setCanImport(collection.canImport);
    })
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os pacientes.'); });
    return () => controller.abort();
  }, [path, page, search, sort, revision]);

  useEffect(() => {
    if (!historyPatient || !canViewHistory || detailTab !== 'appointments') return;
    const controller = new AbortController();
    request<HistoryEntry[]>(path + '/' + historyPatient.id + '/appointments', 'GET', undefined, controller.signal).then(setHistory)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar o histórico.'); });
    return () => controller.abort();
  }, [path, historyPatient, canViewHistory, detailTab]);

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
    {historyPatient ? <div className="patient-detail">
      <p className="eyebrow">Cadastro administrativo</p><h4>{historyPatient.name}</h4>
      <button type="button" className="secondary" onClick={() => { setHistoryPatient(null); setHistory(null); setError(''); }}>Voltar para pacientes</button>
      <div className="module-tabs"><button type="button" aria-pressed={detailTab === 'profile'} onClick={() => setDetailTab('profile')}>Cadastro</button>
        {canViewHistory && <button type="button" aria-pressed={detailTab === 'appointments'} onClick={() => setDetailTab('appointments')}>Agendamentos</button>}</div>
      {detailTab === 'profile' && <dl className="appointment-facts"><dt>Identificador</dt><dd>{historyPatient.externalCode ?? 'Não informado'}</dd><dt>Telefone</dt><dd>{historyPatient.phone ?? 'Não informado'}</dd><dt>E-mail</dt><dd>{historyPatient.email ?? 'Não informado'}</dd></dl>}
      {detailTab === 'appointments' && <><p className="result-count">Até 100 agendamentos recentes deste estabelecimento.</p>
      {!history && !error && <p role="status">Carregando histórico…</p>}
      {history?.length === 0 && <p>Nenhum agendamento registrado.</p>}
      {!!history?.length && <ul className="organization-list" aria-label="Histórico de agendamentos">{history.map((entry) => <li key={entry.id}>
        <div><strong>{entry.serviceLabel}</strong>
          <span>{new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(entry.startsAt))}</span>
          <span>{reservationStatus[entry.status]}</span></div>
      </li>)}</ul>}</>}
    </div> : form ? <form key={current?.id ?? creationKey} onSubmit={save}>
      <label>Nome do paciente<input name="name" defaultValue={current?.name} minLength={2} maxLength={140} required /></label>
      <label>Telefone<input name="phone" type="tel" defaultValue={current?.phone ?? ''} maxLength={35} /></label>
      <label>E-mail<input name="email" type="email" defaultValue={current?.email ?? ''} maxLength={254} /></label>
      <label>Identificador administrativo<input name="externalCode" defaultValue={current?.externalCode ?? ''} maxLength={40} /></label>
      <div className="clinic-actions"><button className="primary" disabled={busy}>Salvar cadastro</button>
        <button type="button" className="secondary" onClick={() => setForm(null)} disabled={busy}>Voltar para pacientes</button></div>
    </form> : <>
      <form key={search} className="patient-search" onSubmit={filter}>
        <label>Buscar paciente<input name="search" type="search" placeholder="Nome, e-mail, identificador ou telefone" defaultValue={search} maxLength={100} /></label>
        <button className="secondary">Buscar</button>
      </form>
      {patients?.canEdit && <button type="button" className="secondary" onClick={() => edit('new')}>Cadastrar paciente</button>}
      {canImport && <PatientImport organizationId={organizationId} onComplete={() => setRevision((count) => count + 1)} />}
      {!patients && !error && <p role="status">Carregando pacientes…</p>}
      {patients?.items.length === 0 && <p>Nenhum paciente encontrado.</p>}
      <div className="patient-result-toolbar"><label>Ordenar pacientes<select value={sort} onChange={event => { setSort(event.target.value); setPage(1); setError(''); }}>
        <option value="name">Nome · A a Z</option><option value="name-desc">Nome · Z a A</option><option value="recent">Cadastros recentes</option>
      </select></label>{patients && <p className="result-count">Página {page} · {patients.items.length} exibidos{patients.hasNext ? ' · Há mais resultados' : ''}</p>}</div>
      {!!patients?.items.length && <div className="patient-table-scroll"><table className="patient-table" aria-label="Resultados de pacientes"><thead><tr><th scope="col">Paciente</th><th scope="col">Contato</th><th scope="col">Identificador</th><th scope="col">Ações</th></tr></thead><tbody>
        {patients.items.map((patient) => <tr key={patient.id}>
          <td data-label="Paciente"><strong>{patient.name}</strong></td><td data-label="Contato"><span>{patient.phone ?? 'Sem telefone'}</span><span>{patient.email ?? 'Sem e-mail'}</span></td><td data-label="Identificador">{patient.externalCode ?? '—'}</td>
          <td data-label="Ações"><div className="clinic-actions">
            <button type="button" className="secondary" aria-label={'Detalhes de ' + patient.name} onClick={() => {
              setError(''); setHistory(null); setDetailTab('profile'); setHistoryPatient(patient);
            }}>Detalhes</button>
            {patients.canEdit && <button type="button" className="secondary" aria-label={'Editar ' + patient.name}
              onClick={() => edit(patient)}>Editar</button>}
          </div></td>
        </tr>)}
      </tbody></table></div>}
      {patients && (page > 1 || patients.hasNext) && <div className="clinic-actions">
        {page > 1 && <button type="button" className="secondary" onClick={() => { setPage(number => number - 1); window.scrollTo({ top: 0 }); }}>Anterior</button>}
        {patients.hasNext && <button type="button" className="secondary" onClick={() => { setPage(number => number + 1); window.scrollTo({ top: 0 }); }}>Próxima</button>}
      </div>}
    </>}
  </section>;
}
