# Windows x64, MSVC and Rust. All downloaded tools stay in this checkout.
[CmdletBinding()]
param([switch]$Offline, [switch]$BuildOnly, [switch]$WithOIDN = $true, [switch]$Research, [switch]$ExtendedSearch, [switch]$FocusedLight, [switch]$Studio)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$native = Join-Path $root '.tools\native'
$manifest = Join-Path $root 'renderer\native\Cargo.toml'
if (-not [Environment]::Is64BitProcess -or $env:OS -ne 'Windows_NT') {
    throw 'RG Native currently builds on 64-bit Windows.'
}
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw 'Install Rust for x86_64-pc-windows-msvc with the Visual C++ build tools and Windows SDK.'
}
# Reuse Node and the exact nine maps without downloading or probing Blender.
& (Join-Path $PSScriptRoot 'setup-rg-render.ps1') -AssetsOnly -Offline:$Offline -Studio:$Studio
foreach ($part in 'cuda','optix','color\luts') {
    New-Item -ItemType Directory -Force -Path (Join-Path $native $part) | Out-Null
}

function Get-NativeResource([string]$Uri, [string]$File, [string]$Digest) {
    $path = Join-Path $native $File
    if (Test-Path -LiteralPath $path) {
        if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $Digest) {
            throw "Unexpected checksum at $path. Move it aside and retry."
        }
        return $path
    }
    if ($Offline) { throw "Missing offline dependency at $path" }
    $temp = $path + '.' + [Guid]::NewGuid().ToString('N') + '.partial'
    $ProgressPreference = 'SilentlyContinue'
    try {
        Write-Host "Downloading $Uri"
        Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $temp
        if ((Get-FileHash -LiteralPath $temp -Algorithm SHA256).Hash -ne $Digest) {
            throw "Unexpected checksum for $Uri"
        }
        Move-Item -LiteralPath $temp -Destination $path
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
    return $path
}

function Expand-NativeArchive([string]$File, [string]$Folder) {
    $dest = Join-Path $native $Folder
    tar.exe -xf $File -C $dest --strip-components=1
    if ($LASTEXITCODE) { throw "Failed to unpack $File" }
}

# See NVIDIA redistrib_12.9.1.json. No driver, global PATH change or SDK installer.
$redist = 'https://developer.download.nvidia.com/compute/cuda/redist'
$packages = @(
    @('cuda_cudart','12.9.79','179e9c43b0735ffe67207b3da556eb5a0c50f3047961882b7657d3b822d34ef8'),
    @('cuda_nvcc','12.9.86','227b109663b5e57d2718bcabb24a4ba0d9d4e52d958e327dc476f7c28691be85'),
    @('cuda_cccl','12.9.27','17aaa7c6b8f94a417d8f3261780b7e34b9cbdfab7513bce86768623b06aa28b5')
)
foreach ($package in $packages) {
    $id,$version,$sha = $package
    $uri = "$redist/$id/windows-x86_64/$id-windows-x86_64-$version-archive.zip"
    Expand-NativeArchive (Get-NativeResource $uri "$id.zip" $sha) 'cuda'
}
$uri = 'https://codeload.github.com/NVIDIA/optix-dev/zip/fff65c2a7c592f1ea5f1661ad7d2381cf965f9bd'
$zip = Get-NativeResource $uri 'optix.zip' '45455400fedbc8b894a0fdf81474431369a7d8637be3a86c217351d8bee4316d'
Expand-NativeArchive $zip 'optix'

$cm = 'https://raw.githubusercontent.com/blender/blender/v5.2.5/release/datafiles/colormanagement'
Get-NativeResource "$cm/config.ocio" 'color\config.ocio' 'f10891fc7d34e78e71b535e3f92b3c612177320f990641283247cb84bb8d62ad' | Out-Null
Get-NativeResource "$cm/luts/AgX_Base_sRGB.cube" 'color\luts\AgX_Base_sRGB.cube' 'e707a36f3e90ee79bc342332febf91334c02ce3974cac700ece00ca9d4507491' | Out-Null
Get-NativeResource "$cm/luts/luminance_compensation_bt2020.cube" 'color\luts\luminance_compensation_bt2020.cube' 'e3f5adcd8c08f77a96be141e8d504d58125cc80216a7a641abc970c85840cfd2' | Out-Null

if ($WithOIDN) {
    $uri = 'https://github.com/RenderKit/oidn/releases/download/v2.5.1/oidn-2.5.1.x64.windows.zip'
    $oidn = Get-NativeResource $uri 'oidn-2.5.1.zip' 'f11f91bc072a5e3a564515724cb72ab8fcfbc445c84a84c197ff9b16cc01396f'
    New-Item -ItemType Directory -Force -Path (Join-Path $native 'oidn-2.5.1') | Out-Null
    Expand-NativeArchive $oidn 'oidn-2.5.1'
    # A CUDA-only loader directory avoids unrelated plugins and driver probes.
    # The optional CPU test uses the same runtime with one different module.
    $source = Join-Path $native 'oidn-2.5.1\bin'
    foreach ($backend in 'cuda','cpu') {
        $dest = Join-Path $native "oidn-2.5.1\rg-$backend"
        New-Item -ItemType Directory -Force -Path $dest | Out-Null
        $files = @('OpenImageDenoise.dll','OpenImageDenoise_core.dll',"OpenImageDenoise_device_$backend.dll")
        if ($backend -eq 'cpu') { $files += 'tbb12.dll' }
        foreach ($file in $files) { Copy-Item -LiteralPath (Join-Path $source $file) -Destination $dest }
    }
}

$options = @('--release','--locked','--manifest-path',$manifest)
if ($Offline) { $options += '--offline' }
if ($Research) { $options += @('--features','research') }
if ($ExtendedSearch) { $options += @('--features','extended-search') }
if ($FocusedLight) { $options += @('--features','focused-light') }
cargo build @options
if ($LASTEXITCODE) { throw 'Native build failed. Check MSVC, the Windows SDK and Rust.' }
if (-not $BuildOnly) {
    $filter = if ($WithOIDN) { 'oidn' } else { 'optix' }
    & (Join-Path $root 'rg-render.cmd') doctor --backend rust --denoiser $filter
    if ($LASTEXITCODE) { throw 'Native GPU probe failed.' }
}
