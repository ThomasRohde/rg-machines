# RG Render Desktop

Open a recording from the workshop, check the camera cuts, then render a still or film on Windows x64. [Start here](USER-GUIDE.txt) covers installation, controls and recovery. No browser process, compiler, standalone Node installation or Blender installation is needed for normal use.

## Install RG Render

Open [GitHub Releases](https://github.com/ThomasRohde/rg-machines/releases) and choose the newest **RG Render** release. Download the file ending in **Windows-x64-Setup.exe**. Windows may show an unknown publisher warning because the installer has no Windows code-signing certificate. Each 1.1.0 or later release includes a SHA-256 file and a detached Ed25519 signature. Use the [verification instructions](RELEASING.md#verify-a-download) to check your download.

Setup adds RG Render to Start for your account, offers a desktop shortcut and registers **Open with** for `.rgfilm`. It retrieves and checks FFmpeg, FFprobe and two colour tables over HTTPS. You can open films and render offline. Allow 1.5 GB of free space during setup, plus working space for films.

Use Windows 10 or 11 x64 with the [Visual C++ x64 runtime](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/) and an NVIDIA RTX GPU with CUDA 12.9 and OptiX 9 driver support. Run **Settings → Run diagnostics** to check your setup.

## Update RG Render

**Coming from 1.0.0?** Finish pending renders, close RG Render and run the newest installer once. Keep your existing installation in place.

From 1.1.0, installed copies check GitHub for stable RG Render releases about once a day while the app is open. An **Update** button appears when a newer version is available. You can also use **Settings → Software updates** to check now, read release notes or switch off daily checks. Checks send no recordings, filenames or settings.

Choose **Download**, then **Install and restart** when you are ready. The app verifies the update signature and installer before offering to restart. Active or queued jobs must finish first. Finish interrupted jobs too if you want to resume them with the current renderer. Changes to the current film’s render settings are temporary. After setup, reopen the film from Recent. Keep the internet connection active until setup finishes.

You can keep working offline or cancel a download. If an update fails, retry from Settings or run the public installer manually. Portable copies support manual checks and links to GitHub. They do not update in place. Reinstalling the same version repairs missing files. An older installer will stop if it detects a newer version. Use Windows **Settings → Apps** to uninstall. Your films and profile stay in place.

## For artists

Use **RG Render 1.4.0 or later** for Director Studio exports in [RG Film v2](../../renderer/FORMAT.md). If 1.3.0 or earlier reported a new export as incomplete or damaged, update and reopen the same file first. RG Render also opens v1 films and recordings from the [full workshop catalog](../../renderer/COVERAGE.md).

1. In RG Machines, run the machine and select **Watch → Share → Export for local rendering**. The [film contract](../../renderer/INTEGRATION.md#supported-films) describes which parts and ramp profiles the workers can reproduce.
2. Open the export in **RG Render**, drop a `.rgtake` into the window or try an included example. A standalone take gets a fresh Director edit with scenery at 1×. It starts silent. A `.rgfilm` retains its saved shots, timing, scenery choice and any embedded mix. Director Studio v2 films show **Directed** under Playback, with the original take duration and Natural or Physical sound treatment. The filmstrip, stills, waveform and movie range all use the edited film time.
3. Press **Space** to generate and play a quick preview. Choose **Production** or **Cinematic**, check the frame range and destination, then render. **Queue** keeps pending, interrupted and completed jobs.

RG Native is the desktop default. Filmstrips and previews always use this worker. Blender Cycles is available as an optional reference for stills and movies. The [shared CLI](../../renderer/README.md) retains its defaults.

### Studio Audio

Open a film or take, choose **Studio** in the inspector and select **Generate soundtrack**. **Listen & tune** opens the waveform, comparison and acoustic controls. Use the A/B buttons to audition the same instant at matched levels. **Export WAV** writes the full selected soundtrack, independent of the movie range. The [user guide](USER-GUIDE.txt) describes the source selection, cache and export behaviour.

The audio worker runs locally on the CPU. You can export audio without rendering any pictures. Choose Studio to add sound to a silent recording. RG Render remembers the last 32 recording preferences by source digest.

## Bundled examples

Choose **Try an example** for *Breakfast Bell* (5 seconds, 2 shots) or open *Across the Room* from **Examples** (27 seconds, 6 shots). Press **Space** to preview the Cinematic Director's cuts. Both recordings use the original machines at normal speed with scenery, 240 Hz motion and a 48 kHz stereo mix.

To refresh them, open each original machine in the workshop, run it and select **Director**, **1×**, scenery and sound. Use **Watch → Share → Export for local rendering**. Replace the two files in [examples](../../examples) and update their [SHA-256 checksums](../../examples/SHA256SUMS.txt). The film tests compare the exported camera keys and motion with a fresh run. The installer test checks the installed files.

## Working from source

Use a Windows x64 MSVC Rust toolchain, Windows SDK and the [production worker setup](../../renderer/native/README.md#install-from-source). Keep the pinned Node runtime under `.tools`, and FFmpeg and FFprobe on PATH. The two release examples live in [`examples`](../../examples). All other `.rgfilm` files are ignored by default. Open your own exports from any folder.

Run these commands at the repository root in PowerShell.

```powershell
$manifest = 'desktop/rg-render/Cargo.toml'
cargo build --release --locked --manifest-path renderer/studio/Cargo.toml
cargo build --locked --manifest-path $manifest
& '.\desktop\rg-render\target\debug\rg-render.exe' 'C:\Films\My Film.rgfilm'
cargo test --locked --manifest-path $manifest
cargo clippy --locked --all-targets --manifest-path $manifest -- -D warnings
npm test
npm run build
```

With the local worker setup, both named example exports, an active audio device and an interactive Windows session, run the additional integration cases. The native tests exercise the reader, GPUI, cancellation, WinMM with a muted signal, A/B switching, lossless export and process cleanup. Run each GPUI window test in its own process. The following cases do not render a movie.

```powershell
$env:RG_STUDIO_CACHE = Join-Path (Get-Location) 'output/studio/desktop-cache'
cargo test --locked --manifest-path $manifest -- --include-ignored --skip published_update_download --skip native_window_accepts_external_film --skip catalog_drop_to_movie --test-threads=1
cargo test --locked --manifest-path $manifest native_window_accepts_external_film -- --ignored --test-threads=1
```

To exercise a v2 edit in a hidden GPUI window, set `RG_STUDIO_TEST_DIRECTION` to the absolute path of a directed `.rgfilm`, then run the `native_window_accepts_external_film` command above. It simulates dropping the file into a fresh profile and checks that Desktop reads the directed timeline. For a v2 film with an embedded mix, run `native_studio_audio_lifecycle_without_video` with `--ignored --test-threads=1` and the same variable to check both track lengths, muted listening, A/B switching, export and reopen. An additional muted film or take can be supplied through `RG_STUDIO_TEST_TAKE`.

Use a dedicated absolute `RG_STUDIO_HOME` only for testing. That also isolates the default destination under the test profile. Set `RG_STUDIO_CACHE` independently to isolate WAVs from the shared CLI cache. The normal profile uses `%LOCALAPPDATA%\RG Render` and the normal destination is `%USERPROFILE%\Videos\RG Render`.

For the shared toy shop regression set `RG_STUDIO_TEST_TAKE` to the absolute path of the original *Midnight in the Toy Shop.rgtake* before running the native checks. The hidden GPUI test also opens the recording, confirms its silent default, enables Studio and checks the generated frame count.

On an OptiX machine, test the full path from a Windows file drop to a
filmstrip, preview and 1080p60 movie. The hidden, muted window uses a
new profile. Set `RG_STUDIO_TEST_TAKE` to an absolute take or film path
(default `review/table.rgtake`). To keep the result, set
`RG_STUDIO_TEST_OUTPUT` to a new absolute directory under an existing
parent. With the original Midnight recording the test checks all 11
parts, 17 tracks, 18 signals, 20 impacts and 276 movie frames.

```powershell
cargo test --release --locked --manifest-path $manifest catalog_drop_to_movie -- --ignored --test-threads=1 --nocapture
```

## Packaging and releases

See [versioning and release instructions](RELEASING.md) to build the Windows installer, check it or publish a version. The GitHub workflow builds the app and native worker from the tagged source and tests the installer before publication.

### Private portable copy

The [packager](../../scripts/package-rg-desktop.ps1) expects the production worker, Node, nine material maps, two display LUTs, OIDN CUDA modules, two example exports and the Gyan FFmpeg 8.0.1 full Windows installation. Run it from a fully provisioned checkout with Cargo's locked dependency sources available. Supply an original Node license with `-NodeLicense` to package offline. Otherwise the script downloads and checks the pinned notice.

```powershell
.\scripts\package-rg-desktop.ps1 -Destination 'output\rg-desktop\v1'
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
| Studio Audio | `audio.rs`, `audio_panel.rs`, `audition.rs`. The bridge validates the source and computes cache identity. The desktop rechecks WAV structure, length and SHA-256. A single 48 kHz WinMM cursor plays both monitor sources with a 10 ms crossfade and up to 40 ms of queued sound. The 16-bit monitor copies stay separate from the 24-bit Studio master. |
| Updates | `update_panel.rs`, `updates.rs`, `updates/installer.rs`. Check stable tags and verify the signed checksum before launching Setup with an idle queue. See [release signing](RELEASING.md#update-signing). |
| Tests | `src/tests.rs`, `src/updates/tests.rs`, [bridge cases](../../tests/desktop-bridge.test.ts). For release validation, also launch the extracted executable outside the repository, inspect a fresh export and verify a short delivery. |

The desktop supplies a verified input digest for every render. On resume the engine checks the worker build, settings, assets and device. Avoid changing these while a project has unfinished work. Only the desktop requests a finished movie for a partial range. Ordinary CLI ranges retain the existing intermediate-frame behavior.

[Optional follow-up work](BACKLOG.md)
