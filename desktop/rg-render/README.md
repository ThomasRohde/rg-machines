# RG Render Desktop

Open a recording from the workshop, check the camera cuts, then render a still or film on Windows x64. [Start here](USER-GUIDE.txt) covers the portable build, controls and recovery. No browser process, compiler, standalone Node installation or Blender installation is needed for normal use.

## For artists

1. In RG Machines, run the machine and select **Watch → Share → Export for local rendering**. The [film contract](../../renderer/INTEGRATION.md#supported-films) describes which parts and ramp profiles the workers can reproduce.
2. Extract the complete Windows ZIP. Launch **RG Render.exe**. Open the export or choose an example.
3. Press **Space** to generate and play a quick preview. Choose **Production** or **Cinematic**, check the frame range and destination, then render. **Queue** keeps pending, interrupted and completed jobs.

RG Native is the desktop default. Filmstrips and previews always use this worker. Blender Cycles is available as an optional reference for stills and movies. The [shared CLI](../../renderer/README.md) retains its defaults.

## Working from source

Use a Windows x64 MSVC Rust toolchain, Windows SDK and the [production worker setup](../../renderer/native/README.md#install-from-source). Keep the pinned Node runtime under `.tools`, and FFmpeg and FFprobe on PATH. The two example exports belong in `output\benchmark\inputs` and stay out of Git. Open your own exports from any folder.

Run these commands at the repository root in PowerShell.

```powershell
$manifest = 'desktop/rg-render/Cargo.toml'
cargo build --locked --manifest-path $manifest
& '.\desktop\rg-render\target\debug\rg-render.exe' 'C:\Films\My Film.rgfilm'
cargo test --locked --manifest-path $manifest
cargo clippy --locked --all-targets --manifest-path $manifest -- -D warnings
npm test
npm run build
```

With the local worker setup, both named example exports and an interactive Windows session, run the three additional integration cases. They use the actual reader, GPUI's Windows file-drop events and an isolated process tree. They do not invoke a film render.

```powershell
cargo test --locked --manifest-path $manifest -- --include-ignored --test-threads=1
```

Use a dedicated absolute `RG_STUDIO_HOME` only for testing. That also isolates the default destination under the test profile. The normal profile uses `%LOCALAPPDATA%\RG Render` and the normal destination is `%USERPROFILE%\Videos\RG Render`.

## Packaging a private copy

The [packager](../../scripts/package-rg-desktop.ps1) expects the production worker, Node, nine material maps, two display LUTs, OIDN CUDA modules, two example exports and the Gyan FFmpeg 8.0.1 full Windows installation. Run it from a fully provisioned checkout with Cargo's locked dependency sources available. Supply an original Node license with `-NodeLicense` to package offline. Otherwise the script downloads and checks the pinned notice.

```powershell
.\scripts\package-rg-desktop.ps1 -Destination 'output\rg-desktop\v1' -Examples 'output\benchmark\inputs'
```

Choose an unused directory. The script reuses the CLI source allowlist, builds the optimized desktop application, collects runtime notices, checks both inputs through the packaged reader and creates a portable folder and ZIP. `-SkipBuild` accepts an already-built release executable. `-FolderOnly` skips compression. Each package includes a SHA-256 manifest. Read [third-party notices](THIRD-PARTY.txt) before considering external distribution.

## Maintenance map

| Area | Source and invariant |
| --- | --- |
| Window and design | `main.rs`, `style.rs`, `home.rs`, `workspace.rs`, `inspector.rs`, `panels.rs`. GPUI Kit 0.12.0 with GPUI Pre, Kit components and assets. Cargo.lock pins the graph. |
| Film and worker | `engine.rs`, `process.rs`, [desktop bridge](../../renderer/desktop.ts). Versioned newline-delimited JSON over private pipes. Reading, hashing and validation use the shared TypeScript code. No network listener or simulation. |
| Queue | `model.rs`, `jobs.rs`. Capture each request's source digest and settings. Only one job runs. A Windows Job Object owns the process tree. Close requests cancellation and waits for the worker. |
| Results and cache | `storage.rs`. Reserve a new folder, write an ownership marker, verify outputs before cleanup and check file receipts. Only completed cache entries count toward the 1 GiB limit. User deliveries and incomplete jobs are excluded from eviction. |
| Motion and sound | `viewer.rs`, `player.rs`, `media.rs`. A bounded FFmpeg pipe feeds a two-frame channel. Playback is capped at 1080p for display. Pausing and seeking decode at delivery resolution. WAV output uses WinMM. |
| Tests | `src/tests.rs`, [bridge cases](../../tests/desktop-bridge.test.ts). For release validation, also launch the extracted executable outside the repository, inspect a fresh export and verify a short delivery. |

The desktop supplies a verified input digest for every render. On resume the engine checks the worker build, settings, assets and device. Avoid changing these while a project has unfinished work. Only the desktop requests a finished movie for a partial range. Ordinary CLI ranges retain the existing intermediate-frame behavior.

[Optional follow-up work](BACKLOG.md)
