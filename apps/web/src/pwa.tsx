import { useEffect, useState } from 'react';
import { request } from './api.js';

type InstallPrompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

export function AppConnection() {
  const [online, setOnline] = useState(navigator.onLine);
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [pendingUpdate, setPendingUpdate] = useState<ServiceWorker>();
  const [installTip, setInstallTip] = useState(false);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches;

  useEffect(() => {
    const onNetwork = () => setOnline(navigator.onLine);
    const forInstall = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    const installed = () => { setPrompt(undefined); setInstallTip(false); };
    window.addEventListener('online', onNetwork);
    window.addEventListener('offline', onNetwork);
    window.addEventListener('beforeinstallprompt', forInstall);
    window.addEventListener('appinstalled', installed);
    let registration: ServiceWorkerRegistration | undefined;
    let moved = false;
    let valid = true;
    const watchInstall = () => {
      const next = registration?.installing;
      next?.addEventListener('statechange', () => {
        if (valid && next.state === 'installed' && navigator.serviceWorker.controller) setPendingUpdate(next);
      });
    };
    const updateTab = () => { if (moved) window.location.reload(); };
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', updateTab);
      void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
        .then((handle) => {
          if (!valid) return;
          registration = handle;
          if (handle.waiting && navigator.serviceWorker.controller) setPendingUpdate(handle.waiting);
          handle.addEventListener('updatefound', watchInstall);
        }).catch(() => {});
    }
    function applying() { moved = true; }
    window.addEventListener('vista-app-update', applying);
    return () => {
      valid = false;
      window.removeEventListener('online', onNetwork);
      window.removeEventListener('offline', onNetwork);
      window.removeEventListener('beforeinstallprompt', forInstall);
      window.removeEventListener('appinstalled', installed);
      window.removeEventListener('vista-app-update', applying);
      registration?.removeEventListener('updatefound', watchInstall);
      if ('serviceWorker' in navigator) navigator.serviceWorker.removeEventListener('controllerchange', updateTab);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    const current = prompt;
    setPrompt(undefined);
    await current.prompt();
    await current.userChoice;
  }

  return <>
    {!online && <div className="connection-banner" role="status">
      Sem conexão. Os dados e as operações precisam de internet. Confira o resultado antes de repetir uma ação.
    </div>}
    {(pendingUpdate || prompt || (ios && !standalone && import.meta.env.PROD)) && <aside className="app-tools" aria-label="Aplicativo">
      {pendingUpdate && <button type="button" className="secondary" onClick={() => {
        window.dispatchEvent(new Event('vista-app-update')); pendingUpdate.postMessage({ type: 'install-update' }); setPendingUpdate(undefined);
      }}>Atualizar aplicativo</button>}
      {prompt && <button type="button" className="secondary" onClick={() => void install()}>Instalar aplicativo</button>}
      {!prompt && ios && !standalone && <button type="button" className="secondary" onClick={() => setInstallTip(!installTip)}>Instalar no iPhone ou iPad</button>}
      {installTip && <p>No Safari, abra Compartilhar e escolha Adicionar à Tela de Início.</p>}
    </aside>}
  </>;
}

type PushState = { configured: boolean; active: boolean; publicKey?: string };

export function DeviceNotices({ organizationId }: { organizationId: string }) {
  const [state, setState] = useState<PushState>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const available = import.meta.env.PROD && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const path = '/organizations/' + organizationId + '/notices/push';

  useEffect(() => {
    if (!available) return;
    const control = new AbortController();
    void request<PushState>(path, 'GET', undefined, control.signal).then(setState).catch(() => {});
    return () => control.abort();
  }, [available, path]);

  async function toggle() {
    setNotice(''); setBusy(true);
    try {
      if (!state?.publicKey) return;
      const registration = await navigator.serviceWorker.getRegistration('/');
      if (!registration?.active) { setNotice('Reabra o aplicativo para concluir a instalação.'); return; }
      const prior = await registration.pushManager.getSubscription();
      if (state.active) {
        await request(path, 'PUT', { subscription: null });
        setState({ ...state, active: false });
        await prior?.unsubscribe();
        setNotice('Avisos deste dispositivo desativados.');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setNotice('O navegador não concedeu permissão. Os avisos da central continuam disponíveis.'); return; }
      const push = prior ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: state.publicKey });
      const subscription = push.toJSON();
      await request(path, 'PUT', { subscription: { endpoint: subscription.endpoint, keys: subscription.keys } });
      setState({ ...state, active: true });
      setNotice('Avisos ativados neste dispositivo.');
    } catch { setNotice('Não foi possível alterar os avisos do dispositivo. Consulte a central.'); }
    finally { setBusy(false); }
  }

  return <section className="device-notices" aria-label="Avisos no dispositivo">
    {available && state?.configured
      ? <button type="button" className="secondary" disabled={busy} onClick={() => void toggle()}>
        {state.active ? 'Desativar avisos neste dispositivo' : 'Ativar avisos neste dispositivo'}
      </button>
      : <p>Avisos no dispositivo indisponíveis neste ambiente. Use a central de notificações.</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
