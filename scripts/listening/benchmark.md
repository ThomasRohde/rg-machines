# Studio Audio performance

Run the benchmark from the worktree root on Windows with the pinned Node version, a release worker, CPython 3.11+ and `psutil`. The inputs come from [the listening lab](README.md). Only `record.mjs` is needed to prepare the recordings if absent. Leave the existing lab files in place when comparing builds.

```powershell
cargo build --release --locked --manifest-path renderer/studio/Cargo.toml
& .tools/node_modules/node/bin/node.exe scripts/listening/benchmark.mjs
```

Set `RG_PYTHON` to an interpreter path if necessary. The report at `output/studio/performance/bench.json` contains the host, worker digest, settings, input and WAV hashes, cache identities, output frames, timing ranges and memory counters. All temporary input, exports and caches stay in an isolated subdirectory under `performance`. The benchmark never invokes the solver, video renderer or playback device.

## Measurements

2026-12-15 on Intel(R) Core(TM) Ultra 9 185H (22 logical processors, 31.43 GiB RAM), Windows kernel 10.0.26300, Node v26.15.0, CPython 3.13.7 and psutil 7.1.3. Release worker `d7dd410d638df222a83ca63a3d685dc5dc4dceb4a38e9f57dbb33f1adfee4d0d` used studio-1.0.0 defaults (automatic environment, room 65%, ambience 12%).

| Recording | Audio s | Events | Worker CPU s | Worker wall s | CLI cold s | CLI warm s | Worker peak MiB | Combined MiB¹ | Cache MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Three landing pads | 2.5 | 4 | 0.063 | 0.138 | 0.911 | 0.826 | 6.29 | 102.20 | 0.69 |
| Midnight in the Toy Shop | 4.6 | 38 | 0.453 | 0.574 | 1.644 | 1.140 | 10.05 | 110.31 | 1.26 |
| Four-row cascade | 4 | 408 | 2.250 | 2.548 | 4.011 | 1.147 | 8.09 | 114.30 | 1.10 |
| The Curtain Call | 13 | 84 | 1.750 | 2.074 | 4.090 | 1.332 | 18.02 | 125.50 | 3.57 |
| Across the Room | 27 | 458 | 1.344 | 1.472 | 3.641 | 1.386 | 30.30 | 148.32 | 7.42 |
| Held room (synthetic) | 240 | 458 | 5.375 | 6.238 | 7.486 | 1.566 | 188.91 | 307.21 | 65.92 |

¹ Estimated combined working set of the CLI and worker. Cold and warm times include export.

All 18 cache hits returned identical WAVs and preserved the cache entries. Together the six entries occupy 79.95 MiB. The cascade needed 1.67× the worker CPU time of Across the Room despite its shorter duration. The cold CLI exported the 240-second synthetic track at 32.06× real time.

## Method and limits

Each scene runs three times. Each trial first runs the Rust release worker on the desktop reader's score and poses, then launches two fresh CLI processes with `audio <file> --soundtrack studio --out <new.wav>`. The cold export starts with an empty private Studio cache. The warm export reopens the input and uses that cache. Both include Node startup, validation, hashing and file output. The OS file cache stays enabled. No process affinity or power settings change. This workstation had concurrent jobs during both runs. One-second system CPU samples reached 56% in the baseline run and 86% in the second. The 240-second case took 5.361–6.675 s in the worker and 7.353–7.569 s for cold CLI export. Small differences between runs are inconclusive.

Each trial checks 48 kHz stereo PCM24, exact frame and file lengths, identical SHA-256 across the direct worker, cold export, warm export, cached WAV and receipt, plus stable hashes across trials. A warm hit must explicitly report reuse and preserve the cache files' identities, sizes and modification times. The per-scene cache size counts the WAV and JSON receipt once, in logical bytes. Exported copies are excluded.

The helper reads Windows process creation/exit and user plus kernel CPU times with `GetProcessTimes`. `GetProcessMemoryInfo` gives the peak working set after each process exits. The CPU time and peak memory of an individual process exclude its children. For cold CLI launches a separate observer also samples Node and its children together, sleeping 5 ms between polls. This estimate can miss short peaks or count shared pages twice. The table shows median times and peak memory across the three trials. One MiB is 1,048,576 bytes.

The first five cases use the lab recordings unchanged. The synthetic **Held room** extends Across the Room with 33 seconds of its final pose, preserving all 458 events and the initial 27 seconds of 240 Hz motion. It passes through `checkedTake`, `filmPlan`, `makeFilm` and `readMovie` with the Original muted and Studio explicitly selected. This exercises the 60-second design limit at 0.25×, producing 11,520,000 stereo frames. It measures the longest output buffer. A scene that also approaches the event, body or trace limits can cost more. The four-row cascade tests short, concentrated impacts. The Curtain Call tests a longer mix of mechanisms with water and electrical traces.

## Quiet-tail check

A long rest exposed expensive arithmetic on tiny residuals in the room and mastering filters. Run `& .tools/node_modules/node/bin/node.exe scripts/listening/benchmark-tail.mjs` to recreate the four 20-second diagnostics in `output/studio/performance/tail.json`. These tests use the landing pads recording. One pair freezes the initial pose with no contacts. The other plays the four recorded contacts and then holds the final pose. Each pair runs with room gain at 65% and at zero.

The baseline worker (`e770f28b`) kept processing subnormal numbers. Clearing inaudible delay and filter states produced these single-run timings between the worker's progress messages. They are diagnostic wall times, subject to scheduling and pipe delivery.

| Scenario | Stage | Before (ms) | After (ms) |
| --- | --- | ---: | ---: |
| Idle, room 65% | Room | 37.83 | 41.97 |
| Four impacts, room 65% | Room | 1,822.84 | 47.11 |
| Idle, room off | Master | 99.34 | 107.39 |
| Four impacts, room off | Master | 582.68 | 97.17 |

In the full 240-second case, median worker CPU time changed from **24.344 s** to **5.375 s**. All ten WAV hashes matched across builds. The cache keys changed with the worker binary. Baseline reports for this run are `bench-before.json` and `tail-before.json` alongside the current measurements.
