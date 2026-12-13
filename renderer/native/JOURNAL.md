# RG Native Renderer · experiment journal

## 13 December 2026 · starting point (UTC)

- 14:33. Independent local branch `codex/rg-native-renderer` from `0087c7c4d6052a1e7f8e4298acbe5fd88f37ef6b`. The primary checkout has separate changes. No files there or in the Blender checkout were changed. Output root is `output/benchmark` in the native worktree.
- 14:34. Copied and rehashed all eight exports from the sibling rg-render worktree's `output/rg-render/final/exports`. Breakfast Bell is `591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19`, Across the Room is `260612615ccefc3c9d8a465ce21710f8146b2e87982e879af7eae183462a690d`. Breakfast has 13 moving roots, 240 Hz poses, 120 frames and three cuts. A separate Blender job was at 302/648 frames on Across the Room. No GPU renders until it is clear.
- Inspected both sides of the transfer, worker, camera, material nodes, studio, verification, geometry and reference frames. Earlier Breakfast job `9fc064c0` used renderer `f2448b29` vs committed source `e622c778`. Used historical images only for orientation. The old 120 pairs averaged 49.62 MB/frame and the two video files added 281.3 MB. Initial free space 316.0 GB. Recheck before full runs.
- Core Ultra 9 185H, 22 logical processors, Windows 11 10.0.26300, RTX 4060 Laptop 8188 MiB, compute 8.9, driver 581.57. Vulkan 1.4.312 exposes KHR acceleration structures, pipelines and queries plus NV motion blur. CUDA driver and OptiX DLL present. No system nvcc. MSVC 14.29, rustc/cargo 1.100.1, pinned Node 26.15.0. Chose Rust + OptiX 9.0, NVIDIA CUDA 12.9.1 redistributables in `.tools/native`. No system installation. Downloaded Blender 5.2.5 colour config and both required lookup tables and verified identical text after newline normalization.
- First steps from repo root in PowerShell
```powershell
$film = 'output\benchmark\inputs\Breakfast Bell.rgfilm'
$room = 'output\benchmark\inputs\Across the Room.rgfilm'
Get-FileHash -LiteralPath $film
.\rg-render.cmd inspect $film
$env:RG_BLENDER = "$HOME\.codex\worktrees\rg-render\rg-machines\.tools\blender-5.2.5-windows-x64\blender.exe"
```

## Remaining at setup

Build the scene and GPU worker, integrate both modes with the CLI, validate cuts and cache safety, measure a fresh OptiX reference, compare stills, tune and profile, run both full resolutions plus secondary clips, verify delivery and build the local report. Reserve the GPU for one process at a time.

## 15:13 UTC · CPU milestone

- Attached the Git worktree to this chat. The worktree and ignored evidence remain local. The original background worker was at 412/648 at 15:12. Its changing ETA was about 76 minutes. Recheck the other render log and GPU before launching any GPU probe.
- Implemented private scene v1, nine shutter keys, CPython-compatible seed stream, all eight supported component kinds, 3D workshop, fixed AgX transform, half ZIP EXR and RGB16 PNG, OptiX 9 bridge, Rust resident meshes, SRT motion, IAS reuse/refit and HDR denoising. Embedded PTX compiled (241,302 bytes in first integrated build). Real GPU execution still pending. The isolated missing-device probe returned CUDA 100 as expected.
- Chrome 158.0.8127.108, GPU disabled. All eight real exports passed 4,008 camera frames, 67,848 poses and 20,507 visible centre checks. Worst projection discrepancy at 1080p was 5.56e-12 px and maximum angle error 5.97e-8 rad. This checks CPU math only. Breakfast 1,560 objects, 711,462 triangles. Room 2,316 objects, 1,064,589 triangles. Inspected CPU z-buffer with centres at frames 14,41,50,56. Evidence in output/benchmark/checks.
- Compared optimized colour pipeline with OpenColorIO 2.6.0 CPUProcessor for five patches within 0.00005. 6 Rust tests, existing 73 app tests and type checking passed. SDK build issue resolved by defining NOMINMAX and linking advapi32 for the OptiX loader. Native installation verified with -Offline -BuildOnly.
- Shared CLI supports backend, native mode, threshold, diagnostics and controlled ablations. Added direct benchmark command with rotating order, fresh directories, digest check, timings and 1 Hz GPU/worker telemetry. The guard detected the other worker and refused to compete. Raw timings, appearance, rendering and delivery are still untested.
```powershell
$env:PATH="$PWD\.tools\node_modules\node\bin;$env:PATH"
.\scripts\setup-rg-native.ps1 -Offline -BuildOnly
cargo test --manifest-path renderer/native/Cargo.toml --release --locked -j 4
Get-ChildItem output/benchmark/inputs/*.rgfilm | ForEach-Object {node scripts/check-projections.mjs $_.FullName --native-cpu}
node 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js' run typecheck
node 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js' test -- --maxWorkers=3
```

## 15:32 UTC · validation and a guarded reuse experiment

- 79 app and integration tests passed. Rejected five malformed films from the existing negative corpus without creating jobs. Hiding CUDA exposed a bug where the parent parsed stderr starting with RG Native as protocol JSON. Now accepts only the JSON prefix and returns the underlying CUDA 100 diagnostic. Vite build passed. Software-only Chrome completed two workshop tests but the complex room hit action and overall timeouts. Stopped only that test tree and its server to avoid extra CPU heating during the sibling job. Rerun both browsers with normal acceleration once free.
- The standalone display example round-tripped the prior 4K Blender scene-linear #41 exactly after decoding, delta 0. Converted PNG versus Blender's original RGB16 had MAE 1.8465/65535, maximum 16/65535 and PSNR 89.08 dB. CPU times that run were 0.798 s conversion, 0.519 s PNG, 0.571 s EXR and 1.322 s overlapped wall. Historical material is a colour control only. It is excluded from all performance results.
- OpenCV 4.11, NumPy 2.3.1, FLIP 1.7 CPU tools in scripts/render_analysis. Verified identity on the same 4K pair, SSIM 0.999999999, FLIP and ΔE76 zero. Five automated controls passed for offsets, displaced edges, static flicker, timing, cut and gap handling.
- An XOR sample-index shift made the subpixel, lens and light dimensions share sample parity. Measured RMS pair correlation over 4,096 seeds at 64 samples fell from 0.766 to 0.154 after a reversed-bit index permutation. Added a CPU test of the same shader header, including the 8×8 net and three 64-way marginals.
- Added a separately compiled irradiance experiment. Two shot-local grids bracket a frame every eight samples of the edit, including on seeks. Each uses 48 cosine paths per eligible point and a six-pixel spacing. Visibility, projected depth, normal, surface and swept-root tests reject reuse. Primary sampling, direct light and specular transport stay live. The comparison must include all grid construction time and discontinuities. No performance claim until measured. Separate Blender job still active (454/648 at 15:30).
```powershell
$ref = "$HOME\.codex\worktrees\rg-render\rg-machines\output\rg-render\Breakfast Bell"
cargo run --manifest-path renderer/native/Cargo.toml --release --locked --example display -- "$ref\linear\000041.exr" .tools/native/color/luts output/benchmark/checks/display-retest
$env:PYTHONPATH="$PWD\.tools\metrics"
python -m unittest -v scripts.render_analysis.test_metrics
python -m scripts.render_analysis.compare "$ref" "$ref" output/benchmark/checks/metric-control --frames 41 --heatmaps all
cargo clippy --manifest-path renderer/native/Cargo.toml --all-targets --release --locked -- -D warnings
```

## 16:12 UTC · reproducibility and optical checks

