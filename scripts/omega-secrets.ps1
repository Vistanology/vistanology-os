param(
    [Parameter(Mandatory)][ValidateSet('Check','SaveMeta','SaveTemplates','SavePilotRecipient','SaveAsaas','SaveInfinitePay','Read','CopyVerifyToken','SaveWapi','SaveWapiReadOnly','CopyWapiWebhookUrl')][string]$Action,
    [ValidatePattern('^[a-z][a-z0-9-]{1,95}$')][string]$Profile,
    [string]$MetaConfig,
    [string]$WapiPublicOrigin
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not $env:LOCALAPPDATA) { throw 'LOCALAPPDATA indisponível.' }
$parent = Join-Path $env:LOCALAPPDATA 'VistanologyOS'
$directory = Join-Path $parent 'secrets'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
$system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$allowed = @($identity.Value, $system.Value)

function Assert-Private([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirecionamento proibido.' }
    $acl = Get-Acl -LiteralPath $Path
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $identity.Value) {
        throw 'O proprietário do arquivo protegido é diferente do usuário atual.'
    }
    $rules = $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
    foreach ($rule in $rules) {
        if ($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin $allowed) {
            throw 'Permissões inesperadas no armazenamento protegido.'
        }
    }
}

function Initialize-Directory {
    if (-not (Test-Path -LiteralPath $parent)) { $null = New-Item -ItemType Directory -Path $parent }
    if ((Get-Item -LiteralPath $parent -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Diretório pai redirecionado.'
    }
    if (-not (Test-Path -LiteralPath $directory)) {
        $acl = [Security.AccessControl.DirectorySecurity]::new()
        $acl.SetOwner($identity)
        $acl.SetAccessRuleProtection($true, $false)
        foreach ($sid in @($identity, $system)) {
            $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
                $sid, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
        }
        $null = [IO.Directory]::CreateDirectory($directory, $acl)
    }
    Assert-Private $directory
}

function Read-Profile([string]$Path) {
    Assert-Private $Path
    $secure = ConvertTo-SecureString (Get-Content -LiteralPath $Path -Raw).Trim()
    try { return (New-Object System.Net.NetworkCredential('', $secure)).Password | ConvertFrom-Json }
    finally { $secure.Dispose() }
}

function Write-Profile([string]$Path, [hashtable]$Data) {
    $temporary = Join-Path $directory ([IO.Path]::GetRandomFileName())
    $secure = ConvertTo-SecureString (ConvertTo-Json -InputObject $Data -Compress -Depth 6) -AsPlainText -Force
    try {
        [IO.File]::WriteAllText($temporary, (ConvertFrom-SecureString $secure))
        Assert-Private $temporary
        if (Test-Path -LiteralPath $Path) {
            Assert-Private $Path
            [IO.File]::Replace($temporary, $Path, [NullString]::Value)
        } else { [IO.File]::Move($temporary, $Path) }
    } finally {
        $secure.Dispose()
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
}

function Masked([string]$Prompt, [string]$Pattern) {
    $secure = Read-Host $Prompt -AsSecureString
    try {
        $value = (New-Object System.Net.NetworkCredential('', $secure)).Password
        if ($value -cnotmatch $Pattern) { throw 'Formato de credencial inválido.' }
        return $value
    } finally { $secure.Dispose() }
}

function Setting([string]$Prompt, [string]$Pattern) {
    $value = Read-Host $Prompt
    if ($value -cnotmatch $Pattern) { throw 'Formato de configuração inválido.' }
    return $value
}

function New-Secret {
    $raw = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($raw); return [Convert]::ToBase64String($raw).TrimEnd('=').Replace('+','-').Replace('/','_') }
    finally { $rng.Dispose(); [Array]::Clear($raw, 0, $raw.Length) }
}

Initialize-Directory
if ($MetaConfig -and $Action -ne 'SaveMeta') { throw 'MetaConfig é permitido somente ao salvar o perfil Meta.' }
if ($Action -eq 'Check') {
    Write-Host 'Diretório protegido. Proprietário atual e regras limitadas ao usuário e ao sistema.'
    exit
}
if ($Action -ne 'Read' -and $Profile) {
    throw 'Selecione o perfil com o comando apropriado.'
}
if ($Action -eq 'Read') {
    if (-not $Profile -or -not [Console]::IsOutputRedirected) { throw 'Leitura reservada a processos locais.' }
    Read-Profile (Join-Path $directory ($Profile + '.dpapi')) | ConvertTo-Json -Compress -Depth 6
    exit
}

if ($Action -in @('SaveWapi','SaveWapiReadOnly','CopyWapiWebhookUrl')) {
    $path = Join-Path $directory 'wapi.dpapi'
    $previous = if (Test-Path -LiteralPath $path) { Read-Profile $path }
    if ($Action -eq 'CopyWapiWebhookUrl') {
        $origin = [uri]$WapiPublicOrigin
        if ($null -eq $previous -or $origin.Scheme -ne 'https' -or $origin.UserInfo -or
            $origin.AbsolutePath -ne '/' -or $origin.Query -or $origin.Fragment -or $origin.IsLoopback) {
            throw 'Informe a origem HTTPS pública do gateway autorizado.'
        }
        Set-Clipboard -Value ($origin.GetLeftPart([UriPartial]::Authority) + '/api/webhooks/wapi/' + $previous.webhookSecret)
        Write-Host 'URL copiada. Cole somente no painel W-API e limpe a área de transferência.'
        exit
    }
    $data = @{}
    if ($null -ne $previous) {
        foreach ($property in $previous.PSObject.Properties) { $data[$property.Name] = $property.Value }
    }
    if ($Action -eq 'SaveWapiReadOnly') {
        if ($null -ne $previous -or -not [Console]::IsInputRedirected) { throw 'Perfil inicial exige pipe local e armazenamento vazio.' }
        $inputData = [Console]::In.ReadToEnd() | ConvertFrom-Json
        if ($inputData.instanceId -cnotmatch '^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$' -or
            $inputData.token -cnotmatch '^[A-Za-z0-9_-]{24,128}$') { throw 'Configuração da instância inválida.' }
        $data.instanceId = $inputData.instanceId
        $data.token = $inputData.token
    } else {
        if ($null -eq $previous) {
            $data.instanceId = Setting 'ID da instância' '^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$'
            $data.token = Masked 'Token W-API' '^[A-Za-z0-9_-]{24,128}$'
        }
        $data.connectedNumber = Masked 'Número secundário dedicado conectado, com DDI e somente dígitos' '^\d{7,15}$'
        $data.pilotRecipient = Masked 'Celular autorizado do piloto, com DDI e somente dígitos' '^\d{7,15}$'
        if ($data.connectedNumber -eq $data.pilotRecipient) { throw 'Use dois números distintos.' }
        $lid = Masked 'LID autorizado opcional, Enter se ainda não verificado' '^(\d{5,23}@lid)?$'
        if ($lid) { $data.pilotLid = $lid } else { $data.Remove('pilotLid') }
    }
    if (-not $data.ContainsKey('webhookSecret')) { $data.webhookSecret = New-Secret }
    if (-not $data.ContainsKey('dataSecret')) { $data.dataSecret = New-Secret }
    Write-Profile $path $data
    Write-Host 'Perfil protegido W-API salvo.'
    exit
}

if ($Action -in @('SaveMeta','SaveTemplates','SavePilotRecipient','CopyVerifyToken')) {
    $path = Join-Path $directory 'meta.dpapi'
    if ($Action -eq 'CopyVerifyToken') {
        Set-Clipboard -Value ((Read-Profile $path).verifyToken)
        Write-Host 'Token de verificação copiado. Após colar no painel, limpe a área de transferência.'
        exit
    }
    if ($Action -in @('SaveTemplates','SavePilotRecipient')) {
        $stored = Read-Profile $path
        $data = @{}
        foreach ($property in $stored.PSObject.Properties) { $data[$property.Name] = $property.Value }
        if ($Action -eq 'SavePilotRecipient') {
            $data.pilotRecipient = Masked 'Destinatário autorizado do piloto, com DDI e somente dígitos' '^\d{7,15}$'
        } else {
            $entries = Setting 'Modelos aprovados separados por vírgula (nome:idioma, vazio para limpar)' '^([a-z0-9_]{1,100}:[a-z]{2,3}(_[A-Z]{2})?(,[a-z0-9_]{1,100}:[a-z]{2,3}(_[A-Z]{2})?){0,31})?$'
            $data.templates = @(if ($entries) {
                $entries.Split(',') | Sort-Object -Unique | ForEach-Object {
                    $label, $language = $_.Split(':')
                    @{ name=$label; language=$language }
                }
            })
        }
        Write-Profile $path $data
        Write-Host 'Configuração salva no perfil protegido.'
        exit
    }
    $previous = if (Test-Path -LiteralPath $path) { Read-Profile $path } else { $null }
    if ($MetaConfig) {
        $values = Get-Content -LiteralPath $MetaConfig -Raw | ConvertFrom-Json
        $formats = @{
            appId = '^\d{5,32}$'; graphVersion = '^v\d{2}\.0$'; waba = '^\d{5,32}$'; phone = '^\d{5,32}$'
            credentialRef = '^[a-z][a-z0-9-]{1,79}$'; business = '^\d{5,32}$'; systemUser = '^\d{5,32}$'
            phoneDisplay = '^\+?[\d ()-]{7,24}$'
        }
        $data = @{}
        foreach ($name in $formats.Keys) {
            $item = $values.PSObject.Properties[$name]
            if ($null -eq $item -or $item.Value -isnot [string] -or $item.Value -cnotmatch $formats[$name]) {
                throw 'Metadados públicos da Meta inválidos.'
            }
            $data[$name] = $item.Value
        }
    } else {
        $data = @{
            appId = Setting 'App ID da Meta' '^\d{5,32}$'
            graphVersion = Setting 'Versão Graph confirmada no painel (ex.: v27.0)' '^v\d{2}\.0$'
            waba = Setting 'ID da conta do WhatsApp Business (Enter para tentar descobrir)' '^(\d{5,32})?$'
            phone = Setting 'Phone Number ID de teste (Enter para tentar descobrir)' '^(\d{5,32})?$'
            credentialRef = Setting 'Alias da configuração Meta no Vista' '^[a-z][a-z0-9-]{1,79}$'
        }
    }
    $sameTarget = $null -ne $previous -and $previous.appId -eq $data.appId -and
        $previous.waba -eq $data.waba -and $previous.phone -eq $data.phone
    $data.appSecret = Masked 'App Secret substituto' '^[a-f0-9]{32}$'
    $data.accessToken = Masked 'Token de acesso substituto' '^\S{32,2048}$'
    $data.verifyToken = if ($sameTarget) { $previous.verifyToken } else { New-Secret }
    $data.dataSecret = if ($null -ne $previous) { $previous.dataSecret } else { New-Secret }
    $storedTemplates = if ($sameTarget) { $previous.PSObject.Properties['templates'] }
    $data.templates = @(if ($null -ne $storedTemplates -and $null -ne $storedTemplates.Value) { $storedTemplates.Value })
    if ($sameTarget -and $previous.PSObject.Properties['pilotRecipient']) { $data.pilotRecipient = $previous.pilotRecipient }
    Write-Profile $path $data
} else {
    $alias = Setting 'Alias da configuração financeira no Vista' '^[a-z][a-z0-9-]{1,79}$'
    if ($Action -eq 'SaveAsaas') {
        Write-Profile (Join-Path $directory ("asaas-" + $alias + '.dpapi')) @{
            apiKey = Masked 'Nova chave Asaas Sandbox' '^\$aact_hmlg_[A-Za-z0-9_$]{15,2048}$'
        }
    } else {
        Write-Profile (Join-Path $directory ("infinitepay-" + $alias + '.dpapi')) @{
            apiKey = Masked 'Nova chave InfinitePay' '^inchk_[A-Za-z0-9_-]{15,256}$'
        }
    }
}
Write-Host 'Perfil protegido salvo para o usuário atual.'
