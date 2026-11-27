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
        "'migrationCount', (SELECT count(*) FROM drizzle.__drizzle_migrations)," +
        "'forcedRls', (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relforcerowsecurity))::text;"
    $vistaSourceRows = Invoke-VistaPostgres 'psql' ($vistaAuth + @('--dbname=vista_dev','--tuples-only','--no-align','--set=ON_ERROR_STOP=1','--command', $vistaTables))
    Invoke-VistaPostgres 'pg_dump' ($vistaAuth + @('--format=custom','--file', $vistaBackup, 'vista_dev'))
    Invoke-VistaPostgres 'createdb' ($vistaAuth + @('--owner=vista_migrate', $vistaTarget))
    Invoke-VistaPostgres 'pg_restore' ($vistaAuth + @('--dbname', $vistaTarget, '--exit-on-error', $vistaBackup))
    $vistaRestoredRows = Invoke-VistaPostgres 'psql' ($vistaAuth + @('--dbname', $vistaTarget,'--tuples-only','--no-align','--set=ON_ERROR_STOP=1','--command', $vistaTables))
    if ($vistaSourceRows -ne $vistaRestoredRows) { throw 'A origem e a restauração apresentaram contagens diferentes.' }
    $vistaPermissions = Invoke-VistaPostgres 'psql' ($vistaAuth + @('--dbname', $vistaTarget,'--tuples-only','--no-align','--set=ON_ERROR_STOP=1','--command',
        'SET ROLE vista_app; SELECT count(*) FROM patient; RESET ROLE;'))
    if ($vistaPermissions -notcontains '0') { throw 'O contexto vazio não protegeu os cadastros na restauração.' }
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
