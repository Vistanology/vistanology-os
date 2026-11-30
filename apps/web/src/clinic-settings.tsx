import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';

type Profile = { name: string; timeZone: string; category: string; version: string; settings: {
  contactEmail: string | null; contactPhone: string | null; address: string | null; accentColor: string | null; logoImage: string | null;
  opensAt: string; closesAt: string; bufferMinutes: number; careMode: string; approval: string; scheduleChanges: string;
} | null };

const failureMessage = (failure: unknown) => failure instanceof ApiError ? failure.message : 'Não foi possível salvar. Confira a conexão.';

const settingsCategories = [['identity','Identidade'],['contact','Contato'],['agenda','Agenda'],['rules','Regras de atendimento']] as const;
type SettingsCategory = typeof settingsCategories[number][0];

function profileValues(profile: Profile) {
  const settings = profile.settings;
  return [profile.name, profile.timeZone, settings?.contactEmail ?? '', settings?.contactPhone ?? '', settings?.address ?? '',
    settings?.accentColor ?? 'Padrão', settings?.opensAt.slice(0, 5) ?? '08:00', settings?.closesAt.slice(0, 5) ?? '17:00',
    String(settings?.bufferMinutes ?? 0), settings?.careMode ?? 'particular', settings?.approval ?? 'manual', settings?.scheduleChanges ?? 'review'];
}
const reviewLabels = ['Estabelecimento', 'Fuso horário', 'E-mail', 'Telefone', 'Endereço', 'Cor', 'Abertura', 'Fechamento', 'Intervalo (minutos)', 'Modalidade', 'Aprovação', 'Mudanças de escala'];
const reviewFields = ['name', 'timeZone', 'email', 'phone', 'address', 'color', 'opensAt', 'closesAt', 'bufferMinutes', 'careMode', 'approval', 'scheduleChanges'];
const reviewValue = (value: string) => ({ particular: 'Particular', insurance: 'Convênio', both: 'Particular e convênio', manual: 'Confirmação pela equipe', automatic: 'Confirmação automática', review: 'Exige revisão', immediate: 'Imediata', blocked: 'Bloqueada' })[value] ?? (value || 'Não informado');

async function prepareLogo(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3_000_000) throw new Error('Use uma imagem JPEG, PNG ou WebP de até 3 MB.');
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 160 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('O navegador não conseguiu preparar a imagem.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL('image/webp', 0.65);
    if (!encoded.startsWith('data:image/webp;') || encoded.length > 18200) throw new Error('Use uma imagem de logotipo mais simples.');
    return encoded;
  } finally { image.close(); }
}

