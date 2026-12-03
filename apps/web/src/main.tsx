import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, request } from './api.js';
import type { Identity } from './api.js';
import { AuthPanel } from './auth.js';
import { PublicBooking, ReservationManagement } from './public-booking.js';
import { PublicOffer } from './waitlist.js';
import { AppConnection } from './pwa.js';
import './style.css';
import './communication.css';
import './pwa.css';
import './renaissance.css';
import './finance-table.css';
import './reception-workflow.css';
import './public-experience.css';
import './module-experience.css';
import './aurora.css';
import './aurora-theme.css';
import './hub.css';
import './aero-lab.css';
import './optical/reference.css';
import './optical/integration.css';

const Workspace = lazy(async () => ({ default: (await import('./workspace.js')).Workspace }));

function App() {
  const [user, setUser] = useState<Identity | null>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    if (window.location.pathname === '/redefinir-senha') {
      setUser(null);
      return () => controller.abort();
    }
    request<{ user: Identity }>('/account', 'GET', undefined, controller.signal)
      .then((session) => setUser(session.user))
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiError && failure.status === 401) setUser(null);
        else setError(true);
      });
    return () => controller.abort();
  }, [attempt]);

  if (error) return <main className="service-message"><p role="alert">Não foi possível conectar à Vistanology.</p>
    <button type="button" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Tentar novamente</button></main>;
  if (user === undefined) return <main className="service-message" role="status">Verificando sua sessão…</main>;
  return user ? <Suspense fallback={<main className="service-message" role="status">Carregando sua central…</main>}>
    <Workspace key={user.id} user={user} onProfile={setUser} onLogout={() => setUser(null)} />
  </Suspense> : <AuthPanel onLogin={setUser} />;
}

const root = document.getElementById('root');
if (!root) throw new Error('A aplicação não encontrou sua raiz.');
const [first, slug] = window.location.pathname.split('/').filter(Boolean);
const page = first === 'reserva' ? <ReservationManagement />
  : first === 'oferta' ? <PublicOffer />
  : first === 'agendar' && slug ? <PublicBooking slug={slug} /> : <App />;
createRoot(root).render(<><AppConnection />{page}</>);