- Local commit `26f2bbf` contains the first integrated prototype. Built and inspected a fresh source package under `output/pristine/RG Render` without Blender. The initial local setup including all downloads took about 4m15s. Retest the final release with GPU from a fresh checkout. No external publication.
- Automatic unit count now 80 in the TypeScript suite plus type checking, Vite/postbuild, 5 Python image-analysis tests, and both release clippy configurations passed. CPU LPIPS v0.1 SqueezeNet returned zero on an identical historical 4K frame across all 64 native 480×270 patches. Torch and torchvision are CPU builds. Weights verified locally.
- Tested the compiled scattering code in a numerical white furnace. Found a reciprocity error up to 0.202506 for an oblique dielectric. Corrected the diffuse response at the incident and exit interfaces and normalized its cosine-weighted integral. Worst residual over eight material/view cases 0.000004, sampling vs independent quadrature within 0.000724. Snell, normal reflection probability, reciprocal throughput and total internal reflection passed.
- Added motion and native RGB crop inspection, rotating fresh-run study plans and a one-clock three-band film viewer with slider and concealed labels. Exercised responsive layout, stepping, synchronization and reveal in headless Chrome with three copies of a control clip. This checks the player only. Real films and final measurements remain outstanding.
- Main benchmark plan preflight reserved 65.62 GiB against 284.7 GiB free. Actual budget is checked for each experiment. Sibling render still advancing at 577/648. Keep GPU idle until that job and any successor are clear. A second PTX experiment tests analytic refractive sunlight under moving glass against regular path tracing.
```powershell
.\scripts\package-rg-render.ps1 -WithNative
node scripts/renderer-study.mjs --list
node scripts/renderer-study.mjs first look motion common repeat-hd repeat-4k ref256-hd ref512-hd ref256-4k ref512-4k full-hd full-4k room-hd room-4k
node scripts/verify-report.mjs output/benchmark/checks/sync-control.html output/benchmark/checks/ui-control chrome
cargo test --manifest-path renderer/native/Cargo.toml --release --locked gpu::physical -- --nocapture
```

## 16:15 UTC · optical solver validation

- Analytic ball experiment uses the finite sunlight direction, up to three solutions of Snell refraction through a smooth sphere, the area Jacobian at the receiving plane, Fresnel and chord attenuation, ribbon shadow and visibility, with a six-radius axial support and 60× gain cap. Reference path tracing remains the default. Tests on 2,560 uniformly spaced impact rays in five planes first found a 0.13% flux deficit from a denominator cutoff near focus. Corrected the numerical floor and used double precision finite differences as a control. Uncapped solver flux 1.000000 at printed precision, maximum inverse radial transfer error 0.000040 radii, direction residual 0.000002. All 11 release tests passed. Next test actual visibility and rendering cost.
- `scripts/render_analysis/assess.py` now drives study comparisons including high-sample controls and patch LPIPS. The report separates grid cost, cache use, sample counts, timings, image scores and power. Remainder of study data and final offline browser verification depend on the GPU jobs.

## 16:27 UTC · visibility and temporal controls

- Local checkpoint `f92d9d5`. Three embedded PTX variants compile. Release tests and both clippy configurations passed. Added a 960×540 pinhole diagnostic at shutter keys 1, 4 and 7. Rasterized 63 CPU views across 21 frames of both films. On Breakfast #46 the centre is exactly at the start of the lever shot. Early and centre labels agree on every pixel. Late differs at 11,476 pixels. Next compare visibility against the real OptiX hierarchy.
- Added symmetric flat-region flicker (no conditioning on low residual in the reference), calibrated against a known 4% luma pulse. 4K identical-pair surface diagnostic returned zero bias for all 18 visible regions of the #41 control. The separate temporal-filter trial rejects occlusions and bright reflections. Farnebäck estimated small nonzero motion on an identical periodic signal, now explicitly preserving unchanged pixels. Nine Python checks pass. No delivered film is filtered by this trial. Native RGB16 crops can be panned together at 1×, 2× and 4×. The complete comparison UI awaits actual sequence data.
- The other Blender process was still active at 620/648. Disk still has about 283 GiB free. Sibling HEAD unchanged at 0087c7c.
```powershell
cargo build --manifest-path renderer/native/Cargo.toml --release --example geometry --locked -j 3
node scripts/match-visibility.mjs $film output/benchmark/checks/ids-bell '14,38-39,41,45-46,50,53-56,94' cpu
if ($LASTEXITCODE) {throw 'Breakfast visibility test failed'}
node scripts/match-visibility.mjs $room output/benchmark/checks/ids-room '201,348,354,571-572,584,595-596,601' cpu
if ($LASTEXITCODE) {throw 'Room visibility test failed'}
python -m unittest -v scripts.render_analysis.test_temporal scripts.render_analysis.test_metrics
```

## 16:53 UTC · first real OptiX traces and independent geometry

- At 16:37 the previous worker quit. First probe used the RTX 4060 Laptop GPU, OptiX 9 and CUDA 12.9 on 581.57. Real trace, HDR denoising and readback passed in 23.65 s including initial driver compilation while an independent CPU encode was active. A subsequent Breakfast visibility worker was ready in 1.338 s, 0.843 s of it decoding and uploading textures. 17 GAS and 17 instances. A new 15-frame Room 4K job in the other worktree started at 16:40. Deferred further GPU work. Converted normal guides to OptiX's right-handed camera convention before the first full beauty test.
- The initial CPU control discarded triangles crossing the camera plane. Replaced that shortcut with near-plane clipping, added a unit test and re-rasterized. Across 12 frames × 3 shutter samples only 42 of 18,662,400 CPU vs GPU labels differed, zero beyond an edge. Full commands below. The newer study repeats GPU checks for both films.
- Independently evaluated actual Blender meshes and raycast the centre shutter. 120 material disagreements in 691,200 points for Breakfast and 31 in 518,400 for Room. All at boundaries. P95 axial difference 0.02038 and 0.00405 mm. On same material hits within 0.05 mm depth, p95 UV separation for maple, walnut and oak in either film below 0.066 nominal 4K texel. Larger deviations at rounded board edges, screw tips and end grain. Check the bevel profile and pole UVs against the independent control.
```powershell
node scripts/match-visibility.mjs $film output/benchmark/checks/ids-bell-clip '14,38-39,41,45-46,50,53-56,94' cpu
if ($LASTEXITCODE) {throw 'Breakfast visibility test failed'}
node scripts/match-visibility.mjs $room output/benchmark/checks/ids-room-clip '201,348,354,571-572,584,595-596,601' cpu
if ($LASTEXITCODE) {throw 'Room visibility test failed'}
python -m scripts.render_analysis.visibility output/benchmark/checks/ids-bell-clip --gpu output/benchmark/checks/ids-bell
# Run the independent mesh commands in BENCHMARK.md with each -clip directory.
python -m scripts.render_analysis.silhouettes output/benchmark/checks/ids-bell-clip output/benchmark/checks/ids-room-clip
```

## 16:58 UTC · stock edge and spindle refinement

- Local commit `d977697`. Blender's four arcs span each 90° bevel uniformly. Sampling tan(22.5°), correcting pole azimuth and pinning the centre seam to the original stock edge brought 151 camera disagreements down to 11 in 1,209,600 independent rays. All 11 were within one pixel of a boundary. Breakfast and Room p95 axial errors 0.00373 and 0.00215 mm. Of 1,003,297 matching wood and metal hits within 0.05 mm, 117 exceeded one nominal 4K texel in UV space. The arc change alone had 14,007 such deviations and the previous mesh 10,075 out of 992,902 matches. Breakfast end grain p95 fell from 12.11 to 0.029 texel after correcting the seam. Remaining outliers include corner topology, grazing angles and depth discontinuities.
- For final geometry controls, substitute `-uv` for `-clip` in the previous commands. Reused the same evaluated Blender triangles and camera rays. The seam change affects only UV coordinates so the ID-only CPU pass is identical to `-arc`. No shared source modification in the sibling checkout.

## 17:05 UTC · low-resolution look and interference test

- 16:58:08 the sibling Room 4K job ended. The first 640 × 360 four-shot run used eight samples, 90° shutter, same export and maps across engines. Release EXE a2cf41e74ec3, PTX b5d347c8a3e0. Native wall 7.25 s including validation, probe, fresh scene and output, mean worker frame interval 0.110 s. A separate 120-frame Blender job began at 16:58:40 during our short Cycles leg. The guard declined the Production leg. The incomplete first group is for appearance only. **Do not use these times for a speed ratio.** Repeat as `first --suffix=-clean` once the other worker is gone.
- Inspected contact sheet `checks/first.jpg`. Average SSIM 0.96138, MS-SSIM 0.97940, FLIP 0.10955, PSNR 31.53 dB. More high-frequency signal in wood and pips, slightly darker oak and stronger blue in glass. Low cap, both filters reconstructing from noisy inputs. Investigate kernel weights, guide filtering and highlights before interpreting these differences.
- Added a one-second contention check during timed Windows workers. Tested using an isolated CPU Node timer in place of our own render child. It detected the live external process in 1.409 s, cancelled only the disposable timer, emitted the PID and left the foreign worker running. Normal render and profile behaviour unchanged. Eight launcher integration tests and TypeScript checks passed. Sibling c4cb1e5 adds documentation only over 0087c7c.
```powershell
node scripts/renderer-study.mjs first --run
python -m scripts.render_analysis.compare output/benchmark/first/blender-01 output/benchmark/first/rust-01 output/benchmark/metrics/first --heatmaps all
python -m scripts.render_analysis.materials output/benchmark/checks/ids-bell-uv output/benchmark/first/blender-01 output/benchmark/first/rust-01 output/benchmark/checks/first-rust-materials.json
```

