# Stage the Windows application. The private portable copy and the public
# installer use the same allowlist. The installer fetches media tools separately.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Destination,
    [string]$Examples,
    [string]$NodeLicense,
    [switch]$SkipBuild,
    [switch]$InstallerPayload,
    [switch]$FolderOnly
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $root 'desktop\rg-render'
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if (Test-Path -LiteralPath $target) { throw "Use a new delivery folder. $target already exists." }
if (-not $Examples) { $Examples = Join-Path $root 'examples' }
if ($InstallerPayload -and !$FolderOnly) { throw 'Installer staging cannot be distributed as a portable ZIP.' }
if (-not $SkipBuild) {
    cargo build --release --locked --manifest-path (Join-Path $desktop 'Cargo.toml')
    if ($LASTEXITCODE) { throw 'Desktop build failed.' }
}
$declared = & (Join-Path $PSScriptRoot 'desktop-version.ps1')
$binary = Get-Item -LiteralPath (Join-Path $desktop 'target\release\rg-render.exe')
$version = $binary.VersionInfo.ProductVersion
if ($version -ne $declared -or $binary.VersionInfo.ProductName -ne 'RG Render') { throw 'Missing Windows version information.' }
$node = Join-Path $root '.tools\node_modules\node\bin\node.exe'
$expected = (Get-Content -Raw -LiteralPath (Join-Path $root '.node-version')).Trim()
if ((& $node -v) -ne "v$expected") { throw "Expected Node v$expected." }
$native = 'renderer\native\target\release\rg-native.exe'
if (-not (Test-Path -LiteralPath (Join-Path $root $native))) { throw 'Build the production RG Native worker first.' }
$studio = 'renderer\studio\target\release\rg-studio.exe'
if (!$SkipBuild) { & (Join-Path $PSScriptRoot 'setup-rg-render.ps1') -Studio -AudioOnly }
if (!(Test-Path -LiteralPath (Join-Path $root $studio) -PathType Leaf)) {
    throw 'Build Studio Audio with scripts/setup-rg-render.ps1 -Studio -AudioOnly before using -SkipBuild.'
}
if (!$InstallerPayload) {
    $ffmpeg = Get-Item -LiteralPath (Get-Command ffmpeg.exe -CommandType Application | Select-Object -First 1).Source
    if ($ffmpeg.LinkType) { $ffmpeg = Get-Item -LiteralPath $ffmpeg.Target }
    $ffroot = $ffmpeg.Directory.Parent.FullName
    $ffprobe = Join-Path $ffmpeg.Directory.FullName 'ffprobe.exe'
    if (-not (Select-String -Quiet -LiteralPath (Join-Path $ffroot 'README.txt') -SimpleMatch '8.0.1-full_build-www.gyan.dev')) {
        throw 'This local package expects the Gyan 8.0.1 full build with the original GPL license and README.'
    }
}

$package = Join-Path $target 'RG Render'
$runtime = Join-Path $package 'Runtime'
$notices = Join-Path $package 'Notices'
New-Item -ItemType Directory -Path $target | Out-Null
New-Item -ItemType Directory -Path $package,$runtime,$notices | Out-Null
function Copy-PackageFile([string]$Source, [string]$To) {
    $from = (Get-Item -LiteralPath $Source).FullName
    [System.IO.Directory]::CreateDirectory((Split-Path -Parent $To)) | Out-Null
    [System.IO.File]::Copy($from,$To,$false)
}
function Copy-RuntimeFile([string]$Relative) {
    Copy-PackageFile (Join-Path $root $Relative) (Join-Path $runtime $Relative)
}
Copy-PackageFile $binary.FullName (Join-Path $package 'RG Render.exe')
Copy-PackageFile (Join-Path $PSScriptRoot 'rg-render-portable.cmd') (Join-Path $package 'rg-render.cmd')
Copy-PackageFile (Join-Path $desktop 'USER-GUIDE.txt') (Join-Path $package 'Start here.txt')
Copy-PackageFile (Join-Path $desktop 'THIRD-PARTY.txt') (Join-Path $notices 'Read me.txt')

# Extract only the reader, renderer modules and example films. The CLI
# packager remains the source of truth for the shared TypeScript dependency set.
$sidecar = Join-Path $target 'source-sidecar.zip'
& (Join-Path $PSScriptRoot 'package-rg-render.ps1') -Destination $sidecar -Examples $Examples | Out-Null
$zip = [IO.Compression.ZipFile]::OpenRead($sidecar)
$three = (Get-Content -Raw -LiteralPath (Join-Path $root 'renderer/three-runtime.json') | ConvertFrom-Json) |
    ForEach-Object { "node_modules/three/$_" }
