# Matched RG Film experiments

The measurements below use the original benchmark inputs. The desktop examples in `examples/` were re-exported with the Cinematic Director for RG Render 1.1.1 and have different camera tracks and checksums.

For the completed measurements, start with [the results](RESULTS.md) and `output/benchmark/report/plan.json`. The larger `scripts/render_analysis/study.json` in the full repository includes optional studies that did not run. The commands below document the protocol. Normal rendering and playback of the self-contained HTML report require none of these additional tools.

Use a fresh output directory for each command. Benchmark jobs refuse cached pairs. Export from the workshop once, then copy the same bytes to the comparison workspace. Neither worker runs the physics solver. The primary export here is Breakfast Bell, 120 frames at 24 fps with 240 Hz poses, stereo audio and four shots. The room export has 648 frames.

The normal release is sufficient for the two film presets, fixed-sample curves and the replay command below. For individual ablations such as `weighted-queue`, use `.\scripts\setup-rg-native.ps1 -Research` or build the locked release with `--features research`. Use a separate output root when changing the build. The marble and multi-variant motion tests enable the research feature on their own test binaries. Testing a single `default` motion program uses the normal build to match delivery.

## Run order

Install both backends as described in the [renderer guide](../README.md) and [native guide](README.md). Use the pinned Node release, a locked release build and the same FFmpeg tools. Disable unrelated GPU workloads. On Windows the benchmark checks for a background Blender or native render before each run and polls for new conflicts during timed work. A detected conflict invalidates the run. The guard cannot prevent unrelated applications using the GPU or observe very short bursts.

```powershell
$env:PATH="$PWD\.tools\node_modules\node\bin;$env:PATH"
$film='output\benchmark\inputs\Breakfast Bell.rgfilm'
$sha='591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19'
$room='output\benchmark\inputs\Across the Room.rgfilm'
$roomSha='260612615ccefc3c9d8a465ce21710f8146b2e87982e879af7eae183462a690d'
.\rg-render.cmd inspect $film
.\rg-render.cmd doctor --backend blender --device optix
.\rg-render.cmd doctor --backend rust
.\rg-render.cmd benchmark $film --expect-sha256 $sha --width 640 --frames 14,41,50,56 --samples 8 --out output\trial
.\rg-render.cmd benchmark $film --expect-sha256 $sha --preset cinema-hd --frames 14,41,50,56 --repeat 3 --out output\repeat-hd
.\rg-render.cmd benchmark $film --expect-sha256 $sha --preset cinema-4k --frames 14,41,50,56 --repeat 3 --out output\repeat-4k
.\rg-render.cmd benchmark $film --expect-sha256 $sha --preset cinema-hd --out output\hd
.\rg-render.cmd benchmark $film --expect-sha256 $sha --preset cinema-4k --out output\uhd
.\rg-render.cmd benchmark $room --expect-sha256 $roomSha --preset cinema-hd --frames 195-206,348-359,571-585,594-605 --out output\room
```

By default the harness rotates the three labels `blender,rust,rust-production` through the first position across repeats. Specify a subset with `--backends`. The two Rust labels select Cinematic and Production. The GPU device defaults to explicit OptiX in benchmark runs. All jobs use the same validated digest, authored camera tracks, shot cut clamp, material maps, motion, scene, seed, exposure, shutter, rate and dimensions. Presets may use different integrators, sampling rules, bounces and denoisers. For the common-cap control pass `--samples 96 --threshold 0.018 --experiment uniform --denoiser oidn --chronological` with a mixed backend list. The last two native quality options apply only to Rust. They turn off optical tiering, extra reflection rays and temporal filtering, and select the high quality OIDN path. A common cap does not imply the same total work or visual quality.

A directory contains results.json with source, hardware, commit, version, settings, job plan, schedule, cold and warm statistics and per-frame times. It checkpoints after each completed run. Each engine has a separate job directory, stdout log, summary, timing receipts, telemetry and source images. Full sets also have two films. If an experiment is interrupted, the ordinary render command with the same settings, the exact job subdirectory and `--resume` recovers the images. Rerun a timed experiment in a fresh directory for an uninterrupted observation. The harness estimates additional disk consumption before starting and checks remaining space during rendering.

## What the timer includes

- Fresh means no reusable output frames and separate worker processes. The driver shader cache, files in the OS cache and installed tools are left intact. No administrator cache flush. Each job runs its own real device probe. "Cold" means first image of that process. "Warm" excludes it.
- Delivery starts before per-run input validation. It includes probe startup, scene compilation, worker startup, all accepted pairs, both encodes and decode verification for a complete film. One-time command parsing, scheduling checks between jobs, setup downloads and analysis are outside that interval. First-verified-frame time includes the probe. Worker startup to ready includes scene creation. Frame-time distributions use intervals between completed frame pairs in schedule order. The first interval starts after the ready event. In overlapping mode latency and interval differ. The completion interval includes any writer backlog and the final drain. Disk and verification tasks can overlap tracing. Do not sum overlapping stages.
- Native stage timers use the host monotonic clock and explicit synchronization after asynchronous GPU work. Precompute is charged to the frame that generated it. Per-frame samples reflect adaptation. Blender's operator groups internal synchronization, acceleration, path tracing and OIDN together. Its PNG time includes view conversion. Preserve those aggregates when reporting. Profile output samples adapter-wide VRAM, SM clock, power, temperature, utilization and limit flags plus worker peak working set at about 1 Hz. Short peaks can be missed. Worker allocations omit driver, context and internal SDK allocations. No missing counter is interpreted as zero.
- p95 frame time uses nearest rank. Standard deviations across repeated jobs use the sample denominator. Disclose absolute times, render-only and delivery ratios, the distribution across repeats, and both settings. A ratio for a still run includes its overhead but no movie encode.

## Compare decoded frame pairs

Use CPython 3.13 x64. Keep the optional analysis dependencies local.

```powershell
python -m pip install --only-binary=:all: --target .tools/metrics -r scripts/render_analysis/requirements.txt
$env:PYTHONPATH="$PWD\.tools\metrics"
python -m unittest -v scripts.render_analysis.test_metrics
python -m scripts.render_analysis.compare output/hd/blender-01 output/hd/rust-01 output/hd/compare-cinematic --heatmaps 14,40-41,50,56
python -m scripts.render_analysis.compare output/hd/blender-01 output/hd/rust-production-01 output/hd/compare-production --heatmaps 14,40-41,50,56
```

The evaluator reads matching verified source receipts. It checks input, asset set, contract, exposure, rate, shutter, dimensions, shot/time and both file checksums. By default the frame sets must be identical. Use `--frames` to select the same subset explicitly. All spatial measurements use native-resolution source pixels. The inferno plots are view aids. Their legends are 0–0.25 for mean absolute RGB error, 0–1 for FLIP and 0–1/12 for temporal residuals. Use `--flip none` for quick iterations, or specify frame numbers. Per-metric sample counts accompany results.

