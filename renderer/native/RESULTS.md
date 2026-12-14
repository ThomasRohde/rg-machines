# Which renderer should make the film?

**Use Production to check the edit, Cinematic for most workshop films and Cycles for demanding close-ups.** On an RTX 4060 Laptop GPU the existing Cycles preset delivered the five-second 4K *Breakfast Bell* in 2 h 18 min 40 s. Cinematic did it in 48 min 2 s and Production in 9 min 2 s. The corresponding speedups are **2.89× and 15.35×**. Both native modes reached their primary time targets.

These figures compare the **existing render presets** on one computer. Reducing the Cycles sample count changes the tradeoff. Four test views put ordinary Cycles closest to a higher-sample Cycles reference on average. Rust preserves the workshop, motion and camera, but it can miss transmitted light in and around glass. No viewer preferences were assumed.

## Watch the evidence

Open `output/benchmark/report/index.html` in a recent Chrome or Edge. It contains the four film selections, a synchronized divider, unscaled details, errors, checks and clocks. The 4K overview is presented at 1080p. For original pixels, use the native detail controls or open the linked frame. Keep the output tree in place for links to full-size files. The embedded comparison works when the HTML is moved on its own. `measurements.json` contains the numbers without media and `viewing-room.html` provides a separate anonymous test. The preference tests are ready for a human viewer. The automated checks contribute no ratings.

| What to inspect | Where to look |
| --- | --- |
| The bright line on the glass | Bell F10–20. Look at the reflection as the blue inlay turns. |
| A discrepancy that survives more sampling | Bell F24. Look inside the right edge of the ball. |
| The first impact | Bell F39–45. Inspect the pips, the contact shadow and the point of light at F43. |
| A fast cut | Bell F52–54. The lever moves out of focus. F54 is the first frame of the bell shot. |
| Lacquer and metal | Bell F113–119. Compare the reflected grid at the neck of the brass bell. |
| A fast fall | Room F200–202. The bright points just before landing are a difficult case for the reflection sampler. |
| Indirect light and moving wood | Room F352–356 and F578–583. Inspect the shadow under the swinging arm and the light on the tabletop beside the rolling ball. |

## Full-size comparisons

Each engine reads the same 240 Hz recording, shutter angles, workshop, finishes, camera and mix. Both films use 24 frames per second and a 90° shutter. The workers trace the original image size and never rerun the physics. Times below are seconds. Mean, median and nearest-rank p95 describe **worker completion intervals**. The First column runs from job start through the first verified pair. Rendering includes setup and all image checks. Delivery additionally covers both movie files and their verification when the whole movie was requested. Peak GPU is sampled adapter memory in MiB.

| Film and size | Mode | Mean | Median | p95 | First | Rendering | Delivery | Speedup | Peak GPU |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bell · 4K | Cycles | 68.86 | 68.13 | 79.60 | 70.81 | 8275.4 | 8320.4 | 1.00× | 5811 |
| Bell · 4K | Cinematic | 23.61 | 23.11 | 27.82 | 43.59 | 2839.5 | 2882.3 | 2.89× | 2381 |
| Bell · 4K | Production | 4.13 | 4.07 | 5.16 | 12.00 | 501.6 | 541.9 | 15.35× | 2377 |
| Bell · HD | Cycles | 17.33 | 17.03 | 20.55 | 18.68 | 2085.5 | 2100.6 | 1.00× | 3360 |
| Bell · HD | Cinematic | 6.04 | 5.94 | 7.03 | 14.09 | 729.4 | 741.3 | 2.83× | 1509 |
| Bell · HD | Production | 1.03 | 1.01 | 1.16 | 5.21 | 127.2 | 140.1 | 15.00× | 1505 |
| Room · 4K | Cycles | 51.38 | 51.71 | 54.10 | 63.48 | 2636.8 | 2636.8 | 1.00× | 3707 |
| Room · 4K | Cinematic | 21.92 | 20.01 | 43.55 | 56.75 | 1124.2 | 1124.2 | 2.35× | 2411 |
| Room · 4K | Production | 4.05 | 3.78 | 7.90 | 14.86 | 212.6 | 212.6 | 12.40× | 2407 |
| Room · HD | Cycles | 13.84 | 14.07 | 14.74 | 23.59 | 716.0 | 716.0 | 1.00× | 2263 |
| Room · HD | Cinematic | 5.67 | 5.29 | 11.08 | 17.27 | 294.3 | 294.3 | 2.43× | 1539 |
| Room · HD | Production | 0.97 | 0.89 | 1.91 | 7.07 | 54.8 | 54.8 | 13.06× | 1535 |

