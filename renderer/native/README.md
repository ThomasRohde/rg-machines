# RG Native for Windows

Use this backend for an NVIDIA GPU render without installing Blender. It reads the same verified export and produces the same file types as Cycles. The browser does not need to be open. It never simulates another take.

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
$film = 'output\benchmark\inputs\Breakfast Bell.rgfilm'  # Or any exported RG film
.\rg-render.cmd inspect $film
.\rg-render.cmd still $film --backend rust --at 0.6 --width 1920 --out output\still
.\rg-render.cmd preview $film --backend rust --mode production --out output\draft
.\rg-render.cmd render $film --backend rust --mode cinematic --preset cinema-4k --profile --out output\final
.\rg-render.cmd render $film --backend rust --mode production --preset cinema-hd --out output\fast
```

- Blender remains the default. Choose `--backend rust` explicitly. Cinematic is the default native mode. Production uses a smaller sample budget and fewer diffuse and glossy bounces. Both evaluate the requested dimensions, camera, depth of field, exposure, workshop geometry, scanned maps and recorded motion. There is no spatial upscaler.
- `--frames 14,39-55,119` renders zero-based inclusive ranges. Press Ctrl+C to cancel. Run the same command with `--resume` and omit the range to fill gaps and encode. Resume verifies the job identity and both hashes for every pair. A half-written pair is rendered again. Use a new directory if the worker, shader, driver, film, maps, LUTs, backend or settings changed. The frame range and profiling switch may change.
- `--samples` and `--threshold` override adaptive budgets. The engines use different error estimators. `--experiment fixed` disables the native adaptive stop. `--experiment no-denoise`, `rebuild`, `serial` and `irradiance` isolate the denoiser, top-level refit, asynchronous writer and temporal diffuse-light cache. The experimental `caustic` variant solves the two refractions of sunlight through smooth glass balls, with a bounded gain and local wood receiver support. The `grain` variant evaluates object-space pores, brushed metal and end-grain distortion with the reference frequencies and a distance-dependent bump filter. Use `wide` or `narrow` to test 6 million or 0.5 million primary samples per dispatch against the 2 million default, rounded down to whole rows with a minimum of one. The experimental `compact` scheduler continues unfinished pixels in batches of 8 or 16 samples. All three variants retain the same per-pixel sample indices. See [the scheduler check](BENCHMARK.md#scheduling-controls) for the numerical test. Diagnostic views are separate jobs. Try `--diagnostic normal`, `material`, `albedo`, `depth` or `variance` (fraction of the sample cap spent). Diagnostics bypass the display transform.
- Each accepted pair contains RGB half-float scene-linear EXR, RGB16 AgX PNG and a JSON receipt. Complete movies get a verified H.264 MP4 plus ProRes 422 HQ unless `--mp4-only` is requested. The same browser stereo mix or silence is used. `--profile` collects worker memory and NVIDIA counters when available.

## Test

```powershell
cargo fmt --manifest-path renderer/native/Cargo.toml --check
cargo test --manifest-path renderer/native/Cargo.toml --locked --release
cargo clippy --manifest-path renderer/native/Cargo.toml --locked --release --all-targets -- -D warnings
```

The repository additionally contains app, comparison and recovery tests. Set the project Node first. The last command requires the exact benchmark export, an idle GPU and a new test directory. It only damages disposable pairs generated for that test.

```powershell
$env:PATH="$PWD\.tools\node_modules\node\bin;$env:PATH"
node scripts/check-projections.mjs $film --native-cpu
node scripts/verify-native.mjs $film output\recovery-test
```

A CPU-only build can exercise scene, geometry and motion code without NVIDIA SDKs via `cargo test --manifest-path renderer/native/Cargo.toml --locked --no-default-features`. A CPU-only binary supports the private check command and never silently falls back to CPU rendering. Use the release build with the default features for the CLI.