- RGB PSNR uses a unit peak for display RGB. Identical images have infinite PSNR, stored as null with an exact flag. SSIM uses Rec.709-weighted display luma, 11×11 Gaussian windows (σ 1.5) on valid support, standard constants 0.01 and 0.03 and population moments. MS-SSIM uses five scales with 2×2 area decimation and the standard scale weights. See the original [SSIM](https://ece.uwaterloo.ca/~z70wang/research/ssim/) and [MS-SSIM](https://www.ece.uwaterloo.ca/~z70wang/publications/msssim.html) descriptions. Very small diagnostics can lack a fifth scale.
- [NVIDIA FLIP](https://github.com/NVlabs/flip) uses LDR at 67 pixels per degree. Decode the two matching Rec.1886 PNGs at γ 2.4 (ideal black) to linear Rec.709 before FLIP and CIE76 Lab D65. Lower is better. FLIP supplies a display-perception metric without a separate learned-model download. It cannot judge realism or whether one material is more appealing.
- Linear Y uses scene-linear half EXRs and 0.2126, 0.7152, 0.0722 weights. Relative MAE divides by the reference frame's mean luminance. Positive bias means the candidate is brighter. Edge F1 uses smoothed Canny 24/60, with two-pixel tolerance at 1080p and four at 4K. It includes texture and shadow edges. Use the independent [projection check](../../scripts/check-projections.mjs) for rigid and camera alignment.
- Compare unwarped signed display luma changes between successive frames with MAE. Exclude cuts and gaps. Bidirectional reference Farnebäck flow at up to 960×540 is used to warp both previous images. Discard out-of-bounds samples and forward/backward disagreement above one motion-grid pixel. Compare the remaining residuals. For a symmetric flat-area flicker proxy, require less than half a pixel of movement from optical flow on the two-engine mean images and a spatial luma range below 0.06 in the 7×7 neighbourhood of each of the four images. Neither temporal residual is thresholded. Report unwarped luma change and coverage. The raw JSON also contains a reference-conditioned sensitivity check with under half a pixel of motion and under 2/255 reference residual that tends to favour Cycles. Flow can fail on moving specular highlights, refraction and thin wires. Pixel differences include alternate lighting, noise, material response and subpixel alignment. Inspect sequences and high-sample references directly.

## Optional LPIPS image patches

For an additional learned perceptual measure, install the pinned CPU builds of PyTorch and TorchVision and LPIPS. The table reports the arithmetic mean of unscaled, non-overlapping 480×270 patches covering every pixel. This keeps memory bounded. It differs from full-image LPIPS because receptive fields stop at the patch edges. The network receives sRGB after decoding the same Rec.1886 view. This is supplementary to FLIP and human inspection. See [LPIPS v0.1](https://github.com/richzhang/PerceptualSimilarity), [SqueezeNet](https://github.com/pytorch/vision/blob/main/torchvision/models/squeezenet.py) and [CPU wheels](https://pytorch.org/get-started/previous-versions/).

```powershell
$env:PYTHONPATH="$PWD\.tools\metrics"
# Skip installed dependencies of the same version
python -m pip install --target .tools/metrics --index-url https://download.pytorch.org/whl/cpu torch==2.9.1 torchvision==0.24.1
python -m pip install --target .tools/metrics --no-deps lpips==0.1.4 scipy==1.16.3 tqdm==4.67.3
New-Item -ItemType Directory -Force .tools/models/hub/checkpoints
Invoke-WebRequest -UseBasicParsing -Uri https://download.pytorch.org/models/squeezenet1_1-b8a52dc0.pth -OutFile .tools/models/hub/checkpoints/squeezenet1_1-b8a52dc0.pth
python -m scripts.render_analysis.neural output/hd/blender-01 output/hd/rust-01 output/hd/lpips-cinematic.json --frames 14,41,50,56
```

The analysis checks both checkpoint SHA-256 digests, forces weights-only loading and uses two CPU threads. It never needs a GPU or a network connection after setup.

## Inspect actual hardware visibility

The pinhole control also checks what the acceleration structure intersects. Compile the diagnostic example, use a fresh directory, and choose a handful of zero-based frames around cuts or fast motion. Pass `cpu` at the end to prepare a control while the GPU is busy. Pass `gpu` with that same directory later to finish, or omit the stage to do both.

```powershell
cargo build --manifest-path renderer/native/Cargo.toml --release --example geometry --locked
node scripts/match-visibility.mjs $film output/visibility '14,38-39,41,45-46,50,53-56,94'
```

The example rasterizes the full mesh on the CPU with a perspective z-buffer at pixel centres. The worker traces unfiltered rays at 1/8, 1/2 and 7/8 of the actual clamped shutter through its normal geometry hierarchy. RGB holds material plus one and the two bytes of the one-based instance index. Black denotes a miss. Compare exact labels and separately count disagreements beyond one pixel from a raster boundary. This test catches mistaken SRT layouts or transform uploads that would pass the centre-projection test. Both paths use the same Rust mesh and camera keys, so a common modeling error can survive. Compare the rendered silhouettes to Cycles independently. In `motion.png`, the right column overlays motion on the ID pass. Cyan means both methods saw a label change during exposure. Amber and pink are CPU-only and GPU-only changes.

## Replay in a new checkout

Set up the two workers, FFmpeg and the analysis packages above. Create a fresh root with an `inputs` subdirectory. Put the exact Breakfast Bell.rgfilm there. For the full run include Across the Room.rgfilm too. See [the run order](#run-order) for digests. The replay starts with an input and disk preflight. The disk estimate covers rendering and encodes. Leave additional free space for scores, diagnostic images and the report.

```powershell
$root='output/review'
# Preflight the 28-frame excerpt. Leave off --pilot to preflight the complete protocol.
python -m scripts.render_analysis.replay --root $root --pilot
# Start one of the following. Choose a different fresh root for a second run.
python -m scripts.render_analysis.replay --root $root --pilot --run --idle --browser chrome
# Full study with repeated timings, sampling curves and higher sample controls
python -m scripts.render_analysis.replay --root $root --run --idle --browser chrome
```

For a single NVIDIA GPU use `--idle` with `--run`. It waits for three readings at or below 20% on GPU 0 before every new worker. Placing a file named `PAUSE` under the study root holds the next launch. This wait is outside the measurement. Omit the option for other GPU layouts. The guard against a competing renderer stays active.

The optional `--browser` checks the resulting local file in Chrome or `msedge`. Install the browser and the repository's Node dependencies first. Use `--without-lpips` for the full protocol without the optional learned metric. The pilot has no neural comparison. The new report is in `pilot-report/index.html` or `replay-report/index.html`. Each has a machine-readable `measurements.json` and an exact `plan.json`.

`--run` renders all requested jobs sequentially, then audits the viewing sequences, measures source images and packs the report. With the same root and options, `--collect` in place of `--run` verifies completed manifests and rebuilds the analysis and report. Partial timing runs are rejected. Regenerate an interrupted batch as a whole in a fresh directory, retain the incomplete evidence separately and use only the completed batch under its planned name. Verified frame scores can be reused after an interruption. This procedure tests the current workers independently of historical development binaries, hardware-specific conclusions and the optional laboratory controls below.

## Reproduce the offline study

Place the original exports in `output/benchmark/inputs`. `node scripts/renderer-study.mjs --list` lists the predefined batches. A dry run first verifies the source digest, declared selections and free disk space. Add `--run` for fresh jobs. If repeating a plan, `--suffix=-v2` keeps results separate. Every batch uses the same benchmark harness as the public launcher.

After generating the selected results, run `python -m scripts.render_analysis.assess PLAN.json` then `python -m scripts.render_analysis.assemble PLAN.json` with the study plan. The optional selector following the plan file restricts assessment to a film ID, `trials` or `ablations`. Analysis writes separate derived data and never modifies a renderer's output. `--reuse` rechecks frame hashes before reusing completed scores. Leave it off when changing a metric.

The report bundles all timing and image data for the player, charts, crops and figures inside `output/benchmark/report/index.html`. It can be opened as a local file with no server. Links to the original RGB16 images and standalone movies require the sibling output directories. The synchronized review reel contains all three views vertically in one H.264 stream. Each review view is at most 1920 × 1080. RGB16 inspection crops are extracted at native pixel scale without compression loss. Use `node scripts/verify-report.mjs output/benchmark/report/index.html output/benchmark/checks/browser chrome --isolated` to check the file in Chrome. Change the channel to `msedge` for Edge. The extra flag opens a second copy from a new directory in offline mode. It checks every film, the final and first shots, the error reel and the fallback to embedded details when the original PNGs are missing. Allow space for one temporary copy of the report.

## Attribute differences to a surface or temporal treatment

The material tool uses a native pinhole visibility pass from the CPU control. Region interiors exclude a two-pixel boundary at 960 × 540 and are resampled with nearest-neighbour masks. Source colors are sampled at the actual film resolution. Masks approximate the blurred exposure, especially for moving subjects or out-of-focus edges. The table shows fraction of the full image, per-region frame-median linear Y ratio, RGB bias in 8-bit-equivalent display codes, luma mean absolute error, relative high-pass magnitude and normalized high-pass correlation. Noise can increase magnitude while reducing correlation.

The optional offline temporal study filters only the native RGB16 frames. It uses the two immediate neighbours within the supplied schedule and shot. Bidirectional flow, disocclusion, fast-motion and highlight rejection precede neighbourhood clipping and normalized blending at native size. The Cycles image is loaded separately for scoring. Provide the same source schedule for replay and supply one extra input on each side inside each shot when seeking into a longer sequence. `--frames` selects which outputs to score from that source. This experimental filter has no effect on any native or Cycles delivery. Its time includes CPU motion estimation and reconstruction and excludes source loading, saves and analysis.

```powershell
python -m unittest -v scripts.render_analysis.test_metrics scripts.render_analysis.test_temporal
$root = 'output/benchmark'
python -m scripts.render_analysis.materials "$root/checks/ids-bell" "$root/look/blender-01" "$root/look/rust-01" "$root/checks/look-materials.json"
python -m scripts.render_analysis.temporal_filter "$root/motion/blender-01" "$root/motion/rust-production-01" "$root/checks/temporal"
```

## Check the older Blender integration separately

To compare the original UHD Cycles delivery, set `$previous` to the archived `Blender/output/rg-render/final/Breakfast Bell` directory. Restore the corresponding native study inputs and baseline under `output/benchmark` before using the commands below. This independent regression check accepts a pre-integration Blender manifest without a driver or contract field. The film, assets, Blender build, device name and settings must match. It checks every camera receipt and every file checksum, then compares decoded pixels, without importing a single timing from the previous checkout. Strict mode requires identical arrays. The additional option below keeps exact timing and cut checks and records the number of differing poses and frames. It rejects differences reaching 0.01 output pixels, 1 micrometre in translation or depth, or 2 microradians in rotation. The independent browser test uses a 1920 × 1080 grid at both resolutions.

```powershell
python -m scripts.render_analysis.preservation $previous output/benchmark/baseline-4k/blender-01 output/benchmark/checks/blender-preservation.json --measure-projections
python -m scripts.render_analysis.archive_crops $previous output/benchmark/baseline-4k/blender-01 output/benchmark/checks/blender-preservation.json output/benchmark/checks/archive-crops.json
```

The plate locates the largest RGB channel difference in each format, counts full-frame pixels above one code value or linear unit, and shows the corresponding display crops at native size. The right-hand image amplifies absolute display differences 32 times before conversion to sRGB. Small amber ticks in the margins locate the maxima.

The normal repeated timing experiment continues to demand identical code and settings across the three repetitions of each backend.

## Audit finished results

Use the original export and name one or more completed batches sharing a schedule and device. A run with all frames goes through `verify-render.mjs`, which checks individual source pairs, timing, codec, sound and SSIM of each encode against its own source. A still or clip batch has every pair independently rehashed. The audit checks the stored identities against the corresponding job, timing receipts and manifest. For repeated runs it lists any changed PNG or EXR hashes against the first run. A separate GPU-disabled browser compares all projected moving centres to Three.js. This post-run check is outside the delivery timer.

```powershell
node scripts/audit-render-study.mjs $film output/benchmark/checks/hd-review.json output/benchmark/baseline-hd output/benchmark/native-hd
node scripts/audit-render-study.mjs $film output/benchmark/checks/repeats-4k.json output/benchmark/repeat-4k
node scripts/verify-native.mjs $film output/benchmark/checks/recovery output/benchmark/first/blender-01
```

The optional last path in the recovery test supplies a genuine Cycles identity. Only its manifest is copied to a fresh directory, where Rust must reject it even with matching numeric budgets. Existing renders are left intact.

## Compare the two independent mesh generators

After the CPU stage of `match-visibility.mjs`, set `$env:RG_BLENDER` to the verified Blender executable. This diagnostic calls the reference worker's build and pose functions in CPU mode. It evaluates Blender's own modifiers, mesh triangles, UV layer and camera projection. It uses no Cycles pixels and disables CUDA in the scoped subprocess.

```powershell
$control = 'output/visibility'
$indices = (Get-Content "$control/control.json" -Raw | ConvertFrom-Json).frames
$previous = $env:CUDA_VISIBLE_DEVICES
try {
  $env:CUDA_VISIBLE_DEVICES = '-1'
  & $env:RG_BLENDER --background --factory-startup --disable-autoexec --threads 1 --python-exit-code 1 --python scripts/render_analysis/blender_geometry.py -- $control @indices
} finally {
  $env:CUDA_VISIBLE_DEVICES = $previous
}
& .\renderer\native\target\release\examples\geometry.exe "$control/job.json" "$control/stock" --attributes @indices
python -m scripts.render_analysis.silhouettes $control
```

A 320 × 180 pinhole ray goes through every third pixel centre of the 960 × 540 control. Inspect `blender-geometry/agreement.png` and `silhouettes.json`. The latter reports exact material matches, intersection over union, boundary exclusions, depth error in millimetres and UV distances on matching surfaces within 0.05 mm of camera depth. UV distances wrap on a unit tile and use a nominal 4,096 texels per tile. The same unit expresses the procedural brushed metal coordinates. Rare depth discontinuities at nearly tangent surfaces can dominate the maximum. Tiny shifts at a face seam may change both the local axis and the grain origin.

### Offline motion control

The diagnostic renderer can export dense pinhole vectors from the exact scene and recorded transforms. The per-pixel displacement points from the source into the adjacent target. The low eight bits of the mask encode finish plus one. Additional bits identify recorded roots, glass and metal, valid visibility, high speed, an out-of-frame lookup, a material or instance mismatch and a depth conflict. The planes are checked at the target's four bilinear taps. Neither the projection nor the warp reads Cycles pixels.

```powershell
cargo build --manifest-path renderer/native/Cargo.toml --release --example geometry --locked
$g='output/benchmark/checks/flow-exact'
node scripts/motion-guides.mjs $film $g '12-16,36-58' 1920
python -m scripts.render_analysis.rigid $g --track-camera --show 14,41,50,56
$trial='output/benchmark/motion'
$r="$trial/blender-01"
$p="$trial/rust-production-01"
python -m scripts.render_analysis.temporal_filter $r $p "$trial/flow"
python -m scripts.render_analysis.temporal_filter $r $p "$trial/rigid" --guides $g
python -m scripts.render_analysis.temporal_filter $r $p "$trial/camera" --guides $g --track-camera
```

All three filters use one raw, independently rendered neighbour per direction and no recursive history. A seek needs a one-frame halo, clipped to the selected run and the current shot. Supply the entire clip and select a subset with `--frames` to test seeking. For a new range rendered separately, include any required adjacent input frames too. Missing neighbours are never synthesized. The main render and its resume cache are untouched. All processing is at output resolution after denoising and display conversion. The image-based flow field is estimated at up to 960 × 540 and scaled back. The two rigid controls operate entirely at native resolution. Compare their postprocessing cost with the additional guide preparation cost, included in the output JSON. Generation includes rasterization, reprojection and writing both directions. The additional validation total also includes loading the export and hashing the maps. A trailing `boxes` on the generation command restores exhaustive traversal for regression testing.

The first rigid policy rejects motion over 1/80 of image width. The camera policy retains the speed limit for recorded bodies and permits larger displacements on fixed geometry with a smooth local warp. Both discard glass, metal, mixed bilinear footprints, disocclusions, visibility changes and failed subpixel round trips. Reuse additionally requires close colour agreement, no very bright highlight and clipping to a local range. These checks reduce risk from changing shadows and reflections. A pinhole motion map cannot describe defocused pixels or multiple ray times inside one exposure.

The optional `history_control` module takes a verified 4K job, the same guide directory and a fresh JSON destination. It injects known correlated noise after reducing the images to HD. The clean signal is also processed to quantify smearing. This diagnostic is deliberately separate from scored native-resolution comparisons.
## Scheduling controls

The standard kernel owns one pixel through completion. CUDA schedules and retires lanes independently of the 32-adjacent-pixel efficiency estimate we report. That estimate divides actual samples by the number needed if every 32-pixel row segment ran up to its largest count. It measures the distribution of adaptive work. A hardware occupancy counter is unavailable through the telemetry sampler.

In the compact variant only unfinished pixels are appended to a continuation list with [CUDA atomicAdd](https://docs.nvidia.com/cuda/cuda-c-programming-guide/index.html#atomicadd). Each queue holds at most one entry per pixel in a bounded stripe. Two index buffers alternate. The shader parks running radiance, albedo, normal and Welford moments before it returns. A four-byte synchronous count read determines the next launch. This keeps the seed, integrand and operation order for each pixel independent of GPU scheduling. The trace interval includes the readbacks, launch overhead and final synchronization. A cap of 12, for example, allows an 8-sample production pass and up to four additional samples. Outputs after the final pass go through the ordinary denoiser and writer.

Run with an idle adapter and fresh study names. The checker verifies the exact scene, settings, driver, worker, shader, receipts, hashes, ordering, recorded poses, decoded half EXR and 16-bit PNG. The JSON reports changed pixels and the maximum channel difference in scene-linear units or integer PNG steps even if the exact check fails. Equal mean counts give a consistency check on work. They cannot establish equality of entire sample maps.

```powershell
$root='output/benchmark'
foreach ($task in 'schedule','test','cost') {
  $mode = if ($task -eq 'schedule') {'rust-01'} else {'rust-production-01'}
  $set = foreach ($variant in 'default','compact','narrow','wide','rebuild','serial') { "$task-$variant" }
  node scripts/renderer-study.mjs @set --run
  if ($LASTEXITCODE) {throw "Study failed for $task"}
  $jobs = foreach ($d in $set) { "$root/$d/$mode" }
  python -m scripts.render_analysis.scheduling "$root/checks/$task.json" @jobs --exact
  if ($LASTEXITCODE) {throw "Output changed for $task"}
}
```

## Camera sampling noise

The CPU exposure fixture used for motion and focus can generate a second raw file. Its dimensions are target, method, sample budget, seed, row, column. The six scanlines per target use the real reconstruction filter, shutter lookup and aperture. The measured low-frequency error is the square root of the mean unbiased variance of all overlapping, valid 4 × 4 square means over seeds at each image location. The same calculation with a 1 × 1 window gives ordinary RMS noise. Neither process edits delivered images. Record the effects on real images separately.

```powershell
$lab='output/benchmark/checks/exposure'
cargo run --manifest-path renderer/native/Cargo.toml --release --example sensor --locked -- $lab "$lab/sequence.json" "$lab/sequence.f32" 16
python -m scripts.render_analysis.exposure_noise "$lab/sequence.json" "$lab/noise.json" --show 7
node scripts/renderer-study.mjs schedule-joint schedule-tiled schedule-joint-tiled --run
node scripts/renderer-study.mjs schedule-regs-64 schedule-regs-96 schedule-regs-128 --run
```

For register experiments include the three job paths in the scheduler check. Report any numerical differences, including rounding changes introduced by compilation. The benchmark includes OptiX compilation at startup. Compare tracing separately from first-use setup and distinguish repeated fresh processes from a driver with cold compiler caches.

## Direction of changing edges

For a sequence of display lumas P, C, N in one shot, fit the candidate error relative to C on (P − N)/2, (P + N)/2 − C and C with a per-frame intercept. The first coefficient estimates the difference between stale and forward contributions. Threshold on either change of at least 0.06 in the reference alone. Exclude cuts, gaps and ill-conditioned estimates. A perfect 0.125 previous-frame blend scores +0.125, a 0.125 next-frame blend scores −0.125. Symmetric blur and gain alone should score zero. At 1080p the optional geometric masks also isolate recorded objects, specular materials and changing visibility. Apparent lag can arise from shading, shutter, occlusion or geometry differences. Always inspect the image sequence. Do not interpret the coefficient as a measured fraction of samples reused.

```powershell
$ref='output/benchmark/baseline-hd/blender-01'
$test='output/benchmark/native-hd/rust-production-01'
python -m scripts.render_analysis.lag $ref output/benchmark/checks/lag-calibration-hd.json --calibrate 0.125 --frames '12-16,36-58'
python -m scripts.render_analysis.lag $ref output/benchmark/checks/lag-hd.json --test $test --frames '12-16,36-58' --guides output/benchmark/checks/flow-exact
```

## Rectangular emitter control

At each of 70 positions and orientations test open and partially blocked lighting against a 384 × 384 grid on each of the three rectangular lights. Use the same 512 independently scrambled sequences for each proposal. For each budget compute the mean squared error over seeds at each point, sum those values over points, divide by the sum of squared grid values and take the square root. The final DC check compares the 96-sample mean over seeds at each point with its reference. Only matte direct illumination is evaluated. The grouped uniform and grouped warped variants then run as full GPU experiments.

```powershell
$dest='output/benchmark/checks/panels.json'
cargo run --manifest-path renderer/native/Cargo.toml --release --example panels --locked -- $dest
python -m scripts.render_analysis.plot_panels $dest
node scripts/renderer-study.mjs schedule-default schedule-packed schedule-panels --run
node scripts/renderer-study.mjs test-default test-packed test-panels --run
```

## Energy and clocks

Each benchmark records adapter counters at about one-second intervals while the real worker is running. Use the timestamped `telemetry.json` data with `scripts.render_analysis.board`. Energy uses trapezoidal integration between samples and holds edge readings at the start and end. Require ten readings, at least 90% coverage, no gap above 3 s and no unmatched tail longer than 2 s. Report an unavailable estimate otherwise. A separate subtotal includes only the time between actual readings at most three seconds apart and never extends either endpoint. This retains measured coverage when a single gap disqualifies a total. Never substitute this subtotal for the whole worker interval. Power is the reported NVIDIA adapter value including desktop activity. The result excludes CPU consumption, separate probes, encoding and the rest of the laptop. The displayed peak is a sampled peak. The worker's peak working set and adapter allocation have different scopes.

## Empty shader caches

```powershell
node scripts/measure-startup.mjs $film output/benchmark/driver-startup
node scripts/measure-startup.mjs $film output/benchmark/driver-startup --run --idle
```

This separate trial uses an empty [OptiX compilation cache](https://raytracing-docs.nvidia.com/optix9/guide/optix_guide.250703.LTR.pdf#page=23) via `OPTIX_CACHE_PATH` and an empty [CUDA JIT directory](https://docs.nvidia.com/cuda/cuda-programming-guide/05-appendices/environment-variables.html#cuda-cache-path) via `CUDA_CACHE_PATH` for each engine. Both environment variables are local to the study process and children. The OptiX 9 header `optix_host.h` also documents precedence over the context setting. Existing user caches remain intact. Record actual directory sizes after the probe and worker have closed. The repeat uses those same directories in reverse engine order. Every pass uses an empty image directory and fresh processes. No part of this test claims a cold OS file cache, a reboot or complete isolation of driver state.

`startup.json` contains the first verified time, second completion interval, worker setup, telemetry and image hashes. The startup test includes the real probe, which may compile the same shader the worker uses. The CUDA path may remain empty when no separate PTX-to-CUBIN cache is used. A change in the driver folder alone cannot identify how much wall time went into compilation. Compare the times with the separate rotated trials and the full films.

## Continue interrupted scoring

The analysis writer replaces `quality.json` after each measured pair. Use the same comparison command with `--resume`, or the plan with `--reuse`. This checks the scoring program and library versions, input identities, individual receipt times and hashes, the raw source files, score rows and every generated heatmap. If the selection or scorer changes it recomputes. If a recorded file or score is corrupt it stops. Repair the input through the normal renderer or re-run analysis without the reuse flag to recreate the measurements. The first new transition on a resumed run uses the preceding pair's actual display data. Cuts and gaps remain excluded.

```powershell
python -m scripts.render_analysis.compare output/benchmark/baseline-4k/blender-01 output/benchmark/native-4k/rust-01 output/benchmark/metrics/bell4k/rust --heatmaps all --resume
python -m scripts.render_analysis.assess scripts/render_analysis/study.json bell4k --reuse
```

## Recreate the optical controls

These development checks need the full checkout and both backends. They do not participate in rendering or change the movie. Run from the repository root with the pinned Node release, Python environment above, and `RG_BLENDER` pointing to Blender 5.2.5. Each independent study root contains its own `inputs` and `checks`. The inputs folder contains only the eight exported movies named at the top of `scripts/renderer-study.mjs`, with exactly those hashes.

```powershell
# Print commands without starting a render.
python -m scripts.render_analysis.run_controls
# In an unused study root, build the nine CPU controls.
python -m scripts.render_analysis.run_controls --cpu-only --run
# With the GPU free, add OptiX visibility and check all panels.
python -m scripts.render_analysis.run_controls --groups gpu audit --run
# Verify existing data without re-rendering.
python -m scripts.render_analysis.run_controls --groups audit --run
```

Use `--root PATH` to separate another study. Individual groups are `camera`, `photometry`, `shutter`, `stocks`, `glass`, `lights`, `meshes`, `guides`, `gpu` and `audit`. New controls use fresh directories. If a group is interrupted keep its outputs for diagnosis and use a new root to repeat it. The `--original` flag on the photometry and sensor examples replays the original single-lobe material and uniform shutter in the host checks only. The default checks evaluate the current material response and matched shutter. All fixtures use the same local build of Cycles and the same measured observations on each side.

A source-only sidecar ZIP contains just the renderer, worker sources and runtime guides. Use the full development checkout for the optical, movie integrity, analysis and browser test scripts.

## Multi-sample motion and dielectric checks

Use a fresh output directory for each control. These commands exercise the actual compiled transport pipeline at the selected resolution, before filtering and display conversion. They require a locked release build with the test support in the matching checkout and an idle GPU. The motion test compares accumulated albedo and normal against the same primary samples without secondary transport. Any mismatch above 1e-5 fails. It never uses a rendered RGB frame as the reference for primary visibility.

```powershell
$checks='output/benchmark/checks'
node scripts/check-native-motion.mjs $film "$checks/transport-delivery" --kernels default --modes cinematic,production --samples 2,16,32
node scripts/check-marble.mjs $film "$checks/marble-control" --kernel pigment --samples 512
foreach ($variant in 'microglass','glass-filter','regularized') {
  node scripts/check-marble.mjs $film "$checks/marble-$variant" --kernel $variant --reference "$checks/marble-control"
  if ($LASTEXITCODE) { throw "Glass test failed at $variant" }
}
```

The marble lab re-renders 200 × 200 pixels inside the 1920 × 1080 camera gate at frame 14. It separates bare shell, shell with inlay, shell in the workshop and complete scene. The Cycles controls change the indirect clamp, glossy filtering or path length one at a time. Compare raw linear values. The control ablations do not enter the delivery times or final image comparisons. The earlier `marble-1` folder used in this study was made before the native world-light correction. Its Cycles control is reusable because the light change was limited to the Rust worker.

### Separate glint variance from bias

This test holds film geometry, material variation and camera pose fixed. Only the sampling scramble changes. It measures the sensitivity of the raw, undenoised signal to independent scrambles. It does not measure a playing sequence. The first job also produces a separate 4,096-path Cycles target using a different scramble. Reuse its exact pixels across experiments.

```powershell
node scripts/check-marble.mjs $film "$checks/glints-microglass" --samples 96 --kernel microglass --seeds 24
foreach ($variant in 'unsplit','connect','balance-all') {
  $id=$variant.Replace('-','')
  node scripts/check-marble.mjs $film "$checks/glints-$id" --samples 96 --kernel $variant --seeds 24 --reference "$checks/glints-microglass"
  if ($LASTEXITCODE) { throw "Variance test failed at $variant" }
}
```

The unfiltered EXR and floating-point dumps are hashed. In `variance.json`, `rmsNoise` is the root mean of per-pixel sample variances of scene-linear Rec.709 luminance. `rmsError` measures all draws against the separate reference. `meanMapRMSE` compares the average of all draws to that target. The last two include reference noise. `glints` picks the part of the central disk where smoothed reference luminance exceeds 1. The region is fixed across all scrambles and workers. `body` covers the rest of the disk. `variance.png` uses a simple compressive curve for signal and a logarithmic scale for noise. These displays are separate from the AgX comparisons.

## Overlapping motion and material tests

The runtime filter is different from the earlier CPU feature study. The runtime traces its own adjacent exposures on the GPU and blends eligible observations in scene-linear RGB. A private window covers at most three exposures. The worker always clips it to the real shot, even for an isolated frame request or a resume. A missing adjacent exposure counts toward tracing time. `gpu.temporal.frames` lists the centre and neighbours. `generated` lists the views actually rendered during this step. `tracedSpp`, `correspondence`, `filter` and `coverage` give actual work, GPU timing and support. One request may spend time preparing the next frame and another may have all inputs resident.

Compare the following production candidates, with the CPU visibility checks from the same film. The base and temporally filtered runs must use the same worker, settings and seed except for activation of the filter. The independent camera and geometry maps never enter the renderer.

```powershell
node scripts/renderer-study.mjs test-quick-queue-8-quick-sequence test-quick-temporal-8-quick-sequence --suffix=-ws --run
$root='output/benchmark'
node scripts/motion-guides.mjs $film "$root/checks/flow-all" 0-119 1920
node scripts/motion-guides.mjs $film "$root/checks/flow-all4k" 0-119 3840
$selection='195-206,348-359,571-585,594-605'
node scripts/motion-guides.mjs $room "$root/checks/flow-room" $selection 1920
node scripts/motion-guides.mjs $room "$root/checks/flow-room4k-51" $selection 3840
python -m scripts.render_analysis.history_delta "$root/baseline-hd/blender-01" `
  "$root/test-quick-queue-8-quick-sequence-ws/rust-production-01" `
  "$root/test-quick-temporal-8-quick-sequence-ws/rust-production-01" `
  "$root/checks/flow-all" "$root/checks/history-all-quick.json"
```

For matched film selections the assembler also computes error inside each visible finish. It checks the source, shutter, frame list, job identities and mask hashes. The support shown on the reference uses the same eroded mask as the native-sized measurements. A finish with few interior pixels may appear in only one shot. Compare light and dark surfaces separately. A high ratio of detail can come from noise.

The difference movie contains both source images and the measured absolute, FLIP, temporal and motion-compensated maps on one clock. It uses 640 × 360 per tile and contains no sound. The transport controls select frames in the measured sequence, including noncontiguous excerpts. The first frame of an excerpt, a cut or a gap has no preceding measurement. The viewer explicitly blanks the time-based maps there. The score text always comes from the source measurements. Neither resized pictures nor video compression enter the scores.

### Store motion maps between comparisons

Each independent CPU motion map has 12 bytes per pixel. The 232 maps of the full 4K film alone occupy 21.51 GiB. This optional step can recover space before the repeated renders. Use only on completed maps, with no reader or writer active on those folders. Untouched raw maps remain supported. Use Python 3.13 and an NTFS volume that supports hard links for conversion.

```powershell
$maps = 'flow-all','flow-all4k','flow-room','flow-room4k-51' | ForEach-Object { "$root/checks/$_" }
python -m scripts.render_analysis.vector_pack --pack @maps
python -m scripts.render_analysis.vector_pack @maps
# To restore the original .rgv files with enough free space
# python -m scripts.render_analysis.vector_pack --unpack @maps
```

The packed file uses a version tag, unsigned byte differences down twelve byte lanes and DEFLATE. Checksums in `guides.json` always refer to the uncompressed data. The converter publishes only verified files, reads them back and rechecks the digest before retiring the redundant copy. Repeat the same command after an interruption. Only `.rgv` and `.rgv.z` files named by the motion study are eligible. Packing does not touch the recorded take, worker output or timing measurements.

### Real-time comparison with sound

```powershell
python -m scripts.render_analysis.triptych bellhd bell4k roomhd room4k
```

In `report/proofs/<series>`, the 24 fps `compare.mp4` uses reduced overviews above matching native-scale windows. Brackets show where each crop came from. Coordinates stay fixed per shot. Room includes the four excerpt ranges in order. The soundtrack comes from the same recorded mix and selected times. The independent decoder checks all six panels on every frame, compares stereo samples with an allowed offset of one sample, and stores the hashes and measurements in `compare.json`. This is a compressed viewing copy. Use the RGB16 sources for measurements. The slower silent clip uses `details.mp4` and `details.json`.

## Quarter-speed tracking prints

Each film with `"companion": true` in the study plan links a silent three-column MP4. It has a scaled overview above each 608 × 464 detail. Each enlargement is an integer crop from the same source coordinates across the three engines. One source pixel fills one video pixel before encoding. The locator follows an editor landmark checked against all three sets of camera receipts within 0.1 pixel. The cut number and timestamp have to agree. Each frame appears four times. Frame numbers are zero-based. The Room prints concatenate only the named tracked ranges. The larger real-time player and the error movie are embedded in the HTML, while these viewing copies and the full deliveries live alongside it.

```powershell
python -m scripts.render_analysis.companion scripts/render_analysis/study.json bell4k output/benchmark/report/proofs/bell4k
```

The costs in the three columns are the measured mean worker completion intervals across those selected frames. The complete setup and encoding costs appear separately in the report. Compression and the tracking pass have no influence on any rendering or image-quality measurement.

## Inventory the geometry and all shutter poses

The CPU-only example reports distinct sequences of all nine lens and rigid-transform keys and counts triangles by whether they are bound to an animated root. It also checks if geometry sharing opportunities actually exist for the complete meshes and material indices. Materials with different geometry, such as a different pattern of individual domino pips, may have no shared geometry buffers. Timing and allocation come from the actual GPU receipts separately.

```powershell
cargo build --manifest-path renderer/native/Cargo.toml --release --example scene_reuse --no-default-features --locked
$exports = Get-ChildItem output/benchmark/inputs/*.rgfilm | Sort-Object Name | ForEach-Object { $_.FullName }
node scripts/inspect-film-reuse.mjs output/benchmark/checks/reuse-scenes.json @exports
```

`uniqueShapes` takes just the positions and ordered triangle indices. It ignores per-instance pigments, UVs and vertex normals. `trianglesGeometric` counts how many triangles would remain if we shared acceleration structures across those shapes. It also computes independent full-stream SHA-256 keys and checks the host layout against the resulting counts. The GPU startup report includes the actual resident vertex, triangle and acceleration counts and bytes. Use `fast-separate-queue-8-quick` versus `fast-closed-queue-8-quick`, and the corresponding `test-scout-` pair for the Room. Both run the same PTX. The former allocates separate streams and a separate GAS for every binding. `fast-hold-budget-queue-8-quick` isolates the further step of storing the primary sample cap in the unfinished pixel's count word. The scheduling checker can compare all three against `closed-queue` on the decoded PNG and EXR output.

## Check the display transform in isolation

Feed one 16-bit Cycles PNG and one native beauty PNG to the display test. It builds in-memory copies of the reference IDAT stream with alternate colour labels. Playwright intercepts every request locally and Chromium decodes the images into the same sRGB canvas. The test verifies PNG chunk checksums and BT.709 cICP values and requires identical displayed RGB results. A separate ICC comparison disables cICP in **both** images. The `bare` control shows how missing tags alone affect the result. This test isolates display metadata from different lighting or sampling.

```powershell
$root = 'output/benchmark'
$cycles = "$root/baseline-hd/blender-01/frames/000014.png"
$candidate = "$root/native-hd/rust-01/frames/000014.png"
node scripts/check-png-view.mjs $cycles $candidate "$root/checks/colour-chrome.json" chrome
node scripts/check-png-view.mjs $cycles $candidate "$root/checks/colour-msedge.json" msedge
python -m unittest scripts.render_analysis.test_display
```

The `display` example can also evaluate the transform directly on the Cycles linear master. Differences include half-precision rounding of its input as the reference PNG uses the original radiance. Neither comparison is a performance test.

```powershell
cargo run --manifest-path renderer/native/Cargo.toml --release --no-default-features --locked --example display -- `
  "$root/baseline-hd/blender-01/linear/000014.exr" .tools/native/color/luts "$root/checks/display-agx"
```

For all the high-sample controls, install the optional CPU bindings locally and run the test below. The example uses no GPU. Provide an unused results filename. The command records the transform and executable hashes, checks lossless half-float round trips, evaluates both transforms on identical RGB inputs and records a separate comparison against the Cycles PNG. The browser test runs once per input set in each requested browser. The report checks source and receipt hashes again.

```powershell
python -m pip install --only-binary=:all: --target .tools/metrics opencolorio==2.6.0
$env:PYTHONPATH="$PWD\.tools\metrics"
cargo build --manifest-path renderer/native/Cargo.toml --release --no-default-features --locked --example display
python -m scripts.render_analysis.display_check "$root/checks/colour-study.json" `
  ref512-hd/blender-01 ref512-4k/blender-01 room-ref512-hd/blender-01 room-ref512-4k/blender-01 `
  --browser chrome --browser msedge
```

The self-contained HTML includes the playback, annotations, unscaled selected crops, moving details and error views. Keep the report next to its job folders for the additional **Compare original PNGs** tool. It opens two full RGB16 files at the current exposure and can include the high-sample reference where available. Drag to pan, drag the divider to compare, click the thumbnail to recenter, or use arrow keys, Page Up, Page Down, + and −. At 1× a source pixel maps to one screen pixel accounting for browser scale. Browser and monitor precision may limit the displayed colours. Use the lossless files for measurements.

## Compare the material models

Rebuild the angular plates with the photometry control. Use `--suffix` for every new screening pass. The following stills use a cap of 24 paths in Cinematic on both films and eight in Production. The physical shell is compared with three ways of broadening the reflection after diffuse scattering.

```powershell
$tests = 'closed','closed-soft','closed-glass','closed-all'
$jobs = foreach ($variant in $tests) {
  "detail-$variant-24-high"
  "detail-scout-$variant-24-high"
  "fast-$variant-8-quick"
}
node scripts/renderer-study.mjs @jobs --suffix=-bs --run
```

The optional endings `-queue` and `-temporal` select the same path program without and with adjacent exposures, respectively. Both apply the 1:2:4 allocation to ordinary finishes, metal and glass. Add `-fine` immediately before either suffix for full grain and the packed panel sample. The number in each study name is the ordinary base cap. The command printed during preflight gives the actual maximum for the glass. For example, `detail4k-closed-fine-queue-24-high` permits 96 paths.

## Reproduce the aperture, visibility and stopping trials

These named suites expand in the fixed order in [renderer-suites.ts](../../scripts/renderer-suites.ts). The entire selection is validated and costed before the first render. Each fresh execution needs unused output paths. The room scouts use 960 × 540 and the Bell samples use 1920 × 1080. The suite list intentionally separates different questions so no timings are reused across treatment groups.

```powershell
.\scripts\setup-rg-native.ps1 -Research -BuildOnly
node scripts/renderer-study.mjs study-optics --suffix=-bs
node scripts/renderer-study.mjs study-visibility --suffix=-vs
node scripts/renderer-study.mjs study-coverage --suffix=-fp
node scripts/renderer-study.mjs study-stopping --suffix=-ad
```

Append `--run` to each command in an idle GPU session. The optics sequence also includes the separate, shared and retained-budget mesh controls. The visibility trials change one or both shadow queries, then compare fixed and per-frame scrambles in motion. Coverage compares one and five probes, the sparse base and diffuse-bounce relief, then tests 40 frames. Stopping sweeps the adaptive threshold in opposite orders on the two movies. A `-t035` suffix on an individual native candidate specifies a threshold of 0.035 without changing the preset.

Run the independent coverage checks on the benchmark inputs. Each command creates a new directory. Replace `both` with `cpu` to run only the rasterizer, then rerun the command with `gpu` to add hardware verification. The companion scripts require the analysis dependencies described above. Frame lists match the controls in the report.

```powershell
$root = 'output/benchmark'
$film = "$root/inputs/Breakfast Bell.rgfilm"
$room = "$root/inputs/Across the Room.rgfilm"
cargo build --manifest-path renderer/native/Cargo.toml --release --example geometry --no-default-features --locked
node scripts/match-visibility.mjs $film "$root/checks/cover-bellhd" "10-20,34-62" both --footprint 1920
node scripts/match-visibility.mjs $film "$root/checks/cover-bell4k" "14,41,50,56" both --footprint 3840
node scripts/match-visibility.mjs $room "$root/checks/cover-roomhd" "201,354,571,578,585,595,600,601" both --footprint 1920
node scripts/match-visibility.mjs $room "$root/checks/cover-room4k" "202,354,600" both --footprint 3840
node scripts/match-visibility.mjs $room "$root/checks/cover-room-scout" "12,100,203,281,354,380,442,518,577,589,602" both --footprint 960
python -m scripts.render_analysis.coverage "$root/checks/cover-bellhd" "$root/ref512-hd/blender-01" `
  "$root/detail-closed-queue-24-high-fp/rust-01" "$root/detail-footprint-queue-24-high-fp/rust-01" `
  --frames "14,41,50,56" --out "$root/checks/coverage-pair.json"
```

At four maximum samples the variance diagnostic outputs the exact budget, since no adaptive stop can occur. The verifier checks each original PNG and EXR against the receipt and compares all pixels with the independent CPU prediction. Its tolerance allows up to one disagreement per thousand pixels along raster and ray boundaries. The full-image comparison in the final command instead measures mean absolute RGB error at 8-bit scale and share of total squared RGB error. Both statistics use decoded RGB16 masters. The five regions partition the whole frame. The assignment never looks at image differences.

### Score native trials while the next selection renders

The pinned Node binary must be on PATH and the local analysis dependencies must be available to Python. Use the same root and suffix as the render. For example, in a second PowerShell session, run

```powershell
$env:PYTHONPATH="$PWD\.tools\metrics"
node scripts/renderer-study.mjs study-optics --suffix=-bs --score --masks --wait 240
node scripts/renderer-study.mjs study-visibility --suffix=-vs --score --masks --wait 240
node scripts/renderer-study.mjs study-coverage --suffix=-fp --score --masks --wait 240
node scripts/renderer-study.mjs study-stopping --suffix=-ad --score --masks --wait 240
```

Scoring makes no GPU calls. It runs with one OpenCV and OpenMP thread, on the CPU. Executing after rendering avoids CPU contention. With `--wait` each trial waits up to the specified number of seconds for a complete manifest. Omit the option for an immediate failure on missing results. The screen checks the expected input, backend, resolved settings, frame order and image hashes. A rerun verifies and continues a previous analysis. It never writes to the renderer's input or output files.

Four-shot selections use the 512-sample Cycles reference, 960 × 540 Across the Room selections use `room-look`, and the longer sequences use the corresponding complete Cycles baseline. Results are in `ablation/<name><suffix>/`. The `screen.json` summary records settings, worker identity, telemetry, phases and image scores, with per-frame measurements in `quality.json`. The optional `--masks` writes `materials.json` and `coverage.json` only for schedules with those masks. This requires the earlier CPU visibility checks in `checks/ids-bell-exact` and `checks/ids-room-scout` and the relevant five-position masks listed above. Leave it off for a simple score.

The final report's `byShot` records split a selection at every cut or gap, even if a segment contains just one frame. They join completion intervals by source index, and include warm-up costs in the interval charged to the output that needed them. The main table also includes process setup and delivery. A one-frame segment has no temporal measurement.

## Check the six additional exports and the delivered masters

With the eight pinned input files in place and the chosen release installed, run the preflight and append `--run` for fresh jobs.

```powershell
node scripts/renderer-study.mjs finishes free mute slow edited missing free-film silent-film finishes-film
python -m scripts.render_analysis.exports
```

The Python command follows the renders. It invokes the independent verifier on each job, cross-checks the camera in the browser, scores matched source images and checks the frame and soundtrack structure of the three complete 640 × 360 movies. This includes the explicit absence of an audio track for Wide muted. Each still comparison uses 960 × 540 and all three renderers. Only the two native modes contribute to the choice of worst frame, by maximum FLIP against ordinary Cycles. None of these smaller renders contributes to the primary speedups.

For the report, `exports` selects this gallery and checks that every Rust render used the same executable as the main study. Per-film `audit` names the corresponding JSON written by `scripts/audit-render-study.mjs`, which accepts one or more batch directories with the same film and frame order. Rerunning the short or full replay automatically prepares those review files. Report assembly checks the camera bounds, order, original frame pair receipts and SHA-256 of every final movie. Excerpt jobs have no deliverable to verify, only the original images. The table for the two full-film resolutions includes decoded SSIM against each job's own source and soundtrack offsets. The original MP4 and ProRes links are relative to the review folder. All embedded playback and comparison images work independently of those links.

### Check the rest of the component library

The full study also enables `catalog` in the plan. This attaches first-hit and motion checks to each export. Use a fresh set of directories and the CPU geometry example. Run when the GPU is available. The final step uses the reference worker in CPU mode to test independently generated meshes and texture coordinates.

```powershell
$cases = [ordered]@{
  'finishes' = @('Eight finishes', '0,60,120,167')
  'free' = @('Free camera', '0,14,41,50,56,119')
  'mute' = @('Wide muted', '0,41,56,119')
  'slow' = @('Return landing 0.25x', '840-849,2285-2288,2398-2401')
  'edited' = @('Edited marble', '14,41,56')
  'missing' = @('Missing lever', '41,50,56')
}
foreach ($key in $cases.Keys) {
  $name, $frames = $cases[$key]
  $g = "$root/checks/ids-$key-catalog"
  node scripts/match-visibility.mjs "$root/inputs/$name.rgfilm" $g $frames both
  if ($LASTEXITCODE) {throw "Check shutter in $name"}
  $indices = (Get-Content -LiteralPath "$g/control.json" -Raw | ConvertFrom-Json).frames
  & .\renderer\native\target\release\examples\geometry.exe "$g/job.json" "$g/stock" --attributes @indices
  if ($LASTEXITCODE) {throw "Check native geometry in $name"}
  $previous = $env:CUDA_VISIBLE_DEVICES
  try {
    $env:CUDA_VISIBLE_DEVICES = '-1'
    & $env:RG_BLENDER --background --factory-startup --disable-autoexec --threads 1 --python-exit-code 1 `
        --python scripts/render_analysis/blender_geometry.py -- $g @indices
    if ($LASTEXITCODE) {throw "Check the evaluated mesh in $name"}
  } finally {
    $env:CUDA_VISIBLE_DEVICES = $previous
  }
  python -m scripts.render_analysis.silhouettes $g
  if ($LASTEXITCODE) {throw "Compare geometry in $name"}
}
```

The check counts authored parts and compiled bodies independently. For example, a single domino row generates several rigid bodies. `Eight finishes` carries a steel weight and rubber pendulum. Its eight authored kinds and eight finishes must still cover the whole RG Film v1 vocabulary. The report keeps the full numerical tables and illustrates motion with the first six selected frames at most. Read all overlays in each `overlays` folder.

## Check whether the floor colour or the light changed

Build the CPU geometry example and the visibility atlas first. Use an existing verified test job with the same film, image size and frames as its reference. The following example uses the eleven Room scouts.

```powershell
$base = "output/benchmark"
$ids = "$base/checks/ids-room-scout"
$frames = (Get-Content -Raw "$ids/control.json" | ConvertFrom-Json).frames
& renderer/native/target/release/examples/geometry.exe "$ids/job.json" "$ids/angles" --attributes @frames
python -m scripts.render_analysis.incidence $ids "$base/room-look/blender-01" "$base/detail-scout-base-24-high-ws/rust-01" "$base/detail-scout-regularized-24-high-ws/rust-01" --out "$base/checks/angles-neutral.json"
```

The analysis reconstructs surface positions on the central pinhole image. It excludes boundaries, sharp normal changes and small groups. It bins the remaining pixels by the cosine of the viewing angle. The reported ratio is the median of (test Y + 0.001) / (reference Y + 0.001), using area averages of the two linear images on the 320 × 180 raster grid. A strong gradient at equal viewing angles is a reason to test lighting before changing pigment.

The side panel in the original workshop is behind panelling that passes shadow rays. A diffuse or glossy ray can hit the panelling instead of the light. The control below isolates this asymmetry on a white horizontal diffuse receiver. Seven CPU Cycles exposures use a black wall, one light or all four lights, and toggles for shadow visibility and multiple importance sampling (MIS). Set `$blender` to the verified Blender 5.2.5 executable and choose an empty destination name.

```powershell
foreach ($layout in @("room","table")) {
$destination = "output/benchmark/checks/side-$layout-2"
& $blender --background --factory-startup --disable-autoexec --threads 1 --python-exit-code 1 --python scripts/render_analysis/blender_side_light.py -- $destination $layout
python -m scripts.render_analysis.side_light $destination
python -m scripts.render_analysis.panel_fit $destination
}
$checks = "output/benchmark/checks"
python -m scripts.render_analysis.plot_side_light "$checks/side-room-2" "$checks/side-table-2" "$checks/side-test-2.json"
python -m unittest -v scripts.render_analysis.test_side_light scripts.render_analysis.test_incidence
```

On each set the four-light estimate compares two exposures with the same wall. Only the side panel’s MIS flag changes. Taking the wall away can also uncover part of another light, so that comparison is retained separately. The analytical solution integrates the blue-channel irradiance of the rectangle multiplied by a unit Lambert BRDF. The independent quadrature integrates the squared MIS weights when only light samples can reach the source. It evaluates uniform area, a separable warp and uniform solid angle. The error columns use the residual in the side lamp divided by the full four-light blue level per pixel. The fitted probability is the single value that reproduces a measured patch average in the idealized solid-angle model, when a solution exists. It does not expose a path tracer's internal probabilities. The full workshop also has glossy surfaces, obstructions, other bounces, a world and moving geometry.

## Separate caustic and lighting effects on the moving glass

Use the original 512-sample moving marble fixture as the input. In a fresh PowerShell session with an idle GPU, run

```powershell
$reference = "output/benchmark/checks/marble-1"
$destination = "output/benchmark/checks/caustic-response-2"
& $blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/render_analysis/blender_light_paths.py -- $reference $destination
python -m scripts.render_analysis.light_paths $reference $destination
```

This reuses the saved scene and exact recorded poses. Nine independent Cycles exposures vary the caustic caster flag, the glossy filter and the set of active lamps. The result checks the control against the original crop before comparing the other EXRs. A sun-only or world-only exposure still sees the world. The effects need not add because light selection, clamping and the caustic estimator can depend on the set of active lamps.

## Check the direct light sampler and filtered glass paths

Use a research worker. The ordinary install contains the shipping programs and a small set of controls. Check the active preset with `rg-native.exe programs`. The following host calculation uses the same sampling routines as the device programs. It does not occupy the ray tracing device.

```powershell
$manifest = "renderer/native/Cargo.toml"
cargo build --manifest-path $manifest --release --features research --locked -j 1 --example panels
$checks = "output/benchmark/checks"
& .\renderer\native\target\release\examples\panels.exe "$checks/panels-lights.json" --extended
python -m scripts.render_analysis.plot_panels "$checks/panels-lights.json" --extended
python -m unittest -v scripts.render_analysis.test_panel_data
```

The previous four methods are retained as controls. The additional four test a solid angle and three methods of choosing a light using a surface position. These use the existing rectangular lights and omit the sun to isolate the area sampler. Each of 140 configurations gets 512 independently scrambled estimates at eight prefix sizes, up to 96 samples each. A 384 × 384 grid per lamp provides the reference. The data and chart use the relative root mean square error of this estimate across 70 positions and normals for each visibility condition. The 96-sample error of the average over seeds also checks for changes in integrated light.

* **Lamp selection.** A joint draw uses the first coordinate of the area sample to pick a lamp and remaps it across the chosen lamp. A local draw uses approximate incident power and retains a 10% share of the original probabilities. The estimate divides by the probability actually sampled. The weight used to combine area and BSDF samples uses the original lamp probabilities on both paths, so the change of selection can be evaluated separately.
* **Position on the panel.** Uniform area, a separable warp, and uniform solid angle are separate tests. For the last method the integral of the angular width in x is a difference of two arcsines. We invert it for x, sample the conditional y and convert the angular density to area using the distance to the plane divided by the cubed distance to the point. Small angles and grazing cases fall back to the warp. See [Ureña, Fajardo and King on spherical rectangles](https://doi.org/10.1111/cgf.12151).
* **MIS.** The `half` variants keep a sample of the sun and a sample of the finite lights. They use the power heuristic of a 50/50 mixture at both the emitter hit and the explicit connection. The `bright` variants use a 60/40 split between the sun and finite lights. These are experiments on the effect of the asymmetric wall visibility. The weights on a fully visible path sum to one. The [Cycles light routines](https://github.com/blender/blender/blob/v5.2.5/intern/cycles/kernel/light/sample.h) use their own emitter selection.
* **Glass.** The soft and light filters lower the maximum width applied to glass after a broad scattering event. The panel variants retain explicit contacts with the three panels. On transmission out of the glass, they leave sunlight entirely to continuation samples with the matching unit weight. The first glossy bounce can still see the sun. The native filter and these connection choices approximate the reference response. They do not implement Cycles' shadow caustic solver. See the [glossy filter](https://github.com/blender/blender/blob/v5.2.5/intern/cycles/kernel/integrator/surface_shader.h) and [surface integrator](https://github.com/blender/blender/blob/v5.2.5/intern/cycles/kernel/integrator/shade_surface.h).
* **Path counts.** A zero adaptive threshold disables priority tiers as well as statistical stopping. This lets a fixed-budget optical test use the same path program as the adaptive trials.

Run the matched HD and room tests in their own directories. Reverse the order of the variants on the second movie after the first control. For the raw marble test, use an existing verified 512-sample reference from the same film.

```powershell
$film = "output/benchmark/inputs/Breakfast Bell.rgfilm"
node scripts/check-marble.mjs $film "$checks/marble-panel-glass-queue" --samples 512 --kernel panel-glass-queue --reference "$checks/marble-1"
node scripts/renderer-study.mjs study-light --suffix=-lu
node scripts/renderer-study.mjs study-light --suffix=-lu --run
node scripts/renderer-study.mjs study-light --suffix=-lu --score --masks
```

## Check how shadow sampling affects the time budget

Run the following on an idle device using the research worker that provided the earlier visibility tests. The 28 entries (6.05 GiB reserved) include both rooms, four temporal trials during motion, equal paths and increased paths. The 8 and 24 base samples are compared with 10 and 32. The counts approximate equal costs using the first visibility measurements. Use the actual completion intervals to judge each pair.

```powershell
node scripts/renderer-study.mjs study-cost --suffix=-eq --run
node scripts/renderer-study.mjs study-cost --suffix=-eq --score --masks
python -m unittest -v scripts.render_analysis.test_trial_areas
```

In the report the experiment menu holds the controlled comparisons. Older measurements with a known camera traversal problem are in a separate section. Each pair of bars shows mean completion time and the selected error, scaled from zero. The thin line remains at the first variant when sorting by error or by cost. The table below each chart retains the original order, clocks and warm timings.

RGB regions count all pixels of the independent five-probe masks. Luma regions use eroded centres of the separate material pass. Both errors use display values scaled to 255. The masks measure different sets of pixels. The loader checks the renderer, film, display frame signatures, optical mask signatures and the regional arithmetic before comparing groups. Frame-wide FLIP can miss severe changes to a small glass surface.

## Check the transmission paths independently

Use the same 512-sample Cycles reference as the original marble study and fix the shutter sample sequence. Each pair of raw EXRs has a matching 200-pixel crop in native camera coordinates. The plate shows signed differences and channel ratios, with a marker at equality. Keep the two scenes separate when interpreting these results. The bench in Breakfast Bell and the parquet in Across the Room receive light from different solid angles.

```powershell
$checks="output/benchmark/checks"
foreach ($name in @("closed-queue","light-filter-queue","soft-filter-queue","panel-soft-queue","panel-glass-queue","panel-all-queue")) {
  node scripts/check-marble.mjs $film "$checks/marble-$name" --samples 512 --kernel $name --reference "$checks/marble-1"
  if ($LASTEXITCODE) {throw $name}
}
python -m scripts.render_analysis.interface output/benchmark/checks
```

## Check motion across material boundaries

The initial check uses the 40-frame sampler and filtering study. All five coverage groups come from the independent CPU projection at the current exposure. The first measurement uses the full set of current pixels. The second keeps round-trip geometry matches with subpixel residual strictly below 0.35 pixels. It retains specular surfaces on purpose. The change in their reflection can differ substantially from the motion of the body itself.

Subtract Cycles display luma from the native luma at every pixel. For each within-shot pair, take the absolute value of the change in this residual, with and without bilinear alignment of the preceding image. Pool by the number of contributing pixels. Report the first row separately as the size of Cycles' own change. All figures use a 0–255 display scale. Neither the agreement scores nor the independent geometry establish ground truth.

```powershell
$root = "output/benchmark"
$cases = "closed-queue","scramble-queue","scramble-temporal","closed-temporal"
$jobs = $cases | ForEach-Object {"$root/test-$_-8-quick-sequence-vs/rust-production-01"}
python -m scripts.render_analysis.motion_edges "$root/baseline-hd/blender-01" "$root/checks/scramble-edges.json" @jobs `
  --masks "$root/checks/cover-bellhd" --guides "$root/checks/flow-all" --frames 10-20,34-62
python -m unittest -v scripts.render_analysis.test_motion_edges
```

Append `--verify` to recheck the inputs and arithmetic on an existing comparison. The normal measurement decodes each participating display file after checking its digest. The HTML experiment selector groups cases by dimensions, count and the Cycles sample cap. Select a row name to move the comparison line and change the percentages. The detailed table retains the original control regardless of this selection.

For independent masks of all the final frames, use the same release `geometry` example as for the five-ray coverage study. Its CPU results can be generated during GPU rendering. Check overlapping frames against the previously verified masks.

```powershell
foreach ($w in 1920,3840) {
  $id = if ($w -eq 3840) {"4k"} else {"hd"}
  node scripts/match-visibility.mjs $film "$root/checks/aperture-bell$id" 0-119 cpu --footprint $w
  node scripts/match-visibility.mjs $room "$root/checks/aperture-room$id" 195-206,348-359,571-585,594-605 cpu --footprint $w
}
```

## Combine the optical and sampling changes

The research order in `study-mix` has 124 fresh runs. It crosses two rooms and two budgets with 31 transport settings in each. Three control settings repeat the light study. The 28 additional settings use the paired queue and temporal programs in [the kernel catalog](kernels/variants.rs). Non-control order is reversed for the Room views. Dry run on the original machine estimated 10.51 GiB for render outputs. Use new directories and repeat the dry run for the available volume.

| Family | What varies |
| --- | --- |
| `coat-only`, `coat-soft` | Apply an opaque floor of up to 0.5 in GGX alpha after scattering. Leave the shell physical or apply up to 0.25, with no explicit light connection from the glass. |
| `panel-thin`, `panel-mid` | Use explicit panel connections and upper shell floors of 0.25 or 0.375. |
| `film-uniform` through `film-solar` | Combine filtered opaque and glass paths with the sun and panel MIS conventions, choice of lamp and choice of position in the earlier tests. |
| `film-warp` | Reference for the remaining rows. Light selection uses position, the rectangular sampler uses a warped offset, and the MIS heuristic gives equal probability to finite lights and sun. Direct transmission at a rough glass exit uses panel connections. |
| `film-thin`, `film-mid` | Vary the glass floor in the combined strategy. |
| `film-grain`, `film-slope`, `film-polish` | Use full procedural coatings. Vary the method of computing paint and metal bump normals. |
| `film-relief`, `film-relief-slope` | Skip the procedural bump on paths that have already scattered diffusely. |
| `footprint-film` and `footprint-film-sparse` | Shift budget into mixed visibility including defocus and motion. |
| `film-camera`, `film-shadow` | Choose one shadow segment from the two proposals on the primary hit or on every hit. |
| `film-cut`, `film-short` | Apply Russian roulette starting on the first hit outside the glass, with both or one visibility ray. |
| `film-quick`, `film-rich`, `film-slim` | Cross weighted visibility with a uniform rectangle, full-detail paint slopes, or paint slopes with direct relief and early roulette. |

```powershell
$film = "output/benchmark/inputs/Breakfast Bell.rgfilm"
$checks = "output/benchmark/checks"
$worker = "renderer/native/target/release/rg-native.exe"
cargo build --manifest-path renderer/native/Cargo.toml --release --locked --features research -j 1
node scripts/check-native-programs.mjs $worker
$kernels = node --input-type=module -e "import {filmPrograms} from './renderer/native-options.ts'; console.log(filmPrograms.map(n=>n+'-queue').join(','))"
node scripts/check-native-motion.mjs $film "$checks/inputs-8" --kernels $kernels --modes cinematic,production --samples 2,16
foreach ($id in @("coat-only-queue","coat-soft-queue","panel-thin-queue","panel-mid-queue","film-warp-queue","film-thin-queue","film-mid-queue","film-sun-queue","film-slope-queue","film-slim-queue")) {
  node scripts/check-marble.mjs $film "$checks/marble-$id" --samples 512 --kernel $id --reference "$checks/marble-1"
  if ($LASTEXITCODE) {throw $id}
}
node scripts/renderer-study.mjs study-mix --suffix=-mx
node scripts/renderer-study.mjs study-mix --suffix=-mx --run
node scripts/renderer-study.mjs study-mix --suffix=-mx --score --masks
```

The program check reads each packet in the executable independently and reconstructs the build's length-prefixed SHA-256. The scanner uses the preamble of the pinned NVCC. To verify a compact build against the full build, copy the research binary before rebuilding and pass the smaller executable first and the full executable second to the same script. Each compact program must match by name, size and digest.

## Check seeking, time coherence and run-to-run variance

For each size use full chronological jobs and two additional selections in fresh directories. Each shorter benchmark rotates the first engine across three rounds. The short selections are not encoded. Use all nine measured durations per selection and include the exposures needed for neighbouring frames.

```powershell
node scripts/renderer-study.mjs repeat-motion-4k repeat-motion-hd repeat-4k repeat-hd
node scripts/renderer-study.mjs repeat-motion-4k repeat-motion-hd repeat-4k repeat-hd --run
python -m unittest -v scripts.render_analysis.test_selection
```

The moving selections contain frames 13–15 and 37–56, the stills use 14, 41, 50 and 56. Both cover four viewpoints. Compare each worker's second and third runs with its first, and its first with the complete film. Require the exact same job identity for each comparison. Hash and decode the uncompressed files and measure linear channel changes even if the display encoding masks them. Predict the three-slot reader's work from the complete film's cut numbers and compare with its actual records. A cut at the first or last image of a shot can change the number of neighbours available.

To reproduce the moving edge plot, repeat the motion-edge command above with `$cases = "closed-queue","closed-temporal","footprint-queue","footprint-temporal","footprint-sparse-queue","footprint-sparse-temporal"` and the suffix `-fp` in place of `-vs`. Write `checks/lens-edges.json` instead of `checks/scramble-edges.json`. This requires the `study-coverage` jobs and their scores. The bottom row is a luma comparison, independent of the colour-graded top two rows.

```powershell
python -m scripts.render_analysis.plot_motion_edges 'Five-ray allocation during motion' "$checks/lens-strip.png" --box 872 276 360 204 --frame 56 --columns 0 1 3 --names "Priority sampling" "Temporal filter" "Five rays + filter"
```

## Check a small sun reflection across independent exposures

Use `checks/marble-1` for the unfiltered 512-path control and `checks/glints-microglass` for the 24 separate ray sequences at 96 paths and the 4,096-path exposure. The native sensor windows use `film-thin-queue`, `film-mid-queue` and `film-warp-queue` from the combined optical study. They use 512 paths in each pixel.

```powershell
python -m scripts.render_analysis.highlights output/benchmark/checks
python -m unittest -v scripts.render_analysis.test_highlights
```

All windows are in the same 200 × 200 ungraded F14 crop, starting at sensor position (840,252). With (0,0) at its top left, use strict disks of radius 16 and 18 at (96,98) and (125,53). The body uses the original interior disk with both smaller disks excluded. Their locations came from looking at the images. Use these as local diagnostics, separate from the independent geometry masks and whole-film scores. This plot reports linear luma before any display transform. The additional RGB error in the data uses σ = 2 px smoothing before the absolute difference against the 4,096-path control.

## Keep another application out of a timed start

On a single NVIDIA adapter, add `--idle` to a study with `--run`. It waits for three consecutive utilization readings on adapter 0 at or below 20%. Quiet readings are spaced by at least 600 ms. A higher reading restarts the check after five seconds. This is optional and requires nvidia-smi. Place a file named `PAUSE` under the study's results root to hold the next worker until the file is taken away. Ctrl+C cancels the wait. This option only affects admission to a new run. It cannot reserve the device or prevent another application starting during a measurement.

```powershell
node scripts/renderer-study.mjs first --suffix=-quiet --run --idle
node node_modules/vitest/vitest.mjs run tests/renderer-idle.test.ts tests/renderer-suites.test.ts tests/native-renderer.test.ts
python -m unittest scripts.render_analysis.test_board
```

The check ends before file revalidation and the delivery timer. Each results.json run records the last three readings, highest observed activity, sample count and seconds waiting, including any manual hold. Earlier results have no idle check. Never interpret missing activity as zero. Neither mode changes the existing worker overlap guard. The separate one-hertz telemetry is adapter wide. Retain the observations and rerun a whole affected group in fresh directories if there is competing work.

## Compare two workshop lighting changes

After the 24-base Room part of `study-mix` with `--suffix=-mx` and its score pass, use the four named treatments in the registered group. These are exploratory independent-frame comparisons to the 96-cap 960 × 540 Room scouts, separate from the HD and 4K measurements.

```powershell
python -m scripts.render_analysis.room_light "Lamp, glass and grain · Room · 24 base" "$checks/workshop-light.png"
python -m unittest scripts.render_analysis.test_room_light
```

Use the four combinations of the closed model, a position-dependent light draw with a warped emitter and changed MIS weights, and the glossy filter with explicit panel connections through rough glass. Each number at the top covers all eleven frames. Orange means the native display value was brighter, blue means it was darker. The lower maps share one scale in every column. Inspection windows do not determine the summary.

## Isolate detail from sampling noise

The crop harness uses the actual exported film, texture maps, shutter, camera and motion. It disables denoising and adaptive stopping on both sides. The diagnostic Cycles process keeps the 96-cap delivery untouched. It renders full-float EXR borders at the requested sample count, with both a second independent scramble and single changes to bump strength, glossy filtering or anisotropy. The Rust probe keeps the real full-sensor coordinates and sample keys. It reads a window out of an unfiltered RGB32F launch and checks the sample count at every saved pixel. Neither process measures film speed.

```powershell
$root = 'output/benchmark'
$checks = "$root/checks"
$film = "$root/inputs/Breakfast Bell.rgfilm"
node scripts/check-detail.mjs $film "$checks/raw-detail-hd" --plan
node scripts/check-detail.mjs $film "$checks/raw-detail-hd"
node scripts/check-detail.mjs $film "$checks/raw-detail-4k" --width 3840 --frames 56,91
python -m unittest -v scripts.render_analysis.test_detail
```

These commands depend on the verified 96-cap film and 512-cap stills at the same size, the pinned OCIO files and Python packages above, and a working Rust build including OptiX. The harness compiles its own research test. Set `RG_BLENDER` to the verified executable or use the pinned local installation. Use a fresh folder for each run. To evaluate other native programs against an existing raw Cycles set, pass a fresh output path and `--reference "$checks/raw-detail-hd" --kernels film-mid-queue,footprint-film-queue`. Width, frame order, paths per pixel, poses, assets and compiled scene must agree. The reference set determines the Cycles seeds.

`detail.json` includes the mean absolute luma error against the first scramble, signed bias, and a smoothed comparison with the average of both. The residual after a Gaussian of radius σ = 1.5 px isolates fine variations. Their cross product averaged over two independent scrambles estimates reproducible signal power. Divide the test's covariance with that signal by this power to estimate the gain. Cycles images with a common seed use only the independent scramble in the numerator. The other renderer uses both. A gain of one indicates matching amplitude in that direction, even if the image has additional noise. A low value can reflect a different highlight, optical blur, misalignment or lost texture. This local measurement should be read alongside the pictures and the noise floor.

## Verify the launch schedule

Use the research build. The first suite tests two ordinary caps per preset at both sizes, with paired controls executed in opposite orders. Only the queue boundaries change. The second suite tests spatial stratification and joint lens and shutter sampling. Those variants change the samples, so use image and temporal error there.

```powershell
# Repeat the shared 24-base control in two fresh jobs.
foreach ($suite in 'study-step','study-net') {
    $suffix = if ($suite -eq 'study-step') {'-lp'} else {'-ln'}
    node scripts/renderer-study.mjs $suite --suffix=$suffix
    node scripts/renderer-study.mjs $suite --suffix=$suffix --run --idle
    node scripts/renderer-study.mjs $suite --suffix=$suffix --score --masks
}
foreach ($size in 'detail','detail4k','fast','swift') {
    $cine = $size.StartsWith('detail')
    $caps = if ($cine) {24,40} else {8,10}
    $name = if ($cine) {'footprint-film'} else {'footprint-film-sparse'}
    $quality = if ($cine) {'high-lp/rust-01'} else {'quick-lp/rust-production-01'}
    foreach ($cap in $caps) {
        $base = "$root/$size-$name"
        python -m scripts.render_analysis.scheduling "$checks/step-work-$size-$cap.json" `
            "$base-queue-$cap-$quality" "$base-aligned-queue-$cap-$quality" --exact
        if ($LASTEXITCODE) {throw 'Queue verification failed'}
    }
}
$jobs = @('','-joint','-tiled','-joint-tiled') | ForEach-Object {
    "$root/test-footprint-film$_-temporal-8-quick-sequence-ln/rust-production-01"
}
python -m scripts.render_analysis.motion_edges "$root/baseline-hd/blender-01" "$checks/launch-motion.json" @jobs `
    --masks "$checks/cover-bellhd" --guides "$checks/flow-all" --frames 10-20,34-62
```

`queueStep` gives the maximum paths per compact launch. `queueRows` bounds a band of camera rays. `continuedPixels` counts pixel entries across all continuation queues, including repeated entries and all newly generated neighbours. The worker checks this total against an independent histogram before accepting the frame. `--exact` requires matching estimator inputs and camera, sample distributions, and all decoded EXR and PNG values. File identity is reported separately.

## Isolate surface response and curvature

Use the raw captures above. The Blender mesh check calls the same geometry builder with unshaded materials and reads its actual normals and quad diagonals. It does no path tracing. The CPU test then compares every distinct vertex, including the lathe poles. Set `RG_BLENDER` to an absolute path when using an external Blender.

```powershell
$blender = if ($env:RG_BLENDER) {$env:RG_BLENDER} else {'.tools/blender-5.2.5-windows-x64/blender.exe'}
& $blender --background --factory-startup --disable-autoexec --python-exit-code 1 `
    --python scripts/render_analysis/blender_turning.py -- "$checks/raw-detail-hd"
if ($LASTEXITCODE) {throw 'Blender mesh capture failed'}
$env:RG_TURN_INPUT = (Resolve-Path "$checks/raw-detail-hd/turnings.json").Path
$env:RG_TURN_REPORT = "$($PWD.Path)/$checks/turning-weights.json"
cargo test --manifest-path renderer/native/Cargo.toml --release --locked --no-default-features `
    --lib compare_turning_normals -- --ignored --nocapture
if ($LASTEXITCODE) {throw 'Mismatch on turned profiles'}

foreach ($size in 'hd','4k') {
    $options = if ($size -eq '4k') {@('--width','3840','--frames','56,91')} else {@()}
    $source = "$checks/raw-detail-$size"
    python -m scripts.render_analysis.finish_proof "raw-detail-$size"
    if ($LASTEXITCODE) {throw 'Raw surface comparison failed'}
    node scripts/check-detail.mjs $film "$checks/meridian-$size" --kernels film-slope-queue `
        --reference $source --meridian-control @options
    if ($LASTEXITCODE) {throw 'Control render failed'}
    node scripts/check-detail.mjs $film "$checks/angle-$size" --kernels film-slope-queue `
        --reference $source @options
    if ($LASTEXITCODE) {throw 'Angle-weighted render failed'}
}
python -m scripts.render_analysis.turning_proof
# Only after both pairs of complete Rust films are verified
foreach ($size in 'hd','4k') {
    python -m scripts.render_analysis.finish_proof "raw-detail-$size" --delivery
}
```

The previous smoothing rule is available only in the Rust test build. The comparison checks the physical GPU, complete shader set, selected PTX, triangle count, poses, fixed sample count, camera and two reference scrambles. The two Rust jobs in a pair must use the same test build. For the brass close-ups, score both the full sensor window and a fixed box around the knob, stem and its reflection. The latter is defined on a 1080p grid and doubled at 4K. `turning-comparison.json` includes the mean absolute, RMS and p99 errors after a 1.5 px Gaussian blur, against the mean of two unfiltered Cycles exposures. The other surface charts use the first scramble alone and show the second scramble's deviation from it. Neither crop test contributes any timing to a film result.

## Receiver orientation, roughness and lens coverage

The reference here is `footprint-film-queue`, which uses the original indirect roughness filter, position-weighted selection and five material probes. `footprint-mid-queue` changes the filter. The remaining contrasts use that intermediate filter. The facing proposal gives more weight to a window in front of the receiver. The blend averages the facing and position weights. On transmission and metal, retain the position rule. These are proposals for the same shadow connection. Path depth, surface detail, one-shadow selection and per-pixel allocation are separate treatments. Check [the catalog](kernels/variants.rs) for each combination.

```powershell
$names = node --input-type=module -e "import {surfacePrograms} from './renderer/native-options.ts'; console.log(surfacePrograms.map(k=>k+'-queue').join(','))"
node scripts/check-native-motion.mjs $film "$checks/inputs-9r" --kernels $names `
    --modes cinematic,production --samples 2,16
if ($LASTEXITCODE) {throw 'Inspect guide divergence before timing the affected programs'}
node scripts/renderer-study.mjs study-receiver --suffix=-rc
node scripts/renderer-study.mjs study-receiver --suffix=-rc --run --idle
node scripts/renderer-study.mjs study-receiver --suffix=-rc --score --masks
```

The check compares normal and albedo guides from the full transport launch with those from a first-hit launch of the same shader. It covers moving rigid bodies on F14 and F50. Each of the two films has a Cinematic and a Production series. Both begin with the same control and the other treatments reverse order on the second set. The 1080p Bell trial uses four 512-cap stills as references. The 960 × 540 Room screening uses eleven ordinary Cycles views. Keep each group separate. Use the higher-resolution studies for selected comparisons and actual delivery times.

## Check local differences exhaustively

After all the primary films and excerpts have verified receipts, run

```powershell
python -m scripts.render_analysis.local_peaks bellhd bell4k roomhd room4k
```

This checks every possible 48 × 48 square at 1080p and 96 × 96 at 4K. The sides correspond to the same fraction of the field of view. Each score is a mean absolute difference of the original RGB16 display channels, expressed in levels out of 255. No heatmap, stride or video encoder enters the scan. For each shot or excerpt select the maximum across both comparisons and every frame. These maxima show where to look for problems. The more pixels or frames searched, the more chances there are for an outlier. Neither renderer is assumed to be right.

Use `--reuse` to recheck the saved receipt hashes and recalculate each illustrated maximum. Each `checks/peaks-*.json` records the maxima for every input frame. The report embeds the shot plates at `report/proofs/*/extremes.png`. Images are magnified by nearest neighbour. Both difference columns have the same gain.

## Blind review

Use **Blind test** on the film to hide the labels on the current split. For a stills session select **Rate anonymous crops**. You can also use **Compare all crops without labels** in Material inspection or open `index.html#blind-details` to begin immediately on the first film. Each of the three renderer pairs appears once on every crop. The order and left-right assignment vary, with side counts balanced to within one per pair. All choices stay in the page until the dialog closes. Use **Save choices as JSON** to retain your own results, including the job IDs and crop rectangles.

The PNGs contain the original crop pixels. A small display may shrink them. View at ordinary zoom on a screen wide enough for both crops to compare native detail. The separate moving split uses a compressed review movie. These are informal, repeated observations by one viewer. The automation in `scripts/verify-report.mjs` uses test selections only. No human preference data are inferred from them.

For a separate session before reading the results, open `viewing-room.html` beside the completed report. This single file has no video codec or network dependency. It includes the three original 4K films as five still crops each and two sets of six moving details. Use `#blind-details`, `#blind-motion` or `#blind-fitted` on either file for direct entry. In the full report those latter two sessions always use 4K Breakfast Bell, even when viewing the other film.

Each motion session shows each Rust mode against one Cycles setting on every detail. The first uses 96 and the second uses the selected caps from the four-frame calibration. Each native film appears three times per side. The viewer shows the longest contiguous run left after excluding 14, 41, 50 and 56 from each detail, with ties going to the earlier run. The two sides use separate rows of the same lossless 96 × 96 film strip, graded together from the linear exposures. They advance on one clock at six frames per second with a shared pause and slider. The display enlarges by up to 3× with nearest-neighbour scaling. Use the synchronized main viewer to judge the full film at its original speed. Choices saved as `rg-blind-motion/1` include the actual frame numbers and job IDs.

The reviewer masks labels during normal use. Someone inspecting the source could read the answer key. Neither a formal panel nor an estimate of audience preference is implied. Browser checks make synthetic choices, read the resulting JSON, compare the selected frames to independently drawn strip pixels and discard the results.

## Path depth, guide invariance and hard surfaces

Build with `-Research`. The current `study-receiver` contains 72 eligible jobs, including the replicated control. Worker b1dbb50 originally offered two further schedules. They changed primary surface measurements on moving parts and were excluded before timing. The original guide captures used that commit's 25-program list and are retained under `checks/inputs-9r`. `footprint-unordered` is unavailable in subsequent builds. `footprint-regroup` now keeps reordering between traversal and the hit program in addition to the second grouping by finish. `footprint-hinted` uses the finish as a coherence hint before invoking the hit program. See the [pinned function declarations](https://github.com/NVIDIA/optix-dev/blob/v9.0.0/include/optix_device.h). A miss never supplies an index.

```powershell
$names = node --input-type=module -e "import {survivalPrograms as both, depthPrograms as short} from './renderer/native-options.ts'; console.log(['footprint-facing',...both,...short].map(k=>k+'-queue').concat(['regroup']).join(','))"
node scripts/check-native-motion.mjs $film "$checks/inputs-10g" --kernels $names `
    --modes cinematic,production --samples 2,16
if ($LASTEXITCODE) {throw 'Inspect guide divergence before timing'}
# With the original diagnostic captures
python -m scripts.render_analysis.reordering inputs-9r inputs-10g
node scripts/renderer-study.mjs study-depth --suffix=-sd
node scripts/renderer-study.mjs study-depth --suffix=-sd --run --idle
node scripts/renderer-study.mjs study-depth --suffix=-sd --score --masks
# Compare the two matched depths in the completed -rc groups
python -m scripts.render_analysis.depth_proof
```

All depth trials use the receiver orientation for diffuse object surfaces. Short paths allow up to two diffuse and three glossy transitions. The increased limits are three and four. The production study also tests sparse matte regions, selection of one visibility ray, first-hit termination and a linear survival rule. The latter uses maximum throughput, capped at one, in place of its square root. Surviving paths retain the inverse probability correction. Full-edge allocation takes the same ceiling at mixed metal as glass. Hard pixels with an optical floor take the entire assigned budget if the maximum tier or the next tier down is present. See [shader combinations](kernels/variants.rs).

## Solar disc in the moving glass

A very small reflection can look like noise to a spatial filter. Each `-solar128`, `-solar512` or `-solar2048` study separates just the front reflection of the sun on the first glass interface. It traces that term through the same studio and adds it to the linear image after spatial filtering. Coverage is selected once by the independent camera probes. A probe that misses the marble does not alter radiance. A pixel with no glass coverage in any of the probes still evaluates the ordinary integral on all paths. The energy split also applies if the denoiser is off. See [solar.h](shaders/solar.h), [the ordinary walk](shaders/trace.cu) and [the host scheduler](src/gpu/solar.rs).

The extra estimator draws the same camera and microfacet samples, including the Blackman-Harris footprint, aperture and shutter. Its denominator includes every ray, even when the primary misses. Secondary visibility uses the bounce mask. The two reflected emitter terms exclude one another on that path. The reflected scene, sky, panels, all transmitted light and light through a second interface remain in the full path integral. No additional illuminant is introduced.

The `--solar` diagnostic compares full precision raw GPU results, including the unmodified albedo and normal guides, the number of paths at each pixel and the continuation counts. It requires the research worker. The two matched kernels hold the full 128-path cap at every optical pixel. The second pass gets those same 128 draws. Maximum scaled RGB error must stay at or below 0.00005. The ordinary fixed-path and uniform cap controls exclude the extra estimator. Three new scramble seeds outside the original variance experiment supply independent 4,096-sample Cycles crops. A 96 × 96 border follows the projected marble at frames 10 through 20. The 16-pixel aperture for the measured highlight was selected on frame 14. It remains at a constant offset from the projected centre. The averaged estimate remains noisy, especially for tiny highlights.

```powershell
$names = 'footprint-facing-hard-queue,footprint-depth-hard-queue,footprint-depth-edge-sparse-queue,footprint-facing-fine-queue,footprint-facing-lacquer-queue,footprint-facing-deep-queue,footprint-depth-sparse-queue,footprint-depth-linear-queue,footprint-depth-edge-queue,footprint-depth-single-sparse-queue,footprint-depth-rich-queue,film-mid-queue,film-shadow-queue,footprint-depth-spare-sparse-queue,footprint-depth-spare-queue,footprint-depth-single-queue,footprint-facing-refined-queue'
node scripts/check-native-motion.mjs $film "$checks/inputs-11s" --kernels $names `
    --modes cinematic,production --samples 2,16 --solar
if ($LASTEXITCODE) {throw 'Inspect guide divergence or energy mismatch'}
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --python-exit-code 1 `
    --python scripts/render_analysis/blender_reflection.py -- "$checks/inputs-11s" "$checks/solar-motion"
if ($LASTEXITCODE) {throw 'Check high sample reference'}
python -m scripts.render_analysis.solar_track reference
node scripts/renderer-study.mjs study-solar study-solar4k --suffix=-sl
node scripts/renderer-study.mjs study-solar study-solar4k --suffix=-sl --run --idle
node scripts/renderer-study.mjs study-solar study-solar4k --suffix=-sl --score --masks
python -m scripts.render_analysis.solar_closure
node scripts/renderer-study.mjs study-reflection --suffix=-sw --run --idle
node scripts/renderer-study.mjs study-reflection --suffix=-sw --score --masks
python -m scripts.render_analysis.solar_track sweep
# Once the complete HD renders are present
python -m scripts.render_analysis.solar_track delivery
```

Mean spp counts full paths for the centre exposure. The table shows the extra reflection rays separately. The trace timer includes the second pass and its synchronization. Additional warm-up and look-ahead exposures are charged when generated. Stored neighbours are independent HDR exposures. A temporal delivery can legitimately generate no exposures on the final frame of a cut.

### Check the flash on a falling marble

Use the verified Across the Room exposure fixture from the lens coverage tests (`cover-room4k`), the same maps, both resolutions of the finished Room sequence and the ordinary compact build. Run on an idle adapter in a fresh destination.

```powershell
$env:RG_TEST_SCENE=(Resolve-Path "$checks/cover-room4k/job.json").Path
$env:RG_TEST_MAPS=(Resolve-Path ".tools/rg-materials").Path
$env:RG_TEST_DIR=(New-Item -ItemType Directory -Path "$checks/flight" -ErrorAction Stop).FullName
if((Get-PSDrive C).Free -lt 3GB){throw 'Free space required'}
cargo test --manifest-path renderer/native/Cargo.toml --release --locked --offline --lib -j 1 flight_reflection -- --ignored --nocapture
if($LASTEXITCODE){throw 'Flight probe'}
python -m scripts.render_analysis.flight
if($LASTEXITCODE){throw 'Across the Room reflection study'}
```

This opt-in test shares the release PTX. It verifies the five-probe glass mask against each film’s actual prefetch step and checks the direct term from the repeated compact launch against the original estimator. The 4-sample pass supplies coverage only. Three scrambles per candidate change the ray sequence without changing the material seed. Six further independent scrambles use 65,536 samples on every marked pixel. The alternatives raise the fallback floor, search for the reflection with more rays, or skip the search and always spend the cap. All estimates trace the actual lens and shutter.

Inspect `flight/flight.png` under `$checks`. For the last four columns, subtract the release estimate from the delivered linear image, add the trial contribution and grade all columns with the same OCIO processor. The other paths retain their original half-float quantization. Statistics use the direct float data before compositing. Report the measured list time separately. It includes launches, transfers of indices and synchronization, and excludes the initial scan of the per-pixel counts. This experiment cannot quantify a bias shared by all settings or errors outside the initial coverage mask.

## Moving 4K camera windows

Use the verified Breakfast Bell fixture from the moving-glass study. Each of the 51 frames belongs to exactly one window. The 96 × 96 pixels follow the recorded root projection plus a fixed offset. The centres were placed on the ordinary Cycles film before capturing the reference windows. The [recipe](../../scripts/render_analysis/window_plan.py) includes the marble highlight, its contact with the rail, moving pips, the lever pin, the bell knob and the shadow under the wooden foot. The last two offsets follow nearby pivots and approximate camera motion. They do not reconstruct an optical flow field. Every comparison uses identical pixel coordinates.

```powershell
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --python-exit-code 1 `
    --python scripts/render_analysis/blender_windows.py -- "$checks/inputs-11s" "$checks/windows-4k"
if ($LASTEXITCODE) {throw 'Inspect reference capture'}
python -m scripts.render_analysis.moving_windows reference
# After all three complete films are verified
python -m scripts.render_analysis.moving_windows delivery
python -m scripts.render_analysis.glint_profile
```

These 113 exposures use the Blender worker, 4K camera, scene and motion. They disable denoising and adaptive stopping and save full-float EXRs. The glint gets three independent scrambles of 4,096 samples per pixel. Each other area gets two of 2,048. A scramble stays fixed within a series. All rows use the same OpenColorIO transform on scene-linear RGB. Average the independent references before applying the view transform. In addition to RGB error, measure the change in signed RGB error from one frame to the next within each series. That includes changing bias, blur and noise. The measurement can be nonzero even on a noise-free render.

The separate linear luminance estimate subtracts the estimated variance of the sample mean from the squared residual at each pixel before pooling. This equals averaging products of residuals from distinct independent scrambles. The same calculation on paired differences accounts for correlation between adjacent times. Preserve negative estimates as uncertainty near zero. The correction assumes independent scrambles with a shared mean. It does not fix a shared estimator bias. It does not apply to the nonlinear display errors shown in the figures. None of these windows contribute to film timings or to the native renderer.

The frame 14 profile uses the same fixed window and sun aperture. It sums positive linear luminance above 1.0 at each horizontal sensor location within that circle. The three separate raw seeds show the variation in that sum. Linear error uses every pixel inside the circle, including the dimmer ones. Display RGB covers all 96 × 96 pixels after the shared AgX transform. Both can improve independently. The 512-cap still is a further control. Keep the 11-frame measurement for statements about the whole passage. Add `--kit` to `glint_profile` to check the source package seeks in separate files.

To check common frames in smaller jobs, use `python -m scripts.render_analysis.moving_windows trials JOB1 JOB2 --output "$checks/windows-trials.json"` with job paths relative to the benchmark root. The script includes the ordinary 4K film and keeps only common consecutive exposures within each series. It requires two or more corresponding frames in a window.

### Follow two disagreements on the glass

The HD film showed a pale arc on the turn and a sharp point near the first impact. These are targeted follow-ups chosen after seeing the results. Use the unchanged 4K fixture and completed window study from the previous section. Wait for an idle GPU. Capture the original conditions and then omit one contribution at a time from the Cycles render at F24.

```powershell
$checks = "$root/checks"
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --python-exit-code 1 `
    --python scripts/render_analysis/blender_impact.py -- "$checks/inputs-11s" "$checks/impact-4k"
if ($LASTEXITCODE) {throw 'Inspect off-axis capture'}
python -m scripts.render_analysis.impact
```

Three independent 4,096-sample sequences cover frames 22–28. Three more at 8,192 samples cover 39–45. The 18 additional F24 controls use two paired seeds per change. Read the resulting `analysis.json` and two `detail-*.png` plates in `checks/impact-4k`. As in the previous test, grade the linear average. These local experiments cannot measure the quality of the whole frame.

### Inspect raw native light in the same windows

These two controls require a research build. The first uses the two film transport programs, verified by matching the compiled bytes against the original 4K films. Each runs in a 4K camera with uniform sampling. No optional surface budget, separate solar pass, denoising or adjacent frame is applied. The second isolates the roughness floor and direct connections to emitters at F24, F26 and F43. It uses six existing variants. Neither run supplies a speed claim. Both controls keep the material seed and use the exact same 96 × 96 pixels as the Cycles raw references.

```powershell
node scripts/check-detail.mjs "$film" "$checks/impact-ray" --windows "$checks/impact-4k" --width 3840 --samples 2048 --frames 22,23,24,25,26,27,28,39,40,41,42,43,44,45 --kernels footprint-facing-hard-queue,footprint-depth-hard-sparse-queue
if ($LASTEXITCODE) {throw 'Sensor impact-ray'}
node scripts/check-detail.mjs "$film" "$checks/impact-contrast" --windows "$checks/impact-4k" --width 3840 --samples 2048 --frames 24,26,43 --kernels closed-queue,coat-only-queue,closed-all-queue,panel-all-queue,panel-mid-queue,panel-thin-queue
if ($LASTEXITCODE) {throw 'Sensor impact-contrast'}
python -m scripts.render_analysis.native_windows
```

See `checks/impact-ray/paths.json` for hashes and all estimates and `checks/impact-ray/paths.png` for the targeted views. Rows at 2,048 samples still have sampling error. Looking at the signed brightness and multiple adjacent frames helps separate consistent differences from variance.

### Check the exact contact and cut times

After the HD films and before assembling the full study, run the instant tests. Preserve the workers and material maps from those films. The first command checks the recorded contacts, shots, CLI settings and available space. The second generates 24 single images. A separate Three.js camera check runs in a local browser. If interrupted, use `--resume`. To repeat only the check, use `--verify`.

```powershell
node scripts/check-events.mjs $root
node scripts/check-events.mjs $root --run
if ($LASTEXITCODE) {throw 'Inspect the still captures'}
python -m scripts.render_analysis.events
```

Each `--at` is measured in take seconds. The 1× and 0.25× return were sampled at 2018/240 s with shutters of 0° and 90°. Native stills of the same instant at zero exposure duration must match exactly even when playback speed changes. The two 90° exposures centred just before and directly on the late cut must choose different shots. The final camera test is at 23.8167 s. The separate bell test is timed from the recorded collision. Inspect `checks/events/events.jpg` and the 16-bit originals under `checks/events/*/*/frames`.

## Spend fewer visibility rays on ordinary surfaces

This series evaluates both proposed light connections before choosing how many occlusion rays to trace. A one-ray choice uses the estimated unoccluded luminance of the two proposals and the reciprocal of the probability of the selected connection. The selector has its own sample dimension. A separate set of camera rays classifies the lens footprint and determines the cap before the first path. The protected variants keep both connections throughout the path if the pixel receives at least half the ceiling. This includes mixed edges, metal and glass. The restricted protection test covers only the full ceiling. The dominant-light test selects only if one proposal has at least four times the energy of the other.

The extra GPU control on frames 14 and 50 uses a zero error threshold with a cap of 32. It compares all unfiltered samples at protected pixels with the corresponding two-shadow schedule. Compare the first-hit images on the whole render, count any early stops with exactly zero variance separately and require that the test actually changes the ordinary pixels. It reports maximum absolute RGB and guide differences and sample coverage in `visibility.json`.

```powershell
$names = node --input-type=module -e "import {mattePrograms} from './renderer/native-options.ts'; console.log(['footprint-depth-hard','footprint-facing-hard','film-mid','film-shadow',...mattePrograms].map(n=>n+'-queue').join(','))"
node scripts/check-native-motion.mjs $film "$checks/inputs-12v" --kernels $names `
    --modes cinematic,production --samples 2,16 --visibility
if ($LASTEXITCODE) {throw 'Inspect guide or protected pixel divergence'}
node scripts/renderer-study.mjs study-matte --suffix=-mt
node scripts/renderer-study.mjs study-pace study-detail --suffix=-qt
node scripts/renderer-study.mjs study-action --suffix=-ac
```

Append `--run --idle` to each study command in a fresh benchmark folder. Use the same names and suffixes with `--score --masks` after rendering. The first 56 jobs compare a four-view HD set to a higher-sample Cycles reference and eleven smaller views in the second workshop to the ordinary film. The 4K sampling studies compare full-frame outputs to four Cycles 512-cap stills. The motion pairs compare 40 HD frames including the quick cuts. The last two pairs in that study also reserve 512 samples for the separately estimated reflection.

For the motion regions, pass the eight `study-action` jobs in suite order to `scripts.render_analysis.motion_edges`, with `--frames 10-20,34-62`, `--masks output/benchmark/checks/cover-bellhd`, `--guides output/benchmark/checks/flow-all` and output `output/benchmark/checks/visibility-motion.json`. Use the normal 96-cap `baseline-hd/blender-01` for the motion reference. Read the film times on their own terms. A schedule that needs neighbours for an isolated output can be much more expensive per delivered frame on a short selection than on a complete shot.

## Check the shape of the sun and the edge of a moving lens footprint

The new reflection kernel spends 32 camera paths per marked glass pixel on an independent test. A candidate is a front glass hit whose smooth mirror direction has dot product at least 0.9974 with the sun. That gives the shutter, aperture and rough reflected lobe room to move. The pilot has its own scrambled sequence. Its radiance is discarded. Every marked pixel then receives at least 128 fresh estimates of the front reflection. The three concentrated budgets are 4,096, 16,384 and 65,536. Unselected glass pixels keep the 128 estimates. All other parts of light transport and filtering are identical within this comparison.

A queue with capacity 65,536 separates candidates into independent lists. Each work item integrates 32 consecutive samples. A final kernel combines contiguous intervals in sample order regardless of the order of the atomic insertions. There is 4 MiB of reduction scratch and two lists of 256 KiB. Each new exposure can have a final partial list. The timing receipt includes classification batches, total launches, all camera samples, number of covered pixels, number at the concentrated budget and synchronized execution time. The solar time is part of trace. Do not count it twice.

The conservation check on two full HD frames per mode compares the regular integrator with the separate 128-ray estimate, then checks the two-list version with **both** lists forced to 128. It uses raw float RGB before denoising, rounding or display. It exercises both lists in frame 14. The other test measures the concentrated versions at normal operating settings on eleven consecutive 4K exposures against the three independent 4,096-ray Cycles scrambles. See [the full 4K control](#moving-4k-camera-windows).

```powershell
$names = 'footprint-depth-hard-queue,footprint-depth-hard-sparse-queue,footprint-facing-hard-queue,footprint-matte-sparse-queue'
node scripts/check-native-motion.mjs $film "$checks/inputs-13d" --kernels $names --modes cinematic,production --samples 2,16 --solar
if ($LASTEXITCODE) {throw 'Inspect guide or raw optical mismatch'}
node scripts/renderer-study.mjs study-disc --suffix=-dc --run --idle
node scripts/renderer-study.mjs study-fringe --suffix=-fr --run --idle
node scripts/renderer-study.mjs study-disc --suffix=-dc --score --masks
node scripts/renderer-study.mjs study-fringe --suffix=-fr --score --masks
python -m scripts.render_analysis.disc_study
```

The second series holds the camera transport and solar budget constant within each mode. The centre-ray history filter rejects sharp pinhole edges. The glass guard rejects the entire sampled lens and shutter footprint when **any** of its classification rays sees the marble or an inlay. The extra metal guard rejects any pixel that reached the full sample cap. The tested kernels reserve that cap at mixed metal edges and glass. Zeroing the visibility key prevents outgoing and incoming correspondence. The normal 3 × 3 test also excludes neighbours. A narrow or fast feature can still pass between all five probes.

Pass the eight `study-fringe` jobs in suite order to the preceding motion-region command with output `checks/fringe-motion.json`. To measure the actual change due to the history filter, use the spatial peer of each filtered job and the full independent aperture classification. The script checks the movie, image pairs, cuts, primary sample histograms, transport and solar shader hashes. One example follows.

```powershell
python -m scripts.render_analysis.history_delta "$root/baseline-hd/blender-01" `
  "$root/test-footprint-depth-hard-solar512-queue-8-quick-sequence-fr/rust-production-01" `
  "$root/test-footprint-depth-hard-solar512-guard-temporal-8-quick-sequence-fr/rust-production-01" `
  "$checks/flow-all" "$checks/history-prod-glass.json" --aperture "$checks/aperture-bellhd"
```

The full set of matched pairs, paths and masks is in `adjustments` in [study.json](../../scripts/render_analysis/study.json). Use that list to repeat all comparisons. Inspect the moving highlights separately. A glass pixel can be protected from the temporal filter while still carrying stochastic error from its own samples.

## Check the cost of file output

Use the four completed native 4K views at frames 14, 41, 50 and 56 and a fresh output directory. The opt-in test decodes each source EXR once, then runs the actual writer on those fixed values with the normal six-thread pool. The shared input has already been rounded to half precision. Its PNG can therefore differ slightly from a render written directly from the float buffer. Input reads, file hashes and readback are outside the timed interval. No GPU is necessary. For the timing here use

```powershell
$root='output/benchmark'
$checks="$root/checks"
$manifest='renderer/native/Cargo.toml'
$env:RG_PACKING_INPUT=(Resolve-Path "$root/swift-footprint-depth-hard-sparse-solar512-queue-10-quick-qt/rust-production-01/linear").Path
$env:RG_PACKING_LUTS=(Resolve-Path ".tools/native/color/luts").Path
$env:RG_PACKING_OUTPUT=Join-Path $PWD.Path "$checks/packing-r1"
cargo test --manifest-path $manifest --release --no-default-features --lib -j1 --locked --offline lossless_packing -- --ignored --nocapture
if($LASTEXITCODE){throw 'Packing benchmark'}
```

The test rotates five lossless scanline encodings three times per frame. The writer returns when both files have been closed. It does not force the OS to flush its disk cache. The test verifies all decoded RGB channels bitwise, repeated EXR hashes and invariant display hashes. It retains the final five pairs and a record for each of the 60 writes in `measurements.json`. During assembly, `packing.py` checks the schedule and timings, binds inputs to their renderer receipts and independently decodes the retained results via OpenCV. The stage times overlap. Only continuous rendering tests include concurrent work on the next exposure.

## Repeat the 4K motion and filter selection

Use a research worker with the independent 4K motion guides and the 113 raw camera windows. The historical selection used the worker recorded in `checks/worker-disc/identity.json`. Its complete PTX library can be compared with the compact worker via `scripts/check-native-programs.mjs` on a build from the same commit. Render all candidates before starting the image analysis, or let a separate CPU process wait for each result. The study runner verifies the input digest, space bound and empty frame cache.

```powershell
$root='output/benchmark'
$checks="$root/checks"
$names=@(
    'swift-footprint-depth-hard-sparse-solar16384-queue-10-quick-sequence'
    'swift-footprint-depth-hard-sparse-solar16384-guard-temporal-10-quick-sequence'
    'swift-footprint-depth-hard-solar16384-guard-temporal-8-quick-sequence'
    'swift-footprint-depth-hard-solar16384-guard-temporal-6-quick-sequence'
    'detail4k-footprint-facing-hard-solar65536-guard-temporal-16-high-sequence'
    'detail4k-footprint-facing-hard-solar65536-guard-temporal-32-high-sequence'
    'detail4k-footprint-facing-hard-solar65536-guard-temporal-40-high-sequence'
    'detail4k-footprint-facing-hard-solar65536-guard-temporal-48-high-sequence'
    'detail4k-footprint-facing-hard-solar65536-queue-48-high-sequence'
)
node scripts/renderer-study.mjs @names --suffix=-wk
node scripts/renderer-study.mjs @names --suffix=-wk --run --idle
node scripts/renderer-study.mjs @names --suffix=-wk --score --masks
$relative=foreach($n in $names){
    $worker=if($n.StartsWith('detail')){'rust'}else{'rust-production'}
    "$n-wk/$worker-01"
}
$jobs=foreach ($path in $relative){Join-Path $root $path}
python -m scripts.render_analysis.moving_windows trials @relative --output "$checks/windows-trials.json"
python -m scripts.render_analysis.motion_edges "$root/baseline-4k/blender-01" "$checks/sequence-uhd.json" @jobs --masks "$checks/aperture-bell4k" --guides "$checks/flow-all4k" --frames 11-16,38-41,48-51,54-58
python -m scripts.render_analysis.history_delta "$root/baseline-4k/blender-01" "$root/swift-footprint-depth-hard-sparse-solar16384-queue-10-quick-sequence-wk/rust-production-01" "$root/swift-footprint-depth-hard-sparse-solar16384-guard-temporal-10-quick-sequence-wk/rust-production-01" "$root/checks/flow-all4k" "$root/checks/history-production-uhd.json" --aperture "$root/checks/aperture-bell4k"
python -m scripts.render_analysis.history_delta "$root/baseline-4k/blender-01" "$root/detail4k-footprint-facing-hard-solar65536-queue-48-high-sequence-wk/rust-01" "$root/detail4k-footprint-facing-hard-solar65536-guard-temporal-48-high-sequence-wk/rust-01" "$root/checks/flow-all4k" "$root/checks/history-cinematic-uhd.json" --aperture "$root/checks/aperture-bell4k"
```

All nine jobs use four inclusive ranges, 19 outputs from all four shots and an unbroken transition into the domino shot at frame 39. The temporal versions also need seven private neighbours. A single completion can pay for three exposures. The last completion before a cut may need none. The 4K moving-window metrics are computed again from the raw captures when the report is assembled. This selection intersects at least two consecutive frames in four windows. The full movie has all six. Plot the raw crop scores and the ordinary full-frame comparison separately.

With the six HD protection audits on disk, run `python -m scripts.render_analysis.edge_review`. It selects the largest number of affected pixels above 1/255 on each material under the pinhole policy, with distinct images for the two modes. All three filter maps in each row use the same spatial source and have one common scale. This comparison visualizes the change due to the filter. The independent error against Cycles is adjacent in the report.

After the complete native movie runs, `python -m scripts.render_analysis.promotion` checks the selected 4K trials against the same frames in the release. It requires separate binary identities and the same scene, driver, GPU, denoiser, path PTX, solar PTX, reflection budget, queue step and history policy. It predicts the required exposures from the cuts, compares the actual camera poses and reports the allocation, coverage, file and decoded-channel agreement.

## Give Cycles a smaller sample budget

Alongside the unchanged 96-sample main comparison, test whether reducing only the Cycles sample cap narrows the gap. These are additional timed jobs, never substituted into the baseline. This protocol was fixed before running the lower-sample sweep.

Two descriptive checks use the same calibration data. For each of the seven image metrics, show the nearest measured cap and mark a target outside the observed range. For each of the four fitting frames, recompute the FLIP choice using just the other three. Report the signed Cycles minus native FLIP difference on the omitted view. Break exact ties toward the smaller cap. These checks are sensitive to scene selection and estimate neither human preferences nor independent confidence intervals. They never change the sample cap used for a timed film.

1. For each resolution, run scenes at all 15 caps from 2 through 96, varying the order with size. Use frames 14, 41, 50 and 56, threshold 0.018, the usual denoiser and the same OptiX worker, shutter and files. Cycles uses a minimum of the smaller of 16 and the selected cap.
2. Compare each set of four display images to the 512-sample references at that size. The native targets are the same four frames from the full movies, including the contribution from neighbours. Select the cap with the smallest absolute difference between **mean FLIP** values for each native mode, breaking exact ties toward the smaller cap. No interpolation or adjustment by eye. This fits one scalar on four views and cannot establish equal perceptual quality. A shared Cycles implementation and related samples can favour Cycles in this test.
3. For each distinct selected cap, render all 120 frames again in a fresh directory, including encoding and verification. Use this delivery clock when comparing the cost of the named modes. Remeasure the four views instead of assuming they are identical. Transfer the cap to the higher-sample comparison views of Across the Room without retuning. Separately test motion at 4K against the independent raw Cycles crops. Exclude every fitting frame and every transition touching a fitting frame from this motion check. Other nearby frames can still be statistically related.
4. Report the full grid, changes in other metrics and any residual FLIP gap. Use the actual 96-sample baseline for the main speedup and the additional films for this sensitivity check. The four-frame trials have no encode, so their times are only comparable with each other.

Start with the exact two exports, baseline films, 512-sample frames and a working metric environment. The sweep can be scored on a CPU alongside rendering with `--wait 1800` on the Python command. Keep the rendering processes sequential. The two later commands need the original finished native films and their `high` measurements from `assess`. Repeat the section with `$size = 'hd'`.

```powershell
$size = '4k'
node scripts/renderer-study.mjs "calibrate-$size" --run --idle
python -m scripts.render_analysis.calibration sweep $size
python -m scripts.render_analysis.calibration choose $size
$jobs = @(python -m scripts.render_analysis.calibration jobs $size)
if ($LASTEXITCODE -or !$jobs.Count) { throw 'Check calibration' }
node scripts/renderer-study.mjs @jobs
node scripts/renderer-study.mjs @jobs --run --idle
```

Use a finished set of the primary film analyses, the extra Cycles batches above and the eight held-out frames below. With the full historical plan, complete the extra native films below as well. `python -m scripts.render_analysis.matched $size` audits the calibration pairs, independently verifies the selected MP4s and ProRes masters, scores the second movie and, at 4K, decodes all six motion windows. Run once per size. The study plan’s `matches` option rechecks the selection and source identities, recalculates the moving test, and embeds synchronized RGB16 strips in the report. The motion test averages absolute channel differences from the raw reference, in display codes out of 255. A change error is the mean absolute difference of successive residuals. Every valid window and every valid transition contribute once to their respective means.

### Hold out eight times per resolution

Run the following before the final `matched` check. The view selection uses the first and third quarter of each shot, rounded down, independent of the fit. Check that the selected bell frames are 9, 29, 40, 44, 48, 52, 70 and 103. Use the same 512-sample OptiX settings as on the fitting frames and score ordinary Cycles, each selected cap and both original Rust modes at all eight positions. Mean FLIP weights each check frame equally. The duration estimate gives equal weight to the two checks in each shot, then weights the shot by its 39, 7, 8 or 66 frames. These are other moments in the same take. The separate transfer test covers a different take.

```powershell
node scripts/renderer-study.mjs check512-4k check512-hd --run --idle
python -m scripts.render_analysis.matched hd
python -m scripts.render_analysis.matched 4k
```

The `checkViews` option revalidates the eight times and all the LPIPS patch measurements. In the original PNG inspector, the 512-sample option is available at the four fitting times and these eight additional ones. Lower-budget Cycles images are selectable for the entire primary film and the sampled Room positions.

### Check the native stretch goals

Run these after the extra references and the three main 4K films. Keep the spare directories separate. The highest sample limit is the only change in the first two runs. For the third, switch the four-path Production test to OptiX HDR. Runtime includes generating the reflected sunlight, denoising with guides, adjacent exposures, both frame formats and verification. Each film also pays for the two encodes in its full delivery. The stretch tests target the mean frame interval. A lower time alone is insufficient evidence of an acceptable image.

```powershell
foreach ($trial in 'limit-c64','limit-p4','limit-p4-optix') {
    node scripts/renderer-study.mjs $trial --run --idle
    if ($LASTEXITCODE) {throw "Inspect $trial"}
    python -m scripts.render_analysis.stretch --only $trial
    if ($LASTEXITCODE) {throw "Check scores for $trial"}
}
```

The separate scoring command checks the release identity and every cut, decodes the two videos and scores all the source pairs. It uses both 512-sample comparison sets as well as the 120-frame original Cycles film. Turn on `stretch` in the historical plan only with these measurements available. Then rerun `python -m scripts.render_analysis.matched 4k` to include the new films in the 4K motion windows. Neither the sweep nor the additional native settings change the primary comparisons.

## Repeat the shipping transport measurements

Use the compact worker from the default installer. The cinematic and production aliases select the same PTX packets as `footprint-facing-hard-solar65536-guard-temporal` and `footprint-depth-hard-sparse-solar16384-guard-temporal` in the research build. The numerical settings, sampling limits and costs of a seek are described in [the native guide](README.md#choose-a-mode). The sample count reported for the main trace excludes the separate solar pass. That work has its own counts and is included in elapsed time.

```powershell
$root = 'output/benchmark'
$plan = 'scripts/render_analysis/study.json'
$film = "$root/inputs/Breakfast Bell.rgfilm"
$room = "$root/inputs/Across the Room.rgfilm"
node scripts/verify-native.mjs $film "$root/checks/recovery-delivery" "$root/baseline-hd/blender-01"
node scripts/check-native-motion.mjs $film "$root/checks/transport-delivery" --kernels default --modes cinematic,production --samples 2,16,32
node scripts/measure-startup.mjs $film "$root/driver-startup" --run --idle
node scripts/renderer-study.mjs native-hd native-4k room-hd room-4k --run --idle
node scripts/renderer-study.mjs repeat-motion-hd repeat-motion-4k repeat-hd repeat-4k --run --idle
node scripts/renderer-study.mjs common curve-4 curve-8 curve-12 curve-16 curve-24 curve-32 curve-48 curve-64 curve-96 --run --idle
node scripts/renderer-study.mjs study-path-cost --suffix=-pc --run --idle
node scripts/renderer-study.mjs study-path-cost --suffix=-pc --score --masks
python -m scripts.render_analysis.assess $plan bellhd bell4k roomhd room4k trials --reuse
python -m scripts.render_analysis.promotion
```

These commands assume fresh destinations and the earlier Cycles runs. The separate replay procedure covers both engines in a new root. `promotion` needs the two selected research jobs from the 19-frame test. It checks the device, transport and solar programs, each frame’s allocated samples, accepted history coverage and both decoded images. The release executable and whole-library shader hashes must differ from the research build. The exact two transport modules must match.

The path cost sweep uses ordered variants of the shipping shaders at native 4K on the same four views. First turn on early stopping, then optical allocation. Change the sample ceiling and, where applicable, the threshold and guide prefilter separately. Finally measure the solar pass. No history is used in this sweep. Each change includes all previous changes and no two rows use different scene assets or shutter settings. The Production set runs in reverse order. A saving in one row cannot be assumed to apply to an unrelated preset.

### Check the delivered camera and moving details

```powershell
foreach ($size in 'hd','4k') {
    $bell = "bell$size"
    $other = "room$size"
    $flow = if ($size -eq 'hd') { 'flow-all' } else { 'flow-all4k' }
    $roomFlow = if ($size -eq 'hd') { 'flow-room' } else { 'flow-room4k-51' }
    node scripts/audit-render-study.mjs $film "$root/checks/audit-$bell.json" "$root/baseline-$size" "$root/native-$size"
    node scripts/audit-render-study.mjs $room "$root/checks/audit-$other.json" "$root/room-$size"
    python -m scripts.render_analysis.motion_edges "$root/baseline-$size/blender-01" "$root/checks/regions-$bell.json" `
      "$root/native-$size/rust-01" "$root/native-$size/rust-production-01" `
      --masks "$root/checks/aperture-$bell" --guides "$root/checks/$flow" --frames 0-119
    python -m scripts.render_analysis.motion_edges "$root/room-$size/blender-01" "$root/checks/regions-$other.json" `
      "$root/room-$size/rust-01" "$root/room-$size/rust-production-01" `
      --masks "$root/checks/aperture-$other" --guides "$root/checks/$roomFlow" --frames 195-206,348-359,571-585,594-605
    python -m scripts.render_analysis.finish_proof "raw-detail-$size" --delivery
}
python -m scripts.render_analysis.solar_track delivery
python -m scripts.render_analysis.moving_windows delivery
python -m scripts.render_analysis.glint_profile
```

### Check shader equivalence across installations

Run this from the checkout with the pinned Node on PATH after building the checkout and a separately extracted native source package. The first command checks each manifest against the embedded PTX packets, including every byte of debug metadata. Comparing two workers with no switch requires identical packets for all programs in the first. The second worker may have additional research programs.

```powershell
$worker = 'renderer/native/target/release/rg-native.exe'
node scripts/check-native-programs.mjs $worker
node scripts/check-native-programs.mjs --relocated $worker 'output/verified-setup/RG Render/renderer/native/target/release/rg-native.exe'
```

With `--relocated`, the audit still checks both raw packet sets against their own manifests. For the cross-build comparison alone, it removes a consistent directory prefix from each program's `.file` directives and normalizes the per-checkout hex identifier in NVCC's `.debug_str` internal symbols. Instruction text, line mappings, filenames and the rest of the symbol bytes must still agree. The renderer always uses the unmodified hashes. Using the same frame directory across builds will fail even after a successful relocation check. Compare fresh renders in different directories.

To repeat the 4K cut and independent seek check, extract a fresh package built with `scripts/package-rg-render.ps1 -WithNative`. Run the following in a fresh PowerShell session with no renderer overrides. It uses the installation procedure in the extracted folder. The report plan's `promotion.package` is relative to the study root. The analysis reads each accepted receipt and process log, checks generated exposures and compares all display and linear channels against uninterrupted renders at frames 54, 14 and 53.

```powershell
$kit = (Resolve-Path 'output/verified-setup/RG Render').Path
$film = (Resolve-Path 'output/benchmark/inputs/Breakfast Bell.rgfilm').Path
$test = Join-Path $PWD 'output/benchmark/checks/kit-uhd'
if (Test-Path -LiteralPath $test) { throw 'Choose a fresh output directory' }
Push-Location -LiteralPath $kit
try {
    .\scripts\setup-rg-native.ps1
    foreach ($mode in 'cinematic','production') {
        $more = @()
        foreach ($index in 54,14,53) {
            .\rg-render.cmd render $film --backend rust --mode $mode --preset cinema-4k --frames $index --out "$test/$mode" @more
            if ($LASTEXITCODE) { throw "Failed at frame $index" }
            $more = @('--resume')
        }
    }
} finally { Pop-Location }
# After the continuous 4K movies and selection trials
python -m scripts.render_analysis.promotion
```

### Repeat the codec test

Use the same files as the packing test. Repeat in `$checks/packing-r2` after the compiler, renderer and other analysis workers have exited. The report compares all 60 pairs with the first pass under CPU load. Job files keep half-float scene-linear RGB values. PIZ changes the EXR encoding only.

```powershell
$env:RG_PACKING_OUTPUT=Join-Path $PWD.Path "$checks/packing-r2"
cargo test --manifest-path $manifest --release --no-default-features --lib -j1 --locked --offline lossless_packing -- --ignored --nocapture
foreach ($codec in 'ZIP16','ZIP1','PIZ','RLE','Uncompressed') {
    ffmpeg -v error -threads 1 -i "$checks/packing-r2/$codec.exr" -pix_fmt gbrpf32le -f hash -hash sha256 -
}
```

All five decoded digests should agree. The automated test also writes the actual release format with a short final block, zeroes, negative channels, a subnormal value and highlights beyond half-float range. The report checks the native films’ EXR compression tags against the retained test files.

## Separate the light focused on the wood from the reflection visible on the ball

After both 4K Room films and the CPU coverage plan, use the unmodified shot and a 96 × 96 sensor window at a constant offset from the projected marble. Compare 18 paired Cycles exposures at frames 578 to 583 with only the caster setting changed. The analytic Rust light solver has a separate paired test. Its research kernel and ray sequence stay fixed, with either zero or one ball in the optional lens list. The geometry and the absorption in the folded inlay are present in both cases. Read the change in linear brightness within each pair. The two base shaders differ. The solver is an experiment and the three production films are unchanged.

```powershell
$checks = "output/benchmark/checks"
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/render_analysis/blender_focus.py -- "$checks/cover-room4k" ".tools/rg-materials" "$checks/focus-4k"
python -m scripts.render_analysis.focus --prepare
$env:RG_TEST_SCENE = (Resolve-Path "$checks/cover-room4k/job.json").Path
$env:RG_TEST_MAPS = (Resolve-Path ".tools/rg-materials").Path
$env:RG_TEST_DIR = (Resolve-Path "$checks/focus-4k").Path
cargo test --manifest-path renderer/native/Cargo.toml --release --locked --features research --lib focused_sunlight -- --ignored --nocapture
python -m scripts.render_analysis.focus
```

The independent 2,048-sample exposures give a noise estimate for the mean caster effect. Each pair uses a common seed. Six times on a single material cannot establish performance on other receivers or different lighting. See `checks/focus-4k/focus.png` and `checks/focus-4k/analysis.json`.

## Remove the temporal filter at the observed disagreements

```powershell
node scripts/renderer-study.mjs spatial-glass-hd spatial-room-hd spatial-glass-4k spatial-room-4k --run --idle
```

These sets intentionally revisit suspect frames. They include the glass on the bend and near the first domino, the settled brass, the fast fall, the gate, the light on the wood and the Room bell. Use the same frozen worker as the delivered films. `--experiment independent` retains the denoiser, direct reflection pass and sample allowance of each preset while removing the contribution of both adjacent exposures. Compare the original pixels from each pair before drawing conclusions about ghosting. These are diagnostic renders, excluded from speed and representative frame averages. Once the four film analyses and local peak searches are complete, run `python -m scripts.render_analysis.single_frame` from the repository root. Read `checks/single-frame.json` and `checks/single-frame.png`. The control measures the change due to the two neighbouring exposures separately from the original difference against Cycles.

## Resolve the light paths and search for small reflections

The sensor test uses the same compact ray generator and absolute indices as the film. Sample zero covers the original horizontal prefix. For long uniform runs, continue only the selected rectangle. Set `RG_TEST_PREFIX=1` for the older full-width prefix control. Compare the binary floats before applying colour management.

```powershell
$env:RG_TEST_PREFIX='1'
node scripts/check-detail.mjs "$film" "$checks/impact-wide" --windows "$checks/impact-4k" --width 3840 --samples 2048 --frames 24 --kernels footprint-facing-hard-queue,footprint-depth-hard-sparse-queue,closed-all-queue
Remove-Item Env:RG_TEST_PREFIX
foreach ($program in @('footprint-facing-hard-queue','footprint-depth-hard-sparse-queue','closed-all-queue')) {
    $fixture=if($program.StartsWith("footprint")){"impact-ray"}else{"impact-contrast"}
    if ((Get-FileHash "$checks/impact-wide/$program-24.f32").Hash -ne (Get-FileHash "$checks/$fixture/$program-24.f32").Hash) { throw "Different sum at $program" }
}
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/render_analysis/blender_scatter.py -- "$checks/inputs-11s" "$checks/impact-depth"
python -m scripts.render_analysis.scatter
```

The depth study changes one transport limit in each pair and switches the sun off in the second exposure. At the original limit it separately disables the sun's caustic flag, the wood receiver flags, the glass caster flag, the inlay and the light tree. It reuses the ten-bounce control from the original impact captures. Light selection, clamping and visibility interact. Subtracting these measurements gives responses to interventions and does not isolate a unique family of paths. [Cycles surface sampling](https://raw.githubusercontent.com/blender/blender/main/intern/cycles/kernel/integrator/shade_surface.h) and [the manifold solver](https://raw.githubusercontent.com/blender/blender/main/intern/cycles/kernel/integrator/mnee.h) motivated these controls. The captures use the pinned installation.

The optional `extended-search` build addresses a different problem, rare bright samples in the direct reflection. For P marked pixels on one shutter, take the largest power of two no greater than 4,194,304 / P, clamped to 32–1,024. Choose this from the independent camera mask. The extra count, scan and pilot draws belong inside the timer. Verify each exposure count separately before summing the work of a temporal frame. The camera rays that set the final light estimate remain independent of the pilot. The budgets in the standard benchmark are unchanged.

## Isolate reflected light and the moving patch on the wood

The glass tests above compare one component. The following run keeps all surfaces and every shutter key in a full scene. It fixes the number of unfiltered paths at 1,024 per pixel, enables no history or dedicated reflection pass and reads 38 moving sensor windows from two films. The lab build derives its eight alternatives from the selected Cinematic shader and checks the original program against the measured film. It uses no information from the reference images when estimating light. Start with the impact, moving-window and paired focus data above. Use a fresh output directory for each independent study.

```powershell
$checks='output/benchmark/checks'
$manifest='renderer/native/Cargo.toml'
python -m scripts.render_analysis.lens --prepare
$env:RG_TEST_MAPS=(Resolve-Path '.tools/rg-materials').Path
foreach ($id in @('bell','room')) {
    $fixture=if ($id -eq 'bell') {'inputs-11s'} else {'cover-room4k'}
    $env:RG_TEST_SCENE=(Resolve-Path "$checks/$fixture/job.json").Path
    $env:RG_TEST_DIR=(Resolve-Path "$checks/lens-lab/$id").Path
    cargo test --release --lib --features lens-lab --target-dir output/extended-build --locked --manifest-path $manifest lens_sensor -- --ignored --nocapture
    if ($LASTEXITCODE) {throw "Lens probe failed for $id"}
}
python -m scripts.render_analysis.lens
```

The inverse map assumes a smooth sphere and traces the actual scene for blockers. The solver samples a finite solar disk, attenuates the transmitted light and applies the receiver BSDF. It can find up to three roots. Restrict its support to within six radii along the sun axis and 1.5 radii across it. The analytic shadow segment has its own budget of two glass surfaces and up to six internal band crossings. Band transmission follows the chord. The continuation path carries a flag to avoid counting the same sun twice. This is a local approximation, particularly for a fold, a band that bends light or a second ball. The gain cap, restricted domain and lobe filtering limit energy. The last three variants intentionally omit absorption on the shadow segment to test the response of the reference. Every variant retains absorption on the ordinary path to the camera. See `checks/lens-lab/analysis.json` for all frame and step errors against the independent Cycles exposures, including the signed noise correction in scene-linear luminance.

## Keep the raw guide studies between runs

Use the following optional steps for the diagnostic folders that contain five 1,920 × 96 RGB buffers per entry in `guides.json` (schema `rg-filter-input/1`). These are outputs of the paired albedo and normal tests, separate from the images of a movie, its input and any measured rendering time. `pack` checks each copy and the original, stores one field per distinct SHA-256 inside each folder and publishes a complete index before retiring the redundant buffers. It is safe to repeat after interruption. The guide reader accepts either form. `restore` writes ordinary independent files and retains the store. Run it only when space permits.

```powershell
$checks='output/benchmark/checks'
$sets=@('2','3','4','5','6','7','8r','9r','10g','11s','12v','13d')|ForEach-Object {"$checks/inputs-$_"}
python -m scripts.render_analysis.guide_pack pack @sets
python -m scripts.render_analysis.guide_pack verify @sets
# To export one folder in the original layout
python -m scripts.render_analysis.guide_pack restore "$checks/inputs-2"
```

## Check the longer search in delivered frames

Use the optional build described under `extended-search` in the native README. Keep each binary and its matching `identity.json` in its own local archive. Save both builds before the main campaign if repeating this test from scratch. During the main campaign, select the recorded release build with `RG_NATIVE`. The original jobs use `checks/worker-release`. Use `checks/worker-extended` for these four checks only. The mask, estimator and sample allowance of the main path remain fixed. Start with the twelve raw exposure studies in `checks/flight`.

```powershell
$checks='output/benchmark/checks'
foreach ($name in @('release','extended')) {
    $out="$checks/worker-$name"
    if (Test-Path -LiteralPath $out) {throw "Keep existing archive $name"}
    $flags=if ($name -eq 'extended') {@('--features','extended-search')} else {@()}
    cargo build --manifest-path renderer/native/Cargo.toml --release --locked @flags
    if ($LASTEXITCODE) {throw "Build failed for $name"}
    New-Item -ItemType Directory -Path $out | Out-Null
    Copy-Item -LiteralPath renderer/native/target/release/rg-native.exe -Destination $out
    $sha=(Get-FileHash -LiteralPath "$out/rg-native.exe").Hash
    @{git=(git rev-parse HEAD);exe=$sha;date=[datetime]::UtcNow.ToString('o')} |
        ConvertTo-Json | Set-Content -LiteralPath "$out/identity.json" -Encoding utf8NoBOM
}
node scripts/check-native-programs.mjs "$checks/worker-release/rg-native.exe" "$checks/worker-extended/rg-native.exe"
if ($LASTEXITCODE) {throw 'Expected identical shader programs'}
$env:RG_NATIVE=(Resolve-Path "$checks/worker-extended/rg-native.exe").Path
node scripts/renderer-study.mjs follow-room-4k follow-room-hd follow-glass-4k follow-glass-hd --suffix=-xs
node scripts/renderer-study.mjs follow-room-4k follow-room-hd follow-glass-4k follow-glass-hd --suffix=-xs --run --idle
python -m scripts.render_analysis.extended
$env:RG_NATIVE=(Resolve-Path "$checks/worker-release/rg-native.exe").Path
```

All 51 selected Room frames and a 34-frame Bell subset are measured at each resolution in both modes. The Bell subset adds controls in the other shots at 48 and 56. Its time includes extra warm-up and cannot be substituted for an uninterrupted sequence. For each of the twelve raw studies, subtract the original delivered EXR from the longer-search EXR at marked pixels before adding that difference to the corresponding unfiltered reflection with the original pilot. Compare the inferred result against six independent estimates at 65,536 samples each. For the ten shutters where the adaptive pilot reaches 1,024 samples, an independent measurement with the new pilot and the original seed also tests that subtraction directly. Keep separate the quantization of the two written half-floats, statistical variation in the reference and the physical accuracy of the analytic model.

### Additional optics controls

Set `$checks='output/benchmark/checks'`. Point `$env:RG_BLENDER` at the pinned Blender executable. Check the optional sunlight model independently of the presets. The original film program, the detector sensitivity experiment and this intervention have different executable digests. Run `python -m scripts.render_analysis.centres --plan` after the paired sensor controls. This validates every centre against the recorded pose and excludes every sensor rectangle used for choosing the indirect response. Obtain the raw controls on a free GPU in the same workspace.

```powershell
foreach($id in @('bell','room')) {
  $fixture=if($id -eq 'bell'){'inputs-11s'}else{'cover-room4k'}
  & $env:RG_BLENDER --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/render_analysis/blender_centres.py -- "$checks/$fixture" ".tools/rg-materials" "$checks/glass-centres-$id"
  if($LASTEXITCODE){throw "4K glass centres $id"}
}
python -m scripts.render_analysis.centres
if($LASTEXITCODE){throw 'Centres calibration audit'}
```

The shot assignments and seeds in `blender_centres.py` are part of the receipt. Each crop is 96 × 96 at the original 3840 × 2160 lens, before any denoiser or display transform. The controls measure how the actual film images agree with three unfiltered 4,096-sample Cycles renders. Use the same seeds along a run to keep the temporal covariance. The test reuses poses in places. It checks new image regions in the same two films.

Build the alternative with `scripts/setup-rg-native.ps1 -BuildOnly -ExtendedSearch -FocusedLight` in a separate checkout, or with a separate target directory as below. The setting is experimental. It treats the inlay as opaque to the analytic shadow connection, chooses one inverse solution, limits its concentration to 2, skips absorption only in this connection and uses one eighth of the result for indirect receivers. All other transport is unchanged. The coefficient is an empirical fit. Do not equate it with energy-conserving caustic transport.

```powershell
cargo build --manifest-path renderer/native/Cargo.toml --release --locked --offline --features focused-light,extended-search --target-dir output/extended-build
$env:RG_NATIVE=(Resolve-Path output/extended-build/release/rg-native.exe).Path
node scripts/check-native-programs.mjs --alternate-focus "$checks/worker-release/rg-native.exe" $env:RG_NATIVE
node scripts/renderer-study.mjs follow-room-4k follow-glass-4k --suffix=-fc --run --idle
Remove-Item Env:RG_NATIVE
```

Archive the optional executable and its commit under `checks/worker-focus` with the same structure as the extended-search test. The tests compare the release, extended search alone and both changes using the same two frame selections.
