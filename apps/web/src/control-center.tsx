import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { request } from './api.js';
import { PlatformPanel } from './platform.js';

type Section = 'overview' | 'organizations' | 'products' | 'contracts' | 'payments' | 'support' | 'events' | 'audit';
type Overview = {
  capturedAt: string; organizations: { total: number; active: number; suspended: number; closed: number };
  activeContracts: number; openSupport: number; administrativePaymentsCents: number;
  products: { code: string; name: string; contracts: number; enabledOrganizations: number }[];
  queue: { pending: number; scheduled: number; due: number; leased: number; retrying: number; delayed: number;
    failed: number; completed: number; inconsistent: number; oldestDueAgeSeconds: number };
};
type Row = { id: string; organizationName: string; label: string; product: string | null; status: string; at: string; amountCents: number | null };
type List = { items: Row[]; pageInfo: { page: number; matched: number; hasNext: boolean } };
const names: Record<Section, string> = { overview: 'Visão geral', organizations: 'Organizações', products: 'Produtos', contracts: 'Contratos', payments: 'Pagamentos administrativos', support: 'Suporte', events: 'Eventos operacionais', audit: 'Auditoria' };
const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
const auditLabels: Record<string, string> = {
  'platform.organization.created': 'Estabelecimento criado',
  'platform.organization': 'Situação ou categoria atualizada',
  'platform.limits': 'Limites comerciais atualizados',
  'platform.feature': 'Recurso do produto atualizado',
  'platform.contract': 'Contrato salvo',
  'platform.payment': 'Pagamento registrado',
  'platform.support': 'Solicitação de suporte atualizada',
};
const formatInstant = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function ControlCenter() {
  const [section, setSection] = useState<Section>('overview');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [list, setList] = useState<List | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (section !== 'overview' && section !== 'products' && section !== 'events') return;
    const control = new AbortController();
    request<Overview>('/platform/control', 'GET', undefined, control.signal).then(value => { if (!control.signal.aborted) setOverview(value); })
      .catch(() => { if (!control.signal.aborted) setError('Não foi possível carregar a visão global.'); });
    return () => control.abort();
  }, [section, revision]);
  useEffect(() => {
    if (!['contracts', 'payments', 'support', 'audit'].includes(section)) return;
    const control = new AbortController();
    setList(null);
    request<List>('/platform/control/search', 'POST', { section, page, search: applied }, control.signal)
      .then(value => { if (!control.signal.aborted) setList(value); })
      .catch(() => { if (!control.signal.aborted) setError('Não foi possível carregar os registros.'); });
    return () => control.abort();
  }, [section, page, applied, revision]);
  const queue = overview?.queue;
  return <div className="control-center">
    <header className="control-header"><p>Vistanology OS / Operação global</p><h1>Vistanology Control Center</h1><span>Administração comercial e operacional da plataforma</span></header>
    <div className="control-navigation">
      <button type="button" className="icon-button control-nav-arrow" aria-label="Mostrar seções anteriores"
        onClick={() => navigation.current?.scrollBy({ left: -200 })}><ChevronLeft aria-hidden="true" size={18} /></button>
      <nav ref={navigation} aria-label="Navegação do Control Center" className="control-nav">{(Object.keys(names) as Section[]).map(item =>
        <button key={item} type="button" aria-current={section === item ? 'page' : undefined} onClick={() => {
          if (section === item) return;
          setSection(item); setList(null); setPage(1); setSearch(''); setApplied(''); setError('');
        }}>{names[item]}</button>)}</nav>
      <button type="button" className="icon-button control-nav-arrow" aria-label="Mostrar próximas seções"
        onClick={() => navigation.current?.scrollBy({ left: 200 })}><ChevronRight aria-hidden="true" size={18} /></button>
    </div>
    {error && <p role="alert" className="error">{error} <button type="button" onClick={() => { setError(''); setRevision(n => n + 1); }}>Tentar novamente</button></p>}
    {!overview && !error && (section === 'overview' || section === 'products' || section === 'events') &&
      <p role="status" className="control-content">Carregando indicadores…</p>}
    {section === 'overview' && overview && <section aria-label="Visão geral da plataforma" className="control-content">
      <h2>Estado da plataforma</h2><p>Indicadores calculados em {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(overview.capturedAt))}.</p>
      <div className="control-metrics">{[
        ['Organizações', overview.organizations.total], ['Ativas', overview.organizations.active], ['Suspensas', overview.organizations.suspended],
        ['Contratos vigentes', overview.activeContracts], ['Suporte aberto', overview.openSupport],
      ].map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      <p>Pagamentos administrativos registrados: <strong>{money(overview.administrativePaymentsCents)}</strong>. Este valor soma recebimentos lançados, sem projetar receita futura.</p>
    </section>}
    {section === 'products' && overview && <section className="control-content" aria-label="Produtos da plataforma"><h2>Produtos cadastrados</h2>
      <ul className="organization-list">{overview.products.map(item => <li key={item.code}><div><strong>{item.name}</strong><span>{item.contracts} contratos registrados · {item.enabledOrganizations} organizações com acesso vigente</span></div></li>)}</ul></section>}
    {section === 'events' && queue && <section className="control-content" aria-label="Eventos operacionais"><h2>Fila transacional</h2>
      <p>Programados, disponíveis e em processamento compõem os {queue.pending} eventos pendentes. Retentativas e atrasados são subconjuntos; não devem ser somados aos anteriores.</p>
      <div className="control-metrics">{[
        ['Programados', queue.scheduled], ['Disponíveis', queue.due], ['Em processamento', queue.leased],
        ['Em retentativa', queue.retrying], ['Atrasados após 5 min', queue.delayed],
        ['Concluídos', queue.completed], ['Falhas permanentes', queue.failed],
      ].map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      <p>Idade do evento disponível mais antigo: {Math.round(queue.oldestDueAgeSeconds / 60)} minutos. Estados inconsistentes: {queue.inconsistent}.</p>
      <button type="button" className="secondary" onClick={() => setRevision(n => n + 1)}>Atualizar indicadores</button></section>}
    {section === 'organizations' && <section className="control-content" aria-label="Gestão de organizações"><PlatformPanel /></section>}
    {['contracts', 'payments', 'support', 'audit'].includes(section) && <section className="control-content" aria-label={names[section]}><h2>{names[section]}</h2>
      <form className="control-search" onSubmit={event => { event.preventDefault(); setApplied(search.trim()); setPage(1); setError(''); setRevision(n => n + 1); }}>
        <label>Buscar registros<input type="search" value={search} onChange={event => setSearch(event.target.value)} maxLength={120} /></label>
        <button className="primary" type="submit">Buscar</button>
      </form>
      {!list && !error && <p role="status">Carregando registros…</p>}
      {list && <><p>{list.pageInfo.matched} registros nesta seleção.</p>
        <ul className={section === 'audit' ? 'organization-list control-audit' : 'organization-list'}>
          {list.items.map(item => <li key={item.id}><div>
            <strong>{section === 'audit' ? auditLabels[item.label] ?? 'Operação administrativa registrada' : item.label}</strong>
            <span>{item.organizationName}{section === 'audit' ? '' : ' · ' + (item.product ?? item.status)}</span>
            <time dateTime={item.at}>{formatInstant.format(new Date(item.at))}</time>
            {item.amountCents !== null && <span>{money(item.amountCents)}</span>}
            {section === 'audit' && <details><summary>Detalhes técnicos</summary><code>{item.label}</code></details>}
          </div></li>)}
        </ul>
        {list.items.length === 0 && <p>Nenhum registro encontrado.</p>}<div className="clinic-actions"><span>Página {page}</span>{page > 1 && <button type="button" onClick={() => setPage(n => n - 1)}>Anterior</button>}{list.pageInfo.hasNext && <button type="button" onClick={() => setPage(n => n + 1)}>Próxima</button>}</div></>}
    </section>}
  </div>;
}
