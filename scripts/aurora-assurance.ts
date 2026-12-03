import { appConfig, connect, databaseConfig } from '../packages/foundation/src/index.js';

const test = process.argv.includes('--test');
const app = connect(appConfig(test).DATABASE_URL);
const worker = connect(databaseConfig('worker', test));
const admin = connect(databaseConfig('migration', test));
const role = `SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb,
  pg_has_role(current_user, 'vista_migrate', 'MEMBER') AS can_migrate
  FROM pg_roles WHERE rolname=current_user`;
try {
  const [appRole, workerRole, policies, hub, queue] = await Promise.all([
    app.pool.query(role), worker.pool.query(role),
    admin.pool.query(`SELECT count(*) FILTER (WHERE relrowsecurity)::int AS enabled,
      count(*) FILTER (WHERE relrowsecurity AND relforcerowsecurity)::int AS forced
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'`),
    admin.pool.query(`SELECT p.proname, p.prosecdef AS definer, p.proconfig AS config,
      EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner)))
        a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute,
      has_function_privilege('vista_app', p.oid, 'EXECUTE') AS app_execute,
      has_function_privilege('vista_worker', p.oid, 'EXECUTE') AS worker_execute
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='vista_private'
        AND p.proname IN ('personal_hub', 'personal_notices', 'personal_invitation_history')
      ORDER BY p.proname`),
    admin.pool.query(`SELECT
      count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at>now())::int AS future,
      count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at<=now())::int AS ready,
      count(*) FILTER (WHERE completed_at IS NULL AND failed_at IS NULL AND available_at<=now()-interval '5 minutes')::int AS overdue,
      count(*) FILTER (WHERE failed_at IS NOT NULL)::int AS failed FROM outbox_event`),
  ]);
  const roles = [...appRole.rows, ...workerRole.rows];
  const boundaries = hub.rows;
  const rls = policies.rows[0];
  console.log(JSON.stringify({ date: new Date().toISOString(), roles, rls, boundaries, queue: queue.rows[0] }, null, 2));
  if (roles.map(item => item.rolname).join(',') !== 'vista_app,vista_worker' ||
      roles.some(item => item.rolsuper || item.rolbypassrls || item.rolcreaterole || item.rolcreatedb || item.can_migrate) ||
      !rls || rls.enabled < 63 || rls.enabled !== rls.forced ||
      boundaries.length !== 3 || boundaries.some(item => !item.definer || item.public_execute || item.worker_execute ||
        !item.app_execute || !item.config?.includes('search_path=pg_catalog, public'))) {
    throw new Error('A fronteira de execução esperada divergiu.');
  }
} finally { await Promise.all([app.close(), worker.close(), admin.close()]); }
