# Run the real CLI from an extracted source package, private portable copy or
# installation. No GPU, Blender, media tools or machine-wide Node required.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Package,
    [string]$WorkDirectory
)
$ErrorActionPreference = 'Stop'
$root = (Get-Item -LiteralPath $Package).FullName
$portable = Test-Path -LiteralPath (Join-Path $root 'Runtime') -PathType Container
$runtime = if ($portable) { Join-Path $root 'Runtime' } else { $root }
$launcher = Join-Path $root 'rg-render.cmd'
$film = Join-Path $runtime 'examples\Breakfast Bell.rgfilm'
$sourceHash = (Get-FileHash -LiteralPath $film).Hash
foreach ($file in 'renderer\cli.ts','renderer\audio.ts','renderer\studio\target\release\rg-studio.exe') {
    if (!(Test-Path -LiteralPath (Join-Path $runtime $file) -PathType Leaf)) { throw "Missing $file." }
}
$version = (Get-Content -Raw -LiteralPath (Join-Path $runtime '.node-version')).Trim()
$node = Join-Path $runtime '.tools\node_modules\node\bin\node.exe'
$systemPath = "$env:SystemRoot\System32;$env:SystemRoot"
if ($portable) {
    $notices = Join-Path $root 'Notices'
    if (!(Test-Path -LiteralPath (Join-Path $notices "Node-v$version-LICENSE.txt")) -or
        !(Select-String -Quiet -LiteralPath (Join-Path $notices 'Rust.txt') -Pattern '^serde_json v')) {
        throw 'Missing runtime or Studio dependency notices.'
    }
} elseif (!(Test-Path -LiteralPath $node -PathType Leaf)) {
    # The source CLI also supports a separately provisioned pinned Node.
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $systemPath += ';' + (Split-Path -Parent $node)
}
if ((& $node -v) -ne "v$version") { throw "Expected Node v$version." }

if (!$WorkDirectory) { $WorkDirectory = Split-Path -Parent $root }
$work = Join-Path (Get-Item -LiteralPath $WorkDirectory).FullName ("Studio check " + [guid]::NewGuid().ToString('N'))
$cache = Join-Path $work 'Cache'
$first = Join-Path $work 'Studio.wav'
$second = Join-Path $work 'Studio again.wav'
$original = Join-Path $work 'Original.wav'
New-Item -ItemType Directory -Path $work | Out-Null
function Invoke-PackagedAudio([string]$Track, [string[]]$Options) {
    $output = & $launcher audio $film --soundtrack $Track @Options
    if ($LASTEXITCODE) { throw "Packaged $Track failed. See $work." }
    $output -join [Environment]::NewLine
}
function Test-ExampleWave([string]$Path, [int]$Bits) {
    $bytes = [IO.File]::ReadAllBytes($Path)
    if ($bytes.Length -ne 44 + 240000 * $Bits / 4 -or
        [Text.Encoding]::ASCII.GetString($bytes,0,4) -cne 'RIFF' -or
        [Text.Encoding]::ASCII.GetString($bytes,8,8) -cne 'WAVEfmt ' -or
        [BitConverter]::ToUInt16($bytes,20) -ne 1 -or [BitConverter]::ToUInt16($bytes,22) -ne 2 -or
        [BitConverter]::ToUInt32($bytes,24) -ne 48000 -or [BitConverter]::ToUInt16($bytes,34) -ne $Bits -or
        [BitConverter]::ToUInt32($bytes,40) -ne $bytes.Length - 44) {
        throw "Expected 240000 frames of 48 kHz stereo PCM$Bits at $Path."
    }
}

$previousPath = $env:PATH
$previousCache = $env:RG_STUDIO_CACHE
try {
    # In particular, prevent finding developer copies of Node, cargo or FFmpeg.
    $env:PATH = $systemPath
    $env:RG_STUDIO_CACHE = $cache
    $help = & $launcher help
    if ($LASTEXITCODE -or !($help -match '--listen') -or !($help -match '--compare')) {
        throw 'Missing packaged Studio listening controls.'
    }
    $cold = Invoke-PackagedAudio studio @('--status')
    if ($cold -notmatch '\bnot generated\b' -or ((Test-Path -LiteralPath $cache) -and (Get-ChildItem -LiteralPath $cache -Force))) {
        throw 'A cold status request should not synthesize audio.'
    }
    $generated = Invoke-PackagedAudio studio @('--out',$first)
    Test-ExampleWave $first 24
    $receipts = @(Get-ChildItem -LiteralPath $cache -File -Filter '*.json')
    if ($receipts.Count -ne 1 -or $receipts[0].BaseName -cnotmatch '^[a-f0-9]{64}$') { throw 'Expected one Studio cache receipt.' }
    $receipt = Get-Content -Raw -LiteralPath $receipts[0].FullName | ConvertFrom-Json
    $digest = (Get-FileHash -LiteralPath $first).Hash
    $cached = Get-Item -LiteralPath (Join-Path $cache ($receipts[0].BaseName + '.wav'))
    $stamp = $cached.LastWriteTimeUtc
    if ($generated -notmatch '\bready\b' -or $receipt.track -cne 'studio' -or $receipt.key -cne $receipts[0].BaseName -or
        $receipt.sha256 -ne $digest -or (Get-FileHash -LiteralPath $cached.FullName).Hash -ne $digest -or
        $receipt.peak -le 0 -or $receipt.peak -gt 1) { throw 'Invalid Studio cache entry.' }
    $reuse = Invoke-PackagedAudio studio @('--out',$second)
    if ($reuse -notmatch '\bcached\b' -or (Get-FileHash -LiteralPath $second).Hash -ne $digest -or
        (Get-Item -LiteralPath $cached.FullName).LastWriteTimeUtc -ne $stamp) {
        throw 'The packaged CLI did not reuse the verified Studio mix.'
    }
    Invoke-PackagedAudio original @('--out',$original) | Out-Null
    Test-ExampleWave $original 16
    if ((Get-FileHash -LiteralPath $film).Hash -ne $sourceHash) { throw 'Packaged example changed.' }
    Write-Host "Verified Studio generation and cache reuse, Original and 240000 sample frames. Studio SHA-256 $digest"
} finally {
    $env:PATH = $previousPath
    $env:RG_STUDIO_CACHE = $previousCache
}
# Remove only the test's known outputs. Keep evidence on failure.
Remove-Item -LiteralPath $first,$second,$original
foreach ($file in (Get-ChildItem -LiteralPath $cache -File)) {
    if ($file.Name -cmatch '^[a-f0-9]{64}\.(json|wav)$') { Remove-Item -LiteralPath $file.FullName }
}
[IO.Directory]::Delete($cache)
[IO.Directory]::Delete($work)
