import { useEffect, useState } from 'react';
import { request } from './api.js';
import type { Organization } from './api.js';
import { noticeDestination } from './clinic.js';
import type { ClinicMode } from './clinic.js';
import type { NoticeCategory } from './communication.js';
import { NoticePanel } from './communication.js';

const categories: { id: NoticeCategory; name: string }[] = [
  { id: 'reception', name: 'Recepção' }, { id: 'agenda', name: 'Agenda' },
  { id: 'schedule', name: 'Horários da equipe' }, { id: 'chat', name: 'Chat' },
  { id: 'finance', name: 'Financeiro' }, { id: 'reports', name: 'Relatórios' },
  { id: 'commercial', name: 'Administração' },
];
const eventNames: Record<string, string> = {
  'appointment.booked': 'Agendamento confirmado', 'appointment.requested': 'Pedido de agendamento',
  'appointment.approved': 'Pedido aprovado', 'appointment.cancelled': 'Agendamento cancelado',
  'return.requested': 'Retorno solicitado', 'reception.arrived': 'Paciente chegou',
  'chat.message': 'Nova mensagem', 'report.generated': 'Relatório mensal disponível',
  'clinic.schedule.requested': 'Mudança de horário solicitada', 'clinic.schedule.decided': 'Mudança de horário decidida',
  'clinic.schedule.extra.requested': 'Disponibilidade solicitada', 'clinic.schedule.extra.decided': 'Disponibilidade decidida',
};
type Item = { id: string; organizationId: string; organizationName: string; category: NoticeCategory; event: string;
  resourceId: string; createdAt: string; readAt: string | null };
type Page = { items: Item[]; matched: number; unread: number; page: number; hasNext: boolean };

export function HubNotices({ organizations, initialOrganizationId, onOpen }: {
  organizations: Organization[] | null; initialOrganizationId: string;
  onOpen: (organization: Organization, destination: { mode: ClinicMode; resource: string }) => void;
}) {
  const [organizationId, setOrganizationId] = useState(initialOrganizationId);
  const [category, setCategory] = useState<NoticeCategory | ''>('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const control = new AbortController();
    setResult(null);
    const query = new URLSearchParams({ page: String(page) });
    if (organizationId) query.set('organizationId', organizationId);
    if (category) query.set('category', category);
    request<Page>('/account/notices?' + query, 'GET', undefined, control.signal).then(value => {
      if (!control.signal.aborted) setResult(value);
    }).catch(() => { if (!control.signal.aborted) setError('Não foi possível carregar as notificações.'); });
    return () => control.abort();
  }, [organizationId, category, page, version]);
  async function markRead(item: Item) {
    setError('');
    try {
      await request('/organizations/' + item.organizationId + '/notices/read', 'PATCH', { id: item.id });
      setVersion(value => value + 1);
    } catch { setError('Não foi possível marcar a notificação como lida.'); }
  }
  return <section className="hub-notices-page" aria-label="Central de notificações pessoais">
    <p className="eyebrow">Aurora Hub · Sua conta</p><h1>Notificações</h1>
    <p>Histórico autorizado dos seus estabelecimentos.</p>
    <div className="hub-notice-filters"><label>Estabelecimento<select value={organizationId} onChange={event => { setOrganizationId(event.target.value); setPage(1); }}>
      <option value="">Todos os disponíveis</option>{organizations?.filter(item => item.status === 'active' && item.products.includes('vista-saude')).map(item =>
        <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Categoria<select value={category} onChange={event => { setCategory(event.target.value as NoticeCategory | ''); setPage(1); }}>
        <option value="">Todas</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
    {organizationId && organizations?.some(item => item.id === organizationId && item.products.includes('vista-saude')) &&
      <NoticePanel key={organizationId} organizationId={organizationId} preferencesOnly />}
    {error && <p className="error" role="alert">{error} <button type="button" onClick={() => { setError(''); setVersion(value => value + 1); }}>Tentar novamente</button></p>}
    {!result && !error && <p role="status">Carregando notificações…</p>}
    {result && <><p className="hub-notice-count">{result.unread} não lidas · {result.matched} registros nesta seleção</p>
      {result.items.length === 0 && <p>Nenhuma notificação encontrada.</p>}
      <ul className="hub-notice-list">{result.items.map(item => <li key={item.id} className={item.readAt ? '' : 'hub-unread'}>
        <div><strong>{eventNames[item.event] ?? categories.find(value => value.id === item.category)?.name ?? 'Notificação'}</strong>
          <span>{item.organizationName} · {new Date(item.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
        <div className="clinic-actions">{!item.readAt && <button type="button" className="secondary" onClick={() => void markRead(item)}>Marcar como lida</button>}
          <button type="button" onClick={() => {
            const organization = organizations?.find(value => value.id === item.organizationId);
            if (!organization) return;
            if (!item.readAt) void markRead(item);
            onOpen(organization, { mode: noticeDestination[item.category], resource: item.resourceId });
          }}>Abrir na clínica</button></div>
      </li>)}</ul>
      <div className="hub-notice-pages"><span>Página {page}</span>
        {page > 1 && <button type="button" className="secondary" onClick={() => setPage(value => value - 1)}>Anterior</button>}
        {result.hasNext && <button type="button" className="secondary" onClick={() => setPage(value => value + 1)}>Próxima</button>}</div>
    </>}
  </section>;
}
