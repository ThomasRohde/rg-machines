# Windows x64 public installer. The caller first provisions RG Native with -BuildOnly.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Destination,
    [string]$Compiler = $env:RG_ISCC,
    [string]$NodeLicense,
    [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $root 'desktop\rg-render'
$version = & (Join-Path $PSScriptRoot 'desktop-version.ps1')
$dir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if (Test-Path -LiteralPath $dir) { throw "Use an unused build directory instead of $dir" }
if (!$Compiler) {
    $Compiler = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") |
        Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if (!$Compiler -or !(Test-Path -LiteralPath $Compiler -PathType Leaf)) { throw 'Set RG_ISCC to the Inno Setup 6 compiler (ISCC.exe).' }
$stage = Join-Path $dir 'stage'
$payload = Join-Path $stage 'RG Render'
$out = Join-Path $dir 'release'
& (Join-Path $PSScriptRoot 'package-rg-desktop.ps1') -Destination $stage -InstallerPayload -FolderOnly -SkipBuild:$SkipBuild -NodeLicense $NodeLicense | Out-Null
if ((Test-Path -LiteralPath "$payload\Runtime\bin") -or (Test-Path -LiteralPath "$payload\Runtime\.tools\native\color")) {
    throw 'The installer must obtain external media components directly from their publishers.'
}
$mark = Get-ChildItem -LiteralPath "$desktop\target\release\build" -Filter mark.ico -File -Recurse |
    Where-Object { $_.FullName -match '\\rg-render[-\\]' } | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
if (!$mark) { throw 'Build RG Render before compiling the installer.' }
$terms = Join-Path $dir 'Terms.txt'
$intro = Get-Content -LiteralPath "$desktop\installer\NVIDIA.txt" -Raw
$license = Get-Content -LiteralPath "$payload\Notices\OptiX\LICENSE.txt" -Raw
[IO.File]::WriteAllText($terms, $intro + [Environment]::NewLine + $license, [Text.UTF8Encoding]::new($true))
New-Item -ItemType Directory -Path $out | Out-Null
& $Compiler /Q "/O$out" "/DReleaseVersion=$version" "/DPayload=$payload" "/DMark=$($mark.FullName)" "/DTerms=$terms" "$desktop\installer\Setup.iss"
if ($LASTEXITCODE) { throw 'Installer compilation failed.' }
$file = Get-Item -LiteralPath (Join-Path $out "RG-Render-$version-Windows-x64-Setup.exe")
if ($file.VersionInfo.ProductVersion.Trim() -ne $version -or $file.VersionInfo.ProductVersionRaw.ToString() -ne "$version.0") { throw 'Installer version mismatch.' }
$sum = (Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$($file.FullName).sha256", "$sum  $($file.Name)" + [Environment]::NewLine, [Text.Encoding]::ASCII)
$file | Select-Object Name, Length, @{n='SHA256';e={$sum}} | Format-List