The six Bell deliveries each contain 120 verified RGB16 PNGs, 120 scene-linear half-float EXRs, an H.264 MP4 with stereo AAC and a ProRes 422 HQ master with PCM audio. The mix and strike checks measured zero offset in both encodes. All ProRes soundtracks reproduced the PCM exactly. Room contains four excerpts, F195–206, F348–359, F571–585 and F594–605. Those jobs time the 51 pairs only. The comparison movies with edited sound were made afterwards. Each Rust job traced 57 exposures to deliver those 51 frames. All six extra exposures are charged.

Each full delivery or selected sequence was timed once. The planned three rotating repetitions were not run. The distributions above describe frames within one job. There is no estimate of run-to-run variance for these deliveries. In a separate two-frame HD startup check with private driver cache directories, Cycles took 34.39 s on the first launch and 19.62 s on the second. Cinematic took 23.97 s then 20.22 s. Production took 13.69 s then 5.93 s. Both Rust pairs were byte-identical across launches.

## How much quality survived?

The tables use matching uncompressed frames. Higher SSIM and PSNR indicate a closer match. Lower FLIP, mean absolute RGB error, ΔE76 and motion-aligned residual are better. RGB is in levels out of 255. Aligned change uses a zero-to-one display scale. Neither is measured from the H.264 viewer.

| Film | Mode | SSIM ↑ | PSNR dB ↑ | FLIP ↓ | RGB / 255 ↓ | ΔE76 ↓ | Aligned change ↓ | Worst FLIP |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bell · 4K | Cinematic | 0.99823 | 47.26 | 0.02404 | 0.522 | 0.363 | 0.00123 | 0.02653 · F24 |
| Bell · 4K | Production | 0.99732 | 45.59 | 0.03048 | 0.692 | 0.492 | 0.00158 | 0.03240 · F119 |
| Bell · HD | Cinematic | 0.99692 | 45.68 | 0.02682 | 0.655 | 0.447 | 0.00174 | 0.02862 · F24 |
| Bell · HD | Production | 0.99511 | 43.72 | 0.03429 | 0.876 | 0.597 | 0.00223 | 0.03700 · F119 |
| Room · 4K | Cinematic | 0.99696 | 46.62 | 0.03022 | 0.726 | 0.495 | 0.00163 | 0.04024 · F359 |
| Room · 4K | Production | 0.99569 | 45.06 | 0.03641 | 0.894 | 0.637 | 0.00210 | 0.04278 · F359 |
| Room · HD | Cinematic | 0.99467 | 45.23 | 0.03242 | 0.861 | 0.585 | 0.00236 | 0.04016 · F359 |
| Room · HD | Production | 0.99209 | 43.38 | 0.03966 | 1.084 | 0.754 | 0.00302 | 0.04386 · F359 |

A second comparison uses Cycles with up to 512 samples and a 0.002 stopping threshold for the same views. All three jobs are compared to those images. Bell uses F14, F41, F50 and F56. The 4K Room views are F202, F354 and F600. LPIPS uses native-size image patches. The higher cap still shares Cycles' integrator, seed and denoising choices. A 256-to-512 check on the four 4K Bell images itself gave FLIP 0.01193. Use the independent, unfiltered image sequences in the report to inspect fine details.

