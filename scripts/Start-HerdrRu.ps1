$ErrorActionPreference = 'Stop'

function Get-TextDigest([string] $file) {
    $payload = [Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($file).Replace("`r`n","`n"))
    $hash = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($hash.ComputeHash($payload))).Replace('-','').ToLowerInvariant() }
    finally { $hash.Dispose() }
}

function Get-HerdrStatus([string] $exe) {
    try {
        $state = & $exe status 2>$null | Out-String
        if ($LASTEXITCODE -ne 0) { return $null }
        return $state | ConvertFrom-Json
    } catch { return $null }
}

$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$pack = Join-Path $PSScriptRoot 'pack'
$manifest = Get-Content -LiteralPath (Join-Path $pack 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$previous = @{}
$previousFile = Join-Path $PSScriptRoot 'previous-manifest.json'
if (Test-Path -LiteralPath $previousFile) {
    $oldPack = Get-Content -LiteralPath $previousFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($oldPack.upstreamVersion -eq $manifest.upstreamVersion) {
        foreach ($file in $oldPack.files) { $previous[$file.path] = $file.translated }
    }
}
$env:HERDR_APP_HOME = $config.appHome
$exe = $config.herdr
$version = ((& $exe --version | Out-String)).Trim()
if ($version -ne "herdr-app $($manifest.upstreamVersion)") {
    Start-Process -FilePath $exe
    Write-Warning "Herdr RU $($manifest.upstreamVersion) cannot patch $version."
    exit
}

$status = Get-HerdrStatus $exe
if (!$status) {
    Start-Process -FilePath $exe
    for ($attempt = 0; $attempt -lt 60 -and !$status; $attempt++) {
        Start-Sleep -Milliseconds 175
        $status = Get-HerdrStatus $exe
    }
}
if (!$status) { throw 'Herdr did not open its Control socket.' }

$modSource = Join-Path $pack 'mods'
$modRoot = Join-Path $config.appHome 'mods'
if (Test-Path -LiteralPath $modSource) {
    New-Item -ItemType Directory -Path $modRoot -Force | Out-Null
    Get-ChildItem -LiteralPath $modSource -Directory | Copy-Item -Destination $modRoot -Recurse -Force
}

$applied = 0
$skipped = @()
foreach ($entry in $manifest.files) {
    if ($entry.path -notmatch '^(frame|mods)/[a-z0-9-]+/([a-z0-9-]+/)*[a-z0-9-]+\.js$') {
        throw "Unexpected path in the localization manifest."
    }
    $translated = Join-Path (Join-Path $pack 'native') ($entry.path.Replace('/','\'))
    if ((Get-TextDigest $translated) -ne $entry.translated) { throw "Invalid pack file: $($entry.path)" }
    $installed = Join-Path $config.appHome ($entry.path.Replace('/','\'))
    if (!(Test-Path -LiteralPath $installed -PathType Leaf)) { $skipped += $entry.path; continue }
    $current = Get-TextDigest $installed
    if ($current -eq $entry.translated) { continue }
    if ($current -ne $entry.original -and $current -ne $previous[$entry.path]) { $skipped += $entry.path; continue }
    [IO.File]::WriteAllText($installed, [IO.File]::ReadAllText($translated))
    $applied++
}

$keysPath = Join-Path $config.appHome 'keys.json'
$keys = Get-Content -LiteralPath $keysPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($null -eq $keys.global) { $keys | Add-Member -NotePropertyName global -NotePropertyValue ([PSCustomObject]@{}) }
if ($null -eq $keys.global.'ctrl-shift-a') {
    $keys.global | Add-Member -NotePropertyName 'ctrl-shift-a' -NotePropertyValue 'mod.open:ru-agent'
    [IO.File]::WriteAllText($keysPath, ($keys | ConvertTo-Json -Depth 16))
}

if ($skipped.Count) { Write-Warning ("Files with a different source were skipped: " + ($skipped -join ', ')) }
Write-Output "Herdr RU: $applied files applied."
