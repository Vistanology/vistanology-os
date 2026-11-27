import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { AccessError, organizationPermissions, withOrganization } from './access.js';
import { ClinicConflict } from './clinic.js';
import type { Database } from './database.js';

export const teamRoleInput = z.strictObject({
  id: z.uuid().nullable(), name: z.string().trim().min(2).max(80),
  permissions: z.array(z.string().regex(/^[a-z][a-z_.]+$/).max(60)).max(40),
});
export const teamMemberInput = z.strictObject({
  active: z.boolean(), professional: z.boolean(), roles: z.array(z.uuid()).min(1).max(10),
});

export function readTeam(db: Database, actor: string, organization: string) {
  return withOrganization(db, actor, organization, organizationPermissions.teamManage, async (tx) => {
    const { rows: [entry] } = await tx.execute<{ value: unknown }>(sql`
      select vista_private.clinic_team_view(${organization}) as value`);
    if (!entry?.value) throw new AccessError('missing-permission');
    return entry.value;
  });
}

export function saveTeamRole(db: Database, actor: string, organization: string,
  input: z.infer<typeof teamRoleInput>, correlation: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.teamManage, async (tx) => {
    const list = sql.join(input.permissions.map((permission) => sql`${permission}::text`), sql`,`);
    const { rows: [entry] } = await tx.execute<{ id: string | null }>(sql`
      select vista_private.clinic_save_role(${organization},${input.id},${input.name},array[${list}]::text[],${correlation}) as id`);
    if (!entry?.id) throw new ClinicConflict('Este cargo ou conjunto de permissões é indisponível. Confira os atendimentos futuros.');
    return { id: entry.id };
  });
}

export function saveTeamMember(db: Database, actor: string, organization: string, member: string,
  input: z.infer<typeof teamMemberInput>, correlation: string,
) {
  return withOrganization(db, actor, organization, organizationPermissions.teamManage, async (tx) => {
    const list = sql.join(input.roles.map((role) => sql`${role}::uuid`), sql`,`);
    const { rows: [entry] } = await tx.execute<{ saved: boolean }>(sql`
      select vista_private.clinic_save_team_member(${organization},${member},${input.active},
        ${input.professional},array[${list}]::uuid[],${correlation}) as saved`);
    if (!entry?.saved) throw new ClinicConflict('Confira os cargos do membro, as permissões profissionais e os agendamentos em aberto.');
    return { saved: true };
  });
}