| 512-cap reference | Views | FLIP · Cycles | Cinematic | Production | LPIPS · Cycles | Cinematic | Production |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bell · 4K | 4 | 0.01623 | 0.02192 | 0.02862 | 0.00293 | 0.00410 | 0.00728 |
| Bell · HD | 4 | 0.01987 | 0.02429 | 0.03247 | 0.00492 | 0.00597 | 0.01074 |
| Room · 4K | 3 | 0.02156 | 0.02929 | 0.03566 | 0.00603 | 0.00739 | 0.01198 |
| Room · HD | 8 | 0.02379 | 0.02942 | 0.03858 | 0.00718 | 0.00804 | 0.01367 |

**Where Cycles wins.** The 96-sample film is closer to its higher-cap counterpart on average. In particular, it retains light through the marble at the bend, along the underside of the brass rim and near the rolling ball on wood. The most discrepant 96 × 96 patch at F24 differs by 27.35 and 27.47 levels out of 255 in the two Rust modes. Both stay dark at 2,048 unfiltered paths per pixel. Production loses some of the fine structure of reflected windows and wood.

**Where Rust wins.** The front reflection can be both steadier and closer to the raw estimate. Across eleven tracked crops at F10–20, error against an average of three independent 4,096-sample Cycles exposures was 2.63 levels for Cinematic, 2.75 for ordinary Cycles and 3.09 for Production. At F43 both native modes capture a bright point also present in three 8,192-sample raw Cycles exposures. The normal Cycles pass misses it. This is a local advantage in highlight sampling.

**Motion.** There are 116 adjacent comparisons in each Bell film and 44 in Room after removing cuts and gaps. Motion remained aligned through the impacts. I saw no persistent second outline trailing the striker. Small glints and light through glass still vary. Motion vectors follow the surface and cannot fully predict what is seen through it.

Turning off neighbouring-frame reuse on 36 selected frames changed no pixels at all in 26 of the 72 worst-patch comparisons. These include F24 and F43 at 4K. Reuse reduced whole-frame RGB error against 96-sample Cycles on 70 of 72 comparisons. Both exceptions were Cinematic F53. At 4K, whole-frame error went from 0.472 to 0.486 levels. These are deliberately difficult cases.

The independent projection checks on the eight local exports covered 4,008 scheduled frames. They compared 67,848 rigid poses, 20,507 of them visible. The largest error in CPU projection versus the browser camera was below 0.000001 pixel at HD. This checks alignment. It cannot certify material response, refraction or shading.

The 4K motion controls use original pixel coordinates and the recorded rolling and impact times. Through the glass, changes in brightness after aligning motion still differed by 4.29 and 4.60 display levels for the two native modes, versus 0.25 and 0.30 on unmixed ordinary surfaces. The final mechanical action reads clearly at normal speed. Use the tracking view and unscaled details to check a close-up before choosing the renderer.

## What does comparable quality cost?

A separate control rendered the four Bell views at each of 15 Cycles sample caps and both resolutions. The two settings closest to the mean FLIP of the delivered 4K Rust images were **28** for Cinematic and **10** for Production. The corresponding four-view Cycles means were 27.36 and 15.48 seconds per frame. HD selected 40 and 12. This is a match on one metric over four stills. SSIM instead selected 48 and 16 at 4K. Omitting one 4K view at a time moved the FLIP choices across 24–32 and 10–12. The reference images share Cycles' materials, denoiser and sampling conventions.

The 4K quality plot uses these 15 control points and eight earlier spatial Rust settings tested on exactly the same four frames. The native points show the effect of varying the path budget before the final improvements to reflections and motion. See `calibration.json` for the scores, IDs and settings of the four-view control jobs. Their comparison does not imply a full-film speedup at equal perceived quality.

The primary 4K intervals meet the requested 10–30 and 1–5 second ranges on average. The final settings do not meet the under-10 and under-1 second stretch goals. The film deliveries keep full resolution, lens blur, shutter, workshop, temporal filtering, image pairs and both encodes.

## What made it faster?

Several decisions were tested on the same images with one variable changed. The timings below are means for those specific development builds. Each comparison has a different starting point.

