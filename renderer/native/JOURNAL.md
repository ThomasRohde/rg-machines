# RG Native Renderer · implementation journal

## 14 December 2026 UTC

The [earlier experiment log](DEVELOPMENT.md) preserves the full history and reproduction commands through 01:36 UTC. See [installation](README.md), [architecture](ARCHITECTURE.md) and [the benchmark protocol](BENCHMARK.md) for the corresponding source.

- At 14:33 UTC on 13 December, forked the committed Blender implementation at `0087c7c4` into `codex/rg-native-renderer`. Both source checkouts and all existing exports remain untouched. Rehashed all eight copies in `output/benchmark/inputs`. The first small render overlapped an existing job and was discarded as a performance measurement. All comparison runs after that job finished use the exclusive worker guard.
- Rust owns the verified scene, material assignment, sampling, shutter transforms, GPU structures, denoising and frame delivery. CUDA C++ kernels use OptiX 9 and shader execution reordering on the RTX 4060 Laptop. OIDN runs on CUDA. Blender remains the default. Neither engine resimulates the film. The CPU camera check covers 4,008 scheduled frames across eight exports.
- Two fixes materially changed the study. Separating camera and continuation trace sites restored matching first-hit guides on moving objects. Using the radiance from the connected world node fixed a blue cast. Early timing and image results are retained separately. The direct coating tests subsequently reduced mean absolute error from 0.00348 to 0.00058 stops across seven finishes.
- The fresh 120-frame 1080p Cycles film took 2,100.585 seconds with delivery and verification. The 4K run is in progress, followed by higher-sample Room controls. The preliminary 40-frame HD trial took 18.34 s per frame for Cycles, 3.36 for one higher quality candidate and 1.00 for a temporal candidate. Those intervals omit setup and encoding. The glass insert, reflected lights and metallic edges remain the most important visual checks.
- Current research worker `1f18e34`, binary SHA-256 starting `08405625`. Run the remaining optical checks, compare the targeted suites, select defaults, freeze a compact worker, and verify on both complete films and the larger Room sequences. No final performance claim is based on the pilots.

### 01:42 UTC · Shot comparison and trial scoring

- `node scripts/verify-report.mjs output/benchmark/motion-review/index.html output/benchmark/checks/ui-shots-chrome chrome` passed. The browser independently checked the speedup arithmetic and worst-frame link in each of five intervals across the 28-frame HD pilot.
- `node scripts/renderer-study.mjs detail-base-24-high detail-scout-base-24-high fast-queue-8-quick --suffix=-ws --score --masks` verified existing measurements for four HD stills, eleven Room scouts and a second HD treatment with the CPU only. See checks/screen-direct-1.log, including the validation tests.

### 01:49 UTC · Independent decode and secondary comparisons

- Linked the per-encode verification and browser projection evidence to the report. The HD reference movies, 33 Room pairs and 84 motion pairs passed. An initial Chrome check found two indistinguishable panel selectors. After the fix, the complete headless check passed for the new camera and soundtrack section and for the secondary comparison panel (checks/audited-films2.log and more-films.log). 71 Python tests passed. Revalidated all 239 earlier experiment rows with the shared timing reader.
- The eleven-view Room control selected F380 by maximum FLIP in the initial comparison. With the corrected ambient node and the older pigment model (detail-scout-base-24-high-ws), parquet has an interior median luminance ratio of 1.0722 on F380, 0.9584 on F518. Look at viewing angles before changing surface colour. The other six export comparisons will use the selected standard worker. See the closing commands of BENCHMARK.md.

### 02:14 UTC · Fresh 4K Cycles delivery and original projections

- `node scripts/renderer-study.mjs baseline-4k room-ref512-hd room-ref512-4k --run`. Fresh 120-frame 4K Cycles delivery on the RTX 4060 Laptop GPU took 8,320.405 s. The mean, median and p95 intervals were 68.862, 68.131 and 79.604 s. Peak adapter use was 5,811 MiB. Thermal limiting appeared in 88.58% of telemetry samples. 31 gaps exceeded 3 s. Count only the observed 98.65% (72.406 Wh) and withhold the full energy estimate.
- `node scripts/audit-render-study.mjs $film output/benchmark/checks/first-baseline-4k.json output/benchmark/baseline-4k` passed. Mean encoded SSIM 0.994355 MP4 and 0.999817 ProRes with zero mix and strike offset. Ordinary Cycles against four 512-sample 4K stills measured SSIM 0.999123, FLIP 0.016226 and tiled LPIPS 0.002932.
- The strict audit against the original final Cycles film found 29 different recorded poses across F1,16,17,56,65. Both jobs separately passed the independent browser projection check. The explicit `--measure-projections` run measured at most 0.001030 pixel at 3840 × 2160, 1.49e-8 m, and 1.68e-7 rad. All frame times and cuts matched. None of the 120 PNG or EXR pairs was pixel identical. Mean absolute differences were 0.01943/255 in display space (peak 24.70 at F65) and 0.000161 in scene-linear RGB (peak 37.5 at F1). The old job contributes no timing. See BENCHMARK.md and checks/blender-preservation.json.
