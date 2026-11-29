import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { request } from './api.js';
import { AppearancePreference } from './appearance.js';
import type { Identity } from './api.js';

type Preferences = { timeZone: string };
type Session = { id: string; userAgent: string | null; startedAt: string; lastSeenAt: string; current: boolean };

function dateTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone }).format(new Date(value));
}

function browserName(agent: string | null) {
  if (!agent) return '';
  if (/Edg/i.test(agent)) return 'Microsoft Edge';
  if (/Firefox/i.test(agent)) return 'Firefox';
  if (/Chrome/i.test(agent)) return 'Chrome';
  if (/Safari/i.test(agent)) return 'Safari';
  return '';
}

export function AccountPanel({ user, onProfile }: { user: Identity; onProfile: (user: Identity) => void }) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      request<{ preferences: Preferences }>('/account', 'GET', undefined, controller.signal),
      request<Session[]>('/account/sessions', 'GET', undefined, controller.signal),
    ]).then(([account, entries]) => {
      setPreferences(account.preferences);
      setSessions(entries);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Não foi possível carregar as configurações da conta.');
    });
    return () => controller.abort();
  }, [reload]);

  async function run(operation: () => Promise<void>, success: string) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await operation();
      setMessage(success);
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '');
    void run(async () => {
      const response = await request<{ user: Identity }>('/account/profile', 'PATCH', { name });
      onProfile(response.user);
    }, 'Nome atualizado.');
  }

  function saveTimeZone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const timeZone = String(new FormData(event.currentTarget).get('timeZone') ?? '');
    void run(async () => {
      setPreferences(await request<Preferences>('/account/preferences', 'PATCH', { timeZone }));
    }, 'Preferências atualizadas.');
  }

  function revoke(id: string) {
    void run(async () => {
      await request('/account/sessions/' + id, 'DELETE');
      setSessions((current) => current?.filter((item) => item.id !== id) ?? null);
    }, 'Sessão encerrada.');
  }

  return <div className="account-panel">
    <h1>Minha conta</h1>
    <p className="summary">{user.email}</p>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {!preferences && !error && <p role="status">Carregando conta…</p>}
    {!preferences && error && <button className="secondary" type="button" onClick={() => { setError(''); setReload(reload + 1); }}>Tentar novamente</button>}
    <section className="settings-section" aria-labelledby="profile-heading">
      <h2 id="profile-heading">Perfil</h2>
      <form onSubmit={saveName}>
        <label>Nome de exibição<input name="name" defaultValue={user.name} autoComplete="name" minLength={2} maxLength={120} required /></label>
        <button className="primary" disabled={busy}>Salvar nome</button>
      </form>
    </section>
    {preferences && <section className="settings-section" aria-labelledby="preferences-heading">
      <h2 id="preferences-heading">Preferências</h2>
      <AppearancePreference />
      <form onSubmit={saveTimeZone}>
        <label>Fuso horário pessoal
          <select name="timeZone" defaultValue={preferences.timeZone} key={preferences.timeZone}>
            {!timeZones.some(([zone]) => zone === preferences.timeZone) && <option>{preferences.timeZone}</option>}
            {timeZones.map(([zone, label]) => <option key={zone} value={zone}>{label}</option>)}
          </select>
        </label>
        <button className="primary" disabled={busy}>Salvar preferência</button>
      </form>
    </section>}
    {sessions && preferences && <section className="settings-section" aria-labelledby="sessions-heading">
      <h2 id="sessions-heading">Sessões ativas</h2>
      <ul className="organization-list">
        {sessions.map((session) => <li key={session.id}>
          <div>
            <strong>{session.current ? 'Este dispositivo' : 'Outro dispositivo'}</strong>
            <span>Início em {dateTime(session.startedAt, preferences.timeZone)}</span>
            {browserName(session.userAgent) && <span>{browserName(session.userAgent)}</span>}
          </div>
          {!session.current && <button className="secondary" type="button" onClick={() => revoke(session.id)} disabled={busy}>Encerrar</button>}
        </li>)}
      </ul>
    </section>}
  </div>;
}

const timeZones = [
  ['America/Sao_Paulo', 'Horário de Brasília'], ['America/Manaus', 'Manaus'],
  ['America/Rio_Branco', 'Rio Branco'], ['America/Noronha', 'Fernando de Noronha'],
];