## 17:20 UTC · lens, guide quality and reflectance bench

- Local 10370c5 guard. Verified factory Cycles 5.2.5 scene settings on the actual worker. The camera has a nine-blade aperture, zero rotation and Blackman–Harris width 1.5. The denoising inputs are RGB, albedo and normal with accurate prefiltering and high quality. Added the matching native pixel kernel while retaining a box control and corrected the 20° blade rotation. 65,536 host shader samples gave max CDF error 0.000001918 and RMS width 0.4155243 px. Aperture radial second moment 0.4610112 against 0.4610074 expected.
- Added optional OIDN 2.5.1 CUDA with and without prefiltering. Official archive digest f11f91bc072a5e3a564515724cb72ab8fcfbc445c84a84c197ff9b16cc01396f. Two isolated module sets with literal DLL hashes. CPU-only two-patch test reduced MAE from 0.06278 to 0.00431 and 0.00358. GPU verification pending. 13 release tests and the optional test passed, clippy on both feature sets, 9 launcher tests.
- The separate job is still active. Created an independent CPU measurement chart with eight tilts, 15 direct sun directions plus a uniform environment. All 128 Lambert exposures passed. Of seven real finishes, brass direct error averaged 0.00046 on the log2 scale with a 0.001 floor over 100 illuminated patches. Maple 0.13839, ivory 0.15987 and pip 0.05959. At high incidence angles the diffuse layer was visibly too dark. The direct/sky breakdown is in `checks/photometry/base.json`. Next test physically integrated interface loss and a separate lacquer lobe.
```powershell
.\scripts\setup-rg-native.ps1 -WithOIDN -BuildOnly
cargo test --manifest-path renderer/native/Cargo.toml --release --locked gpu::oidn -- --ignored --nocapture
cargo test --manifest-path renderer/native/Cargo.toml --release --locked gpu::pixel -- --nocapture
$lab='output/benchmark/checks/photometry'
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --threads 1 --python-exit-code 1 --python scripts/render_analysis/blender_photometry.py -- $lab
cargo run --manifest-path renderer/native/Cargo.toml --release --locked --example photometry -- "$lab/observations.json" "$lab/base.json"
python -m scripts.render_analysis.ggx_energy "$lab/energy.npz"
```

## 17:29 UTC · layered material model

- Replaced the approximate Schlick diffuse loss with a reciprocal, energy-normalized coating and substrate. Generated a 64 KiB directional reflectance table from an IOR 1.5 GGX model. Independent NumPy integration, 3,072 held-out combinations at 16,384 samples each, maximum error 0.000166 with bilinear weights or 0.000193 with simulated 8-bit interpolation. These are CPU checks. Re-test the actual texture object on hardware.
- Mean absolute error in log2(linear RGB + 0.001), averaged over 100 lit patches per material. Maple 0.13839 → 0.05063, walnut 0.11815 → 0.03489, ivory 0.15987 → 0.08654, dark pips 0.05959 → 0.01105. Brass unchanged at 0.00046. Eight-view uniform illumination error fell to 0.00116 for maple. The remaining near-grazing differences include the choice to preserve reciprocity. The 168-case white furnace peaked at 0.001568 flux error and relative reciprocity error 0.00000010. See `checks/photometry/reflection.png`.
- Retained release executable from 612e9b2 under ignored `checks/worker-base` with SHA-256 68dd035764f0b6f39c4f1d225a4a69d79da50976af464120bff9ec95ea4e6ca2. Set RG_NATIVE to that worker to remeasure the prior material implementation with identical pixel filtering. No claim about film speed until measured. Separate Blender job still active.
```powershell
cargo run --manifest-path renderer/native/Cargo.toml --release --example photometry --locked -- "$lab/observations.json" "$lab/glaze.json"
python -m scripts.render_analysis.plot_surface "$lab/base.json" "$lab/glaze.json" "$lab/reflection.png"
cargo test --manifest-path renderer/native/Cargo.toml --release --locked gpu::physical -- --nocapture
```

## 17:42 UTC · lens and shutter phase

- Built an independent CPU Cycles exposure fixture. Eight emissive cards at 0.15, 0.60 and 6 m test a static edge, constant motion, impact, reversal, combined motion and focus blur, and acceleration under a locked camera, a cut and a fast pan. Original worker configure / camera / pose. The 1/96 s exposures use the same f/5.6 optics and the same nine keys as the film. The first chart caught a nonzero 0.05 background. Setting the world shader strength to zero restored the analytic 24.5 px area. All 24 controls passed.
- A uniform time draw gave 0.136757 px worst centroid difference and 0.106583 px worst RMS width difference. Derived the exact affine phase transform for the flat 256-knot Cycles shutter, matched to a 255-bin integral. Repeated against the original measurements with no fitted parameters. The worst discrepancies dropped to 0.038154 and 0.022134 px. Peak profile error 0.012207 on a white emission of 1, largest profile MAE 0.001890. `checks/exposure/matched.png` and JSON compare the host translation of device code, independent of geometry or denoising. The GPU visibility tests remain separate.
```powershell
$lab='output/benchmark/checks/exposure'
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --threads 1 --python-exit-code 1 --python scripts/render_analysis/blender_shutter.py -- $lab
cargo run --manifest-path renderer/native/Cargo.toml --release --example sensor --locked -- $lab "$lab/matched.json"
python -m scripts.render_analysis.plot_exposure "$lab/matched.json" "$lab/matched.png"
```

## 17:55 UTC · geometric history and validation

- CPU-only diagnostic from true HD depth, per-instance rigid transforms and the actual Director track. 28 frames, 46 directions. The gap between clips and all three cuts excluded. The initial float rasterizer gave inconsistent samples on nearly edge-on workshop surfaces. Switched the projected edge functions to double. Kept the same depth and interpolation tests while cutting candidate spans by scanline. At 1920 × 1080 all 46 files now have identical SHA-256 between exhaustive and narrow spans. A fresh standalone F49–50 reproduced both maps, independent of the previous shot. Combined worker time including output fell from 155.36 to 25.05 s in two CPU trials while another job ran. This is diagnostic work, outside the render timer. Four Rust raster tests and thirteen Python checks passed.
- Final guide audit in `checks/flow-exact`. 90.44% mutually visible, 3.87% occluded or mixed, average 99th percentile round trip 0.0040 px. Fixed screen speed threshold allowed only 26.09%. Accepting fast but locally smooth camera movement on unbound surfaces raised that to 77.41%, still excluding glass, metal and fast recorded bodies. Colour tests further restrict coverage.
- Control on eight legacy 4K images averaged to HD with synthetic correlated grain. Injection RMS 2.389 code values out of 255. Image-based filter 2.304, rigid with fixed limit 2.312, camera aware 2.165. Clean-signal changes 0.220 / 0.078 / 0.142. Real moving detail can change inside a pixel. Test against the new native output before deciding. Python filtering alone was 1.77–2.48 s per HD frame with one thread. Keep this experiment outside delivery unless it improves the measured trade-off. Full protocol in BENCHMARK.md.
```powershell
cargo test --manifest-path renderer/native/Cargo.toml --release --example geometry --locked
cargo build --manifest-path renderer/native/Cargo.toml --release --example geometry --locked
$g='output/benchmark/checks/flow-exact'
node scripts/motion-guides.mjs $film $g '12-16,36-58' 1920
node scripts/motion-guides.mjs $film "$g-box" '12-16,36-58' 1920 boxes
node scripts/motion-guides.mjs $film output/benchmark/checks/flow-seek-exact '49-50' 1920
python -m scripts.render_analysis.rigid $g --track-camera --show 14,41,50,56
python -m scripts.render_analysis.history_control "$ref" $g "$g/control.json"
python -m unittest discover -s scripts/render_analysis -t .
```

