param([string] $Name = 'Vistanology-Aurora-evidencias')

$ErrorActionPreference = 'Stop'
if ($Name -notmatch '^Vistanology-Aurora-evidencias[-a-zA-Z0-9]*$') { throw 'Nome de pacote inválido.' }
$project = Split-Path -Parent $PSScriptRoot
$report = Join-Path $project 'reports/v1.2-aurora-final'
$archivePath = Join-Path $project ('reports/' + $Name + '.zip')
$digestPath = $archivePath + '.sha256'
if ((Test-Path -LiteralPath $archivePath) -or (Test-Path -LiteralPath $digestPath)) { throw 'Escolha um nome de pacote novo.' }
$matrix = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $report 'visual-matrix.json') | ConvertFrom-Json
if ($matrix.entries.Count -ne 120 -or $matrix.gaps.Count -ne 0) { throw 'A matriz visual precisa conter 120 capturas verificadas.' }
$entries = [ordered] @{}
foreach ($item in $matrix.entries) {
    if ($item.file -notmatch '^(desktop|mobile)-(dark|light)/final-[a-z-]+\.png$') { throw 'Caminho de captura inválido.' }
    $entries.Add($item.file, (Join-Path $report $item.file))
}
foreach ($file in @('index.html', 'comparisons/index.html', 'verification.md', 'acceptance.md', 'CHECKPOINT.json', 'visual-matrix.json',
    'requirements-methodology.json', 'performance/README.md', 'performance/local-benchmark.json', 'performance/local-benchmark-after.json',
    'performance/patient-plan-comparison.json', 'security/README.md', 'security/local-boundaries.json', 'security/rc-boundaries.json', 'security/credential-scan.json',
    'security/npm-audit-before-full.json', 'security/npm-audit-before-production.json', 'security/npm-audit-full.json',
    'security/npm-audit-production.json', 'accessibility/README.md', 'accessibility/axe-results.json')) {
    $entries.Add($file, (Join-Path $report $file))
}
foreach ($file in @('GUIA_DO_FUNDADOR.md', 'CHECKLIST_ACEITE_FUNDADOR.md', 'DESMONSTRACAO.md', 'V1.2_ACCEPTANCE.md', 'V1.2_ENGINEERING_REVIEW.md', 'V1.2_VISUAL_AUDIT.md')) {
    $entries.Add(('docs/' + $file), (Join-Path $project ('docs/' + $file)))
}
foreach ($path in $entries.Values) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Evidência ausente: $path" }
}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::Open($archivePath, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($entry in $entries.GetEnumerator()) {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $entry.Value, $entry.Key, [IO.Compression.CompressionLevel]::Optimal)
    }
} finally { $archive.Dispose() }
$archive = [IO.Compression.ZipFile]::OpenRead($archivePath)
try {
    if ($archive.Entries.Count -ne $entries.Count) { throw 'Quantidades de arquivos divergentes no pacote.' }
    foreach ($entry in $archive.Entries) {
        $source = $entries[$entry.FullName]
        if (!$source) { throw ('Entrada inesperada no pacote: ' + $entry.FullName) }
        $stream = $entry.Open()
        try { $zipHash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
        finally { $stream.Dispose() }
        if ($zipHash -ne (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash) {
            throw ('O conteúdo divergiu no pacote: ' + $entry.FullName)
        }
    }
} finally { $archive.Dispose() }
$digest = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash
Set-Content -LiteralPath $digestPath -Value ($digest + '  ' + [IO.Path]::GetFileName($archivePath)) -Encoding ASCII
Write-Output ('Pacote verificado · ' + $entries.Count + ' arquivos · ' + $archivePath)
Write-Output ('SHA256 · ' + $digest)
