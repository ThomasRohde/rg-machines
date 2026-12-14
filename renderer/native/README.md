# RG Native for Windows

Rust/OptiX is the primary development backend in the shared RG Render checkout. It runs on NVIDIA hardware without installing Blender. It reads the same verified export and produces the same file types as Cycles. The browser does not need to be open. It never simulates another take.

See [measured results](RESULTS.md), [native integration checks](INTEGRATING.md) and the [shared CLI guide](../README.md). For quick revisions choose Production. For a finished workshop film start with Cinematic. Cycles remains the CLI default and the reference for difficult glass and reflective metal. [RG Render Desktop](../../desktop/rg-render/README.md) starts on Rust/OptiX.

## Install from source

Use a short checkout path on 64-bit Windows. Install or provide these prerequisites first.

- A recent NVIDIA driver with CUDA 12.9 and OptiX 9.0 support. The worker selects the first visible NVIDIA device at compute capability 7.5 or later. This machine uses an RTX 4060 Laptop with driver 581.57. The real probe is the compatibility test.
- Stable Rust for x86_64-pc-windows-msvc (1.88+), Cargo, Visual Studio C++ x64 build tools, Windows SDK and tar.exe. The installer uses the compiler detected by the Rust cc crate.
- The pinned Node release or npm for the local bootstrap. FFmpeg and ffprobe must be on PATH or in RG_FFMPEG and RG_FFPROBE. Enable libx264, AAC, prores_ks and PCM.

In PowerShell at the repository root or in the extracted RG Render folder, run

```powershell
.\scripts\setup-rg-native.ps1
.\rg-render.cmd doctor --backend rust
```

