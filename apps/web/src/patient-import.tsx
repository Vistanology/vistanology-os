import { useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';

type Draft = { id: string; columns: string[]; count: number };
type Mapping = { name: number; phone: number | null; email: number | null; externalCode: number | null };
type Review = { number: number; state: 'valid' | 'invalid' | 'duplicate' | 'contact'; name?: string; invalidFields?: string[] };
type Summary = { imported: number; invalid: number; warnings: number; duplicates: number };

const headings = [
  ['name', 'Nome'], ['phone', 'Telefone'], ['email', 'E-mail'], ['externalCode', 'Identificador administrativo'],
] as const;
const rowLabels = { valid: 'Válido', invalid: 'Inválido', duplicate: 'Identificador repetido', contact: 'Contato já cadastrado' };
const template = 'data:text/csv;charset=utf-8,nome%2Ctelefone%2Cemail%2Cidentificador%0A';

export function PatientImport({ organizationId, onComplete }: { organizationId: string; onComplete: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [rows, setRows] = useState<Review[] | null>(null);
  const [result, setResult] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = '/organizations/' + organizationId + '/patients/imports';

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível concluir a importação.');
    } finally {
      setBusy(false);
    }
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('file');
    if (!(file instanceof File) || !file.size) return;
    void run(async () => {
      const format = file.name.split('.').at(-1)?.toLowerCase();
      if (!format || !['csv', 'xlsx'].includes(format) || file.size > 2 * 1024 * 1024) throw new Error('Escolha um CSV ou XLSX de até 2 MB.');
      const response = await fetch('/api' + base + '?format=' + format, {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file, cache: 'no-store',
      });
      if (!response.ok) throw new Error('Confira o formato e o limite de 500 registros por arquivo.');
      setDraft(await response.json() as Draft);
    });
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const column = (name: string) => data.get(name) === '' ? null : Number(data.get(name));
    const requestMapping = { name: Number(data.get('name')), phone: column('phone'), email: column('email'), externalCode: column('externalCode') };
    if (!draft) return;
    void run(async () => {
      const preview = await request<Review[]>(base + '/' + draft.id + '/preview', 'POST', requestMapping);
      setMapping(requestMapping);
      setRows(preview);
    });
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !mapping) return;
    const includeContactWarnings = new FormData(event.currentTarget).has('includeContactWarnings');
    void run(async () => {
      const summary = await request<Summary>(base + '/' + draft.id + '/confirm', 'POST', { mapping, includeContactWarnings });
      setResult(summary);
      onComplete();
    });
  }

  return <details className="invitation-form">
    <summary>Importar pacientes</summary>
    {error && <p className="error" role="alert">{error}</p>}
    {!draft && <form onSubmit={upload} aria-label="Arquivo de pacientes">
      <a href={template} download="modelo-pacientes.csv">Baixar modelo CSV</a>
      <label>Arquivo de pacientes<input type="file" name="file" accept=".csv,.xlsx" required /></label>
      <button className="primary" disabled={busy}>{busy ? 'Lendo arquivo…' : 'Preparar importação'}</button>
    </form>}
    {draft && !rows && <form onSubmit={preview} aria-label="Mapeamento de pacientes">
      <p>{draft.count} registros disponíveis para revisão.</p>
      {headings.map(([key, label]) => <label key={key}>Coluna de {label}<select name={key} required={key === 'name'}>
        <option value="">{key === 'name' ? 'Selecionar' : 'Ignorar'}</option>
        {draft.columns.map((name, index) => <option key={index} value={index}>{name || 'Coluna ' + (index + 1)}</option>)}
      </select></label>)}
      <button className="primary" disabled={busy}>Revisar registros</button>
    </form>}
    {rows && !result && <div>
      <ul className="organization-list import-review" aria-label="Prévia da importação">
        {rows.map((row) => <li key={row.number}><div><strong>{row.name ?? 'Registro ' + row.number}</strong>
          <span>{rowLabels[row.state]}{row.invalidFields?.length ? ' · ' + row.invalidFields.join(', ') : ''}</span></div></li>)}
      </ul>
      <form onSubmit={confirm} aria-label="Confirmação da importação">
        <fieldset className="choices"><legend>Contatos compartilhados</legend>
          <label><input type="checkbox" name="includeContactWarnings" />Importar registros com aviso de contato compartilhado</label>
        </fieldset>
        <div className="clinic-actions"><button className="primary" disabled={busy}>{busy ? 'Importando…' : 'Confirmar importação'}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => { setRows(null); setError(''); }}>Alterar mapeamento</button></div>
      </form>
    </div>}
    {result && <div className="notice" role="status">
      <p>{result.imported} importados · {result.invalid} inválidos · {result.duplicates} duplicados · {result.warnings} avisos ignorados.</p>
      <button type="button" className="secondary" onClick={() => { setResult(null); setDraft(null); setRows(null); setMapping(null); setError(''); }}>Importar outro arquivo</button>
    </div>}
  </details>;
}