## 18:10 UTC · grain and bump response

- Native material option `--experiment grain`. Four shader variants compiled, 16 release unit tests plus four geometry checks, both Clippy configurations, TypeScript and nine launcher tests passed. Pigment spaces follow individual pieces through their recorded and local rotations. The simpler path remains available until the real film comparison.
- A CPU Cycles chart measures 12 finishes at three scales, 46,128 texel positions per finish. The exact pixels include a tiny camera reconstruction offset (max UV discrepancy 0.00000334). Measured UVs are used for input isolation. The simulated texture path uses the real Rust JPEG decoder and 8-bit fractional bilinear weights. Mean linear RGB differences below 0.00071 on all woods. End-grain MAE fell from 0.040644 to 0.000388. Brass roughness error fell from 0.02506 to below 0.000001. Ivory roughness error fell from 0.03273 to 0.000002. See `checks/stock-v2/verified/stocks.png`.
- Analytic pointwise derivatives increased brass normal error from 0.089° to 0.144°. The actual shader graph filters over a tenth of a compact pixel differential. Using forward height differences reduced mean errors to 0.000004° for brass, 0.00005° for ivory and 0.00018° for plaster in this orthographic control. Real curved, reflected and refracted paths are still approximate. No GPU work during the external film.
```powershell
$lab='output/benchmark/checks/stock-v2'
& $env:RG_BLENDER --background --factory-startup --disable-autoexec --threads 1 --python-exit-code 1 --python scripts/render_analysis/blender_stocks.py -- $lab
cargo run --manifest-path renderer/native/Cargo.toml --release --example stocks --locked -- $lab "$lab/verified" .tools/rg-materials
python -m scripts.render_analysis.stock_quality $lab "$lab/verified"
```

## 18:19 UTC · adaptive continuation queues