- On four HD views with a cap of 32, starting Russian roulette after two hits instead of four reduced the interval from 3.774 to 2.654 seconds. FLIP went from 0.05703 to 0.05713.
- In the 4K Cinematic queue comparison at 40 ordinary samples, the shorter continuation step took 18.30 seconds versus 20.30 seconds. Both gave FLIP 0.02328.
- Sampling the panels directly increased one HD control from 2.33 to 2.49 seconds and reduced FLIP from 0.04207 to 0.03011. Extending Production’s diffuse and glossy depth increased a later control from 1.04 to 1.08 seconds and reduced FLIP from 0.04130 to 0.03502.
- The indirect-light cache raised the interval from 0.814 to 1.051 seconds in a 40-frame HD sequence, with slightly higher FLIP. The presets leave it off. Motion filtering also costs time but improves stability. Neighbour generation and seek costs stay on the clock.

Geometry, material maps and pipelines live across the movie. Instance transforms follow the actual shutter. For Bell the native geometry builder counted 1,560 objects and 685,542 triangles. It placed 17 acceleration instances using 14 bottom-level structures. Blender counts objects including empties, camera and light objects. Use the evaluated mesh and projection comparisons for geometry fidelity. Cinematic spent 0.577 s loading maps, 0.026 s uploading geometry and building those structures, 0.034 s on pipelines and 0.208 s on image buffers and the denoiser. The per-exposure top-level build averaged well under a millisecond across this film. Extra cache complexity buys little at this cost.

The primary trace averaged 54.11 paths per pixel in Cinematic and 9.62 in Production. These counts exclude the separate reflected-sun integral and the lens probes. Those are in the timings. The separate pass averaged 0.029 and 0.018 s per frame. In the 4K reflection test the concentrated 16,384-ray estimator cost 31 ms, compared with 399 ms for 2,048 rays across all candidate glass pixels. Mean linear pixel error on that test fell from 0.03707 to 0.03448.

Seconds per Bell 4K frame follow. **Do not add rows.** The writer overlaps the next trace. Validation overlaps worker execution. The Cycles render operator includes acceleration, sampling and denoising. Its PNG time includes view conversion. Native GPU intervals include synchronization. The very short intervals are reuse or pipeline completions. An isolated still cannot generally render in the minimum time.

| Cost per delivered 4K frame | Cycles | Cinematic | Production |
| --- | ---: | ---: | ---: |
| Worker interval · min to max | 55.57 to 86.21 | 0.56 to 57.50 | 0.51 to 9.69 |
| Warm mean | 68.953 | 23.479 | 4.100 |
| Shutter motion | 0.041578 | 0.000024 | 0.000021 |
| Acceleration structure | Grouped | 0.000639 | 0.000634 |
| Render operator or native tracing | 65.726 | 22.144 | 3.262 |
| Denoising | Grouped | 1.365 | 0.770 |
| Readback | Grouped | 0.065 | 0.061 |
| Display transform | Grouped | 0.381 | 0.391 |
| EXR | 0.135 | 0.442 | 0.463 |
| PNG | 2.959 | 0.191 | 0.188 |
| Independent validation | 2.156 | 1.745 | 1.784 |
| Both encodes and checks | 0.375 | 0.357 | 0.336 |

Changing the EXR codec from ZIP16 to lossless PIZ reduced an isolated two-file write from 0.941 s to 0.408 s, and the EXR from 17.63 MiB to 12.75 MiB. The decoded half values agreed. Precomputing irradiance for the static surfaces cost too much for these films. See the controlled comparisons in the report.

Production spent about 214 seconds verifying pairs inside the 542-second delivery. Most of the checks ran while the worker was active. Subtracting the ready time and all completion intervals from worker elapsed time leaves about 3.1 seconds, which includes shutdown. This arithmetic cannot separate stalls inside the pipeline.

## Memory, power and longer movies

Among the twelve primary runs the highest Rust reading was 2,411 MiB on the larger workshop. During 4K Bell, explicit native allocations peaked at about 1,189 and 1,194 MiB. Driver, context and library allocations are separate. The adapter samples include Windows and other processes, can miss short spikes and do not establish a minimum GPU size. Peak worker working sets on 4K Bell were 3,538 MiB for Cycles, 553 for Cinematic and 543 for Production.

