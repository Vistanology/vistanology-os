import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';

type Option = { id: string; name: string };
type Rule = {
  planId: string; professionalId: string; serviceId: string; amountCents: number;
  expectedDays: number; authorizationRequired: boolean; active: boolean;
};
type Catalog = {
  providers: Option[]; plans: (Option & { provider: string })[]; rules: Rule[];
  services: Option[]; professionals: Option[]; links: { serviceId: string; professionalId: string }[];
};

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
function cents(input: string) {
  const [whole, decimals] = input.split('.');
  return Number(whole) * 100 + Number((decimals ?? '').padEnd(2, '0'));
}

export function InsurancePanel({ organizationId }: { organizationId: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [service, setService] = useState('');
  const [search, setSearch] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('');
  const [editing, setEditing] = useState<Rule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const base = '/organizations/' + organizationId + '/insurance';

  useEffect(() => {
    const controller = new AbortController();
    request<Catalog>(base, 'GET', undefined, controller.signal).then(setCatalog)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar os convênios.'); });
    return () => controller.abort();
  }, [base]);

  async function save(event: FormEvent<HTMLFormElement>, type: 'providers' | 'plans' | 'eligibility') {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = type === 'providers' ? { name: data.get('name') } : type === 'plans'
      ? { providerId: data.get('providerId'), name: data.get('name') }
      : {
        planId: data.get('planId'), serviceId: data.get('serviceId'), professionalId: data.get('professionalId'),
        amountCents: cents(String(data.get('amount'))), expectedDays: Number(data.get('expectedDays')),
        authorizationRequired: data.has('authorizationRequired'), active: data.has('active'),
      };
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await request(base + '/' + type, type === 'eligibility' ? 'PUT' : 'POST', input);
      form.reset();
      if (type !== 'providers') { const disclosure = form.closest('details'); if (disclosure) disclosure.open = false; }
      if (type === 'eligibility') { setEditing(null); setService(''); setSelectedPlan(String(data.get('planId'))); }
      setCatalog(await request<Catalog>(base));
      setSuccess('Configuração de convênio salva.');
    } catch {
      setError('Não foi possível salvar. Confira os campos e o vínculo entre profissional e serviço.');
    } finally {
      setBusy(false);
    }
  }

  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const activeCounts = new Map<string, number>();
  for (const rule of catalog?.rules ?? []) if (rule.active) activeCounts.set(rule.planId, (activeCounts.get(rule.planId) ?? 0) + 1);
  const matchingProviders = catalog?.providers.filter(provider => normalize(provider.name).includes(normalize(search)) || catalog.plans.some(plan => plan.provider === provider.name && normalize(plan.name).includes(normalize(search))));
  const matches = catalog?.professionals.filter((person) =>
    catalog.links.some((link) => link.professionalId === person.id && link.serviceId === service));
  return <section className="clinic-section" aria-label="Convênios">
    <h3>Convênios</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {success && <p className="notice" role="status">{success}</p>}
    {!catalog && !error && <p role="status">Carregando convênios…</p>}
    <p className="result-count">Regras administrativas cadastradas pela clínica. Confira elegibilidade e autorizações com a operadora.</p>
    {!!catalog?.providers.length && <label className="insurance-search">Buscar operadora ou plano<input type="search" value={search} disabled={busy || Boolean(editing)} onChange={event => { setSearch(event.target.value); setSelectedPlan(''); }} /></label>}
    {catalog && <div className="insurance-workspace"><div className="insurance-directory" aria-label="Operadoras e planos">
      {matchingProviders?.length === 0 && <p>Nenhum convênio encontrado.</p>}
      {matchingProviders?.map(provider => {
        const plans = catalog.plans.filter(plan => plan.provider === provider.name && (normalize(provider.name).includes(normalize(search)) || normalize(plan.name).includes(normalize(search))));
        return <section className="insurance-provider" key={provider.id}><h4>{provider.name}<small>{plans.length} {plans.length === 1 ? 'plano' : 'planos'}</small></h4>
          {!plans.length && <p className="result-count">Nenhum plano cadastrado.</p>}
          <ul aria-label={'Planos de ' + provider.name}>{plans.map(plan => <li key={plan.id}><button type="button" className="insurance-plan-button" disabled={busy || Boolean(editing)} aria-pressed={selectedPlan === plan.id} onClick={() => setSelectedPlan(plan.id)}>
            <strong>{plan.name}</strong><small>{activeCounts.get(plan.id) ?? 0} {activeCounts.get(plan.id) === 1 ? 'condição ativa' : 'condições ativas'}</small>
          </button></li>)}</ul>
        </section>;
      })}
    </div>
    <section className="insurance-plan-detail" aria-label="Condições do plano"><h4>{catalog.plans.find(plan => plan.id === selectedPlan)?.name ?? 'Selecione um plano'}</h4>
      {selectedPlan ? <><p className="result-count">{catalog.plans.find(plan => plan.id === selectedPlan)?.provider} · Procedimentos, profissionais e condições</p>
        {!catalog.rules.some(rule => rule.planId === selectedPlan) && <p>Nenhuma condição cadastrada para este plano.</p>}
      </> : <p className="result-count">Escolha um plano para consultar os procedimentos e profissionais habilitados.</p>}
    {!!catalog.rules.length && !!selectedPlan && <ul className="organization-list" aria-label="Elegibilidade cadastrada">{catalog.rules.filter(rule => rule.planId === selectedPlan).map(rule => <li key={[rule.planId, rule.serviceId, rule.professionalId].join('-')}><div>
      <strong>{catalog.services.find(item => item.id === rule.serviceId)?.name}</strong><span>{catalog.professionals.find(item => item.id === rule.professionalId)?.name}</span>
      <span>{brl.format(rule.amountCents / 100)} · Recebimento previsto em {rule.expectedDays} dias · {rule.active ? 'Ativa' : 'Inativa'}</span><span>{rule.authorizationRequired ? 'Requer autorização' : 'Sem exigência de autorização cadastrada'}</span>
    </div><button type="button" className="secondary" disabled={busy} onClick={() => { setEditing(rule); setService(rule.serviceId); }}>Editar condição</button></li>)}</ul>}
    </section></div>}
    <details className="module-disclosure"><summary>Cadastrar operadora ou plano</summary><div className="catalog-forms">
      <form onSubmit={(event) => void save(event, 'providers')}>
        <label>Nome da operadora<input name="name" minLength={2} maxLength={120} required /></label>
        <button className="primary" disabled={busy}>Adicionar operadora</button>
      </form>
      {!!catalog?.providers.length && <form onSubmit={(event) => void save(event, 'plans')}>
        <label>Operadora<select name="providerId">{catalog.providers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Nome do plano<input name="name" minLength={2} maxLength={120} required /></label>
        <button className="primary" disabled={busy}>Adicionar plano</button>
      </form>}
    </div></details>

    {!!catalog?.plans.length && !!catalog.links.length && <details open={!!editing} className="module-disclosure"><summary>{editing ? 'Editar condição de atendimento' : 'Cadastrar condição de atendimento'}</summary><form key={editing ? [editing.planId, editing.serviceId, editing.professionalId].join('-') : 'new'}
      onSubmit={(event) => void save(event, 'eligibility')} aria-label="Elegibilidade de convênio">
      <label>Plano<select name="planId" defaultValue={editing?.planId}>{catalog.plans.map((item) => <option key={item.id} value={item.id}>{item.provider} · {item.name}</option>)}</select></label>
      <label>Serviço habilitado<select name="serviceId" value={service} required onChange={(event) => setService(event.target.value)}>
        <option value="">Selecionar</option>{catalog.services.filter((item) => catalog.links.some((link) => link.serviceId === item.id))
          .map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Profissional habilitado<select name="professionalId" defaultValue={editing?.professionalId} required>
        <option value="">Selecionar</option>{matches?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Valor previsto em reais<input name="amount" type="number" step="0.01" min={0} max={100000} required
        defaultValue={editing ? (editing.amountCents / 100).toFixed(2) : ''} /></label>
      <label>Prazo previsto de recebimento em dias<input name="expectedDays" type="number" min={0} max={365} required defaultValue={editing?.expectedDays ?? 30} /></label>
      <fieldset className="choices"><legend>Condições</legend>
        <label><input type="checkbox" name="authorizationRequired" defaultChecked={editing?.authorizationRequired} />Exige autorização da operadora</label>
        <label><input type="checkbox" name="active" defaultChecked={editing?.active ?? true} />Condição ativa</label>
      </fieldset>
      <button className="primary" disabled={busy}>Salvar elegibilidade</button>
      {editing && <button type="button" className="secondary" disabled={busy} onClick={() => { setEditing(null); setService(''); }}>Cancelar edição</button>}
    </form></details>}
    {catalog?.plans.length === 0 && <p className="empty-region">Nenhum plano cadastrado. Cadastre uma operadora e seu primeiro plano para organizar o atendimento por convênio.</p>}
  </section>;
}