try {
    foreach ($entry in $zip.Entries) {
        if (-not $entry.FullName.StartsWith('RG Render/')) { throw 'Invalid source package.' }
        $relative = $entry.FullName.Substring(10)
        if ($relative -notmatch '^(?:package\.json|\.node-version|(?:src|renderer)/[a-zA-Z0-9_/-]+\.(?:ts|json|py)|scripts/waveform\.ts|examples/(?:Breakfast Bell|Across the Room)\.rgfilm)$' -and
            $relative -notin $three) {
            continue
        }
        # The worker contains the profiles. The catalog report belongs to the source package.
        if ($relative.StartsWith('renderer/studio/')) { continue }
        $file = Join-Path $runtime $relative
        [IO.Directory]::CreateDirectory((Split-Path -Parent $file)) | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$file,$false)
    }
} finally { $zip.Dispose() }
Remove-Item -LiteralPath $sidecar
Copy-RuntimeFile 'renderer\desktop.ts'
Copy-RuntimeFile $native
Copy-RuntimeFile $studio
Copy-RuntimeFile '.tools\node_modules\node\bin\node.exe'
foreach ($name in 'OpenImageDenoise.dll','OpenImageDenoise_core.dll','OpenImageDenoise_device_cuda.dll') {
    Copy-RuntimeFile ".tools\native\oidn-2.5.1\rg-cuda\$name"
}
if (!$InstallerPayload) {
    foreach ($name in 'AgX_Base_sRGB.cube','luminance_compensation_bt2020.cube') {
        Copy-RuntimeFile ".tools\native\color\luts\$name"
    }
}
foreach ($map in (Get-Content -Raw -LiteralPath (Join-Path $root 'renderer\materials.json') | ConvertFrom-Json)) {
    if ($map.file -notmatch '^[A-Za-z0-9_]+\.jpg$') { throw 'Invalid material path.' }
    $relative = ".tools\rg-materials\$($map.file)"
    if ((Get-FileHash -LiteralPath (Join-Path $root $relative)).Hash -ne $map.sha256) { throw "Damaged material $relative." }
    Copy-RuntimeFile $relative
}
if (!$InstallerPayload) {
    Copy-PackageFile $ffmpeg.FullName (Join-Path $runtime 'bin\ffmpeg.exe')
    Copy-PackageFile $ffprobe (Join-Path $runtime 'bin\ffprobe.exe')
    foreach ($name in 'LICENSE','README.txt') {
        Copy-PackageFile (Join-Path $ffroot $name) (Join-Path $notices "FFmpeg\$name")
    }
}
foreach ($name in 'LICENSE.txt','third-party-programs.txt','third-party-programs-DPCPP.txt','third-party-programs-oneTBB.txt') {
    Copy-PackageFile (Join-Path $root ".tools\native\oidn-2.5.1\doc\$name") (Join-Path $notices "OpenImageDenoise\$name")
}
foreach ($name in 'LICENSE.txt','license_info.txt') {
    Copy-PackageFile (Join-Path $root ".tools\native\optix\$name") (Join-Path $notices "OptiX\$name")
}
$license = Join-Path $notices "Node-v$expected-LICENSE.txt"
if ($NodeLicense) {
    Copy-PackageFile $NodeLicense $license
} else {
    Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/v$expected/LICENSE" -UseBasicParsing -OutFile $license
}
if ((Get-FileHash -LiteralPath $license).Hash -ne '8E603AA87C70D36E497004F0DEC63111511CB61B7D65ACE12E10EA791599286C') {
    throw 'Unexpected Node.js license file. Verify against the pinned version.'
}
& $node (Join-Path $desktop 'notices.mjs') $notices
if ($LASTEXITCODE) { throw 'Could not produce dependency notices.' }

# Exercise the exact staged launcher, worker, dependency graph and example
# films, including installer payloads before FFmpeg and LUT provisioning.
foreach ($name in 'Breakfast Bell','Across the Room') {
    & (Join-Path $package 'rg-render.cmd') inspect (Join-Path $runtime "examples\$name.rgfilm") | Out-Null
    if ($LASTEXITCODE) { throw "Packaged reader could not open $name." }
}
& $node (Join-Path $PSScriptRoot 'check-directed-package.mjs') $runtime
if ($LASTEXITCODE) { throw 'Packaged desktop could not open the directed RG Film v2 export.' }
& (Join-Path $PSScriptRoot 'test-rg-studio-package.ps1') -Package $package -WorkDirectory $target
$checks = Get-ChildItem -LiteralPath $package -Recurse -File -Force | Sort-Object FullName | ForEach-Object {
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $hash + '  ' + $_.FullName.Substring($package.Length + 1).Replace('\','/')
}
[IO.File]::WriteAllLines((Join-Path $package 'SHA256SUMS.txt'), [string[]]$checks, [Text.UTF8Encoding]::new($false))
if (-not $FolderOnly) {
    $archive = Join-Path $target "RG-Render-$version-Windows-x64.zip"
    [IO.Compression.ZipFile]::CreateFromDirectory($package,$archive,[IO.Compression.CompressionLevel]::Optimal,$true)
    Get-FileHash -LiteralPath $archive -Algorithm SHA256
}
Get-Item -LiteralPath (Join-Path $package 'RG Render.exe')
