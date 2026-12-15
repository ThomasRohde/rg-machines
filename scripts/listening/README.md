# Studio Audio listening lab

Open `output/studio/lab/index.html` in a current desktop Chrome or Edge. It works directly from disk. Keep its neighboring folders together. There is no preview server, browser synthesis, remote font, analytics request or player dependency. The two optional movie links point into the sibling `movies` folder.

## Listening

Start with **Midnight in the Toy Shop**. Press **Space** and switch between **A** (Original) and **B** (Studio). **L** loops the current take. **M** toggles loudness matching. Click or drag either waveform to seek. Left and right move a quarter second. Square brackets move between recordings. **A pendulum and a bell** adds **C** for the same Studio synthesis in the larger room. Compare the tails of the three strikes. Download links under the meters give the unmodified WAV files.

The 23 scenes stay in a fixed order. Links can include a recording identifier, for example `index.html#funnel`.

| Listening focus | Recordings | What to listen for |
| --- | --- | --- |
| Complete machines | `toy`, `breakfast-bell`, `room`, `curtain` | Timing of mechanical releases, changes of listening perspective, quiet detail in busy passages |
| Material interactions | `drops`, `glass`, `steel` | Three landing surfaces, then marble runs with identical track geometry and stop timing |
| Sustained motion | `funnel`, `turns`, `roller` | Four turns on a brass cone and a distinct exit, loop and spiral, rolling cylinder and tuned bar |
| Density and rest | `domino`, `cascade` | Six tiles settling into quiet, then four overlapping lines of 18 |
| Resonant objects | `striker`, `music` | Repeated bell strikes in two spaces, overlapping percussion, a kalimba and a music box |
| Mechanical motion | `clock`, `wire`, `spring`, `pencil`, `breakfast` | Clockwork winding down, pulley load, wire and spring response, household mechanisms |
| Traces and signals | `water`, `wind`, `wish`, `power` | Flow, wheel and float timing, fan and shutter, bellows, reed switch, motor and buzzer |

## Where the sound comes from

The two films reuse the exact embedded Original stereo PCM. Raw takes do not contain a soundtrack. Their gallery Originals come from the workshop's `renderAudio` and `pcm16` operating on the reopened take, with the same Director edit at 1× as the desktop reader. Both engines consume identical recorded contacts and motion. The workshop generates the new test recordings once. Only the fixture builder imports the solver. Subsequent synthesis, playback, comparison and verification do not solve the machine again.

The test harness uses the supplied Midnight recording byte for byte and validates its SHA-256, 11 parts, 17 motion keys, 18 signals, 20 impacts and 4.6-second clock. The Curtain Call is the repository's existing recording. Breakfast Bell and Across the Room are the repository's example films. Rolling Chime uses the existing JSON design. The other scenes use the workshop collection or purpose-built small rigs. Only the profiling time in new fixtures is zeroed for reproducibility. Workshop stills come from `Sculpture` and `dress` sampled at the documented times in `scenes.mjs`. Selected close-up views affect the cover artwork only. All audio is procedural. This collection adds no third-party samples or artwork.

## How to reproduce

Use the repository's pinned Node and installed dependencies, including Vite and Playwright, a local Chrome or Edge, and FFmpeg with the `ebur128` and `ametadata` filters. Set `RG_FFMPEG` if FFmpeg is outside PATH. Start in the worktree root. Building Studio uses the existing Rust toolchain and the crate lockfile.

```powershell
$node = '.tools/node_modules/node/bin/node.exe'
cargo build --release --locked --manifest-path renderer/studio/Cargo.toml
$env:RG_MIDNIGHT = Join-Path $HOME 'Downloads/Midnight in the Toy Shop.rgtake'
& $node scripts/listening/record.mjs
& $node scripts/listening/portraits.mjs
& $node scripts/listening/verify-fixtures.mjs
```

The two builders use headless browser sessions with locally bundled workshop code. They accept scene identifiers to update only selected examples after the initial build. If the reference take is unavailable, `record.mjs --workshop-toy` explicitly requests a new recording from the built-in Midnight design. Its provenance is different and cannot count as a reference-file regression.

For subsequent Studio changes, keep the recordings and cover art. Run only these commands.

```powershell
& $node scripts/listening/studio.mjs
& $node scripts/listening/gallery.mjs
& $node scripts/listening/coverage.mjs
& $node scripts/listening/verify-sync.mjs
& $node scripts/listening/verify-gallery.mjs
```

`studio.mjs` uses the ordinary audio CLI with a dedicated cache in `output/studio/lab/checks/cache`. It accepts a subset of recording identifiers and `--regenerate`. Each output replaces the old example only after successful export. A worker change requires refreshing every example. The gallery builder rejects mixed binaries, stale recordings and modified Studio WAVs. It includes local MP4 links when files exist at `output/studio/movies/<id>.mp4`.

Set `$env:RG_BROWSER = 'msedge'` to exercise a second browser and run `verify-gallery.mjs` again. The default is Chrome. Only the gallery folder and optional movies are needed for listening. The build toolchain is unnecessary on a listening machine.

The raw Midnight take works directly in Studio's audio workspace. For a movie example, render the checked Breakfast Bell film using [the Studio CLI](../../renderer/studio/README.md) and copy the verified MP4 to `output/studio/movies/breakfast-bell.mp4` before rebuilding the gallery. The separate [benchmark](benchmark.md) measures worker time, peak memory and warm cache reuse.

`coverage.mjs` generates `output/studio/coverage.html` and copies the checked JSON alongside. Search by object, material or model, then open a row for acoustic inputs, variants, tests and links. The gallery records the parts present in a scene, independent of whether every part was excited.

## Comparison and checks

Both 48 kHz buffers start on the same AudioContext clock at the same integer sample offset. A short complementary gain transition switches sources while their clocks continue running. Seeking stops the old nodes and starts the complete tracks from the new offset. A local script per recording carries the exact WAV bytes because file URLs do not offer reliable cross-file fetch. The verification script compares their SHA-256 digests with the downloadable files.

The lab measures integrated loudness using FFmpeg EBU R128 metadata. Its true peak comes from the same meter with intersample peak measurement enabled. Match loudness chooses a shared target of at most −23 LUFS, allowing at most 9 dB of lift and 1.6 dB of measured true-peak headroom before the listener's volume control. Each file gets one constant trim. Tracks below the absolute gate use a −120 sentinel and zero trim. The builder measures the files again with those gains applied. The web meters always describe the untrimmed source. Stereo correlation is the normalized left/right dot product over the complete file. Waveforms show square-root-scaled stereo peak envelopes at one shared scale for the recording.

| Local output | Contents |
| --- | --- |
| `recordings.json` | Source digests, input provenance, recorded actions, clock and edit |
| `studio.json` | Studio engine version, worker digest, settings, recording and WAV digests |
| `measurements.json` | Per-file sample counts, gain, source and matched measurements, channel correlation |
| `checks/*-gallery.json` | Browser and worker version, decoded tracks, synchronization and level checks |
| `checks/sync.json` | Recorded-event timing, detected attacks and isolated masked contributions |
| `checks/*.png` | Desktop, mobile and acoustic comparison captures |
| `original/`, `studio/` | Standalone PCM16 workshop WAVs and PCM24 desktop masters |

The browser check uses a fresh offline profile. It verifies synchronous starts, decoded frame counts, applied gains, repeated switching, both Studio spaces, seeking, looping, natural completion, missing-data recovery and responsive layouts. It runs with browser output muted. These are engineering checks. Assess naturalness and personal preference by listening.