export function ClinicSettingsPanel({ organizationId, onSaved, onDirtyChange }: {
  organizationId: string; onSaved: (details: { id: string; name: string; timeZone: string }) => Promise<void>;
  onDirtyChange: (state: { dirty: boolean; busy: boolean }) => void;
}) {
  const [data, setData] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<string | null>();
  const [category, setCategory] = useState<SettingsCategory>('identity');
  const [conflict, setConflict] = useState(false);
  const [reload, setReload] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [dirtyCategories, setDirtyCategories] = useState<Set<string>>(new Set());
  const [latest, setLatest] = useState<Profile | null>(null);
  const [draft, setDraft] = useState<FormData | null>(null);
  const [reviewedVersion, setReviewedVersion] = useState<string | null>(null);
  const formElement = useRef<HTMLFormElement>(null);
  useEffect(() => { onDirtyChange({ dirty, busy }); }, [dirty, busy, onDirtyChange]);
  useEffect(() => () => onDirtyChange({ dirty: false, busy: false }), [onDirtyChange]);
  const path = '/organizations/' + organizationId + '/clinic/settings';
  useEffect(() => {
    const control = new AbortController();
    void request<Profile>(path, 'GET', undefined, control.signal).then(result=>{if(!control.signal.aborted)setData(result);})
      .catch((failure) => { if (!control.signal.aborted) setError(failureMessage(failure)); });
    return () => control.abort();
  }, [path,reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!data || conflict) return;
    const invalid=event.currentTarget.querySelector<HTMLInputElement|HTMLSelectElement>('input:invalid, select:invalid');
    if(invalid){
      const group=invalid.closest<HTMLFieldSetElement>('fieldset[data-category]');
      if(group)setCategory(group.dataset['category'] as SettingsCategory);
      requestAnimationFrame(()=>{invalid.focus();invalid.reportValidity();});return;
    }
    const fields = new FormData(event.currentTarget);
    setDraft(fields);
    const read = (key: string) => String(fields.get(key) ?? '').trim();
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await request<{ organization: { id: string; name: string; timeZone: string }; profile: Profile }>(path, 'PUT', {
        expectedVersion:reviewedVersion ?? data.version,
        name: read('name'), timeZone: read('timeZone'), email: read('email') || null, phone: read('phone') || null,
        address: read('address') || null, accentColor: fields.has('brand') ? read('color') : null, logoImage: logo,
        opensAt: read('opensAt'), closesAt: read('closesAt'), bufferMinutes: Number(read('bufferMinutes')),
        careMode: read('careMode'), approval: read('approval'), scheduleChanges: read('scheduleChanges'),
      });
      setData(result.profile); setLogo(undefined); setDirty(false); setDirtyCategories(new Set()); setReviewedVersion(null); setLatest(null);
      setNotice('Configurações salvas.');
      try { await onSaved(result.organization); }
      catch { setError('As configurações foram salvas, mas não foi possível atualizar o ambiente. Reabra a clínica.'); }
    } catch (failure) { if(failure instanceof ApiError && failure.code==='stale_clinic_profile'){setConflict(true);setLatest(null);}setError(failureMessage(failure)); }
    finally { setBusy(false); }
  }

  async function consultLatest() {
    if (formElement.current) setDraft(new FormData(formElement.current));
    setBusy(true);
    try { setLatest(await request<Profile>(path)); }
    catch (failure) { setError(failureMessage(failure)); }
    finally { setBusy(false); }
  }
  const comparison = latest ? profileValues(latest).map((current, index) => ({
    field: reviewFields[index]!, label: reviewLabels[index], current,
    draft: index === 5 && !draft?.has('brand') ? 'Padrão' : String(draft?.get(reviewFields[index]!) ?? ''),
  })) : [];
  const changed = comparison.filter(row => row.draft !== row.current);
  const compareRow = (row: typeof comparison[number]) => <div key={row.field}><dt>{row.label}</dt><dd>Rascunho: {reviewValue(row.draft)} · Atual: {reviewValue(row.current)}</dd></div>;

  return <section className="clinic-section" aria-label="Configurações do estabelecimento">
    <h3>Configurações do estabelecimento</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {conflict&&<section aria-label="Revisar configurações concorrentes" className="settings-conflict"><p>Seu rascunho foi preservado nesta tela. Consulte a versão atual para revisar, ou recarregue para descartar.</p>
      <button type="button" className="secondary" disabled={busy} onClick={() => void consultLatest()}>Consultar configurações atuais sem descartar</button>
      {latest && <><p>{changed.length ? 'Campos diferentes da versão atual:' : 'Os campos do formulário coincidem com a versão consultada.'}</p>
        <dl className="patient-comparison">{changed.map(compareRow)}</dl>
        <details><summary>Conferir todos os campos ({comparison.length})</summary><dl className="patient-comparison">{comparison.map(compareRow)}</dl></details>
        <p>Logotipo atual: {latest.settings?.logoImage ? 'Configurado' : 'Não configurado'}. Seu envio: {logo === undefined ? 'Preservar o logotipo atual no servidor' : logo === null ? 'Remover logotipo' : 'Substituir pela imagem preparada'}.</p>
        <p>Revise os campos nas quatro categorias antes de salvar. Todos os valores do formulário serão enviados; não há mesclagem automática.</p>
        <button type="button" className="secondary" disabled={busy} onClick={() => { setReviewedVersion(latest.version); setConflict(false); setLatest(null); setError(''); setNotice('Versão consultada adotada. Revise seu rascunho e salve quando estiver pronto.'); }}>Revisei e quero continuar com meu rascunho</button></>}
      <button type="button" className="secondary" disabled={busy} onClick={()=>{setData(null);setLogo(undefined);setDirty(false);setDirtyCategories(new Set());setLatest(null);setReviewedVersion(null);setError('');setNotice('');setConflict(false);setReload(value=>value+1);}}>Recarregar configurações</button></section>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {!data&&!error&&<p role="status">Carregando configurações…</p>}
    {data && <><nav className="settings-categories" aria-label="Categorias de configurações">{settingsCategories.map(([id,label])=><button key={id} type="button" className="secondary" disabled={busy} aria-label={label} data-dirty={dirtyCategories.has(id)} aria-pressed={category===id} onClick={()=>setCategory(id)}>{label}{dirtyCategories.has(id) && <span aria-hidden="true"> · Rascunho</span>}</button>)}</nav>
    <form ref={formElement} key={data.version} className="clinic-form settings-form" noValidate aria-label="Editar configurações do estabelecimento" onChange={event=>{setDraft(new FormData(event.currentTarget));setDirty(true);setNotice('');const field=(event.target as HTMLElement).closest<HTMLElement>('fieldset[data-category]')?.dataset['category'];if(field)setDirtyCategories(current=>new Set([...current,field]));}} onSubmit={(event) => void save(event)}>
      <fieldset data-category="identity" disabled={busy} hidden={category!=='identity'}><legend>Identidade</legend><p>Nome e marca exibidos no ambiente e no agendamento público.</p>
      <label>Nome do estabelecimento<input name="name" minLength={2} maxLength={120} defaultValue={data.name} required /></label>

      <div className="agenda-heading">
        <label><input type="checkbox" name="brand" defaultChecked={Boolean(data.settings?.accentColor)} /> Usar cor personalizada</label>
        <label>Cor do estabelecimento<input name="color" type="color" defaultValue={data.settings?.accentColor ?? '#066773'} /></label>
      </div>
      <div className="clinic-logo-settings">
        {(logo === undefined ? data.settings?.logoImage : logo) && <img className="clinic-logo" src={(logo === undefined ? data.settings?.logoImage : logo) ?? undefined} alt="Prévia do logotipo" />}
        <label>Logotipo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          setBusy(true); setError('');
          void prepareLogo(file).then(setLogo).catch((failure) => {
            setError(failure instanceof Error ? failure.message : 'Não foi possível ler a imagem.');
          }).finally(() => setBusy(false));
        }} /></label>
        <button type="button" className="secondary" disabled={busy} onClick={() => {setLogo(null);setDirty(true);setDirtyCategories(current=>new Set([...current,'identity']));setNotice('');}}>Remover logotipo</button>
      </div>
      </fieldset>
      <fieldset data-category="contact" disabled={busy} hidden={category!=='contact'}><legend>Contato</legend><p>Informações administrativas do estabelecimento.</p>
      <label>Endereço<input name="address" defaultValue={data.settings?.address ?? ''} minLength={3} maxLength={250} /></label>
      <label>E-mail de contato<input name="email" type="email" defaultValue={data.settings?.contactEmail ?? ''} maxLength={254} /></label>
      <label>Telefone de contato<input name="phone" type="tel" defaultValue={data.settings?.contactPhone ?? ''} minLength={8} maxLength={24} /></label>
      </fieldset>
      <fieldset data-category="agenda" disabled={busy} hidden={category!=='agenda'}><legend>Agenda</legend><p>O fuso e o funcionamento respeitam os atendimentos já confirmados.</p>
      <label>Fuso horário do estabelecimento<input name="timeZone" defaultValue={data.timeZone} maxLength={64} required /></label>
      <div className="agenda-heading">
        <label>Abertura<input name="opensAt" type="time" defaultValue={data.settings?.opensAt.slice(0, 5) ?? '08:00'} required /></label>
        <label>Fechamento<input name="closesAt" type="time" defaultValue={data.settings?.closesAt.slice(0, 5) ?? '17:00'} required /></label>
        <label>Intervalo após atendimento (minutos)<input name="bufferMinutes" type="number" min={0} max={120} defaultValue={data.settings?.bufferMinutes ?? 0} required /></label>
      </div>
      </fieldset>
      <fieldset data-category="rules" disabled={busy} hidden={category!=='rules'}><legend>Regras de atendimento</legend><p>Defina a modalidade e como a equipe aprova reservas e mudanças de escala.</p>
      <label>Modalidade do atendimento<select name="careMode" defaultValue={data.settings?.careMode ?? 'particular'}>
        <option value="particular">Particular</option><option value="insurance">Convênio</option><option value="both">Particular e convênio</option>
      </select></label>
      <label>Aprovação de reservas pelo link público<select name="approval" defaultValue={data.settings?.approval ?? 'manual'}>
        <option value="manual">Confirmação pela equipe</option><option value="automatic">Confirmação automática</option>
      </select></label>
      <label>Mudanças na escala profissional<select name="scheduleChanges" defaultValue={data.settings?.scheduleChanges ?? 'review'}>
        <option value="review">Exigem revisão</option><option value="immediate">Aplicadas imediatamente</option><option value="blocked">Bloqueadas</option>
      </select></label>
      </fieldset>
      <p className="result-count">Salvar aplica as alterações das quatro categorias.</p>
      {dirty&&<p role="status" className="settings-dirty">Alterações ainda não salvas.</p>}
      <button type="submit" disabled={busy||conflict}>Salvar configurações</button>
    </form></>}
  </section>;
}

