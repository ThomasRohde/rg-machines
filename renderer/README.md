# RG Render

Export a single `.rgfilm` from the workshop, then close the browser. Both workers use its recorded motion and camera edit. By default an embedded Original plays unchanged and a muted film stays silent. The optional [Studio Audio engine](studio/README.md) synthesizes a 48 kHz 24-bit stereo master from the recording, independently of picture rendering.

```powershell
.\scripts\setup-rg-render.ps1 -Studio -AudioOnly
.\rg-render.cmd audio '.\examples\Breakfast Bell.rgfilm' --soundtrack studio --out 'Studio.wav'
.\rg-render.cmd audio '.\examples\Breakfast Bell.rgfilm' --compare
```

Add `--soundtrack studio` to preview and render for the same mix, or `--soundtrack silent` to omit the stream. `--clip` encodes a single continuous `--frames` range with its corresponding segment of the complete soundtrack.

To render a Director Studio edit, export the film from the workshop, then run `rg-render inspect` on it. For [RG Film v2](FORMAT.md#directed-time-in-v2) this lists the original take duration, edited duration, cuts and the selected sound treatment. Both workers use the saved camera motion, focus, lens, slow motion, holds and replays. Use the same revision of the CLI and workers. A stale worker that cannot read the time map will request a rebuild.

For the native Windows viewer, queue and portable package, see [RG Render Desktop](../desktop/rg-render/README.md). Desktop defaults to Production on Rust/OptiX. The command-line defaults below remain unchanged.

| Backend | Setup | CLI selection |
| --- | --- | --- |
| Rust/OptiX | [Native Windows guide](native/README.md). Runs independently of Blender on NVIDIA hardware. | Use `--backend rust` for the primary development backend. Choose `--mode production` for previews or `--mode cinematic` for finished films. |
| Blender Cycles | [Reference setup](#cycles-setup-on-windows). Optional for native users. | Use `--backend blender` or omit the backend flag for the existing default. |

See [results and recommendations](native/RESULTS.md), [native architecture](native/ARCHITECTURE.md) and [the comparison protocol](native/BENCHMARK.md).

## Cycles setup on Windows

Use Windows x64, PowerShell and the [pinned Node version](../.node-version). Have npm available for setup. Put an FFmpeg build with ffprobe, libx264, AAC, prores_ks and PCM support on PATH. You can point `RG_FFMPEG` and `RG_FFPROBE` at portable executables. The [FFmpeg download page](https://ffmpeg.org/download.html) links Windows builds. The verification machine used FFmpeg and ffprobe 8.0.1.

In a fresh source checkout, first run `npm ci` at the repository root to install the locked Three.js runtime used to construct the workshop meshes. The extracted RG Render ZIP already contains the required modules and their licence. Then run

```powershell
.\scripts\setup-rg-render.ps1
.\rg-render.cmd doctor
```

Setup installs the pinned Node runtime in `.tools` if needed. It verifies and unpacks portable Blender 5.2.5 LTS and downloads nine pinned texture maps (about 30 MB). Everything stays in `.tools`. No Python installation or Blender add-on is required. The CLI uses Node's built-in TypeScript support and the Python runtime inside Blender. Rendering runs offline using the packaged modules or the dependencies in the source checkout.

For a shared local cache set `RG_BLENDER` to an existing Blender 5.2 executable and `RG_MATERIALS` to the directory containing the nine JPEGs. Use `.\scripts\setup-rg-render.ps1 -Offline` to verify these resources without downloading. You can also pass `--blender "C:\path to\blender.exe"` to the CLI. After setup, rendering and inspection require no network connection.

The doctor command runs a small Cycles render and decodes the resulting EXR and 16-bit PNG. Device selection tries OptiX, CUDA and CPU in that order. The selected device, any fallback, Blender build, material digest, tools and available space appear in the terminal. Use `--device optix` to fail if the GPU is unavailable. CPU rendering can take considerably longer. A job interrupted by a GPU error can resume with its original device once the problem is resolved.

### Package for another Windows machine

Run `.\scripts\package-rg-render.ps1` from the repository root to assemble `output\rg-render\RG-Render-Windows.zip`. The ZIP contains the launcher, setup, source modules and [standalone instructions](WINDOWS.md). The sidecar includes the pinned Three.js subset in [three-runtime.json](three-runtime.json), its licence and the workshop geometry sources. It omits the web build, browser, Blender, texture cache and user recordings by default.

Use `-Destination` to specify a new ZIP path. To include the two downloaded examples, pass `-Examples 'output\rg-render\exports'` with a directory containing `Breakfast Bell.rgfilm` and `Across the Room.rgfilm`. Only those two names are included. Add `-WithNative` to include the locked Rust workspace and its source installer. The native backend is supplied as source. Use `-WithStudio` to add a prebuilt CPU audio worker and its dependency notices. Extract the archive and run setup inside the extracted folder.

## Export and render

Start with **Breakfast Bell**, **Across the Room**, **Midnight in the Toy Shop** or **Make a Wish**. Both workers support [all 130 kinds](COVERAGE.md). Use the same checkout for the workshop, CLI and workers. A `.rgfilm` carries the recorded poses, edit and optional mix. A `.rgtake` opens with new Director shots at 1×, scenery and no embedded sound. Use Studio for a soundtrack. **Export film** creates a video in the browser. See [supported films](INTEGRATION.md#supported-films).

The examples below use Cycles by default. To use the native worker, add `--backend rust` to still, preview and render commands.

1. Open a workshop build containing this feature, load a machine and choose **Watch**. If you need a local build, follow the [quick start](../README.md#quick-start). Serve the app on localhost or HTTPS.
2. Select **Director**, **Wide** or **Free**, choose the playback speed and set the sound. With Free, position the camera before exporting. Both movie exports use 16:9.
3. Choose **Share → Export for local rendering** and save the `.rgfilm` download. Share displays the actual motion rate. A preview-only recording is still usable. Brief impacts and fast spins can be less accurate. To record a new dense take, shorten a large design or reduce its number of moving bodies and run it again.
4. Close the browser. Use the actual path to the downloaded file in place of the sample path below.

```powershell
$film = Join-Path $HOME 'Downloads\Breakfast Bell.rgfilm'
.\rg-render.cmd inspect $film
.\rg-render.cmd still $film --at 0.600 --width 3840 --out "output\Blue marble"
.\rg-render.cmd preview $film --fps 24 --out "output\Breakfast preview"
.\rg-render.cmd render $film --preset cinema-4k --resume --out "output\Breakfast Bell"
```

The launcher also works from another directory. Output paths are relative to the calling directory. Use a fresh directory per job. Without `--out` the default lives under `output/rg-render`. **Inspect** validates the entire file without loading Blender. An older `.rgtake` opens with a warning and gets a reconstructed Director edit, scenery, 1× speed and a silent default. Use `--soundtrack studio` to synthesize it. To choose another edit for an older take, import it in the workshop and export a local film.

| Command or setting | Behaviour |
| --- | --- |
| `still --at 0.600` | Exact film seconds for v2 or take seconds for v1 and standalone takes. One sharp image by default. The end pose is allowed. |
| `--backend blender` | Default. The sample counts below refer to Cycles. |
| `--backend rust --mode cinematic` | OptiX native worker. Use `--mode production` for the faster preset. See [native sample limits and filtering](native/README.md#choose-a-mode). |
| `--profile` | Collect worker timings and telemetry into the output directory. |
| `preview` | 960 × 540, 16 samples maximum, MP4. |
| `render --preset cinema-4k` | Native 3840 × 2160, up to 96 samples with adaptive sampling, MP4 and ProRes 422 HQ. Default render preset. |
| `render --preset cinema-hd` | Native 1920 × 1080 with the same quality settings. |
| `--fps 24` | Output frame rate from 1 to 120. At 1× the two sample films have 120 and 648 frames. |
| `--f-stop 32` | Stop down for close inspection. Both workers use a nine-bladed aperture at f/5.6 by default. Choose 1.4–64 for a still, preview or film. The setting affects depth of field and leaves the saved focus, exposure and edit alone. |
| `--shutter 90` | Motion exposure angle in degrees. Use 0 for an instantaneous sample. Exposure is bounded by the current shot. |
| `--samples 128 --exposure=-0.3` | Override the sample cap and adjust fixed AgX exposure in stops. |
| `--width 1920` | Override width with a multiple of 32 for even 16:9 output. |
| `--mp4-only` | Skip the ProRes master on a full render. |
| `--frames 0,38-47,119` | Zero-based inclusive ranges in output frames. A partial set produces numbered frames. |
| `--resume` | Reuse only verified frames of the same job. Omit the range to fill all gaps and encode. |

### Across the Room

For a complete HD film and representative native 4K samples, run

```powershell
$room = Join-Path $HOME 'Downloads\Across the Room.rgfilm'
.\rg-render.cmd render $room --preset cinema-hd --out "output\Room HD" --resume
.\rg-render.cmd render $room --preset cinema-4k --out "output\Room 4K" --frames 200-204,352-356,598-602 --resume
```

To finish those samples as a complete 4K film use the same source, settings and directory, with no range.

```powershell
.\rg-render.cmd render $room --preset cinema-4k --out "output\Room 4K" --resume
```

To inspect the return landing one solver tick per output frame, export a separate 0.25× script and use `--fps 60 --frames 2003-2033`. Frame 2018 is the exact solver contact at 2018/240 take seconds. At 24 fps and 1× that instant falls between output frames.

### Progress and recovery

Each worker builds the set once for the requested frames when they fit in the [animation cache](FORMAT.md#internal-workshop-mesh-transport). For longer requests the launcher divides the work into batches, keeps the required neighbouring exposures and verifies each image pair as usual. It encodes the result once, so the sound stays continuous. Long jobs render representative frames first, then report a warm average, estimated time left and sampled adapter use where available. Samples include the whole GPU, including desktop use. The CLI checks free space before rendering and watches for low space. Keep several GiB free for a five-second 4K film. Use the warm frames' measured sizes for longer jobs.

Cancel with **Ctrl+C**. Rerun the same command with `--resume`. Every image is saved privately, decoded with ffprobe and renamed into place. A receipt records both SHA-256 digests. Missing or damaged pairs are rendered again. Different input bytes, renderer build, device, materials or image settings require a different directory. The frame range is excluded from the identity. Use the same checkout and preserve the original download. Only one process can own a job. Avoid editing files in its reserved directories.

| Job contents | Purpose |
| --- | --- |
| `linear/000000.exr` | Scene-linear RGB half-float, ZIP compression. Grade this source if you want your own look. |
| `frames/000000.png` | Display-referred 16-bit RGB, AgX applied once for Rec.1886. Use these files for review. |
| `film.mp4` | H.264, 4:2:0, BT.709, AAC stereo when enabled. |
| `master.mov` | ProRes 422 HQ, 10-bit 4:2:2, BT.709, original PCM stereo when enabled. |
| `job.json`, `receipts/` | Job identity, shot times, cut boundaries, sampled body projections and image hashes. |
| `render.log`, `benchmark.json`, `summary.json` | Progress, warm measurements on long jobs and verification details for the latest invocation. |

An encoded film is accepted after decoding and checking frame count, dimensions, format, duration, frame rate and sound. The verifier compares the waveforms around the first strike or a loud moment of a non-bell mix. It also checks lossless master PCM byte for byte. Silent deliveries have no audio stream. AAC decoders can return a padded last block even with the correct stream duration.

## Implementation and assets

The [scene compiler](scene.ts) shares the editor's part layout, rail paths, surfaces, turned profiles and pip patterns. [Motion](blender/motion.py) applies absolute recorded poses to local geometry. The [worker](blender/worker.py) keeps the Blender scene alive. For production it refreshes Cycles acceleration data each frame to avoid stale shading across multi-step motion changes. The preview uses a shorter shutter sampling path. All lighting, reflections, depth of field, glass and contact shadows come from the 3D scene. The look uses a fixed sun, window frames, sky fill, bounced light and stable object-space materials.

The side panelling meets the shared floor edges. A Free camera outside the set can see through the nearest wall or the back cabinets. They still contribute to the lighting. Extra flooring under the windows is scenery and does not change the recorded collision surfaces.

The setup script pins the [Blender 5.2.5 archive](https://download.blender.org/release/Blender5.2/) against its [release checksum](https://download.blender.org/release/Blender5.2/blender-5.2.5.sha256). The [material manifest](materials.json) records the exact source URLs, sizes and SHA-256 values for the 4K colour, 2K OpenGL normal and 2K roughness maps. All three source sets are [CC0 assets from Poly Haven](https://polyhaven.com/license).

- [White Maple Veneer](https://polyhaven.com/a/white_maple_veneer) by Jenelle van Heerden supplies the bent rails, board and turned wood.
- [European Walnut Veneer 05](https://polyhaven.com/a/european_walnut_veneer_05) by Jenelle van Heerden supplies the walnut and ebonised details.
- [Fine Grained Wood](https://polyhaven.com/a/fine_grained_wood) by Rob Tuytel supplies the workbench, drawers and floorboards.

See the [movie specification](FORMAT.md) for the transfer contract. Browser builds exclude the renderer, Blender, downloaded textures and generated outputs.

See [the shared integration guide](INTEGRATION.md) for the versioned compatibility boundary, workshop compatibility and matched camera checks.

## Repeatable checks

The ordinary `npm test` suite covers clocks, malformed input, the scene compiler, frame selection and cache safety without installing Blender. `npm run test:browser` checks the Share flow in Chrome and Edge. To reproduce the actual downloads with a production preview running, use the pinned Node on PATH and a fresh destination.

```powershell
$env:RG_PREVIEW = 'http://127.0.0.1:4173/'
node scripts/export-films.mjs output/rg-render/exports
$film = 'output\rg-render\exports\Breakfast Bell.rgfilm'
.\rg-render.cmd render $film --out "output\Short test" --width 480 --samples 5 --fps 3 --resume
node scripts/check-projections.mjs $film 'output\Short test'
```

That smoke test uses 15 frames at 3 fps to check both encoders quickly. It preserves the five-second soundtrack. The independent camera check uses Chrome and the installed Three.js module with all requests fulfilled locally. It checks recorded positions, orientation, shot selection and projected centres at matched timestamps, with a one-pixel tolerance at 1080p. A camera test measures geometry. Inspect the stills and moving film as well.

For a CPU check of Cycles motion sampling, run the following from the source checkout. It evaluates a moving lens and rotating body at thirteen shutter angles between 0° and 360°, including a cut and a backward seek. All nine motion keys span one local Blender frame. Their recording times follow the requested exposure so even very short shutters keep distinct keys.

```powershell
.\.tools\blender-5.2.5-windows-x64\blender.exe -b --factory-startup --python-exit-code 1 --python scripts/check-cycles-shutter.py
```

For a view of the set edges, export the room using Director at 1× with scenery enabled. Run the following in a fresh directory or with a fresh `--out` path.

```powershell
.\rg-render.cmd preview $room --fps 24 --frames 181,202,494,523,591 --out "output\Room corners"
```

Check the right edge of the drop and the upper right of the overhead relay. The teal side panelling should meet the floor in both shots. On the table, check the corner behind the last drawer in frame 41. For a Free camera check, set the eye behind the rear wall, face the track, export and render a still. The machine should remain visible.

### Verify an existing film

With the pinned Node on PATH, run the following from the repository root. The command accepts the original `.rgfilm` or `.rgtake` file and a finished preview or render directory. It only reads files and uses FFmpeg and ffprobe. It does not start Blender or rewrite the movie.

```powershell
node scripts/verify-render.mjs $film 'output\Short test'
```

For Studio the verifier reads the cached master by digest. If it has been evicted or moved, pass the full exported Studio WAV as the third positional argument. The WAV must match the delivery receipt. This checks every EXR and PNG hash, frame time, shot boundary and decoded presentation time. It reruns the stream and waveform checks and reports full-resolution structural similarity (SSIM) against the numbered display frames. The report gives the first, last, lowest and mean scores for each encode. Values closer to 1 indicate a closer match. Review the lowest-scoring frame and its neighbours visually. The check reads the entire job and needs FFmpeg's `ssim` filter.
