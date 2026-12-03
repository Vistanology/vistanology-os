import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, request } from './api.js';

type Member = { id: string; name: string; email: string; active: boolean; professional: boolean; roles: string[] };
type Role = { id: string; name: string; code: string; permissions: string[] };
type Team = { members: Member[]; roles: Role[]; permissions: { code: string; description: string }[] };
const permissionDomains: [string, RegExp][] = [
  ['Agenda', /^(appointment\.|clinic\.(schedule|professionals)\.)/],
  ['Recepção e atendimento', /^(reception|encounter)\./],
  ['Pacientes', /^patient\./],
  ['Financeiro e relatórios', /^(finance|report)\./],
  ['Equipe', /^(team\.|organization\.invite$)/],
  ['Comunicação', /^chat\./],
];
function permissionDomain(code: string) {
  return permissionDomains.find(([, includes]) => includes.test(code))?.[0] ?? 'Administração';
}

export function TeamPanel({ organizationId }: { organizationId: string }) {
  const [data, setData] = useState<Team>();
  const [member, setMember] = useState<Member>();
  const [role, setRole] = useState<Role>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/organizations/' + organizationId + '/team';

  useEffect(() => {
    const control = new AbortController();
    void request<Team>(path, 'GET', undefined, control.signal).then(setData).catch(() => {
      if (!control.signal.aborted) setError('Não foi possível carregar a equipe.');
    });
    return () => control.abort();
  }, [path]);

  async function save(event: FormEvent<HTMLFormElement>, operation: 'role' | 'member' | 'invite') {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true); setNotice(''); setError('');
    try {
      if (operation === 'role') {
        await request(path + '/roles', 'PUT', { id: role?.id ?? null, name: fields.get('name'), permissions: fields.getAll('permissions') });
        setRole(undefined);
      }
      if (operation === 'member' && member) {
        await request(path + '/members/' + member.id, 'PUT', { active: fields.has('active'), professional: fields.has('professional'), roles: fields.getAll('roles') });
        setMember(undefined);
      }
      if (operation === 'invite') {
        await request('/organizations/' + organizationId + '/invitations', 'POST', { email: fields.get('email'), role: fields.get('role') });
      }
      setData(await request<Team>(path));
      form.reset();
      setNotice(operation === 'invite' ? 'Convite disponível na central do destinatário.' : 'Equipe atualizada.');
    } catch (failure) { setError(failure instanceof ApiError ? failure.message : 'Não foi possível salvar a alteração.'); }
    finally { setBusy(false); }
  }

  return <section className="clinic-section" aria-label="Equipe e cargos">
    <h3>Equipe e cargos</h3>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {data && <>
      <ul className="organization-list" aria-label="Membros da equipe">
        {data.members.map((person) => {
          const roles = data.roles.filter((item) => person.roles.includes(item.id));
          return <li key={person.id}><div><strong>{person.name}</strong><span>{person.email}</span>
            <span>{person.active ? 'Ativo' : 'Inativo'} · {roles.map((item) => item.name).join(', ')}</span></div>
            {!roles.some((item) => item.code === 'owner') &&
              <button type="button" disabled={busy} onClick={() => setMember(person)} aria-label={'Editar vínculo de ' + person.name}>Editar vínculo</button>}
          </li>;
        })}
      </ul>
      {member && <form className="clinic-form" key={member.id} onSubmit={(event) => void save(event, 'member')}>
        <h4>{member.name}</h4>
        <label><input name="active" type="checkbox" defaultChecked={member.active} /> Vínculo ativo</label>
        <label><input name="professional" type="checkbox" defaultChecked={member.professional} /> Atua como profissional</label>
        <fieldset className="choices"><legend>Cargos da pessoa</legend>
          {data.roles.filter((item) => item.code !== 'owner').map((item) => <label key={item.id}>
            <input type="checkbox" name="roles" value={item.id} defaultChecked={member.roles.includes(item.id)} />{item.name}
          </label>)}
        </fieldset>
        <div className="clinic-actions"><button type="submit" disabled={busy}>Salvar vínculo</button>
          <button type="button" className="secondary" onClick={() => setMember(undefined)}>Cancelar edição</button></div>
      </form>}

      <details><summary>Convidar membro</summary>
        <form className="clinic-form" onSubmit={(event) => void save(event, 'invite')}>
          <label>E-mail verificado do convidado<input type="email" name="email" maxLength={254} required /></label>
          <label>Cargo inicial<select name="role" required>{data.roles.filter((item) => item.code !== 'owner').map((item) =>
            <option value={item.code} key={item.id}>{item.name}</option>)}</select></label>
          <button type="submit" disabled={busy}>Enviar convite interno</button>
        </form>
      </details>
      <details><summary>Cargos e permissões</summary>
        <ul className="organization-list" aria-label="Cargos disponíveis">
          {data.roles.map((item) => <li key={item.id}><div><strong>{item.name}</strong>
            <span>{item.permissions.length} permissões</span></div>
            {item.code.startsWith('custom_') && <button type="button" disabled={busy} onClick={() => setRole(item)}>Editar cargo</button>}
          </li>)}
        </ul>
        <form key={role?.id ?? 'new'} className="clinic-form" onSubmit={(event) => void save(event, 'role')}>
          <h4>{role ? 'Editar cargo personalizado' : 'Novo cargo personalizado'}</h4>
          <label>Nome do cargo<input name="name" required minLength={2} maxLength={80} defaultValue={role?.name ?? ''} /></label>
          <fieldset className="choices permission-groups"><legend>Permissões delegáveis</legend>
            {Array.from(Map.groupBy(data.permissions, item => permissionDomain(item.code)), ([domain, permissions]) =>
              <fieldset className="choices" key={domain}><legend>{domain}</legend>{permissions.map(item => <label key={item.code}>
                <input type="checkbox" name="permissions" value={item.code} defaultChecked={role?.permissions.includes(item.code)} />{item.description}
              </label>)}</fieldset>)}
          </fieldset>
          <div className="clinic-actions"><button type="submit" disabled={busy}>Salvar cargo</button>
            {role && <button type="button" className="secondary" onClick={() => setRole(undefined)}>Voltar ao novo cargo</button>}</div>
        </form>
      </details>
    </>}
  </section>;
}