type Window = { id: string; professionalId: string | null; type: 'hours' | 'block'; day: string | null; weekday: number | null;
  beginsAt: string; endsAt: string; reason: string };
const days = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

export function WorkWindows({ path, day, professionals, canConfigure, onSaved }: {
  path: string; day: string; professionals: { id: string; name: string }[]; canConfigure: boolean; onSaved: () => void;
}) {
  const [rows, setRows] = useState<Window[] | null>(null);
  const [type, setType] = useState<'block' | 'hours'>('block');
  const [weekday, setWeekday] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const base = path + '/windows';

  useEffect(() => {
    const control = new AbortController();
    void request<Window[]>(base + '?day=' + day, 'GET', undefined, control.signal).then(setRows)
      .catch((failure) => { if (!control.signal.aborted) setError(failureMessage(failure)); });
    return () => control.abort();
  }, [base, day]);

  async function change(operation: () => Promise<unknown>) {
    setError(''); setBusy(true);
    try {
      await operation();
      setRows(await request<Window[]>(base + '?day=' + day));
      onSaved();
    } catch (failure) { setError(failureMessage(failure)); }
    finally { setBusy(false); }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void change(() => request(base, 'POST', {
      day: weekday ? null : day, weekday: weekday ? Number(weekday) : null, professionalId: fields.get('professionalId') || null,
      type, beginsAt: fields.get('beginsAt'), endsAt: fields.get('endsAt'), reason: fields.get('reason'),
    }));
  }

  return <section className="clinic-section" aria-label="Intervalos e exceções">
    <h4>Intervalos e exceções</h4>
    {error && <p className="error" role="alert">{error}</p>}
    {rows?.length === 0 && <p>Nenhum intervalo ou horário excepcional aplicável ao dia.</p>}
    {!!rows?.length && <ul className="organization-list">{rows.map((row) => <li key={row.id}><div>
      <strong>{row.beginsAt.slice(0, 5)}–{row.endsAt.slice(0, 5)} · {row.type === 'hours' ? 'Horário excepcional' : 'Intervalo'}</strong>
      <span>{row.weekday ? days[row.weekday - 1] + ' semanal' : 'Dia selecionado'} · {
        row.professionalId ? professionals.find((p) => p.id === row.professionalId)?.name ?? 'Profissional' : 'Clínica inteira'
      }</span><span>{row.reason}</span></div>
      {canConfigure && <button type="button" disabled={busy} onClick={() => void change(() => request(base + '/' + row.id, 'DELETE'))}>Remover intervalo ou exceção</button>}
    </li>)}</ul>}
    {canConfigure && <details><summary>Adicionar intervalo ou horário excepcional</summary>
      <form className="clinic-form" onSubmit={save}>
        <label>Tipo da regra<select value={type} onChange={(event) => { setType(event.target.value as typeof type); setWeekday(''); }}>
          <option value="block">Intervalo sem atendimento</option><option value="hours">Horário excepcional de um profissional</option>
        </select></label>
        {type === 'block' && <label>Aplicar em<select value={weekday} onChange={(event) => setWeekday(event.target.value)}>
          <option value="">Dia selecionado na agenda</option>
          {days.map((name, index) => <option key={name} value={index + 1}>{name} semanal</option>)}
        </select></label>}
        <label>Profissional do intervalo ou exceção<select name="professionalId" required={type === 'hours'}>
          <option value="">{type === 'hours' ? 'Selecione' : 'Clínica inteira'}</option>
          {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <label>Início do intervalo<input name="beginsAt" type="time" required /></label>
        <label>Fim do intervalo<input name="endsAt" type="time" required /></label>
        <label>Motivo do intervalo ou exceção<input name="reason" minLength={2} maxLength={120} required /></label>
        <button type="submit" disabled={busy}>Salvar intervalo ou exceção</button>
      </form>
    </details>}
  </section>;
}
