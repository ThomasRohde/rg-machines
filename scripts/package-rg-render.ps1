# Make a source-based sidecar from a fixed allowlist. No local caches or user
# recordings are included by default. -WithStudio also carries a prebuilt
# audio worker and its dependency notices. This never publishes the archive.
[CmdletBinding()]
param(
    [string]$Destination = 'output\rg-render\RG-Render-Windows.zip',
    [string]$Examples,
    [switch]$WithNative,
    [switch]$WithStudio
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if (Test-Path -LiteralPath $target) { throw "Choose a new ZIP path. Already exists at $target" }

# Carry the workshop's pinned mesh constructors and license without a browser,
# Rapier or any package installation on the rendering machine.
$members = [ordered]@{ 'README.md' = (Join-Path $root 'renderer\WINDOWS.md') }
foreach ($relative in @(
    '.node-version', 'rg-render.cmd',
    'scripts/setup-rg-render.ps1', 'scripts/test-rg-studio-package.ps1', 'scripts/verify-render.mjs', 'scripts/waveform.ts',
    'renderer/cli.ts', 'renderer/arguments.ts', 'renderer/audio.ts', 'renderer/native-options.ts', 'renderer/encode.ts', 'renderer/job.ts',
    'renderer/telemetry.ts', 'renderer/benchmark.ts', 'renderer/platform.ts', 'renderer/scene.ts', 'renderer/materials.json',
    'renderer/blender/geometry.py', 'renderer/blender/look.py', 'renderer/blender/motion.py',
    'renderer/blender/studio.py', 'renderer/blender/worker.py',
    'renderer/shared-sources.json', 'renderer/three-runtime.json', 'renderer/mesh.ts', 'renderer/clock.rs'
)) {
    $members[$relative] = Join-Path $root $relative
}
foreach ($file in (Get-Content -Raw -LiteralPath $members['renderer/three-runtime.json'] | ConvertFrom-Json)) {
    if ($file -notmatch '^(LICENSE|package\.json|(?:build|examples/jsm)/[a-zA-Z0-9_/.]+\.js)$' -or $file.Contains('..')) { throw "Invalid Three.js path $file" }
    $relative = "node_modules/three/$file"
    $members[$relative] = Join-Path $root $relative
}
# Use the same explicit dependency list as the render identity.
foreach ($relative in (Get-Content -Raw -LiteralPath $members['renderer/shared-sources.json'] | ConvertFrom-Json)) {
    if ($relative -notmatch '^src/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+[.]ts$') { throw "Invalid source path $relative" }
    $members[$relative] = Join-Path $root $relative
}
# Studio has no GPU dependencies. Include the score tables and test modules
# alongside the locked source even in the small, source-only CLI package.
foreach ($relative in @(
    'Cargo.toml', 'Cargo.lock', 'materials.tsv', 'bodies.tsv', 'coverage.json', 'tests/catalog.rs', 'tests/motion.rs',
    'README.md', 'LISTENING.md', 'SPECIAL.md', 'PLAN.md',
    'src/body.rs', 'src/dsp.rs', 'src/impact.rs', 'src/lib.rs', 'src/main.rs',
    'src/master.rs', 'src/retime.rs', 'src/mechanism.rs', 'src/monitor.rs', 'src/rolling.rs', 'src/rolling/wood.rs', 'src/room.rs', 'src/space.rs', 'src/speaker.rs', 'src/timeline.rs',
    'src/special/actions.rs', 'src/special/air.rs', 'src/special/circuit.rs', 'src/special/exciter.rs',
    'src/special/mod.rs', 'src/special/score.rs', 'src/special/signals.tsv', 'src/special/tests.rs', 'src/special/water.rs'
)) {
    $members["renderer/studio/$relative"] = Join-Path $root "renderer/studio/$relative"
}
if ($WithStudio) {
    $worker = 'renderer/studio/target/release/rg-studio.exe'
    $members[$worker] = Join-Path $root $worker
    if (!(Test-Path -LiteralPath $members[$worker] -PathType Leaf)) {
        throw 'Build the worker with scripts/setup-rg-render.ps1 -Studio -AudioOnly before packaging with -WithStudio.'
    }
    # This package ships just the audio worker. Include its own locked graph,
    # without needing a desktop or CUDA build to collect the original notices.
    $cargo = cargo metadata --format-version 1 --offline --locked --filter-platform x86_64-pc-windows-msvc --manifest-path $members['renderer/studio/Cargo.toml']
    if ($LASTEXITCODE) { throw 'Cannot read offline Studio dependency metadata.' }
    $crates = ($cargo | ConvertFrom-Json).packages | Where-Object source | Sort-Object name,version
    $index = foreach ($crate in $crates) {
        $id = "$($crate.name)-$($crate.version)"
        if ($id -notmatch '^[a-zA-Z0-9_+.-]+$' -or $id.Contains('..')) { throw "Invalid crate $id" }
        $folder = Split-Path -Parent $crate.manifest_path
        $files = Get-ChildItem -LiteralPath $folder -File | Where-Object { $_.Name -match '^(LICENSE|LICENCE|COPYING|NOTICE|COPYRIGHT|UNLICENSE)([._-][a-zA-Z0-9_.-]+)?$' }
        if (!$files) { throw "No license found for $id." }
        foreach ($file in $files) { $members["Notices/Studio/$id/$($file.Name)"] = $file.FullName }
        "$id | $($crate.license) | https://crates.io/crates/$($crate.name)/$($crate.version)"
    }
    if (!$index) { throw 'Empty Studio notice inventory.' }
}
if ($WithNative) {
    $members['scripts/setup-rg-native.ps1'] = Join-Path $root 'scripts/setup-rg-native.ps1'
    foreach ($check in @('scripts/check-native-programs.mjs','scripts/verify-native.mjs','src/contracts.md')) {
        $members[$check] = Join-Path $root $check
    }
    $members['renderer/README.md'] = Join-Path $root 'renderer/README.md'
    $members['renderer/INTEGRATION.md'] = Join-Path $root 'renderer/INTEGRATION.md'
    $members['renderer/FORMAT.md'] = Join-Path $root 'renderer/FORMAT.md'
    foreach ($relative in @(
        'Cargo.lock', 'Cargo.toml', 'build.rs', 'energy.rs', 'README.md', 'ARCHITECTURE.md', 'BENCHMARK.md', 'JOURNAL.md', 'DEVELOPMENT.md',
        'RESULTS.md', 'INTEGRATING.md',
        'examples/display.rs', 'examples/film_shutter.rs', 'examples/geometry.rs', 'examples/glass.rs',
        'examples/panels.rs', 'examples/photometry.rs', 'examples/scene_reuse.rs', 'examples/sensor.rs',
        'examples/shutter_gpu.rs', 'examples/stocks.rs', 'examples/geometry/coverage.rs', 'examples/geometry/velocity.rs',
        'examples/sensor/film.rs', 'examples/sensor/fixture.rs', 'examples/sensor/grids.rs', 'examples/sensor/traversal.rs',
        'bridge/optix.cpp', 'bridge/furnace.cpp',
        'bridge/chart.h', 'bridge/view.cpp', 'bridge/balanced.cpp', 'bridge/closed.cpp', 'kernels/Cargo.toml', 'kernels/build.rs', 'kernels/lib.rs', 'kernels/variants.rs',
        'shaders/solar.h', 'shaders/disc.h',
        'shaders/microglass.h', 'shaders/spatial.h', 'shaders/flow.h', 'shaders/confidence.h', 'shaders/budget.h', 'shaders/footprint.h', 'shaders/inclusion.h', 'shaders/ball_optics.h', 'shaders/caustics.h', 'shaders/bsdf.h', 'shaders/energy.h', 'shaders/irradiance.h', 'shaders/layout.h', 'shaders/light.h',
        'shaders/panels.h', 'shaders/panel_strategy.h', 'shaders/stock.h', 'shaders/selection.h', 'shaders/grain.h', 'shaders/lens.h', 'shaders/net.h', 'shaders/transport.h', 'shaders/sampling.h', 'shaders/surface.h', 'shaders/trace.cu',
        'src/lib.rs', 'src/main.rs', 'src/scene.rs', 'src/motion.rs', 'src/variation.rs',
        'src/output.rs', 'src/packing.rs', 'src/worker.rs', 'src/color.rs', 'src/geometry/machine.rs', 'src/geometry/animation.rs',
        'src/geometry/mod.rs', 'src/geometry/residency.rs', 'src/geometry/primitives.rs', 'src/geometry/studio.rs', 'src/geometry/workshop.rs',
        'src/geometry/turning_check.rs', 'src/gpu/solar_probe.rs', 'src/gpu/visibility_probe.rs',
        'src/gpu/flight_probe.rs', 'src/gpu/focus_probe.rs', 'src/gpu/lens_probe.rs',
        'src/gpu/solar.rs', 'src/gpu/disc.rs',
        'src/geometry/sweep.rs', 'src/gpu/accel.rs', 'src/gpu/atlas.rs', 'src/gpu/balls.rs', 'src/gpu/denoise.rs',
        'src/gpu/device.rs', 'src/gpu/ffi.rs', 'src/gpu/physical.rs', 'src/gpu/film_probe.rs', 'src/gpu/mod.rs', 'src/gpu/kernel.rs', 'src/gpu/pipeline.rs',
        'src/gpu/spatial.rs', 'src/gpu/flow.rs', 'src/gpu/queue.rs', 'src/gpu/texture.rs', 'src/gpu/oidn.rs', 'src/gpu/pixel.rs'
    )) {
        $members["renderer/native/$relative"] = Join-Path $root "renderer/native/$relative"
    }
}
if ($Examples) {
    $dir = (Resolve-Path -LiteralPath $Examples).Path
    foreach ($name in @('Breakfast Bell.rgfilm', 'Across the Room.rgfilm')) {
        $members["examples/$name"] = Join-Path $dir $name
    }
}
foreach ($file in $members.Values) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing file at $file" }
}

New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
$temp = $target + '.' + [Guid]::NewGuid().ToString('N') + '.partial'
try {
    $zip = [System.IO.Compression.ZipFile]::Open($temp, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        $documents = [ordered]@{ 'package.json' = '{"name":"rg-render","type":"module","private":true}' }
        if ($WithStudio) { $documents['Notices/Studio/Components.txt'] = $index -join [Environment]::NewLine }
        foreach ($document in $documents.GetEnumerator()) {
            $entry = $zip.CreateEntry('RG Render/' + $document.Key)
            $writer = [System.IO.StreamWriter]::new($entry.Open(), [System.Text.UTF8Encoding]::new($false))
            try { $writer.WriteLine($document.Value) }
            finally { $writer.Dispose() }
        }
        foreach ($member in $members.GetEnumerator()) {
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip, $member.Value, ('RG Render/' + $member.Key)
            ) | Out-Null
        }
    } finally { $zip.Dispose() }
    [System.IO.File]::Move($temp, $target)
} finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
Get-FileHash -LiteralPath $target -Algorithm SHA256
