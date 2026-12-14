# Provision a clean GitHub-hosted Windows runner. No changes to the user's PATH.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'Run this bootstrap only on a GitHub-hosted runner.'
}
$root = Split-Path -Parent $PSScriptRoot
function Get-PinnedDownload([string]$Uri,[string]$Path,[string]$Sha) {
    curl.exe --fail --location --silent --show-error --retry 4 --proto '=https' $Uri -o $Path
    if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $Path).Hash -ne $Sha) { throw "Cannot verify $Uri" }
}
$nodeDir = Join-Path $root '.tools\node_modules\node\bin'
New-Item -ItemType Directory -Force -Path $nodeDir | Out-Null
$version = (Get-Content -LiteralPath (Join-Path $root '.node-version') -Raw).Trim()
Get-PinnedDownload "https://nodejs.org/dist/v$version/win-x64/node.exe" (Join-Path $nodeDir 'node.exe') '833569f1bb586ea2e7547383f02b5f1fc3fb70fd9204399c40625603c3794588'
$installer = Join-Path $env:RUNNER_TEMP 'inno-6.7.4.exe'
Get-PinnedDownload 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe' $installer 'a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c'
$compilerDir = Join-Path $env:RUNNER_TEMP 'IS6'
$p = Start-Process -FilePath $installer -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /CURRENTUSER /NOICONS /DIR=""$compilerDir""" -WindowStyle Hidden -PassThru -Wait
if ($p.ExitCode -or !(Test-Path -LiteralPath "$compilerDir\ISCC.exe")) { throw 'Inno Setup installation failed.' }
"RG_ISCC=$compilerDir\ISCC.exe" | Out-File -FilePath $env:GITHUB_ENV -Append -Encoding utf8
