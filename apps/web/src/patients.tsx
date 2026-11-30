import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { PatientImport } from './patient-import.js';
import { PatientRecord } from './patient-record.js';

type Patient = { id: string; name: string; phone: string | null; email: string | null; externalCode: string | null; version: string };
type Collection = { items: Patient[]; hasNext: boolean; canEdit: boolean; canImport: boolean };

export function PatientsPanel({ organizationId, canViewHistory, timeZone, onFinance }: {
  organizationId: string; canViewHistory: boolean; timeZone: string; onFinance: (patient: { id: string; name: string }) => void;
}) {
  const [patients, setPatients] = useState<Collection | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('name');
  const [revision, setRevision] = useState(0);
  const [canImport, setCanImport] = useState(false);
  const [form, setForm] = useState<Patient | 'new' | null>(null);
  const [creationKey, setCreationKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [expectedVersion, setExpectedVersion] = useState('');
  const [stale, setStale] = useState(false);
  const [latest, setLatest] = useState<Patient | null>(null);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [formRevision, setFormRevision] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [historyPatient, setHistoryPatient] = useState<Patient | null>(null);
  const path = '/organizations/' + organizationId + '/patients';

  useEffect(() => {
    const controller = new AbortController();
    setPatients(null);
    request<Collection>(path + '/search', 'POST', { search, page, sort }, controller.signal).then((collection) => {
      if (controller.signal.aborted) return;
      setPatients(collection);
      setCanImport(collection.canImport);
    })
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os pacientes.'); });
    return () => controller.abort();
  }, [path, page, search, sort, revision]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setError('');
    setSearch(String(new FormData(event.currentTarget).get('search') ?? '').trim());
    setRevision((count) => count + 1);
  }

  function edit(item: Patient | 'new') {
    setForm(item);
    setExpectedVersion(item === 'new' ? '' : item.version);
    setStale(false); setLatest(null); setDraft(null);
    setMessage('');
    setError('');
    if (item === 'new') setCreationKey(crypto.randomUUID());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const data = {
      name: String(fields.get('name') ?? ''), phone: String(fields.get('phone') ?? ''), email: String(fields.get('email') ?? ''), externalCode: String(fields.get('externalCode') ?? ''),
    };
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (form === 'new') {
        const saved = await request<Patient>(path, 'POST', { ...data, creationKey });
        setPage(1);
        setSearch(saved.name);
      } else if (form) {
        await request(path + '/' + form.id, 'PATCH', { ...data, expectedVersion });
      }
      setForm(null);
      setRevision((count) => count + 1);
      setMessage('Cadastro salvo.');
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'stale_patient') {
        setStale(true); setLatest(null); setDraft(data);
        setError('Outra pessoa alterou este cadastro. Seu rascunho foi preservado. Consulte a versão atual antes de salvar.');
        return;
      }
      setError(failure instanceof ApiError && failure.status === 409
        ? 'O identificador informado já está em uso neste estabelecimento.'
        : 'Não foi possível salvar. Confira os dados do paciente.');
    } finally {
      setBusy(false);
    }
  }

  async function consultCurrent() {
    if (!form || form === 'new') return;
    setBusy(true);
    try { setLatest(await request<Patient>(path + '/' + form.id)); }
    catch { setError('Não foi possível consultar a versão atual. Seu rascunho continua preservado.'); }
    finally { setBusy(false); }
  }

  const current = form === 'new' ? null : form;
  return <section className="clinic-section" aria-label="Pacientes">
    <h3>Pacientes</h3>
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status" className="notice">{message}</p>}
    {historyPatient ? <PatientRecord key={historyPatient.id} organizationId={organizationId} patientId={historyPatient.id}
      timeZone={timeZone} canViewHistory={canViewHistory} onFinance={onFinance} onBack={() => { setHistoryPatient(null); setError(''); }} /> : form ? <form key={(current?.id ?? creationKey) + ':' + formRevision} onSubmit={save}>
      {stale && <section aria-label="Revisão de alterações" className="notice">
        <p>O salvamento foi interrompido para evitar sobrescrever uma edição recente.</p>
        <button type="button" className="secondary" disabled={busy} onClick={() => void consultCurrent()}>Consultar versão atual sem descartar</button>
        {latest && <><dl className="patient-comparison">{(['name', 'phone', 'email', 'externalCode'] as const).map((field, index) => <div key={field}>
          <dt>{['Nome', 'Telefone', 'E-mail', 'Identificador'][index]}</dt><dd>Seu rascunho: {draft?.[field] || 'Não informado'} · Versão atual: {latest[field] || 'Não informado'}</dd>
        </div>)}</dl><p>Confira e ajuste os campos abaixo. Ao salvar, todos eles substituirão a versão consultada. Uma nova edição concorrente será detectada.</p>
          <button type="button" className="secondary" onClick={() => { setExpectedVersion(latest.version); setStale(false); setLatest(null); setError(''); }}>Revisei e quero manter meu rascunho</button>
          <button type="button" className="secondary" onClick={() => { edit(latest); setFormRevision(value => value + 1); }}>Descartar rascunho e carregar versão atual</button></>}
      </section>}
      <fieldset disabled={busy}>
      <label>Nome do paciente<input name="name" defaultValue={current?.name} minLength={2} maxLength={140} required /></label>
      <label>Telefone<input name="phone" type="tel" defaultValue={current?.phone ?? ''} maxLength={35} /></label>
      <label>E-mail<input name="email" type="email" defaultValue={current?.email ?? ''} maxLength={254} /></label>
      <label>Identificador administrativo<input name="externalCode" defaultValue={current?.externalCode ?? ''} maxLength={40} /></label>
      <div className="clinic-actions"><button className="primary" disabled={busy || stale}>Salvar cadastro</button>
        <button type="button" className="secondary" onClick={() => setForm(null)} disabled={busy}>Voltar para pacientes</button></div>
      </fieldset>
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
              setError(''); setHistoryPatient(patient);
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
