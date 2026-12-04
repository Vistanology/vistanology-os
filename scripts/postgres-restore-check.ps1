$ErrorActionPreference = 'Stop'

$vistaProject = Split-Path -Parent $PSScriptRoot
$vistaPrivate = Join-Path $env:LOCALAPPDATA 'VistanologyOS\dev'
$vistaTools = Join-Path $vistaProject '.tools\pgsql\bin'
$vistaPasswordFile = Join-Path $vistaPrivate 'cluster-password'
$vistaRun = [DateTime]::UtcNow.ToString('yyyyMMddHHmmss') + '_' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$vistaTarget = 'vista_restore_' + $vistaRun
$vistaBackupDir = Join-Path $vistaPrivate 'verification-backups'
$vistaBackup = Join-Path $vistaBackupDir ($vistaTarget + '.dump')
$vistaSavedPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD', 'Process')

function Invoke-VistaPostgres([string] $Tool, [string[]] $Arguments) {
    $vistaResult = & (Join-Path $vistaTools ($Tool + '.exe')) @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Tool encerrou com código $LASTEXITCODE."
    }
    return $vistaResult
}

if (!(Test-Path -LiteralPath $vistaPasswordFile)) { throw 'Inicie o PostgreSQL local do projeto.' }
[void](New-Item -ItemType Directory -Path $vistaBackupDir -Force)

try {
    [Environment]::SetEnvironmentVariable('PGPASSWORD', [IO.File]::ReadAllText($vistaPasswordFile).Trim(), 'Process')
    $vistaAuth = @('--host=127.0.0.1', '--port=55432', '--username=vista_cluster', '--no-password')
    $vistaTables = "SELECT jsonb_build_object(" +
        "'organizations', (SELECT count(*) FROM organization)," +
        "'appointments', (SELECT count(*) FROM appointment)," +
        "'patients', (SELECT count(*) FROM patient)," +
        "'obligations', (SELECT count(*) FROM financial_obligation)," +
        "'memberships', (SELECT count(*) FROM membership)," +
        "'entitlements', (SELECT count(*) FROM product_entitlement)," +
        "'notices', (SELECT count(*) FROM staff_notice)," +
        "'receptionHistory', (SELECT count(*) FROM staff_notification)," +
        "'outbox', (SELECT count(*) FROM outbox_event)," +
        "'payIntents', (SELECT count(*) FROM pay_intent)," +
        "'payInbox', (SELECT count(*) FROM pay_inbox)," +
        "'payLedger', (SELECT count(*) FROM pay_ledger)," +
        "'migrationCount', (SELECT count(*) FROM drizzle.__drizzle_migrations)," +
        "'forcedRls', (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relforcerowsecurity))::text;"
    $vistaSourceRows = Invoke-VistaPostgres 'psql' ($vistaAuth + @('--dbname=vista_dev','--tuples-only','--no-align','--set=ON_ERROR_STOP=1','--command', $vistaTables))
    Invoke-VistaPostgres 'pg_dump' ($vistaAuth + @('--format=custom','--file', $vistaBackup, 'vista_dev'))
    Invoke-VistaPostgres 'createdb' ($vistaAuth + @('--owner=vista_migrate', $vistaTarget))
    Invoke-VistaPostgres 'pg_restore' ($vistaAuth + @('--dbname', $vistaTarget, '--exit-on-error', $vistaBackup))
    $vistaRestoredRows = Invoke-VistaPostgres 'psql' ($vistaAuth + @('--dbname', $vistaTarget,'--tuples-only','--no-align','--set=ON_ERROR_STOP=1','--command', $vistaTables))
    if ($vistaSourceRows -ne $vistaRestoredRows) { throw 'A origem e a restauração apresentaram contagens diferentes.' }
    $vistaScopeCheck = @'
SELECT 'demo=' || (EXISTS (SELECT FROM auth_user WHERE email='rita@vista-demo.test')
  AND (SELECT count(*) FROM organization WHERE slug IN ('cali-saude','miss-fortune-saude')) = 2)::text;
BEGIN;
SELECT set_config('vista.actor_id', (SELECT id::text FROM auth_user WHERE email='rita@vista-demo.test'), true),
       set_config('vista.organization_id', (SELECT id::text FROM organization WHERE slug='cali-saude'), true);
SET LOCAL ROLE vista_app;
SELECT 'scope-ok=' || (count(*) > 0)::text FROM organization;
RESET ROLE;
SELECT set_config('vista.organization_id', (SELECT id::text FROM organization WHERE slug='miss-fortune-saude'), true);
SET LOCAL ROLE vista_app;
SELECT 'cross-ok=' || (count(*) = 0)::text FROM patient;
ROLLBACK;
SET ROLE vista_app;
SELECT 'empty-ok=' || (count(*) = 0)::text FROM patient;
RESET ROLE;
SELECT 'pay-permissions=' || (has_function_privilege('vista_pay','vista_private.pay_finish(uuid,uuid,jsonb)','execute')
  AND NOT has_function_privilege('vista_worker','vista_private.pay_finish(uuid,uuid,jsonb)','execute')
  AND NOT has_function_privilege('vista_app','vista_private.pay_finish(uuid,uuid,jsonb)','execute')
  AND NOT has_table_privilege('vista_pay','public.appointment','update'))::text;
'@
    $vistaPermissions = Invoke-VistaPostgres 'psql' ($vistaAuth + @('--dbname', $vistaTarget,'--tuples-only','--no-align','--set=ON_ERROR_STOP=1','--command', $vistaScopeCheck))
    $vistaExpectedPermissions = @('empty-ok=true','pay-permissions=true')
    if ($vistaPermissions -contains 'demo=true') {
        $vistaExpectedPermissions += @('scope-ok=true','cross-ok=true')
    } else {
        Write-Output 'Amostra de acesso entre clínicas indisponível na base restaurada.'
    }
    foreach ($vistaExpected in $vistaExpectedPermissions) {
        if ($vistaPermissions -notcontains $vistaExpected) { throw "A fronteira restaurada divergiu: $vistaExpected." }
    }
    Write-Output "Restauração verificada em $vistaTarget."
    Write-Output $vistaRestoredRows
    Write-Output "Backup privado: $vistaBackup"
    $vistaHash = [Security.Cryptography.SHA256]::Create()
    $vistaStream = [IO.File]::OpenRead($vistaBackup)
    try {
        $vistaDigest = [BitConverter]::ToString($vistaHash.ComputeHash($vistaStream)).Replace('-', '')
        Write-Output ('SHA256: ' + $vistaDigest)
    } finally {
        $vistaStream.Dispose()
        $vistaHash.Dispose()
    }
} finally {
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $vistaSavedPassword, 'Process')
}
