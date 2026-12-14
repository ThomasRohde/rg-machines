# Change only the application version and create its release notes. Never tag or publish.
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][ValidateSet('major','minor','patch')][string]$Part,
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string]$Notes
)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($Notes)) { throw 'Supply release notes or a short change summary.' }
$desktop = Join-Path $PSScriptRoot '..\desktop\rg-render'
$manifest = Join-Path $desktop 'Cargo.toml'
$lock = Join-Path $desktop 'Cargo.lock'
$old = & (Join-Path $PSScriptRoot 'desktop-version.ps1')
$numbers = [int[]]$old.Split('.')
switch ($Part) {
    major { $numbers[0]++; $numbers[1] = 0; $numbers[2] = 0 }
    minor { $numbers[1]++; $numbers[2] = 0 }
    patch { $numbers[2]++ }
}
if ($numbers -gt 65535) { throw 'Version component exceeds the 16-bit Windows limit.' }
$new = $numbers -join '.'
$notesFile = Join-Path $desktop "releases\$new.md"
if (Test-Path -LiteralPath $notesFile) { throw "Release notes already exist at $notesFile" }
$original = [IO.File]::ReadAllText($manifest)
$locked = [IO.File]::ReadAllText($lock)
# Replace only the named root package, leaving all dependency resolutions alone.
$pattern = '(?m)^name = "rg-render"\r?\nversion = "' + [regex]::Escape($old) + '"(?=\r?$)'
foreach ($file in @($original,$locked)) {
    if ([regex]::Matches($file,$pattern).Count -ne 1) { throw 'Cargo package versions differ or are ambiguous.' }
}
if (!$PSCmdlet.ShouldProcess("RG Render $old", "Set version $new and create notes")) { return }
$utf8 = [Text.UTF8Encoding]::new($false)
$change = 'name = "rg-render"' + [char]10 + 'version = "' + $new + '"'
$body = "## RG Render $new for Windows`n`n" + $Notes.Trim() + "`n`nIn an installed copy of RG Render 1.1.0 or newer, open **Settings → Software updates**. For 1.0.0 or a fresh installation, download **RG-Render-$new-Windows-x64-Setup.exe** and run Setup. See the [installation guide](https://github.com/ThomasRohde/rg-machines/blob/rg-render-v$new/desktop/rg-render/README.md) for requirements.`n"
$stream = [IO.File]::Open($notesFile,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
try {
    try {
        $bytes = $utf8.GetBytes($body)
        $stream.Write($bytes,0,$bytes.Length)
    } finally { $stream.Dispose() }
    [IO.File]::WriteAllText($manifest,[regex]::Replace($original,$pattern,$change),$utf8)
    [IO.File]::WriteAllText($lock,[regex]::Replace($locked,$pattern,$change),$utf8)
    & (Join-Path $PSScriptRoot 'desktop-version.ps1') -Tag "rg-render-v$new" | Out-Null
} catch {
    [IO.File]::WriteAllText($manifest,$original,$utf8)
    [IO.File]::WriteAllText($lock,$locked,$utf8)
    [IO.File]::Delete($notesFile)
    throw
}
Write-Host "RG Render $old -> $new. Review the Cargo files and $notesFile before committing."
