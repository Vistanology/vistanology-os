import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';
import { AppearancePreference } from './appearance.js';
import type { Identity } from './api.js';

type Mode = 'login' | 'register' | 'recover' | 'reset';

const captions = {
  login: ['Entre na sua conta', 'Use o e-mail vinculado à sua conta Vistanology.', 'Entrar'],
  register: ['Crie sua conta', 'Use um e-mail ao qual você tenha acesso.', 'Criar conta'],
  recover: ['Recupere seu acesso', 'Informe o e-mail usado na Vistanology.', 'Enviar instruções'],
  reset: ['Escolha uma nova senha', 'Use pelo menos 12 caracteres.', 'Salvar nova senha'],
} as const;

function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Você atingiu o limite de tentativas. Aguarde um minuto.';
    if (error.code === 'EMAIL_NOT_VERIFIED') return 'Verifique seu e-mail antes de entrar.';
    if (error.status === 401) return 'Confira seu e-mail e sua senha.';
    if (error.code === 'INVALID_TOKEN') return 'O link venceu ou já foi utilizado. Solicite outro.';
  }
  return 'Não foi possível concluir. Revise os dados e tente novamente.';
}

export function AuthPanel({ onLogin }: { onLogin: (user: Identity) => void }) {
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get('token'));
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : 'login');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [title, description, action] = captions[mode];

  function go(target: Mode) {
    if (mode === 'reset') history.replaceState(null, '', '/');
    setMode(target);
    setMessage('');
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    setBusy(true);
    setMessage('');
    setError('');
    try {
      if (mode === 'login') {
        const { user } = await request<{ user: Identity }>('/auth/sign-in/email', 'POST', { email, password });
        onLogin(user);
      } else if (mode === 'register') {
        const name = String(form.get('name') ?? '').trim();
        await request('/auth/sign-up/email', 'POST', { name, email, password });
        setMessage('Confira seu e-mail para verificar a conta. No ambiente local, a mensagem fica na caixa de desenvolvimento.');
      } else if (mode === 'recover') {
        await request('/auth/request-password-reset', 'POST', { email, redirectTo: '/redefinir-senha' });
        setMessage('Se a conta estiver cadastrada, você receberá instruções para trocar a senha.');
      } else {
        await request('/auth/reset-password', 'POST', { token: resetToken, newPassword: password });
        go('login');
        setMessage('Senha alterada. Entre com sua nova senha.');
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="art" aria-hidden="true"><div className="welcome-art-copy"><span>VISTANOLOGY</span>
        <h2>Um novo olhar<br />para o seu dia.</h2><p>Natureza, pessoas e tecnologia em harmonia.</p></div></div>
      <section className="auth-panel" aria-labelledby="auth-title">
        <div className="brand"><span className="brand-mark" aria-hidden="true" />Vistanology <strong>OS</strong></div>
        <div className="auth-appearance"><AppearancePreference /></div>
        <h1 id="auth-title">{title}</h1>
        <p className="summary">{description}</p>
        <form key={mode} onSubmit={submit} aria-busy={busy}>
          {mode === 'register' && <label>Nome<input name="name" autoComplete="name" required maxLength={120} /></label>}
          {mode !== 'reset' && <label>E-mail<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>}
          {mode !== 'recover' && (
            <label>Senha
              <input aria-label="Senha" name="password" type={showPassword ? 'text' : 'password'} required minLength={mode === 'login' ? 1 : 12} maxLength={128}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
              <button className="password-toggle" type="button" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Ocultar senha' : 'Mostrar senha'}</button>
            </label>
          )}
          <button className="primary" disabled={busy}>{busy ? 'Aguarde…' : action}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="notice" role="status">{message}</p>}
        <div className="auth-actions">
          {mode === 'login' ? <>
            <button type="button" onClick={() => go('recover')} disabled={busy}>Esqueci minha senha</button>
            <button type="button" onClick={() => go('register')} disabled={busy}>Criar conta</button>
          </> : <button type="button" onClick={() => go('login')} disabled={busy}>Voltar para o login</button>}
        </div>
      </section>
    </main>
  );
}
