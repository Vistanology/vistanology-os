import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';

type Configuration = { active: boolean; minimumNoticeMinutes: number; approvalWorkMinutes: number; selfServiceCutoffHours: number };
type Setup = {
  settings: Configuration; canPublish: boolean; slug: string;
  links: { serviceId: string; professionalId: string; publicEnabled: boolean; service: string }[];
  staff: { id: string; name: string }[];
};
type Message = { id: string; recipient: string; content: string; at: string; status: 'simulated' };

export function BookingSettings({ organizationId }: { organizationId: string }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [key, setKey] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const path = '/organizations/' + organizationId + '/public-booking';

  useEffect(() => {
    const controller = new AbortController();
    request<Setup>(path, 'GET', undefined, controller.signal).then(setSetup)
      .catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar a publicação.'); });
    return () => controller.abort();
  }, [path]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const selected = data.getAll('pair').map((pair) => {
      const [professionalId, serviceId] = String(pair).split('/');
      return { professionalId, serviceId };
    });
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request(path, 'PUT', {
        active: data.has('active'), minimumNoticeMinutes: Number(data.get('notice')),
        approvalWorkMinutes: Number(data.get('approvalMinutes')),
        selfServiceCutoffHours: Number(data.get('cutoff')), selected,
      });
      setSetup(await request<Setup>(path));
      setKey((count) => count + 1);
      setMessage('Configuração de agendamento online salva.');
    } catch {
      setError('Conclua o onboarding, confira os prazos e selecione os serviços a publicar.');
    } finally {
      setBusy(false);
    }
  }

  async function loadMessages() {
    setError('');
    try {
      setMessages(await request<Message[]>(path + '/simulated-messages'));
    } catch {
      setError('Não foi possível carregar as mensagens simuladas.');
    }
  }

  const links = setup?.links.filter((pair) => setup.staff.some((person) => person.id === pair.professionalId));
  return <section className="clinic-section" aria-label="Agendamento online">
    <h3>Agendamento online</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {!setup && !error && <p role="status">Carregando configuração…</p>}
    {setup && <form key={key + ':' + setup.settings.active} onSubmit={save}>
      {!setup.canPublish && <p>Conclua o onboarding para ativar o link público.</p>}
      {setup.canPublish && !links?.length && <p>Vincule um serviço a um profissional na agenda para publicá-lo.</p>}
      <fieldset className="choices"><legend>Publicação</legend>
        <label><input type="checkbox" name="active" defaultChecked={setup.settings.active}
          disabled={!setup.canPublish || !links?.length} />Aceitar reservas pelo link público</label>
      </fieldset>
      {setup.settings.active && <a href={'/agendar/' + setup.slug} target="_blank" rel="noopener noreferrer">Abrir link público</a>}
      <label>Antecedência mínima em minutos<input name="notice" type="number" min={0} max={43200} required defaultValue={setup.settings.minimumNoticeMinutes} /></label>
      <label>Prazo de aprovação em minutos úteis<input name="approvalMinutes" type="number" min={15} max={1440} required defaultValue={setup.settings.approvalWorkMinutes} /></label>
      <label>Limite de cancelamento online em horas<input name="cutoff" type="number" min={0} max={720} required defaultValue={setup.settings.selfServiceCutoffHours} /></label>
      {!!links?.length && <fieldset className="choices"><legend>Serviços e profissionais disponíveis no link</legend>
        {links.map((pair) => {
          const id = pair.professionalId + '/' + pair.serviceId;
          return <label key={id}><input type="checkbox" name="pair" value={id} defaultChecked={pair.publicEnabled} />
            {pair.service} · {setup.staff.find((person) => person.id === pair.professionalId)?.name}</label>;
        })}
      </fieldset>}
      <button className="primary" disabled={busy}>Salvar publicação</button>
    </form>}
    <div className="settings-section">
      <h3>Mensagens simuladas</h3>
      <button type="button" className="secondary" onClick={() => void loadMessages()}>{messages ? 'Atualizar simulações' : 'Ver mensagens simuladas'}</button>
      {messages?.length === 0 && <p>Nenhuma entrega simulada foi registrada.</p>}
      {!!messages?.length && <ul className="organization-list">{messages.map((entry) => <li key={entry.id}><div>
        <strong>WhatsApp · Simulado · {entry.recipient}</strong><span>{entry.content}</span>
      </div></li>)}</ul>}
    </div>
  </section>;
}