- Added `--experiment compact` and per-frame distribution, cap coverage and an estimate of loop waste for 32 adjacent pixels. Kept `wide`, `narrow`, `serial` and `rebuild` as separate controls. ABI launch block now 984 bytes. The five PTX variants compile in a release build. No change to Cycles. GPU trials pending the other renderer's job.
- Clippy CPU and GPU passed. 18 Rust unit tests, 4 geometry tests, TypeScript checks, 9 sidecar tests and 16 Python analysis tests passed. The optional OIDN test is run separately. Exercised a one-code perturbation and a self-comparison on four real pilot frames. The latter reported zero unequal RGB pixels in both half EXR and 16-bit PNG. The [scheduler test](BENCHMARK.md#scheduling-controls) compares real paired runs with the same executable.
```powershell
cargo clippy --manifest-path renderer/native/Cargo.toml --release --all-targets --locked -- -D warnings
cargo test --manifest-path renderer/native/Cargo.toml --release --locked
node node_modules/vitest/vitest.mjs run tests/native-renderer.test.ts
python -m unittest discover -s scripts/render_analysis -t .
$base='output/benchmark/first/rust-01'
python -m scripts.render_analysis.scheduling output/benchmark/checks/scheduling-control.json $base $base --exact
```

## 18:24 UTC · optics in the offline report

- Reran both CPU mesh controls at revision 431fce4 with the double-precision triangle setup. 8 material mismatches in 691,200 Bell pinhole rays and 1 in 518,400 Room rays, all at boundaries. Of the 1,009,532 UV pairs satisfying the 0.05 mm depth gate, 113 differ by more than one texel. Of 1,209,591 equal-material hits, 306 compare farther apart than 0.05 mm, previously 6,589. Sparse sampling does not guarantee all silhouettes.
- Added six data-driven optical plates to the offline report. A software Chrome playback control using the same archived clip in each band passes every plate, zoom dialog, seek, A/B mode, pause, real playback, desktop and phone width checks. Clipped chart captions fixed. This is a player test. Cross-engine scoring awaits the new film. The final assembly will also require GPU motion overlays from both films.
```powershell
$env:OPENBLAS_NUM_THREADS=1
$env:OMP_NUM_THREADS=1
$env:CUDA_VISIBLE_DEVICES='-1'
cargo build --manifest-path renderer/native/Cargo.toml --release --example geometry --locked -j 1
node scripts/match-visibility.mjs $film output/benchmark/checks/ids-bell-exact '14,38-39,41,45-46,50,53-56,94' cpu
node scripts/match-visibility.mjs $room output/benchmark/checks/ids-room-exact '201,348,354,571-572,584,595-596,601' cpu
# Follow the independent mesh steps in BENCHMARK.md for each directory.
# Restore CUDA visibility before the GPU stage in a fresh shell.
node scripts/verify-report.mjs output/benchmark/checks/optics-control.html output/benchmark/checks/ui-optics chrome
```

## 18:37 UTC · measured effects of joint aperture and time sampling

- CPU shader trials in `checks/exposure/sequence.f32` and `noise.json`. Eight methods × seven budgets × 24 physical targets × 16 seeds × six rows × 128 pixels. The 8 × 8 joint net cut single-pixel RMS noise by 16.2% at 48 samples, with 22.6% lower noise in sliding 4 × 4 means. At 12 samples the reductions were 3.3% and 8.6%. At eight samples raw noise increased by 4.4% even though the windowed value improved by 16.1%. Grouping alone gave little benefit at 12 and 48. Real GPU and moving-image trials still required.
- Exposed `joint`, `tiled`, `joint-tiled` and controlled register limits for real runs. Added per-pipeline stack diagnostics. Five PTX variants compile. Both Clippy passes, 19 release tests, four geometry cases, TypeScript, nine CLI tests, 18 Python tests and the seven-plate browser check passed. The dyadic grid test covers shifts through 12 bits and disjoint pixel cells for 2–16 pixel tile edges.
- Reproduce with [Camera sampling noise](BENCHMARK.md#camera-sampling-noise). Prototype release SHA-256 2d1a71d360fdba737759717970f85b848f38a6d652ee287abd701c9475063173.

## 18:43 UTC · transmission through closed solids

- The Blender glass graph sets the colour of the whole transmitted path. A six-angle Cycles plate test at 512 samples with absorption disconnected measured a red-to-blue ratio of 0.94. Applying 0.94 twice gave 0.8836. The native interface now takes the square root, including the transmissive pigment on both sides of the fused strip. The optional caustic estimate checks the chord through all coloured faces and suppresses the matching BSDF sun path.
- The CPU build of the shader and the original 32-bit measurements agree over 42 test panes with 0.0001875 mean absolute RGB error, down from a reconstruction of 0.0129176 using both full tints. Peak channel error 0.002247, including oblique angles through 72°. This control isolates colour, Fresnel and absorption. The ideal dielectric still omits microsurface spread. The strip approximates its low-index transmission with a straight path. These changes do not assert that curved interfaces or guided filtering match.
- Both clippy passes, 20 release tests and four geometry checks passed. All eight optical panels, full-size view and first playback control passed Chrome. Additional Room guides cover 51 frames and 88 directions. Preparation including file verification took 34.944 s. The mean of p99 round trips was 0.0027 px and 85.77% of pixels passed the camera-policy geometry gate before testing colour.
```powershell
$lab='output/benchmark/checks/glass'
$prev=$env:CUDA_VISIBLE_DEVICES
try {
  $env:CUDA_VISIBLE_DEVICES='-1'
  & $env:RG_BLENDER --background --factory-startup --disable-autoexec --threads 1 --python-exit-code 1 --python scripts/render_analysis/blender_glass.py -- $lab
} finally { $env:CUDA_VISIBLE_DEVICES=$prev }
cargo run --manifest-path renderer/native/Cargo.toml --release --example glass --locked -- $lab
python -m scripts.render_analysis.plot_glass $lab
$g='output/benchmark/checks/flow-room'
node scripts/motion-guides.mjs $room $g '195-206,348-359,571-585,594-605' 1920
python -m scripts.render_analysis.rigid $g --track-camera --show 202,354,578,601
```

### 18:47 UTC · Trail detector

- Added a shot-aware regression on both adjacent reference images, independent of flow. An in-memory 12.5% previous-frame blend on the earlier verified 4K Blender images gave +0.12500000003443013 over 48,048,146 selected pixels in 18 triplets. This calibrates the test only. Report individual peaks as well as pooled estimates. The coefficient is sensitive to spatial and exposure differences too.
- Python suite at this point passed 21 tests including the leading, trailing, symmetric, static, cut and gap controls. Reproduce with the commands in BENCHMARK.md and the archived Blender directory as $ref. No production image is modified. The sibling render was still in progress at 87/120.

### 18:58 UTC · Following moving details

- The recorded poses show the Breakfast Bell lever moving about 20° from F52 to F56 and the striker reaching its maximum excursion around F56. Track the lever after the bell cut as well as the last falling domino in the preceding view. Project the pendulum weight in local coordinates. The Room gate turns by about 22° from F352 to F356.
- An archived Cycles sequence duplicated across all three views tested five windows, including 29 tracked frame positions. Largest discrepancy between the independent Three.js projection and the rendered root was 0.00131 px at 4K. Adjusted the UHD inspection window from 352 × 224 to 352 × 352 to show the full marble and contact shadow. Chrome exposed a global CSS range rule intercepting clicks. Scoped it to the player. Chrome and Edge passed lossless row selection, seeking, looping and existing optics checks in the control. 23 Python tests passed.
- Rebuild as part of the report or run the standalone command below. Crop centres derive from the same verified export with identical windows in each engine. Saved PNGs stack time vertically, with one column per renderer. The control file is excluded from all measurements.
```powershell
$root='output/benchmark'
python -m scripts.render_analysis.tracks scripts/render_analysis/study.json bellhd "$root/motion/blender-01" "$root/motion/rust-01" "$root/motion/rust-production-01" "$root/checks/moving"
node scripts/verify-report.mjs "$root/report/index.html" "$root/checks/ui" chrome
```

### 19:01 UTC · GPU time series

- Integrated the worker power samples on their recorded timestamps. Report only if at least ten readings cover 90% of worker time, both ends fall within 2 s and gaps stay within 3 s. Hold the nearest power at the endpoints. Excludes the separate probe, CPU and video encode. All values are adapter-wide estimates. The three-sample pilot correctly yielded no estimate. It is still excluded from comparisons.
- Four power tests passed, including irregular times and missing data. 27 analysis tests now pass. Chrome exercised the power, SM clock, temperature, memory and utilization plots with a duplicated telemetry log and 360-pixel viewport. Run `python -m unittest discover -s scripts/render_analysis -t .` and the report verification command above.

### 19:19 UTC · Rectangular emitters and the planned trials

- The finite-light control evaluated 140 detector configurations in both rooms at eight budgets with 512 seeds. At 48 samples, relative RMS dropped from 8.162% to 2.953% when selecting and locating the lamp in a joint square and to 2.204% when also concentrating samples geometrically. With a partial obstruction the same figures were 10.916%, 5.699% and 4.722%. At 12 samples the combined result was 9.428% open and 16.486% obstructed, down from 18.131% and 24.349%. Reverse and sampling densities differed by at most 5.97e−7 relative. These are isolated direct-light results. The two experiments remain opt-in for real GPU tests.
- See BENCHMARK.md for the reproduction commands. Saved raw readings and plot under `output/benchmark/checks/panels*`. The release with seven embedded PTX variants is DAB5F991A4EEDFD5D22236E03B632B6355C4F8E6695B5654C11E21E39D0C8A78. Release tests 20 passed plus four motion and clipping controls. Both clippy passes, type checks and nine native CLI tests passed. The optional OIDN control runs separately.
- Added a cold and warm cache study with new private folders and verified fresh frame pairs. Dry run passed, GPU run pending. Checked selected Room crops against ten hash-verified HD frames from the existing thread. The preflight for 77 batches, including the production movies, bounded render output at 82.44 GiB with 268.4 GiB free. The cache study reserves an additional 3.30 GiB. Analysis, diagnostic frames and any further trials have separate costs. The initial local study plan specifies the comparisons before seeing timing results. The assessment text and optimized settings follow the trials.

### 19:23 UTC · Analysis recovery

- Tested interruption after the first scored pair, restoration of the next temporal transition, exact agreement with a fresh pass, and rejection of altered EXR data, altered score and altered heatmap. The complete historical 640 pilot also passed a new analysis, hash-only replay and report-side checks. Four pairs, SSIM 0.9613829611, measurement checksum cf229bade2730bf9289678e1f8f22b5c58c4e80b802db077eaee984b1c674cfc.
- Direct reproduction uses `python -m scripts.render_analysis.compare output/benchmark/first/blender-01 output/benchmark/first/rust-01 output/benchmark/checks/score-recovery --heatmaps all --resume`. The timing from this pilot remains excluded.

### 19:32 UTC · Rebuilding the optical comparison

- Added `python -m scripts.render_analysis.run_controls` to print the full control protocol. Add `--run` in a fresh benchmark root to execute. The read-only audit mode `--groups audit --cpu-only --run` checked nine current panels. GPU comparisons remain pending while the separate render holds the device.
- Host-only `--original` on the photometry example recreated the original 896 surface responses with exactly the same SHA-256, 52ea7bf72e3700f54613cae13457b442fb864bc83f6f509cd919d017ead21494. The sensor example recreated every field in all 24 original uniform-time profiles and the four maxima. The newer JSON has one extra optional grids field. No legacy switch is exposed in the device renderer. See BENCHMARK.md for the commands.
- New release executable B95FE6237345789F768CFF7F5A8643B3E9C747FEBFD697BCCCFD54925113A745. Release tests 20 passed, optional OIDN separate, four geometry checks passed. Both clippy modes passed. All 28 analysis tests passed. Host controls only changed since the preceding PTX build. The separate render had reached 116 frames.

### 19:39 UTC · Return to the GPU

- Added an independent PNG divider in the native detail dialog, with shared 1×, 2× and 4× pan and a selectable pair. Played the early four-shot diagnostic through the report harness in Chrome at 1440 and 360 CSS pixels, with duplicate third-column data for the UI test. The pilot isn't in the scored report. The optical fixture checks above ran in this worktree. The separate clean install will be repeated for the final revision.
- The other Blender process finished at 19:37:25. The new OptiX 9 release passed motion and HDR denoising with shader digest 5069eff9eb50 in 11.17 s including doctor and tools during CPU encoding. The worker guard also declined another visibility attempt during a short intervening process. No performance samples from this period.

### 19:45 UTC · Stage A complete

- After the sibling’s short proof renders cleared, completed all five GPU diagnostics and both shutter comparisons. See `output/benchmark/checks/diagnostics.jpg`. The white areas in the variance pass mark pixels that spent their entire sample budget. At 960 × 540 and three shutter instants per frame, material labels differed between the CPU rasterizer and OptiX on 12 of 18,662,400 Breakfast Bell samples and 4 of 13,996,800 Room samples. All were edge pixels. Recovered nine verified Room diagnostics after an external worker triggered the contention guard. All 11 controls passed `python -m scripts.render_analysis.run_controls --groups audit --run`.
- On 80d9f04, `node scripts/renderer-study.mjs first --suffix=-clean --run` delivered frames 14,41,50,56 capped at 8 spp, 640 × 360 in 3.951 s Cinematic, 24.852 s Cycles, 4.559 s Production, in that order. These short pilots are startup-sensitive and exclude video encoding. Mean Cinematic / Production against ordinary Cycles in this pilot gave PSNR 35.06 / 35.30 dB, SSIM .97073 / .97079, MS-SSIM .99027 / .99031 and FLIP .07411 / .07261. The initial prototype score of .10955 fell, with residual differences mainly in the dark shelf, glass highlights and fine grain. Several refinements landed together, so no single intervention gets credit for the whole change.
- Corrected the audit's device lookup from the CLI name to the native manifest key. `node scripts/audit-render-study.mjs "output/benchmark/inputs/Breakfast Bell.rgfilm" output/benchmark/checks/audit-pilot.json output/benchmark/first-clean` rehashed all 12 pairs and checked all 156 poses in Chrome. Worst screen error about .00060 px at the striker. Saved the release under ignored `checks/worker-80d9f04`. The Blender worker reports 1,615 objects, native reports 1,560. Object batching and grouping differ. The projected masks and images determine agreement.

### 19:58 UTC · Stage B at native HD

- `node scripts/renderer-study.mjs look --run` on 80d9f04 produced four 1080p comparisons. Mean completion intervals Cycles 14.996 s, Rust Cinematic 7.577 s and Production 1.666 s. Startup-inclusive job totals 67.131 s, 33.174 s and 9.682 s. 95% of the Cinematic pixels in frame 14 spent their full budget, and ~7.49 s of 7.58 s went into tracing on average. BVH refits and denoising both cost below .04 s at this resolution. This sets the priority for optimization.
- `python -m scripts.render_analysis.compare output/benchmark/look/blender-01 output/benchmark/look/rust-01 output/benchmark/metrics/look-rust --heatmaps all --resume` and the Production equivalent measured SSIM .99239 / .98501, MS-SSIM .99611 / .99374, FLIP .05746 / .05774, PSNR 38.74 / 38.26 dB. On the four HD views the music-box brass and lever look close. The glass loses a thin streak and its interior is too soft. The dark shelf and out-of-focus pip edges show pepper noise, especially at 12 samples. `python -m scripts.render_analysis.materials output/benchmark/checks/ids-bell-exact output/benchmark/look/blender-01 output/benchmark/look/rust-01 output/benchmark/checks/look-rust-materials.json` found median luminance ratios 1.020 maple, 1.032 brass, 1.078 ivory, 1.149 glass. Glass covers only .4% of these frames and needs a local test.
- The pre-change 1080p Rust PNG held a single legal 10,179,272-byte IDAT, large enough to warn in OpenCV 4.11. FFmpeg and OpenCV agreed on every RGB16 code, and every chunk CRC passed. Changed to 256 KiB streaming. CPU-only release passed the random-data round trip and re-encoded a real 1080p Cycles EXR to 36 bounded chunks with both decoders agreeing. Run `cargo test --manifest-path renderer/native/Cargo.toml --release --no-default-features --lib --locked -- output::tests`.
- Stage C, `node scripts/renderer-study.mjs motion room-look --run`, uses the same B95FE6 binary. The 28-frame HD Cycles section took 549.5 s, averaging 19.38 s/frame at 1,619 MHz and up to 86°C. Repeated frames 14,41,50,56 differed from the stills by .02472 display codes on average, 4.42 peak on a 0–255 scale. Implemented separate digest, decoded RGB16 and linear repeatability checks. All 29 analysis tests passed. These first engineering runs include ordinary concurrent CPU work. Dedicated performance comparisons will be measured separately.

### 19:59 UTC · Optical treatment of the glass insert

- Compiled three new shader variants. The first guides the denoiser through ideal dielectric events, tracking material reflectance and attenuation. It averages unit normals through the shutter. The second isolates the coloured ribbon's rough transmitting interfaces with IOR 1.08 inside the enclosing sphere. The third combines both changes. No change yet to the defaults. The old 80d9f04 executable remains frozen for the preplanned controls.
- `cargo test --manifest-path renderer/native/Cargo.toml --release --locked --lib -- fused_bands --nocapture` sampled nine conditions × 65,536. Corrected the test's exit normal to use the same face-forward convention as the GPU. Smooth interfaces passed the predicted Fresnel, parallel slab, energy, total internal reflection and conditional transmission tests. Worst returned white flux .999689 including roughness. The energy test measures a single interface with radiance scaling removed. Full film evidence pending.

### 20:06 UTC · Motion, repeatability and shader scheduling

- Completed all 84 full-resolution HD frames in `motion`, on the B95FE623 worker. 28 matched images at frames 12–16 and 36–58 per engine, including all three cuts. Delivery excluding encoding 549.505 / 232.486 / 49.937 s (Cycles, Cinematic, Production), frame means 19.381 / 8.168 / 1.669 s. The four common images reproduce all eight native pairs byte for byte despite different frame order. Signed lag measured by `python -m scripts.render_analysis.lag output/benchmark/motion/blender-01 output/benchmark/motion/rust-lag.json --test output/benchmark/motion/rust-01 --guides output/benchmark/checks/flow-exact` across 12,176,434 changing pixels was +.00399 for Cinematic and +.00327 for Production. Opposite signs on covering and uncovering edges, so interpret cautiously. Motion-compensated display errors .00300 / .00417 and SSIM .99233 / .98539. Rate and compression are independent of these raw-image measurements.
- `room-look` gave matching views for all 11 shots at 960 × 540, including high overview, moving ramp, red tower, pendulum, chain and strike. Compare `checks/room-look-all.jpg`. Frame means 6.038 / 1.678 / .378 s and job deliveries 73.809 / 21.334 / 7.842 s. The frozen original binary predates the optical work committed while measuring. The exact executable hash and PTX digest in every job identify the worker in use.
- Added SER capability query, per-hit traversal regrouping and a second trial using two bits to group live paths by shading work. These are separately compiled. Reference [OptiX shader execution reordering](https://raytracing-docs.nvidia.com/optix9/guide/optix_guide.250703.A4.pdf) and pinned OptiX 9.0.0 header comments. The `guides` variant follows [OIDN's feature image recommendations](https://www.openimagedenoise.org/documentation.html) and is tested separately from the changed BSDF. All five are opt-in. Release 57EA20BDE903601CA5850A8908269B5E2215390970CC584E42358587DD6E0DCE passed 22 Rust checks, four geometry checks, both clippy builds, typecheck and nine integration tests. Optional OIDN control separate. Performance and appearance decisions still open.

### 20:24 UTC · Reference stills, history cost and release checks

- `node scripts/audit-render-study.mjs $film output/benchmark/checks/audit-motion.json output/benchmark/motion` checked 84 pairs, 1,092 poses and 735 visible points, worst .000657 px at 1080p. Across the Room passed all 33 pairs, 594 poses, 192 visible points and .001471 px at 960 wide. The room stills measured SSIM .98215 / .96742 and FLIP .07969 / .07732 across all 11 views. Verified local `motion-review/index.html` in real Chrome. The browser check now maps positions on a clip back to original frame numbers. Existing web app passed all 24 cases in Chrome and Edge.
- `python -m scripts.render_analysis.temporal_filter output/benchmark/motion/blender-01 output/benchmark/motion/rust-production-01 output/benchmark/motion/camera --guides output/benchmark/checks/flow-exact --track-camera --save 14,41,50,56` gave 79.8% coverage and improved warped MAE .004173 → .003699 and FLIP .05844 → .05747. With the conservative rigid-motion mask it covered 27.7% and improved warped MAE to .003938, FLIP to .05804 (omit --track-camera). Full CPU cost 27.60 s to generate guides plus 1.19 / 1.04 s per frame for filtering alone. Optical flow (omit both guide flags) took 1.98 s and raised FLIP to .05878 and warped MAE to .004198 despite 8.9% lower high-pass error in quiet regions. None justify the current CPU cost. Rejected optical flow as a shipping candidate.
- `node scripts/renderer-study.mjs schedule-default schedule-oidn schedule-oidn-fast schedule-joint-tiled schedule-packed schedule-panels schedule-grain schedule-caustic schedule-no-denoise ref256-hd ref512-hd schedule-wide schedule-narrow schedule-compact schedule-regs-64 schedule-regs-96 schedule-regs-128 --run` using B95FE623. Cycles cost 44.10 s/frame at 256/.004 and 90.74 s/frame at 512/.002. Against the higher reference the 48-sample control took 7.048 s/frame at 2,048 MHz (SSIM .99271, FLIP .05678). OIDN with filtered guides took 7.291 s/frame at 2,065 MHz, clearing out-of-focus stipple (SSIM .99551, FLIP .05685). Giving the panel selector and surface location a shared scrambled pair brought the glass error from 9.72 to 7.05 luma codes of 255 and restored the dark band, at +11% frame time. Warping the panel as well took a further 15% for essentially the same error. Analytic glass caustics changed little here. The detailed finish treatment took 9.380 s/frame but improved brass error 4.18 → 3.03 and end grain texture correlation .424 → .835. Look for an economical way to keep both. See checks/glass-sampling.png and checks/bell-512.png.
- Added separate PTX programs for early Russian roulette, mixing one proposal for indirect lighting, Cycles-style intensity limits and pre-integrating the primary Fresnel emitter term. Trial release D4B9CE1A passed both clippy builds, 23 Rust and four geometry checks. The new build table feeds the same set of kernels to NVCC, the binary and the cache digest.

### 20:43 UTC · Reordering, material budgets and a motion discrepancy

- Re-run the second series on 55cc00e using `node scripts/renderer-study.mjs schedule-default schedule-ser schedule-regroup schedule-optics schedule-guides schedule-inlay schedule-limits schedule-reflection schedule-roulette schedule-single --suffix=-v2 --run`. Mean HD seconds per frame, 48 max samples. Control 7.112, traversal SER 5.890, manual regroup 9.822, combined optics 8.185, refracting inlay 7.952, guides 7.525, clamp policy 7.446, Fresnel emitter 7.532, early roulette 5.812, one indirect light 9.524. Reordering confirmed via the OptiX capability bit. Same target and same GPU, different clock rates. The cheap proposals are not necessarily fast, and early roulette damaged the glass at this budget.
- `python -m scripts.render_analysis.scheduling output/benchmark/checks/schedule-schedule.json output/benchmark/schedule-default/rust-01 ...` compares exact linear and display values. Wide, narrow and all three register limits reproduced all four controls byte for byte. Compaction changed just 16 total sample draws net over 8.29M pixels but its separately compiled kernel changed pixel results. Added `hold` to run a one-pass control built from the same PTX as the queue. The original 18-frame Production serial writer and unconditional IAS rebuild reproduced every channel of every source image exactly. On those 18, asynchronous delivery took 30.414 s, serial 35.602 s, rebuilding 32.319 s. Precomputing diffuse illumination took 37.336 s including preparation, FLIP .05786 vs .05801 and warped error .00439 vs .00430. Keep experimental.
- The second HD study showed the same sharply drawn inlay and falling dominoes on several unrelated changes. Their common property was a difference exactly where a moving object coincides with a moving camera. Do not assign the whole benefit to the light sampler. `node scripts/renderer-study.mjs raw-default raw-ser raw-regroup raw-packed raw-compact --suffix=-v2 --run` on 55cc00e isolated 14 and 50 without filtering. SER and manual regroup were identical in every linear pixel to each other. Against the control, 54,315 and 566,888 pixels changed. The raw mean RGB shift was within .009% of full scene mean, yet on F14 99.93% of glass pixels changed and only .41% of oak did. Inspect checks/glass-moving.png. Resolving this comes before choosing a final build.
- Added an independent moving planar target control using the production renderer on its regular beauty path. Each kernel will see 294,912 known rays in 24 captures, checked with the identical sensor math compiled for the CPU, integrated analytically against the recorded plane. The original 24 CPU profiles and recorded Cycles results reproduced exactly. Run `cargo run --manifest-path renderer/native/Cargo.toml --release --example shutter_gpu --locked -- output/benchmark/checks/exposure output/benchmark/checks/exposure/gpu-1.json default ser regroup packed guides optics reflection compact hold early-ser layered fine priority lean roulette single grain`.
- New experiments compare earlier roulette with SER, variations in the level of surface detail and pilot rays that allocate up to four times as much work to glass. A separate trial varies the adaptive error threshold. Initial packaging audit caught missing inclusion.h and added both new shader headers. Corrected an overlap with our own geometry test by waiting for all 360 CPU masks to finish before relinking the example. Full release CD79A4F3 passed 24 Rust and four geometry tests, both clippy builds, typecheck, nine renderer integration tests and 29 analysis tests. `node scripts/match-visibility.mjs $film output/benchmark/checks/ids-hd 0-119 cpu` produced every needed mask. The first 18-frame scoring attempt correctly rejected the 12-frame diagnostic subset for material analysis, so its independent full-frame results were resumed and the extra masks generated separately.

### 21:04 UTC · Cinematic and Production budgets on the RTX

- On 5abfc16 (release CD79A4F3), `node scripts/renderer-study.mjs trial-default-32 trial-ser-32 trial-early-ser-32 trial-layered-32 trial-priority-32 trial-fine-32 trial-priority-24 trial-layered-24 trial-priority-48 trial-fine-48 fast-default-8 fast-ser-8 fast-early-ser-8 fast-layered-8 fast-priority-8 fast-lean-8 fast-priority-6 fast-layered-6 fast-priority-12 threshold-hold-07 threshold-compact-07 threshold-layered-03 threshold-layered-05 threshold-layered-07 threshold-layered-09 threshold-priority-05 --run` completed all 104 frames at HD. All used linear CUDA OIDN with either prefiltered guides (Cinematic) or direct guides (Production). The four shots were measured individually against the 512-sample Cycles reference. The 32-sample control took 4.222 s/frame with SSIM .99517, FLIP .05785 and 10.01/255 glass luma MAE. Combining the refractive ribbon, metal texture, emitter split, intensity bound and earlier roulette with reordering took 2.824 s, .99662, .05623 and 5.56/255. Full surface detail + packed proposals at 48 samples improved SSIM to .99706 at 5.82 s. The separate priority policy for glass and metal peaked at SSIM .99714 but took 11.21 s at a base of 48. Most rays still hit opaque areas, and smaller launches hurt throughput here.
- At an eight-ray base the Production control averaged 1.12 s, .99183 SSIM and .06197 FLIP. The combined variant took .67 s, .99311 and .06103. Additional samples for glass and metal improved SSIM to .99355 at .75 s. Four 4K pilot frames each with `node scripts/renderer-study.mjs swift-default-8 swift-early-ser-8 swift-layered-8 swift-priority-8 swift-layered-6 max-layered-32 max-fine-32 max-priority-32 --run` began at 4.23, 2.63, 2.63, 2.92 and 1.89 s/frame for the five Production variants. Layered 32 at 4K averaged 11.46 s. Inspect checks/priority-4k.png at 1:1. None of these short runs establishes the sustained film throughput.
- `python -m scripts.render_analysis.scheduling output/benchmark/checks/threshold-schedule.json output/benchmark/threshold-hold-07/rust-01 output/benchmark/threshold-compact-07/rust-01 --exact` rejected exactness. With a .07 error threshold, preserving only active pixels between sample batches saved 14% of frame time but the same PTX in one pass yielded different samples. Mean RGB abs difference .00016–.00027 linear by frame. Do not select this method as a lossless change.
- All 17 exposure card tests matched the expected ray count per pixel. `cargo run --manifest-path renderer/native/Cargo.toml --release --example film_shutter --locked -- output/benchmark/checks/ids-hd/job.json output/benchmark/checks/motion-1 default ser packed compact hold early-ser layered fine priority` reproduced the same 1080p shutter coverage on actual moving film meshes across nine PTX programs. No differing pixels in four frames at 16 spp, with the beauty kernel and constant emission on all surfaces. Against nine static poses accumulated independently the absolute coverage difference on the F14 marble was .9% of its area, rising to 11.1% with motion reversed. See checks/motion-1/isolate.png. Follow up with guides inside actual live transport, because a constant emitter terminates all rays at depth zero.

### 21:38 UTC · The first hit must survive subsequent bounces

- The 5abfc16 full production kernel exposed a real fault which the single-hit shutter tests could not see. For each primary ray, terminating immediately after recording the albedo and normal must yield the same guides as continuing through indirect transport. The moving marble and lever on F14 and F50 diverged on subsequent samples. Freezing moving bodies removed it. In checks/inputs-2 the original default, clamp and reflection kernels each changed 56,878 pixel-guide values at 2 or 16 samples, with 7,911 albedo pixels in the F50 16-sample strip alone. Other variants including SER, layered, fine and priority had zero. Results from affected variants are historical diagnostics. There is no confirmed attribution to a driver or compiler.
- Split camera and bounce traversal paths in the shader. Added a comparison between direct hit-object access and the regular closest-hit program, with and without shader execution reordering. Added two rough-plastic alternatives for the diffuse term, including repeated internal absorption. Re-run the regression on a new release with `node scripts/check-native-motion.mjs $film output/benchmark/checks/inputs-3 --modes cinematic --samples 2,16 --kernels default,ser,regroup,packed,hold,early-ser,layered,fine,priority,lean,roulette,single,grain,limits,reflection,inlay,panels,irradiance,caustic,split,shadow,query,query-ordered,pigment,view,spread,temporal --diagnostic`. Omit --diagnostic to enforce zero differences >1e-5. The probe preserves the exact compiled PTX under test. `python -m scripts.render_analysis.plot_masks output/benchmark/checks/motion-1` reproduced the earlier shutter chart byte for byte.
- Added a bounded GPU reprojection experiment. A three-slot ring holds independent RGB, surface identity and depth from the current shot only. Reconstruct the rigid transformation using the recorded body and camera at each exposure. Require all four neighbours to agree in identity, finish and depth. Guard disocclusion edges, moving objects, transparent and reflective surfaces, bright features and implausible colour changes. Limit each neighbour against the central exposure. Measure the warm-up exposures even if the request omits them. Serial delivery writes and verifies only the requested frames. Also testing reduced-cost OIDN feature filtering while keeping the main beauty filter on high. Current release 6894789E passed both clippy builds, 27 regular Rust tests, four geometry tests and the optional OIDN CPU test.
- `node scripts/renderer-study.mjs test-priority-8 test-layered-8 test-priority-8-clean test-priority-12 test-priority-12-clean test-fine-12-clean test-layered-12-clean --run` on 5abfc16. Against the 18 ordinary HD Cycles frames around cuts the eight-sample priority budget improved from .99320 to .99438 SSIM and .00406 to .00381 warped MAE with OIDN guide prefiltering. It cost .74 → 1.03 seconds/frame. At 12 samples with prefiltering it cost 1.59 s, .99514 SSIM and .00352 warped MAE.
- `node scripts/renderer-study.mjs ref256-4k ref512-4k --run` uses the full optical model at native 4K. Cycles at 256/.004 took 173.70, 186.93, 187.44 and 167.90 s per reference still. These are quality controls only. Against those four references, the 32-sample layered trial took 11.46 s/frame at .99820 SSIM and .05422 FLIP. Fine took 14.32 s at .99823 and .05405. The eight-sample priority trial took 2.92 s at .99668 and .05752. A higher budget on the glass meant luma MAE for that material was 3.96 vs 5.39 codes of 255 for fine. Review checks/first-native-4k-vs256.png. Re-score all of them against 512 samples.

### 21:57 UTC · Motion tests, recovery, corrected material response

- The 4K Cycles 512/.002 frames took 362.57, 372.09, 370.69 and 321.08 s. Together with the 256/.004 series they give SSIM .99936, PSNR 54.67 dB, FLIP .01193 and relative linear Y error .00396. Both use a shared fixed seed and OIDN. They test convergence, not exact ground truth. Preflight for all planned deliveries and supporting benchmark films reserved 65.53 GiB against 253.5 available, separate from trial frames, diagnostics and the report.
- On e9ad805, release 6894789E and shader c841b6f0, the film probe covered 19,906,560 pixel pairs for 27 variants. A split dispatch alone did not fix the issue. The two variants without a reorder call (`split`, `query-ordered`) failed with 56,878 and 59,614 changed pixel-guides, so skip both. All 25 others passed including the default. `query` nevertheless lost most wood texture (checks/trace-query.jpg). Its first-hit albedo differed on 159,221 pixels of F14 alone vs layered even before any bounced lighting. Discard this hit-object shortcut too. New tests include a brighter, faster-moving card through the real probe.
- `node scripts/verify-native.mjs $film output/benchmark/checks/recovery-window output/benchmark/first-clean/blender-01` passed 22 live checks including cancellation after 1 of 13, damaged PNG and EXR repair, changed shutter and budget rejection, Cycles isolation, six separate irradiance seeks and six independent GPU reprojection seeks. A 23-frame request traced 25 exposures, confined each to one shot, and reused neighbours at 72.13% of all 640×360 pixels. Both linear and display comparisons were exact.
- `node scripts/renderer-study.mjs tune-ser tune-early-ser tune-layered tune-shadow tune-query tune-priority tune-spread tune-pigment tune-view tune-fine tune-inlay tune-limits tune-reflection tune-grain tune-packed tune-panels tune-roulette tune-caustic test-filter-8-optix test-filter-8-oidn-fast test-filter-8-oidn-quick test-filter-8-oidn-balanced test-filter-8-oidn test-default-8-stream test-layered-8-stream test-priority-8-stream test-spread-8-stream test-temporal-8-stream test-spread-8-clean-stream test-temporal-8-clean-stream test-spread-12-stream test-temporal-12-stream swift-filter-8-optix swift-filter-8-oidn-fast swift-filter-8-oidn-quick swift-filter-8-oidn-balanced swift-filter-8-oidn --run` on e9ad805. The first 72 HD frames confirmed the importance of earlier roulette (3.77 → 2.65 s, .99594 → .99587 SSIM), detailed metal and end grain (brass MAE 4.21 → 3.22 codes), and primary reflection splitting (glass edge correlation .781 → .893). For the layered model, modelling repeated absorption via the pigment reduced FLIP .05623 → .04705, PSNR rose 40.54 → 42.84 dB, linear Y MAE .03047 → .02072. 2.69 vs 2.90 s including differing temperatures. The one-sided alternative gave .05513 FLIP. See checks/pigment-bell.png. `python -m scripts.render_analysis.scheduling output/benchmark/checks/query-schedule-launch.json output/benchmark/tune-priority/rust-01 output/benchmark/tune-spread/rust-01 --exact` confirms increasing the batch from 2M to 6M preserved every pixel, increasing tracing throughput 1.605×. Shadow queries alone were exact, with no speed gain.
- `node scripts/check-native-motion.mjs $film output/benchmark/checks/auxiliary --kernels layered --modes production --samples 8,16,32,64` and `python -m scripts.render_analysis.feature_estimate output/benchmark/checks/auxiliary` estimated albedo error against the remaining disjoint samples. At eight per pixel, a local 5×5 filter with mixed-derivative noise detection cut RMSE 2.36 → 1.33 and 4.45 → 2.63 scaled by 255, while preserving ideal straight edges. Testing its GPU cost as a replacement for the more expensive feature filters. Release 48AB6853 includes that kernel, pending CLI exposure. Both clippy targets passed, along with 28 regular Rust, four geometry, the OIDN CPU test and 33 Python tests.

### 22:09 UTC · Moving guides and sequential trials

Discarded split, query and query-ordered. A 160 × 90 moving card caught the two known mismatches (72 and 3 pixels) in the previous release. It now runs as part of the native capability probe. The latest candidate passed the same control and all 56 raw guide comparisons, covering 10,321,920 pixels of the moving ball and the lever shot in both modes. Max absolute difference 0. See `checks/inputs-4/agreement.json` and `checks/film-revision.log`. Build 17e4c1b91f, kernel set 6be643670d. Use `cargo test --manifest-path renderer/native/Cargo.toml --release --locked --lib worker::moving_card_control -- --ignored --nocapture` and `node scripts/check-native-motion.mjs` with the film and a fresh output directory.

`node scripts/renderer-study.mjs swift-filter-8-optix swift-filter-8-oidn-fast swift-filter-8-oidn-quick swift-filter-8-oidn-balanced swift-filter-8-oidn swift-filter-8-oidn-spatial --run` on their respective builds. Four native UHD frames per variant. OIDN fast and balanced feature passes with high beauty return identical pixels in this test and in 18 HD frames. Balanced 3.66 s/frame, high 4.23, raw 3.02. The 5 × 5 custom estimator costs 2.97 s/frame and reduces guide noise but leaves objectionable speckling around the pips. Reject it for delivery. See `checks/{filter-4k,spatial-4k}.png`.

Screening the nonlinear substrate model against 512 spp. The independent integrated chart gives ivory sun error 0.087 → 0.070 stops, maple 0.051 → 0.053 and walnut 0.035 → 0.056. Uniform maple worsens from 0.001 to 0.057. Use actual film and spot checks on other machines before adoption. Run `cargo run --manifest-path renderer/native/Cargo.toml --release --example photometry --locked -- output/benchmark/checks/photometry/observations.json output/benchmark/checks/photometry/pigment.json --pigment`. Next commands use `node scripts/renderer-study.mjs detail-base-24-high detail-fine-24-high detail-priority-24-high detail-hold-24-high detail-queue-24-high detail-early-24-high detail-impact-24-high detail-cache-24-high detail-fine-32-high detail-queue-32-high detail-priority-32-high detail-queue-48-high fast-base-8-quick fast-priority-8-quick fast-impact-8-quick fast-queue-8-quick fast-hold-8-quick fast-early-8-quick fast-cache-8-quick fast-impact-8-spatial fast-priority-8-spatial fast-priority-8-high fast-impact-8-high --run`.
