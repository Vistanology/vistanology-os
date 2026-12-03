import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { currencyInput, money } from './money.js';

const categoryNames = {
  autonomo: 'Autônomo', autonomo_plus: 'Autônomo Plus', clinica_pequena: 'Clínica pequena',
  clinica_media: 'Clínica média', clinica_grande: 'Clínica grande',
} as const;
const statuses: Record<string, string> = { active: 'Ativo', suspended: 'Suspenso', closed: 'Encerrado', ended: 'Finalizado' };
const features = { 'public-booking': 'Agendamento público', 'waiting-list': 'Lista de espera', 'staff-chat': 'Chat interno' } as const;
const kinds = { setup: 'Implantação', monthly: 'Mensalidade', extra: 'Adicional' } as const;
const errorMessage = (failure: unknown) => failure instanceof ApiError ? failure.message : 'Não foi possível salvar a alteração.';
const businessDay = (value: string) => value ? new Date(value + 'T00:00:00-03:00').toISOString() : null;

type Organization = {
  id: string; name: string; slug: string; category: keyof typeof categoryNames;
  status: string; timeZone: string; users: number | null; professionals: number | null;
  features: Partial<Record<keyof typeof features, boolean>>;
};
type Product = { code: string; name: string };
type Contract = {
  id: string; product: string; status: string; enabled: boolean; startsAt: string; endsAt: string | null;
  implementationCents: number | null; monthlyCents: number | null; discountCents: number | null; notes: string | null;
};
type Detail = {
  contracts: Contract[];
  payments: { id: string; product: string; amountCents: number; kind: keyof typeof kinds; effectiveDate: string; reference: string | null }[];
  support: { id: string; title: string; status: string }[];
  audit: { id: string; action: string; actorId: string; createdAt: string }[];
};
type Summary = { truncated: boolean; organizations: Organization[]; products: Product[]; queue: { pending: number; scheduled: number; due: number; leased: number; failed: number; completed: number; oldestDueAt: string | null } };

