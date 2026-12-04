param(
    [ValidateSet('start', 'stop', 'status')]
    [string]$Action = 'start'
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$toolsDir = Join-Path $project '.tools'
$binary = Join-Path $toolsDir 'pgsql\bin'
$local = Join-Path $env:LOCALAPPDATA 'VistanologyOS\dev'
$data = Join-Path $local 'postgres'
$config = Join-Path $local '.env'
$port = 55432

function Invoke-Checked($Executable, $Arguments) {
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$([IO.Path]::GetFileName($Executable)) exited with code $LASTEXITCODE."
    }
}

$control = Join-Path $binary 'pg_ctl.exe'
if ($Action -ne 'start') {
    if (-not (Test-Path -LiteralPath $control) -or -not (Test-Path -LiteralPath $data)) {
        throw 'Start the project database first.'
    }
    Invoke-Checked $control @($Action, '-D', $data, '-w')
    return
}

if (-not (Test-Path -LiteralPath (Join-Path $binary 'postgres.exe'))) {
    New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
    $archive = Join-Path $toolsDir 'postgresql-18.7-2-windows-x64-binaries.zip'
    $checksum = '74f3740a2e7844118857f297c2067d226f8f2b0652de96022ce54bb27cd60a79'
    if (-not (Test-Path -LiteralPath $archive)) {
        $partial = "$archive.partial"
        $uri = 'https://get.enterprisedb.com/postgresql/postgresql-18.7-2-windows-x64-binaries.zip'
        Invoke-Checked 'curl.exe' @('--fail', '--silent', '--show-error', '--retry', '3', '-o', $partial, $uri)
        if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $checksum) {
            throw 'PostgreSQL archive checksum mismatch.'
        }
        Move-Item -LiteralPath $partial -Destination $archive
    }
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $checksum) {
        throw 'PostgreSQL archive checksum mismatch.'
    }
    Invoke-Checked 'tar.exe' @('-xf', $archive, '-C', $toolsDir)
}

New-Item -ItemType Directory -Force -Path $local | Out-Null

function New-Secret {
    $bytes = New-Object byte[] 32
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($bytes) } finally { $random.Dispose() }
    return ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

if (-not (Test-Path -LiteralPath $config)) {
    $appPassword = New-Secret
    $workerPassword = New-Secret
    $migratePassword = New-Secret
    $clusterPassword = New-Secret
    $authSecret = New-Secret
    $envLines = @(
        "DATABASE_URL=postgresql://vista_app:$appPassword@127.0.0.1:$port/vista_dev"
        "WORKER_DATABASE_URL=postgresql://vista_worker:$workerPassword@127.0.0.1:$port/vista_dev"
        "MIGRATION_DATABASE_URL=postgresql://vista_migrate:$migratePassword@127.0.0.1:$port/vista_dev"
        "TEST_DATABASE_URL=postgresql://vista_app:$appPassword@127.0.0.1:$port/vista_test"
        "TEST_WORKER_DATABASE_URL=postgresql://vista_worker:$workerPassword@127.0.0.1:$port/vista_test"
        "TEST_MIGRATION_DATABASE_URL=postgresql://vista_migrate:$migratePassword@127.0.0.1:$port/vista_test"
        "BETTER_AUTH_SECRET=$authSecret"
        "APP_ORIGIN=http://127.0.0.1:5173"
        "API_PORT=3001"
    )
    [IO.File]::WriteAllText((Join-Path $local 'cluster-password'), $clusterPassword)
    [IO.File]::WriteAllLines($config, $envLines)
}

$passwordFile = Join-Path $local 'cluster-password'
if (-not (Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
    Invoke-Checked (Join-Path $binary 'initdb.exe') @(
        '-D', $data, '-U', 'vista_cluster', '--auth=scram-sha-256',
        '-E', 'UTF8', '--no-locale', "--pwfile=$passwordFile"
    )
}

& $control status -D $data | Out-Null
if ($LASTEXITCODE -ne 0) {
    $startup = "-h 127.0.0.1 -p $port"
    $log = Join-Path $local 'postgres.log'
    Invoke-Checked $control @('start', '-D', $data, '-l', $log, '-o', $startup, '-w')
}

$payRoleConfig = Join-Path $local 'pay-db.env'
if (-not (Test-Path -LiteralPath $payRoleConfig)) {
    $payPassword = New-Secret
    [IO.File]::WriteAllLines($payRoleConfig, @(
        "PAY_DATABASE_URL=postgresql://vista_pay:$payPassword@127.0.0.1:$port/vista_dev"
        "TEST_PAY_DATABASE_URL=postgresql://vista_pay:$payPassword@127.0.0.1:$port/vista_test"
    ))
}

$previousPayPassword = $env:VISTA_BOOTSTRAP_PAY
$previousPassword = $env:PGPASSWORD
$previousAppPassword = $env:VISTA_BOOTSTRAP_APP
$previousWorkerPassword = $env:VISTA_BOOTSTRAP_WORKER
$previousMigratePassword = $env:VISTA_BOOTSTRAP_MIGRATE
try {
    $configLines = Get-Content -LiteralPath $config
    $settings = $configLines | ConvertFrom-StringData
    [IO.File]::WriteAllLines((Join-Path $local 'app.env'), [string[]]($configLines -match '^(DATABASE_URL|TEST_DATABASE_URL|BETTER_AUTH_SECRET|APP_ORIGIN|API_PORT)='))
    [IO.File]::WriteAllLines((Join-Path $local 'worker.env'), [string[]]($configLines -match '^(WORKER_DATABASE_URL|TEST_WORKER_DATABASE_URL)='))
    [IO.File]::WriteAllLines((Join-Path $local 'migration.env'), [string[]]($configLines -match '^(MIGRATION_DATABASE_URL|TEST_MIGRATION_DATABASE_URL)='))
    $paySettings = Get-Content -LiteralPath $payRoleConfig | ConvertFrom-StringData
    $env:VISTA_BOOTSTRAP_PAY = ([uri]$paySettings.PAY_DATABASE_URL).UserInfo.Split(':')[1]
    $env:PGPASSWORD = [IO.File]::ReadAllText($passwordFile)
    $env:VISTA_BOOTSTRAP_APP = ([uri]$settings.DATABASE_URL).UserInfo.Split(':')[1]
    $env:VISTA_BOOTSTRAP_WORKER = ([uri]$settings.WORKER_DATABASE_URL).UserInfo.Split(':')[1]
    $env:VISTA_BOOTSTRAP_MIGRATE = ([uri]$settings.MIGRATION_DATABASE_URL).UserInfo.Split(':')[1]
    Invoke-Checked (Join-Path $binary 'psql.exe') @(
        '-X', '-h', '127.0.0.1', '-p', $port, '-U', 'vista_cluster',
        '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-f', (Join-Path $PSScriptRoot 'postgres-roles.sql')
    )
} finally {
    $env:PGPASSWORD = $previousPassword
    $env:VISTA_BOOTSTRAP_PAY = $previousPayPassword
    $env:VISTA_BOOTSTRAP_APP = $previousAppPassword
    $env:VISTA_BOOTSTRAP_WORKER = $previousWorkerPassword
    $env:VISTA_BOOTSTRAP_MIGRATE = $previousMigratePassword
}

Write-Output "PostgreSQL is ready on 127.0.0.1:$port."