The GPU averaged 76.7%, 99.1% and 97.6% busy respectively on those jobs. Thermal limit flags were present in 88.6%, 68.0% and 69.6% of samples. There were 31, 2 and 1 telemetry gaps longer than three seconds. The 4K board energy subtotals of 72.41, 31.29 and 5.68 Wh cover 98.65%, 99.76% and 99.35% of the respective recording intervals. These subtotals exclude missing intervals. They cannot establish whole-machine energy consumption.

| 4K at 24 fps | 30 s · 720 frames | 60 s · 1,440 frames | One minute of output |
| --- | ---: | ---: | ---: |
| Cycles | 13 h 51 min 53 s | 27 h 43 min 44 s | 69.9 GiB |
| Cinematic | 4 h 46 min 34 s | 9 h 32 min 47 s | 75.9 GiB |
| Production | 53 min 32 s | 1 h 46 min 56 s | 78.3 GiB |

These estimates charge the first verified pair and fixed overhead once, extend the remaining render time at the observed throughput and scale both encoding and storage by the number of frames. They assume the same shot mix as Bell, including its long final shot. Leave additional free space for working files, system overhead and other jobs.

## Should we maintain a second renderer?

**Yes, for repeated work with the existing RG Film v1 exporter and NVIDIA hardware.** Production makes it practical to review a cut and revise it. Cinematic is the best native choice for finished work. Keep Cycles installed for high-stakes glass and metal shots, and leave it as the default. The native worker adds a compiler, driver, shader and filter matrix. A new component needs matching geometry, materials and motion tests in both workers.

The next integration priority is to protect the eight-part film contract while the workshop evolves. The next visual priority is light reaching the wood through glass, followed by small fast reflections. The more aggressive reflection search and focused-light variants remain experimental and outside the two delivery presets. See [integration notes](INTEGRATING.md) for what can be carried into the Blender branch and where the newer workshop needs separate work.

## Reproduce the result

- The [Windows guide](README.md) covers installation and the command line. The [architecture](ARCHITECTURE.md) covers the integrator, motion, filtering, SDK choices and licensing. The [test protocol](BENCHMARK.md) and [journal](JOURNAL.md) preserve reproduction commands and failed trials.
- Source export SHA-256 for Bell is `591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19`. For Room it is `260612615ccefc3c9d8a465ce21710f8146b2e87982e879af7eae183462a690d`.
- Windows 11, Core Ultra 9 185H, 32 GB RAM, RTX 4060 Laptop GPU, NVIDIA driver 581.57. Blender 5.2.5 LTS OptiX, Rust 1.100.1 MSVC release, CUDA 12.9, OptiX 9 and OIDN 2.5.1 CUDA. Node 26.15.0, FFmpeg and ffprobe 8.0.1. The machine record contains the exact versions and per-job settings.
- All four main Rust films and both Rust modes on each Room selection used the archived release built from `a78f9d1` with SHA-256 `c4839e74bcf92d0f6c1ec1fe17b270dcb1e882867dcd9b9f62974ffcbc123769`. The aggregate digest of the 14 PTX programs is `f758cf031078e2da8091e53b3fcb8fbfd90c5675f9dfb1485da0738837f1973d`. Several research builds coexist in the archive. Checks keep optional experiments separate.
- The main clocks used fresh process launches and empty output directories. Installed software and normal driver caches remained. Separate empty-cache checks in the report use private CUDA and OptiX directories. No original render supplied a timing.

The Windows source package was extracted to a directory with spaces and built offline without Blender using the verified dependency cache. A second build used Rust 1.88. Both toolchains passed 54 normal tests, 14 CPU-only tests and emitted the same 14 GPU programs from the same directory. The standard release passed the separate CPU OIDN test. The relocated release reproduced both PNG and EXR bytes for Bell F53–54 in both modes and Room F201 in Production. The normal resume path verified both existing Bell Production frames without rendering either again.

The test and packaging receipts are in `output/benchmark/checks`. The report’s `plan.json` is the plan for the completed measurements. The repository’s `scripts/render_analysis/study.json` also describes optional runs that were never made. The interrupted set of extra 512-sample frames was retained separately and excluded.