Setup downloads the verified Node package if necessary, the nine [Poly Haven CC0](https://polyhaven.com/license) maps, NVIDIA's CUDA 12.9.1 compiler and headers, OptiX 9.0 headers and the Blender 5.2.5 AgX tables. These live under `.tools`. Cargo uses its usual dependency cache. No changes to the driver, system SDK, global PATH or browser app are needed. The SDK and asset sources are listed in [ARCHITECTURE.md](ARCHITECTURE.md). Setup builds the CUDA shader variants to PTX and embeds them in the release worker. A missing shader, wrong material digest or unsupported GPU is a hard error.

The normal release includes both rendering modes, all output filters and the recovery controls. For the larger library of named shader experiments, add `-Research` to setup or use `cargo build --manifest-path renderer/native/Cargo.toml --release --locked --features research`. Run `renderer\native\target\release\rg-native.exe programs` to inspect the embedded GPU programs and their individual hashes offline. Both builds use the same source and compiler settings. Their different binary identities deliberately prevent resuming a render across builds.

Use `-BuildOnly` when the GPU is busy. Add `-Offline` once the archives, maps, pinned Node and locked Cargo dependencies are cached. For subsequent development builds run `cargo build --manifest-path renderer/native/Cargo.toml --release --locked`. The runtime needs the worker, driver, material maps, two LUTs, Node, FFmpeg, the CLI sources and the selected denoiser runtime. It does not invoke nvcc. Override the worker with RG_NATIVE or set RG_MATERIALS to a shared verified maps directory. Select a CUDA device via CUDA_VISIBLE_DEVICES before launching the CLI.

### Denoising

Setup includes Open Image Denoise (OIDN) 2.5.1 by default, using an additional verified archive of about 54 MiB. The module shares the primary CUDA context with the path tracer. To build without it, use `-WithOIDN:$false` and pass `--denoiser optix` on doctor and every native job. No Blender installation or denoiser DLLs from Blender are needed.

| Option | Guide processing |
| --- | --- |
| `--denoiser oidn` | High-quality albedo and normal prefilters, then high-quality HDR beauty. |
| `--denoiser oidn-quick` or `oidn-balanced` | Faster prefilters with the same high-quality beauty pass. |
| `--denoiser oidn-fast` | Use raw guides with high-quality beauty. |
| `--denoiser oidn-spatial` | Use an experimental local feature filter with high-quality beauty. |
| `--denoiser optix` | Use NVIDIA's HDR model with albedo and normal guides. |
| `--denoiser off` | Leave the accumulated samples unfiltered. |

Every choice operates at output resolution. The loader checks the pinned OIDN libraries and device type. There is no CPU fallback. A separate OIDN test can run on a CPU using `cargo test --manifest-path renderer/native/Cargo.toml --release --locked gpu::oidn -- --ignored`.

The camera samples a 1.5-pixel Blackman–Harris filter for each axis and an f/5.6 nonagon. `--pixel-filter box` isolates the alternative one-pixel box. Neither option changes resolution. These options apply only to native jobs, and a switch changes the cache key.

## Render

```powershell
$film = if (Test-Path '.\examples\Breakfast Bell.rgfilm') {
    '.\examples\Breakfast Bell.rgfilm'  # Extracted Windows package with examples
} else {
    '.\output\benchmark\inputs\Breakfast Bell.rgfilm'  # Local comparison workspace
}
# For your own film, set $film to the exported .rgfilm path.
.\rg-render.cmd inspect $film
.\rg-render.cmd still $film --backend rust --at 0.6 --width 1920 --out output\still
.\rg-render.cmd preview $film --backend rust --mode production --out output\draft
.\rg-render.cmd render $film --backend rust --mode cinematic --preset cinema-4k --profile --out output\final
.\rg-render.cmd render $film --backend rust --mode production --preset cinema-hd --out output\fast
```

For a short check at the final settings, render the two frames around the last cut. This creates verified image pairs. Remove the frame selection and add `--resume` to finish the film later.

```powershell
.\rg-render.cmd render $film --backend rust --mode production --preset cinema-4k --frames 53,54 --out output\bell-check
```

### Choose a mode

Blender remains the default. Choose `--backend rust` explicitly. The native renderer defaults to Cinematic. Try a short range in Production to check the cut and pace before spending time on the final film. Both use the same scene, recorded poses, 90° motion shutter, depth of field, scanned maps and full output resolution. Both trace paths with limits of 10 total bounces, 3 diffuse, 4 glossy and 8 transmission. Neither mode upscales or synthesizes missing frames.

The first three columns after the mode give **maximum camera paths per pixel** for a render or still. Five lens, subpixel and shutter probes assign a pixel to a tier. A probe that sees glass ends the search. Mixed metal means the probes disagree at a metal boundary.

| Mode | Ordinary | Edge or metal | Mixed metal or glass | Noise threshold | Denoiser | Focused solar rays |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| Cinematic | 48 | 96 | 192 | 0.018 | `oidn` | 65,536 |
| Production | 8 | 20 | 40 | 0.055 | `oidn-quick` | 16,384 |

Cinematic retains finer surface detail. Production reduces sampling on low-variance surfaces, omits the extra pore detail and uses cheaper guide prefilters. Both may stop early on ordinary surfaces, edges and metal interiors. Mixed metal and glass spend the assigned cap. The threshold is specific to the native error estimator. A value shared with Cycles gives different stopping behaviour.

The last column counts **additional rays**, limited to the direct reflection of the sun on the front of the glass. Each marked glass pixel gets 32 pilot rays. The worker discards them, then traces either the focused count above or 128 new rays where none found the sun. This does not resample the rest of the light path. `--samples` changes the camera budget, including the proportionate ordinary and edge tiers. It leaves this separate reflection budget unchanged. `--threshold` overrides the adaptive threshold. A preview uses a cap of 24 and threshold 0.055 at 960 × 540 by default.

For small, fast glass, try `scripts\setup-rg-native.ps1 -ExtendedSearch` or build with `--features extended-search`. This optional build spends up to 1,024 pilot rays on each marked pixel. It shares a search budget of about four million rays per exposure, with a minimum of 32 per marked pixel. The estimate uses the original 128-ray fallback and the focused counts above. Each exposure reports its own coverage. Use a fresh output directory when changing builds. The standard benchmark uses the fixed 32-ray pilot.

### Render a range, pause or resume

```powershell
.\rg-render.cmd render $film --backend rust --mode production --preset cinema-4k --frames 14,38-55,119 --out output\subset
.\rg-render.cmd render $film --backend rust --mode production --preset cinema-4k --resume --out output\subset
```

Frame numbers start at zero and both endpoints are included. Each filtered movie frame can use a previous and next independently rendered exposure in the **same shot**. The worker reprojects by object and camera motion, checks depth and identity, rejects glass and selected reflective surfaces, and limits the contribution to a range around the current pixel. This is an approximation. Fast shadows and moving reflections can still differ from an independent exposure.

* An isolated frame in the middle of a shot can cost up to three exposures. The worker computes missing neighbours automatically and writes only the requested frames. A continuous film reuses neighbours and traces each exposure once. This works in either request order and after a restart. Choose `render --frames 14` to see the movie frame with its actual shutter and filter. Use `still --at 0.600` for an independent take time, with a zero-degree shutter by default.
* Press Ctrl+C to cancel. Rerun with `--resume` and omit the range to fill gaps and encode. Resume verifies the job identity and both hashes for every pair. A half-written or corrupted pair is rendered again. Use a new directory if the worker, shader, driver, film, maps, LUTs, backend or settings changed. The frame range and profiling switch may change.
* Each accepted pair contains RGB half-float scene-linear EXR, RGB16 AgX PNG and a JSON receipt. Complete renders get a verified H.264 MP4 plus ProRes 422 HQ unless `--mp4-only` is requested. The same browser stereo mix or silence is used. `--profile` collects worker memory and NVIDIA counters when available.

### Inspect the result

Run the following controls in separate output directories. All keep the selected mode’s light transport program.

| Option | What changes |
| --- | --- |
| `--experiment independent` | Keep adaptive allocation, reflected sun and spatial denoising. Disable adjacent exposures. |
| `--denoiser off` | Disable both spatial and temporal filtering. Keep optical allocation and the extra reflected sunlight pass. |
| `--experiment uniform --samples 96 --threshold 0.018` | Use a common camera cap and adaptive stop. Disable tiering, extra reflection rays and temporal filtering. |
| `--experiment fixed --samples 16` | Trace exactly 16 camera samples everywhere, without adaptive stopping, tiering, extra reflection rays or temporal filtering. |
| `--experiment serial` | Wait for file output before continuing. |
| `--experiment rebuild` | Always rebuild the top-level structure. Temporal rendering already rebuilds each newly generated exposure. |

Use `--diagnostic normal`, `material`, `albedo`, `depth`, `visibility`, `early`, `late` or `variance` for a separate diagnostic job. Variance shows the fraction of the cap spent. Diagnostics bypass the display transform, denoisers and extra solar rays. Check `.\rg-render.cmd help experiments` for the larger research library, including the experimental irradiance cache, caustics and alternative ray schedules. Some require setup with `-Research`. The [benchmark guide](BENCHMARK.md) in the repository explains the controls and reproduction steps.

## Test

```powershell
cargo fmt --manifest-path renderer/native/Cargo.toml --check
cargo test --manifest-path renderer/native/Cargo.toml --locked --release
cargo clippy --manifest-path renderer/native/Cargo.toml --locked --release --all-targets -- -D warnings
```

On an idle OptiX GPU, run `cargo test --manifest-path renderer/native/Cargo.toml --release --locked --lib worker::moving_card_control -- --ignored --nocapture` to compare primary guides with and without secondary light transport on a moving triangle. This covers both delivery modes and two diagnostic schedules. Add `--features research` before `--lib` for the additional ten experimental schedules.

The repository additionally contains app, comparison and recovery tests. Run the projection check from a full checkout with npm dependencies installed. The recovery test also ships in the native source package. Set the project Node first. The last command requires the exact benchmark export, an idle GPU and a new test directory. It only damages disposable pairs generated for that test.

```powershell
$env:PATH="$PWD\.tools\node_modules\node\bin;$env:PATH"
node scripts/check-projections.mjs $film --native-cpu
node scripts/verify-native.mjs $film output\recovery-test
```

A CPU-only build can exercise scene, geometry and motion code without NVIDIA SDKs via `cargo test --manifest-path renderer/native/Cargo.toml --locked --no-default-features`. A CPU-only binary supports the private check command and never silently falls back to CPU rendering. Use the release build with the default features for the CLI.
