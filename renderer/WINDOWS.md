# RG Render for Windows

Turn an RG Machines movie script into a local Cycles film. Save it with **Watch → Share → Export for local rendering** in a workshop build that supports the feature. After the download you can close the browser.

If the package includes [RG Native](renderer/native/README.md), you can instead run `.\scripts\setup-rg-native.ps1` for NVIDIA rendering without Blender. Add `--backend rust` to the doctor, still, preview and render commands below. The native setup needs an NVIDIA RTX GPU with a compatible driver, Rust, MSVC and the Windows SDK. Choose `--mode production` for faster renders or `--mode cinematic` for the highest native quality. The sample settings and device selection below describe Blender.

## First use with Blender

Extract the entire ZIP. Open PowerShell in the extracted **RG Render** folder. Use Windows x64 with npm and [FFmpeg and ffprobe](https://ffmpeg.org/download.html) available on PATH. The FFmpeg build needs libx264, AAC, prores_ks and PCM. This package was tested with FFmpeg 8.0.1.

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

A finished render contains `film.mp4`, `master.mov`, scene-linear half-float OpenEXR files in `linear` and 16-bit display PNGs in `frames`. The master uses ProRes 422 HQ. Enabled sound is AAC in the MP4 and the original 48 kHz stereo PCM in the master. The summary records the verification results. Older `.rgtake` recordings have no camera edit or mix, so direct rendering reconstructs a Director view with no sound.

Use `--preset cinema-hd` for 1920 × 1080. For a test range add `--frames 0,38-47,119` to the tabletop render. Omit the range on resume to complete the movie. Frames start at zero. See `.\rg-render.cmd --help` for more settings.
