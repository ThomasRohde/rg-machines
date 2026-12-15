# Project-local setup only. -Studio builds the CPU worker, -AudioOnly skips
# visual dependencies and can use a worker already bundled by -WithStudio.
[CmdletBinding()]
param([switch]$Offline, [switch]$AssetsOnly, [switch]$Studio, [switch]$AudioOnly)
$ErrorActionPreference = 'Stop'
if ($AssetsOnly -and $AudioOnly) { throw 'Choose just one of -AssetsOnly and -AudioOnly.' }
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $root '.tools'
New-Item -ItemType Directory -Force -Path $tools | Out-Null
$version = (Get-Content -LiteralPath (Join-Path $root '.node-version') -Raw).Trim()
$localNode = Join-Path $tools 'node_modules\node\bin\node.exe'
$node = if (Test-Path -LiteralPath $localNode) { $localNode } else { 'node' }
if (-not (Get-Command $node -ErrorAction SilentlyContinue) -or (& $node --version) -ne "v$version") {
    if ($Offline) { throw "Offline setup needs Node $version on PATH or in .tools." }
    npm.cmd install --prefix $tools --no-save --no-audit --no-fund "node@$version"
    if ($LASTEXITCODE -ne 0 -or (& $localNode --version) -ne "v$version") {
        throw 'Project-local Node setup failed.'
    }
}

if ($Studio -or $AudioOnly) {
    $project = Join-Path $root 'renderer\studio'
    $worker = Join-Path $project 'target\release\rg-studio.exe'
    if ($Studio -or !(Test-Path -LiteralPath $worker -PathType Leaf)) {
        if (!(Get-Command cargo -ErrorAction SilentlyContinue)) {
            throw 'Building Studio Audio needs Rust 1.88+ with MSVC and the Windows SDK. The portable app includes a ready-to-use worker.'
        }
        $options = @('--release','--locked','--manifest-path',(Join-Path $project 'Cargo.toml'),'--target-dir',(Join-Path $project 'target'))
        if ($Offline) { $options += '--offline' }
        cargo build @options
        if ($LASTEXITCODE) { throw 'Studio Audio build failed.' }
    }
    if (!(Test-Path -LiteralPath $worker -PathType Leaf)) { throw "Missing Studio Audio worker at $worker." }
    Write-Host "Studio Audio ready at $worker"
    if ($AudioOnly) { return }
}

function Get-VerifiedResource([string]$Uri, [string]$Path, [string]$Digest) {
    if (Test-Path -LiteralPath $Path) {
        if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Digest) {
            throw "Unexpected checksum at $Path. Move the file aside and retry."
        }
        return
    }
    if ($Offline) { throw "Missing offline resource at $Path" }
    $temp = $Path + '.' + [Guid]::NewGuid().ToString('N') + '.partial'
    Write-Host "Downloading $Uri"
    $ProgressPreference = 'SilentlyContinue'
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $temp -UserAgent 'RG-Render/0.1 (github.com/ThomasRohde/rg-machines)'
        if ((Get-FileHash -LiteralPath $temp -Algorithm SHA256).Hash -ne $Digest) {
            throw "SHA-256 mismatch for $Uri"
        }
        Move-Item -LiteralPath $temp -Destination $Path
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
}

if (-not $AssetsOnly -and -not $env:RG_BLENDER) {
    $package = 'blender-5.2.5-windows-x64'
    $zip = Join-Path $tools "$package.zip"
    $binary = Join-Path $tools "$package\blender.exe"
    if (-not (Test-Path -LiteralPath $binary) -or (Test-Path -LiteralPath $zip)) {
        # https://download.blender.org/release/Blender5.2/blender-5.2.5.sha256
        Get-VerifiedResource "https://download.blender.org/release/Blender5.2/$package.zip" $zip '1fad54a676c3bb08fdcb5a2ae1eaaf02f8c492af02bd5ca292bcdbb28b6bb29a'
    }
    if (-not (Test-Path -LiteralPath $binary)) {
        tar.exe -xf $zip -C $tools
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $binary)) {
            throw 'Portable Blender extraction failed.'
        }
    }
}
$maps = if ($env:RG_MATERIALS) { $env:RG_MATERIALS } else { Join-Path $tools 'rg-materials' }
New-Item -ItemType Directory -Force -Path $maps | Out-Null
$manifest = Get-Content -LiteralPath (Join-Path $root 'renderer\materials.json') -Raw | ConvertFrom-Json
foreach ($asset in $manifest) {
    if ($asset.file -notmatch '^[a-zA-Z0-9_]+\.jpg$' -or $asset.url -notlike 'https://dl.polyhaven.org/*') {
        throw 'Unexpected texture manifest entry.'
    }
    Get-VerifiedResource $asset.url (Join-Path $maps $asset.file) $asset.sha256
}

if ($AssetsOnly) { return }
& (Join-Path $root 'rg-render.cmd') doctor
if ($LASTEXITCODE -ne 0) { throw 'RG Render doctor reported an error.' }
