import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { request } from './api.js';

const titles = ['Identificação', 'Especialidades', 'Atuação do proprietário', 'Estrutura da equipe', 'Modalidades', 'Configuração inicial'];
const specialties = ['Medicina', 'Odontologia', 'Fisioterapia', 'Psicologia', 'Nutrição', 'Podologia', 'Fonoaudiologia'];
const team = [
  ['reception', 'Recepcionistas'], ['professional', 'Profissionais de saúde'],
  ['manager', 'Gerentes'], ['assistant', 'Auxiliares'],
] as const;

function payload(form: FormData, step: number) {
  const field = (name: string) => String(form.get(name) ?? '').trim();
  switch (step) {
    case 1: return { step, email: field('email'), phone: field('phone'), address: field('address') };
    case 2: {
      const selections = form.getAll('specialty').map(String);
      if (field('other')) selections.push(field('other'));
      return { step, specialties: selections };
    }
    case 3: return { step, ownerPractices: field('ownerPractices') === 'yes' };
    case 4: return { step, team: Object.fromEntries(team.map(([key]) => [key, Number(field(key))])) };
    case 5: return { step, careMode: field('careMode') };
    case 6: return { step, opensAt: field('opensAt'), closesAt: field('closesAt'), approval: field('approval'), scheduleChanges: field('scheduleChanges') };
    default: throw new Error('Etapa indisponível.');
  }
}

function fields(step: number, organization: { name: string; timeZone: string }): ReactNode {
  switch (step) {
    case 1: return <>
      <p>{organization.name} · {organization.timeZone}</p>
      <label>E-mail do estabelecimento<input name="email" type="email" maxLength={254} /></label>
      <label>Telefone<input name="phone" type="tel" maxLength={40} /></label>
      <label>Endereço<input name="address" autoComplete="street-address" maxLength={240} /></label>
    </>;
    case 2: return <SpecialtyChoices />;
    case 3: return <fieldset className="choices"><legend>Você também realiza atendimentos?</legend>
      <label><input type="radio" name="ownerPractices" value="yes" required />Sim</label>
      <label><input type="radio" name="ownerPractices" value="no" required />Não</label>
    </fieldset>;
    case 4: return <>
      <p>Informe quantas pessoas você planeja convidar por função.</p>
      {team.map(([key, label]) => <label key={key}>{label}
        <input name={key} type="number" min={0} max={100} defaultValue={0} required />
      </label>)}
    </>;
    case 5: return <label>Modalidades de atendimento<select name="careMode">
      <option value="particular">Particular</option><option value="insurance">Convênio</option><option value="both">Particular e convênio</option>
    </select></label>;
    case 6: return <>
      <label>Abertura<input type="time" name="opensAt" defaultValue="08:00" required /></label>
      <label>Fechamento<input type="time" name="closesAt" defaultValue="17:00" required /></label>
      <label>Aprovação inicial de reservas<select name="approval"><option value="manual">Manual</option><option value="automatic">Automática</option></select></label>
      <label>Mudanças de horário dos profissionais<select name="scheduleChanges">
        <option value="review">Exigem aprovação</option>
        <option value="immediate">Aplicação imediata</option>
        <option value="blocked">Bloqueadas</option>
      </select></label>
    </>;
  }
  return null;
}

export function Onboarding({
  organization, step, onSaved,
}: { organization: { id: string; name: string; timeZone: string }; step: number; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (step === 2 && !data.getAll('specialty').length && !String(data.get('other') ?? '').trim()) {
      setError('Selecione ou informe pelo menos uma especialidade.');
      return;
    }
    if (step === 6 && String(data.get('opensAt')) >= String(data.get('closesAt'))) {
      setError('O horário de fechamento precisa ser posterior à abertura.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await request('/organizations/' + organization.id + '/clinic/onboarding', 'PATCH', payload(data, step));
      await onSaved();
    } catch {
      setError('Não foi possível salvar a etapa. Confira os dados e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="clinic-section" aria-labelledby="onboarding-heading">
    <ol className="setup-steps" aria-label="Etapas da configuração">
      {titles.map((title, index) => <li key={title} aria-current={index === step - 1 ? 'step' : undefined}
        data-complete={index < step - 1}>
        <span aria-hidden="true">{index < step - 1 ? '✓' : index + 1}</span>{title}
        {index < step - 1 && <span className="visually-hidden"> (salva)</span>}
      </li>)}
    </ol>
    <div className="clinic-heading"><h3 id="onboarding-heading" tabIndex={-1} ref={heading}>{titles[step - 1]}</h3><span>Etapa {step} de {titles.length}</span></div>
    <progress max={titles.length} value={step - 1} aria-label="Etapas salvas" />
    {error && <p className="error" role="alert">{error}</p>}
    <form key={step} onSubmit={save} aria-busy={busy}>
      {fields(step, organization)}
      <button className="primary" disabled={busy}>{busy ? 'Salvando…' : step === 6 ? 'Concluir configuração' : 'Salvar e continuar'}</button>
    </form>
  </section>;
}

function SpecialtyChoices() {
  const [search, setSearch] = useState('');
  const [custom, setCustom] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [draft, setDraft] = useState('');
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
  function add() {
    const value = draft.trim();
    if (value.length < 2 || value.length > 100 || custom.length >= 20) return;
    const existing = [...specialties, ...custom].find(name => normalize(name) === normalize(value));
    if (!existing) setCustom(items => [...items, value]);
    setSelected(items => new Set([...items, existing ?? value]));
    setDraft(''); setSearch('');
  }
  return <div className="specialty-picker">
    <label>Buscar especialidade<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
    <fieldset className="choices"><legend>Selecione as especialidades da clínica</legend>
      {[...specialties, ...custom].map(name => <label key={name} hidden={!normalize(name).includes(normalize(search))}>
        <input type="checkbox" name="specialty" value={name} checked={selected.has(name)} onChange={event => setSelected(items => { const next = new Set(items); if (event.target.checked) next.add(name); else next.delete(name); return next; })} />{name}
      </label>)}
    </fieldset>
    <label>Outra especialidade<input name="other" value={draft} minLength={2} maxLength={100} onChange={event => setDraft(event.target.value)} /></label>
    <button type="button" className="secondary" disabled={draft.trim().length < 2 || custom.length >= 20} onClick={add}>Incluir especialidade</button>
    <p className="result-count">Selecione várias opções. Outras especialidades serão salvas ao continuar.</p>
  </div>;
}
