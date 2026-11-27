param(
    [string]$HerdrExe,
    [switch]$NoShortcut,
    [switch]$ReplaceHerdrDesktopShortcut
)

$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'pack'
$manifest = Get-Content -LiteralPath (Join-Path $source 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (!$HerdrExe) {
    $HerdrExe = Join-Path $env:LOCALAPPDATA 'Programs\herdr-app\herdr-app.exe'
    if (!(Test-Path -LiteralPath $HerdrExe)) {
        $HerdrExe = (Get-Command herdr-app.exe -ErrorAction Stop).Source
    }
}
$HerdrExe = (Resolve-Path -LiteralPath $HerdrExe).Path
$version = ((& $HerdrExe --version | Out-String)).Trim()
if ($version -ne "herdr-app $($manifest.upstreamVersion)") {
    throw "This pack requires Herdr Desktop $($manifest.upstreamVersion). Found: $version"
}

$appHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } elseif ($env:XDG_CONFIG_HOME) {
    Join-Path $env:XDG_CONFIG_HOME 'herdr-app'
} else {
    Join-Path $env:USERPROFILE '.config\herdr-app'
}
$runtime = Join-Path $env:LOCALAPPDATA 'HerdrRu\client'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$activeManifest = Join-Path $runtime 'pack\manifest.json'
$previousManifest = Join-Path $runtime 'previous-manifest.json'
$newManifest = Join-Path $source 'manifest.json'
if ((Test-Path -LiteralPath $activeManifest) -and
    ([IO.File]::ReadAllText($activeManifest) -cne [IO.File]::ReadAllText($newManifest))) {
    Copy-Item -LiteralPath $activeManifest -Destination $previousManifest -Force
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'scripts\Start-HerdrRu.ps1') -Destination $runtime -Force
Copy-Item -LiteralPath $source -Destination $runtime -Recurse -Force
[IO.File]::WriteAllText((Join-Path $runtime 'settings.json'), (@{
    appHome = [IO.Path]::GetFullPath($appHome)
    herdr = $HerdrExe
} | ConvertTo-Json))

function Add-ProgramPath([string] $key, [string[]] $candidates) {
    if ($paths.Contains($key)) { return }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            $paths[$key] = $candidate
            return
        }
    }
}

$paths = [ordered]@{}
$pathsFile = Join-Path $appHome 'ru-agent-paths.json'
if (Test-Path -LiteralPath $pathsFile) {
    $oldPaths = Get-Content -LiteralPath $pathsFile -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($property in $oldPaths.PSObject.Properties) {
        if ($property.Value -is [string] -and (Test-Path -LiteralPath $property.Value -PathType Leaf)) {
            $paths[$property.Name] = $property.Value
        }
    }
}
$node = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
$codex = (Get-Command codex.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
$agy = (Get-Command agy.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
$zcodeTerminal = (Get-Command zcode.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
Add-ProgramPath 'node' @($node, (Join-Path $env:ProgramFiles 'nodejs\node.exe'))
Add-ProgramPath 'codex' @($codex)
Add-ProgramPath 'agy' @($agy, (Join-Path $env:USERPROFILE '.gemini\bin\agy.exe'))
Add-ProgramPath 'zcode' @((Join-Path $env:ProgramFiles 'ZCode\ZCode.exe'), (Join-Path $env:LOCALAPPDATA 'Programs\ZCode\ZCode.exe'))
Add-ProgramPath 'deepseek' @((Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\DeepSeek Harness.exe'),
    (Join-Path $env:ProgramFiles 'DeepSeek Harness\DeepSeek Harness.exe'))
if ($zcodeTerminal -ne $paths['zcode']) { Add-ProgramPath 'zcodeTerminal' @($zcodeTerminal) }
Add-ProgramPath 'zcodeDist' @((Join-Path $env:LOCALAPPDATA 'HerdrRu\tools\zcode\bin\zcode.mjs'))
if ($paths.Contains('zcodeCli')) { $paths.Remove('zcodeCli') }
New-Item -ItemType Directory -Path $appHome -Force | Out-Null
[IO.File]::WriteAllText($pathsFile, ($paths | ConvertTo-Json))

if (!$NoShortcut) {
    $shell = New-Object -ComObject WScript.Shell
    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    $programs = [Environment]::GetFolderPath('Programs')
    $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $launchScript = Join-Path $runtime 'Start-HerdrRu.ps1'
    $destinations = @((Join-Path $desktop 'Herdr RU.lnk'), (Join-Path $programs 'Herdr RU.lnk'))
    if ($ReplaceHerdrDesktopShortcut) {
        foreach ($directory in @($desktop, $programs)) {
            $item = Join-Path $directory 'Herdr Desktop.lnk'
            if (Test-Path -LiteralPath $item) {
                $shortcut = $shell.CreateShortcut($item)
                $ourShortcut = $shortcut.TargetPath -eq $powershell -and
                    $shortcut.Arguments.EndsWith(('-File "{0}"' -f $launchScript), [StringComparison]::OrdinalIgnoreCase)
                if ($shortcut.TargetPath -eq $HerdrExe -or $ourShortcut) { $destinations += $item }
            }
        }
    }
    foreach ($item in $destinations) {
        $shortcut = $shell.CreateShortcut($item)
        $shortcut.TargetPath = $powershell
        $shortcut.Arguments = "-NoLogo -NoProfile -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File ""$launchScript"""
        $shortcut.WorkingDirectory = $env:USERPROFILE
        $shortcut.IconLocation = "$HerdrExe,0"
        $shortcut.Save()
    }
}

& (Join-Path $runtime 'Start-HerdrRu.ps1')
