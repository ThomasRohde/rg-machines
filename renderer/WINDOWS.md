# RG Render for Windows

Save a movie script with **Watch → Share → Export for local rendering** in a workshop build that supports the feature. After the download you can close the browser. The example package includes two ready-to-use scripts.

Director Studio films use RG Film v2. Use `rg-render inspect` to see the take length, film length and selected sound treatment. Stills use exact film seconds in v2 and recorded take seconds in v1. Original plays the saved mix. Studio Audio keeps strike pitch with Natural and lets pitch follow motion with Physical. Both workflows retain your edit, including slow motion, holds and replays.

Extract the entire ZIP. Open PowerShell in the extracted **RG Render** folder. Use Windows x64 with npm and [FFmpeg and ffprobe](https://ffmpeg.org/download.html) available on PATH. The FFmpeg build needs libx264, AAC, prores_ks and PCM. This package was tested with FFmpeg 8.0.1.

## Studio Audio

For sound alone, use the CPU worker. The portable desktop package includes everything for offline generation. With this **source** ZIP, run the following in the extracted directory. The first command uses a bundled Studio executable when available, otherwise it builds one with Rust MSVC and the Windows SDK. Add `-Offline` when the pinned Node version and any required build dependencies are already local.

```powershell
.\scripts\setup-rg-render.ps1 -AudioOnly
$film = '.\examples\Breakfast Bell.rgfilm'
.\rg-render.cmd audio $film --soundtrack studio --out 'Studio.wav'
.\rg-render.cmd audio $film --compare
```

Use A for Original, B for Studio and Q to stop. A raw take or muted film starts silent and requires explicit Studio selection. Use `--soundtrack studio` on preview and render too. The [Studio Audio guide](renderer/studio/README.md) explains room settings, ambience, listening and regeneration.

## First use with RG Native

If the package contains `scripts\setup-rg-native.ps1`, you can render on an NVIDIA RTX GPU without Blender. Setup builds the worker from source. It needs a compatible NVIDIA driver, Rust 1.88 or later, the MSVC C++ build tools and the Windows SDK. See [the native guide](renderer/native/README.md) for prerequisites and offline setup.

With the supplied examples, run these commands to check the camera cut in *Breakfast Bell* at 1.405 seconds (24 fps). Substitute your own `.rgfilm` and a valid frame range if you have a package without examples.

```powershell
.\scripts\setup-rg-native.ps1
.\rg-render.cmd doctor --backend rust
$film = '.\examples\Breakfast Bell.rgfilm'
.\rg-render.cmd render $film --backend rust --mode production --preset cinema-4k --frames '33,34' --out output\bell-check
```

Open `output\bell-check\frames` for the two display images. To finish the movie, replace `--frames '33,34'` with `--resume` in the same command. Choose `--mode cinematic` and a new output directory for the highest native quality. The commands below use the default Blender backend. Add `--backend rust` to use the native worker with still, preview or render.

## First use with Blender

```powershell
.\scripts\setup-rg-render.ps1
```

Setup checks the pinned Node version, installing it under `.tools` with npm if needed. It downloads [Blender 5.2.5 LTS](https://download.blender.org/release/Blender5.2/) and nine [CC0](https://polyhaven.com/license) maps from Poly Haven, verifies SHA-256 digests and runs a real device test. The materials are [White Maple](https://polyhaven.com/a/white_maple_veneer), [European Walnut](https://polyhaven.com/a/european_walnut_veneer_05) and [Fine Grained Wood](https://polyhaven.com/a/fine_grained_wood). All runtime files stay local. Keep the folder together.

If you already have the dependencies, point `RG_BLENDER` at Blender 5.2's executable and `RG_MATERIALS` at the map directory. Use `.\scripts\setup-rg-render.ps1 -Offline` with the pinned Node version on PATH or in `.tools`. For portable FFmpeg, set `RG_FFMPEG` and `RG_FFPROBE` to the two executable paths. Rendering after setup works offline.

## Check a script and make a film

Set `$film` to your file. Packages made with the examples option also contain `examples\Breakfast Bell.rgfilm` and `examples\Across the Room.rgfilm`.

```powershell
$film = '.\examples\Breakfast Bell.rgfilm'  # Or use your own .rgfilm path
.\rg-render.cmd doctor
.\rg-render.cmd inspect $film
.\rg-render.cmd still $film --at 0.600 --width 3840 --out 'output\Marble'
.\rg-render.cmd preview $film --fps 24 --out 'output\Preview'
.\rg-render.cmd render $film --preset cinema-4k --resume --out 'output\Breakfast Bell'
```

A full render can take hours. The first frames form a warm benchmark. Use Ctrl+C to cancel. Rerun the same command with `--resume` to verify and continue. A different file, device, build or look needs a new output directory. The CLI tries OptiX, CUDA and CPU in order, and reports the result. Add `--device optix` if you require that device.

A finished render contains `film.mp4`, `master.mov`, scene-linear half-float OpenEXR files in `linear` and 16-bit display PNGs in `frames`. The master uses ProRes 422 HQ. MP4 carries AAC. The master retains the selected 48 kHz stereo PCM, 16-bit Original or 24-bit Studio. Silent produces no audio stream. The summary records the verification results. Raw `.rgtake` recordings use a reconstructed Director view and default to Silent.

Use `--preset cinema-hd` for 1920 × 1080. For a test range add `--frames 0,38-47,119` to the tabletop render. Omit the range on resume to complete the movie. Frames start at zero. See `.\rg-render.cmd --help` for more settings.