function Categories({ selected }: { selected: keyof typeof categoryNames }) {
  return <label>Categoria comercial<select name="category" defaultValue={selected}>
    {Object.entries(categoryNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select></label>;
}

export function PlatformPanel() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [selected, setSelected] = useState('');
  const [edit, setEdit] = useState<Contract | null>(null);
  const [filter, setFilter] = useState('');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [commercialTab, setCommercialTab] = useState<'profile' | 'contracts' | 'payments' | 'support'>('profile');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const paymentKey = useRef<string | null>(null);
  const organization = summary?.organizations.find((item) => item.id === selected);
  const productLabel = (code: string) => summary?.products.find((p) => p.code === code)?.name ?? code;
  const path = '/platform/organizations';
  useEffect(() => {
    const control = new AbortController();
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ search: filter });
      if (selected) query.set('selected', selected);
      void request<Summary>('/platform?' + query, 'GET', undefined, control.signal).then(value => { if (!control.signal.aborted) setSummary(value); })
        .catch((failure) => { if (!control.signal.aborted) setError(errorMessage(failure)); });
    }, 150);
    return () => { window.clearTimeout(timer); control.abort(); };
  }, [filter, selected]);
  useEffect(() => {
    if (!selected) return;
    const control = new AbortController();
    void request<Detail>(path + '/' + selected, 'GET', undefined, control.signal).then(value => { if (!control.signal.aborted) setDetail(value); })
      .catch((failure) => { if (!control.signal.aborted) setError(errorMessage(failure)); });
    return () => control.abort();
  }, [selected]);

  async function change(body: object, creating = false) {
    setError(''); setNotice(''); setBusy(true);
    try {
      const saved = await request<{ id: string }>(path + (creating ? '' : '/' + selected), 'POST', body);
      const organizationId = creating ? saved.id : selected;
      const query = new URLSearchParams({ search: filter, selected: organizationId });
      const [next, details] = await Promise.all([request<Summary>('/platform?' + query), request<Detail>(path + '/' + organizationId)]);
      setSummary(next); setDetail(details); setSelected(organizationId); setDirectoryPage(1); setNotice('Alteração registrada.');
      return true;
    } catch (failure) { setError(errorMessage(failure)); return false; }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const string = (key: string) => String(data.get(key) ?? '');
    const number = (key: string) => string(key) ? Number(string(key)) : null;
    const price = (key: string) => currencyInput(data.get(key)) ?? 0;
    if (action === 'organization-new') {
      if (await change({ name: string('name'), slug: string('slug'), ownerEmail: string('ownerEmail'),
        category: string('category'), timeZone: string('timeZone') }, true)) {
        form.reset();
        const disclosure = form.closest('details');
        if (disclosure) disclosure.open = false;
        setEdit(null);
        setCommercialTab('contracts');
      }
    } else if (action === 'organization') {
      await change({ type: action, status: string('status'), category: string('category') });
    } else if (action === 'limits') {
      await change({ type: action, users: number('users'), professionals: number('professionals') });
    } else if (action === 'contract') {
      if (await change({ type: action, contractId: edit?.id ?? null, product: string('product'), status: string('status'),
        startsAt: businessDay(string('startsAt')), endsAt: businessDay(string('endsAt')), enabled: data.has('enabled'),
        implementationCents: price('implementation'), monthlyCents: price('monthly'), discountCents: price('discount'),
        notes: string('notes') || null })) { setEdit(null); form.reset(); }
    } else if (action === 'payment') {
      const contract = detail?.contracts.find((item) => item.id === string('contractId'));
      if (!contract) return;
      paymentKey.current ??= crypto.randomUUID();
      if (await change({ type: action, contractId: contract.id, product: contract.product, amountCents: price('amount'),
        kind: string('kind'), effectiveDate: string('effectiveDate'), reference: string('reference') || null,
        key: paymentKey.current })) { paymentKey.current = null; form.reset(); }
    }
  }

  return <section aria-label="Administração da Vistanology">
    <h1>Administração Vistanology</h1>
    <p>Estabelecimentos, produtos contratados e operação da plataforma.</p>
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {summary && <div className="clinic-measures">
      <div><strong>{summary.organizations.length}</strong><span>Estabelecimentos exibidos</span></div>
      <div><strong>{summary.queue.scheduled}</strong><span>Programados para o futuro</span></div>
      <div><strong>{summary.queue.due}</strong><span>Disponíveis para processamento</span></div>
      <div><strong>{summary.queue.leased}</strong><span>Em processamento</span></div>
      <div><strong>{summary.queue.failed}</strong><span>Falhas definitivas</span></div>
    </div>}
    <details className="platform-create"><summary>Novo estabelecimento</summary>
      <form className="clinic-form" onSubmit={(event) => void submit(event, 'organization-new')}>
        <label>Nome do estabelecimento<input name="name" required minLength={2} maxLength={120} /></label>
        <label>Identificador público<input name="slug" required minLength={3} maxLength={60} pattern={'[a-z0-9]+(?:-[a-z0-9]+)*'} /></label>
        <label>E-mail verificado do proprietário<input name="ownerEmail" type="email" required maxLength={254} /></label>
        <Categories selected="clinica_pequena" />
        <label>Fuso horário<select name="timeZone">{['America/Sao_Paulo', 'America/Manaus', 'America/Belem', 'America/Fortaleza',
          'America/Recife', 'America/Cuiaba', 'America/Campo_Grande', 'America/Porto_Velho', 'America/Rio_Branco', 'America/Noronha'].map((zone) =>
          <option key={zone}>{zone}</option>)}</select></label>
        <button type="submit" disabled={busy}>Criar estabelecimento suspenso</button>
      </form>
    </details>
    <p className="notice">Integrações externas em simulação local. Processado não significa entregue a um destinatário real.{summary?.queue.oldestDueAt && <> Evento disponível mais antigo: {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(summary.queue.oldestDueAt))}.</>}</p>
    <div className="platform-workspace"><aside className="platform-directory"><label className="platform-directory-search">Buscar estabelecimento<input type="search" value={filter} onChange={(event) => { setFilter(event.target.value); setDirectoryPage(1); }} /></label>
    {summary?.truncated && <p className="notice">Exibindo até 500 estabelecimentos. Use o nome ou identificador público para encontrar os demais.</p>}
    <ul className="organization-list">
      {summary?.organizations.slice((directoryPage - 1) * 20, directoryPage * 20)
        .map((item) => <li key={item.id}>
          <div><strong>{item.name}</strong><span>{categoryNames[item.category]} · {statuses[item.status]}</span></div>
          <button type="button" aria-label={'Gerenciar ' + item.name} disabled={busy || selected === item.id}
            onClick={() => { setDetail(null); setEdit(null); setNotice(''); setError(''); setDirectoryPage(1); setCommercialTab('profile'); setSelected(item.id); }}>Gerenciar</button>
        </li>)}
    </ul>
    {summary && summary.organizations.length > 20 && <div className="directory-pagination">
      <button type="button" className="secondary" disabled={directoryPage === 1} onClick={() => setDirectoryPage((value) => value - 1)}>Anterior</button>
      <span>{directoryPage} / {Math.ceil(summary.organizations.length / 20)}</span>
      <button type="button" className="secondary" disabled={directoryPage * 20 >= summary.organizations.length} onClick={() => setDirectoryPage((value) => value + 1)}>Próxima</button>
    </div>}</aside>
    {!selected && <div className="platform-empty"><h2>Gestão da plataforma</h2><p>Busque e selecione um estabelecimento para administrar seus produtos, contratos e suporte.</p></div>}
    {organization && detail && <section className="clinic-section" aria-label="Dados comerciais" key={organization.id}>
      <header className="platform-selection">
        <h2>{organization.name}</h2>
        <p>{categoryNames[organization.category]} · {statuses[organization.status]} · {organization.slug}</p>
      </header>
      <nav className="module-tabs" aria-label="Gestão comercial">{([['profile', 'Cadastro e recursos'], ['contracts', 'Contratos'], ['payments', 'Pagamentos'], ['support', 'Suporte']] as const).map(([id, label]) => <button type="button" key={id} aria-pressed={commercialTab === id} onClick={() => setCommercialTab(id)}>{label}</button>)}</nav>
      {commercialTab === 'profile' && <div className="commercial-pane"><form className="clinic-form" onSubmit={(event) => void submit(event, 'organization')}>
        <Categories selected={organization.category} />
        <label>Situação<select name="status" defaultValue={organization.status}>
          <option value="active">Ativo</option><option value="suspended">Suspenso</option><option value="closed">Encerrado</option>
        </select></label>
        <button type="submit" disabled={busy}>Salvar situação</button>
      </form>
      <h3>Limites e recursos</h3>
      <form className="clinic-form" onSubmit={(event) => void submit(event, 'limits')}>
        <label>Limite de usuários<input name="users" type="number" min={1} max={10000} defaultValue={organization.users ?? ''} /></label>
        <label>Limite de profissionais<input name="professionals" type="number" min={1} max={10000} defaultValue={organization.professionals ?? ''} /></label>
        <p>Deixe vazio para manter o recurso sem limite contratual.</p>
        <button type="submit" disabled={busy}>Salvar limites</button>
      </form>
      {Object.entries(features).map(([name, label]) => <label key={name}>
        <input type="checkbox" checked={organization.features[name as keyof typeof features] ?? true} disabled={busy}
          onChange={(event) => void change({ type: 'feature', name, enabled: event.target.checked })} /> {label}
      </label>)}

      </div>}
      {commercialTab === 'contracts' && <div className="commercial-pane"><h3>Contratos por produto</h3>
      <ul className="organization-list">{detail.contracts.map((item) => <li key={item.id}><div>
        <strong>{productLabel(item.product)}</strong><span>{statuses[item.status]} · {item.enabled ? 'Produto habilitado' : 'Produto desabilitado'}</span>
        <span>Mensalidade {money(item.monthlyCents)} · Implantação {money(item.implementationCents)}</span>
      </div><button type="button" disabled={busy} onClick={() => setEdit(item)}>Editar contrato</button></li>)}</ul>
      <form key={edit?.id ?? 'new-contract'} className="clinic-form" onSubmit={(event) => void submit(event, 'contract')}>
        <h4>{edit ? 'Editar contrato' : 'Novo contrato'}</h4>
        <label>Produto<select name="product" defaultValue={edit?.product ?? 'vista-saude'}>
          {summary?.products.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select></label>
        <label>Estado do contrato<select name="status" defaultValue={edit?.status ?? 'active'}>
          <option value="active">Ativo</option><option value="suspended">Suspenso</option><option value="ended">Finalizado</option>
        </select></label>
        <label>Início<input name="startsAt" type="date" required defaultValue={edit?.startsAt.slice(0, 10) ?? new Date().toISOString().slice(0, 10)} /></label>
        <label>Fim<input name="endsAt" type="date" defaultValue={edit?.endsAt?.slice(0, 10) ?? ''} /></label>
        <label>Taxa de implantação em reais<input name="implementation" type="number" min={0} step="0.01" defaultValue={(edit?.implementationCents ?? 0) / 100} /></label>
        <label>Mensalidade em reais<input name="monthly" type="number" min={0} step="0.01" defaultValue={(edit?.monthlyCents ?? 0) / 100} /></label>
        <label>Desconto mensal em reais<input name="discount" type="number" min={0} step="0.01" defaultValue={(edit?.discountCents ?? 0) / 100} /></label>
        <label>Observação comercial<input name="notes" maxLength={180} defaultValue={edit?.notes ?? ''} /></label>
        <label><input name="enabled" type="checkbox" defaultChecked={edit?.enabled ?? false} /> Habilitar produto</label>
        <button type="submit" disabled={busy}>Salvar contrato</button>
        {edit && <button type="button" className="secondary" onClick={() => setEdit(null)}>Voltar ao novo contrato</button>}
      </form>

      </div>}
      {commercialTab === 'payments' && <div className="commercial-pane"><h3>Pagamentos de assinatura</h3>
      <ul className="organization-list">{detail.payments.map((item) => <li key={item.id}><div><strong>{money(item.amountCents)} · {kinds[item.kind]}</strong>
        <span>{productLabel(item.product)} · {item.effectiveDate}</span>{item.reference && <span>{item.reference}</span>}
      </div></li>)}</ul>
      {detail.contracts.length > 0 && <form className="clinic-form" onChange={() => { paymentKey.current = null; }}
        onSubmit={(event) => void submit(event, 'payment')}>
        <label>Contrato<select name="contractId" required>
          {detail.contracts.map((item) => <option key={item.id} value={item.id}>{productLabel(item.product)} · {item.startsAt.slice(0, 10)}</option>)}
        </select></label>
        <label>Tipo de pagamento<select name="kind">{Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Valor efetivo em reais<input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <label>Data do recebimento<input name="effectiveDate" type="date" required /></label>
        <label>Referência administrativa<input name="reference" maxLength={180} /></label>
        <button type="submit" disabled={busy}>Registrar pagamento</button>
      </form>}

      </div>}
      {commercialTab === 'support' && <div className="commercial-pane"><h3>Solicitações de suporte</h3>
      {detail.support.length === 0 && <p>Nenhuma solicitação registrada.</p>}
      <ul className="organization-list">{detail.support.map((item) => <li key={item.id}><div><strong>{item.title}</strong>
        <span>{item.status === 'open' ? 'Aberta' : 'Resolvida'}</span></div>
        {item.status === 'open' && <button type="button" disabled={busy} onClick={() => void change({ type: 'support', ticketId: item.id })}>Resolver</button>}
      </li>)}</ul>
      <details><summary>Histórico comercial</summary>
        <ul className="organization-list">{detail.audit.map((item) => <li key={item.id}><div><strong>{item.action}</strong>
          <span>{new Date(item.createdAt).toLocaleString('pt-BR')} · {item.actorId}</span></div></li>)}</ul>
      </details></div>}
    </section>}
    </div>
  </section>;
}

type Subscription = Pick<Organization, 'name' | 'status' | 'users' | 'professionals' | 'features'> & {
  products: { name: string; status: string; endsAt: string | null }[];
};
const recoveryLabels = { patients: 'Cadastros de pacientes', appointments: 'Agendamentos', finance: 'Financeiro administrativo' } as const;

export function SubscriptionPanel({ organizationId, onClose }: { organizationId: string; onClose: () => void }) {
  const [data, setData] = useState<Subscription | null>(null);
  const [dataset, setDataset] = useState<keyof typeof recoveryLabels>('patients');
  const [cursor, setCursor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/organizations/' + organizationId + '/subscription';
  useEffect(() => {
    const control = new AbortController();
    void request<Subscription>(path, 'GET', undefined, control.signal).then(setData)
      .catch(() => { if (!control.signal.aborted) setError('A assinatura e a recuperação estão disponíveis para o proprietário.'); });
    return () => control.abort();
  }, [path]);

  async function recover() {
    setBusy(true); setNotice(''); setError('');
    try {
      const result = await request<{ entries: unknown[]; next: string | null }>(path + '/export?dataset=' + dataset + (cursor ? '&after=' + cursor : ''));
      const url = URL.createObjectURL(new Blob([JSON.stringify(result.entries, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'vista-saude-' + dataset + '-' + (page + 1) + '.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setCursor(result.next); setPage(page + 1);
      setNotice(result.next ? 'Parte exportada. Há mais registros.' : 'Exportação concluída.');
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  async function support(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setError(''); setNotice('');
    try {
      await request(path + '/support', 'POST', { title: new FormData(form).get('title') });
      form.reset();
      setNotice('Solicitação de suporte registrada.');
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  return <section className="clinic-section">
    <button type="button" className="secondary" onClick={onClose}>Voltar aos estabelecimentos</button>
    <h1>Assinatura e recuperação</h1>
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status" className="notice">{notice}</p>}
    {data && <>
      <h2>{data.name}</h2><p>Situação {statuses[data.status]}</p>
      <ul className="organization-list">{data.products.map((item) => <li key={item.name}><div><strong>{item.name}</strong>
        <span>{statuses[item.status]}{item.endsAt && ' · até ' + item.endsAt.slice(0, 10)}</span></div></li>)}</ul>
      <p>Usuários {data.users ?? 'sem limite contratual'} · Profissionais {data.professionals ?? 'sem limite contratual'}</p>
      <ul>{Object.entries(features).map(([key, label]) => <li key={key}>{label} · {data.features[key as keyof typeof features] === false ? 'Suspenso' : 'Habilitado'}</li>)}</ul>
      <h3>Exportação administrativa</h3>
      <label>Dados<select value={dataset} onChange={(event) => {
        setDataset(event.target.value as keyof typeof recoveryLabels); setCursor(null); setPage(0);
      }}>{Object.entries(recoveryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <button type="button" disabled={busy || (page > 0 && !cursor)} onClick={() => void recover()}>{cursor ? 'Baixar próxima parte' : 'Baixar JSON'}</button>
      <form className="clinic-form" onSubmit={(event) => void support(event)}>
        <h3>Solicitar suporte</h3>
        <label>Assunto administrativo<input name="title" maxLength={180} minLength={8} required /></label>
        <button type="submit" disabled={busy}>Registrar solicitação</button>
      </form>
    </>}
  </section>;
}
