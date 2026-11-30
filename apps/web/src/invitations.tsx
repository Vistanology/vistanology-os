import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';

type Invitation = { id: string; organization: string; role: string; expiresAt: string };

export function Inbox({ onAccepted, compact = false }: { onAccepted: () => void; compact?: boolean }) {
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request<Invitation[]>('/account/invitations', 'GET', undefined, controller.signal)
      .then(setInvitations).catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar seus convites.'); });
    return () => controller.abort();
  }, [reload]);

  async function accept(invitation: Invitation) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request('/account/invitations/' + invitation.id + '/accept', 'POST');
      setInvitations((current) => current?.filter((item) => item.id !== invitation.id) ?? []);
      setMessage('Convite aceito. ' + invitation.organization + ' está em seus estabelecimentos.');
      onAccepted();
    } catch {
      setError('Não foi possível aceitar o convite. Atualize a lista e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return <div>
    {compact ? <h2>Convites pendentes</h2> : <h1>Convites</h1>}
    {error && <><p className="error" role="alert">{error}</p><button className="secondary" type="button"
      onClick={() => { setError(''); setReload(reload + 1); }}>Atualizar</button></>}
    {message && <p className="notice" role="status">{message}</p>}
    {!invitations && !error && <p role="status">Carregando convites…</p>}
    {invitations?.length === 0 && <p className="notice">Você não tem convites pendentes.</p>}
    {!!invitations?.length && <ul className="organization-list">
      {invitations.map((invitation) => <li key={invitation.id}>
        <div><strong>{invitation.organization}</strong><span>{invitation.role}</span>
          <span>Expira em {new Date(invitation.expiresAt).toLocaleDateString('pt-BR')}</span></div>
        <button type="button" className="secondary" disabled={busy} onClick={() => void accept(invitation)}>Aceitar</button>
      </li>)}
    </ul>}
  </div>;
}

export function CreateInvitation({ organizationId, expanded = false }: { organizationId: string; expanded?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await request('/organizations/' + organizationId + '/invitations', 'POST', {
        email: String(data.get('email') ?? '').trim(), role: data.get('role'),
      });
      form.reset();
      setMessage('Convite criado. O destinatário pode aceitá-lo na central, com o e-mail verificado.');
    } catch {
      setError('Não foi possível criar o convite. Verifique o e-mail e suas permissões.');
    } finally {
      setBusy(false);
    }
  }

  return <details className="invitation-form" open={expanded || undefined}><summary>Convidar para o estabelecimento</summary>
    <form onSubmit={send}>
      <label>E-mail do destinatário<input name="email" type="email" required maxLength={254} /></label>
      <label>Cargo<select name="role"><option value="professional">Profissional de saúde</option><option value="reception">Recepcionista</option></select></label>
      <button className="primary" disabled={busy}>{busy ? 'Aguarde…' : 'Criar convite'}</button>
    </form>
    {message && <p role="status" className="notice">{message}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </details>;
}
