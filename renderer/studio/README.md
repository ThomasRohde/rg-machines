# Studio Audio

Studio is an optional, local soundtrack for RG Render. The recording fixes what happens and when. A separate Rust process synthesizes the machine, places it in a stereo space and writes one 48 kHz, 24-bit lossless master. The web workshop keeps its own real-time voices. No samples, impulse responses, model weights, plug-ins or online services are needed.

## Choose a soundtrack

Open a film or take in RG Render. In **Studio Audio**, select **Studio**, then **Generate soundtrack**. Open **Listen & tune** for independent playback, waveform seek, level-matched A/B, room choices and export. The A/B buttons change the monitor only. Use the top row to choose what goes into preview, the movie and **Export WAV**. Click **Reset** to return to the defaults. **Regenerate soundtrack** ignores a good cache entry for this request. A cancelled job can be retried.

| Choice | Source | Lossless export |
| --- | --- | --- |
| Original | Embedded workshop recording, selected by default when available | Original 48 kHz stereo PCM16 bytes |
| Studio | Recorded poses, contacts, signals, trace changes and camera edit | 48 kHz stereo PCM24 |
| Silent | Default for an intentionally muted film or a raw take | No audio stream |

Studio requires an explicit selection. The desktop remembers the last 32 choices by input digest. A raw take has no Original. It uses the Director at 1× and can open for audio alone if the workshop reader accepts it while its visual adapter is pending. The existing film reader still governs film compatibility.

**Follow film** picks the tabletop or room. **Room** adjusts early reflections and late reverberation together (65% initially). **Ambience** is an independent, low-level noise floor (12%). Set Ambience to zero to keep just the machine and its reflections. Set both to zero to hear direct machine sound including vibration in the support. These are source controls. Lowering a level changes the master and may change its programme gain.

## From the command line

The Windows portable app includes `rg-render.cmd`, pinned Node, the worker and its runtime. In a source checkout install locked dependencies and run `.\scripts\setup-rg-render.ps1 -Studio -AudioOnly`. Add `-Offline` if Node and Cargo inputs are already present. An extracted sidecar built with `-WithStudio` accepts `-AudioOnly -Offline` with the pinned Node installed. Rendering pictures also requires the chosen image backend and FFmpeg. Use fresh output filenames.

```powershell
$film = '.\examples\Breakfast Bell.rgfilm'
if (Test-Path '.\Runtime\examples\Breakfast Bell.rgfilm') {
  $film = '.\Runtime\examples\Breakfast Bell.rgfilm'
}
.\rg-render.cmd audio $film --soundtrack original --out 'Original.wav'
.\rg-render.cmd audio $film --soundtrack studio --status
.\rg-render.cmd audio $film --soundtrack studio --out 'Studio.wav'
.\rg-render.cmd audio $film --soundtrack studio --environment room --room 65 --ambience 0 --listen
.\rg-render.cmd audio $film --compare --at 0.6
.\rg-render.cmd audio $film --soundtrack studio --regenerate
.\rg-render.cmd preview $film --backend rust --soundtrack studio --out 'Studio preview'
.\rg-render.cmd render $film --backend rust --mode cinematic --soundtrack studio --out 'Studio film'
.\rg-render.cmd render $film --backend rust --fps 29 --frames 55-60 --clip --soundtrack studio --out 'Studio excerpt'
```

With a raw recording use `inspect <take> --audio-only` or `audio <take> --soundtrack studio`. Valid acoustic flags are `--environment auto|table|room`, `--room 0..100` and `--ambience 0..100` with Studio selected. Use `--soundtrack silent` for video without a stream. The audio subcommand defaults to Original. `--status` only inspects the cache. With no export path, a successful synthesis still populates it.

On Windows, `--listen` plays the requested track. `--compare` needs a film with Original. A selects Original, B selects Studio, Space toggles and Q stops. The initial `--at` is in movie seconds. The monitor uses one 48 kHz stereo cursor and 10 ms fades. Monitor gain can reduce the louder source without changing either master. WinMM receives a 16-bit listening copy. The gallery uses a different, independently checked playback gain for comparing quiet recordings.

## From take to pressure signal

1. **Read once.** [The audio bridge](../audio.ts) reuses the film reader, raw workshop validator, camera evaluator, body and outlet definitions. It builds a private JSON score and passes the recorded little-endian Float32 positions and orientations in a separate buffer. There is no new user-facing format. No simulation runs here.
2. **Interpret the recording.** [The clock](src/timeline.rs) validates the projected data, groups body tracks by part and maps events to absolute integer sample positions. Body indices distinguish pieces of one assembly. Water levels and circuit state remain separate traces.
3. **Identify the objects.** [Body profiles](bodies.tsv) and [materials](materials.tsv) set nominal dimensions, resonance, decay, construction, motion and contact behaviour. These are physically informed starting values. The object can be a coated assembly, with a different mechanical core and contact face. Size, geometry, attachment, mass and material alter the response. A stable part seed fixes modal character. A different excitation seed varies the contact texture on each strike.
4. **Strike both participants.** [Impact synthesis](src/impact.rs) separates a finite pressure pulse from vibration. Impulse, effective mass and compliance influence amplitude and contact time. Higher partials on soft contacts lose energy. Local strike coordinates weight inharmonic modes. The nearest two moving pieces distinguish neighbouring dominoes in one row. Sub-millimetre contact detail and unsupported constraint forces are inferred. Support radiation belongs to the machine.
5. **Sustain contact.** [Rolling](src/rolling.rs) follows the solver's roughly 70 ms contact observations with surface grains traversed by distance. Recorded translation, angular change, slip and acceleration shape pressure, roughness and patches of vibration. Missing observations, flight and rest release the contact. Spiral and funnel response depends on the supporting shape. [Mechanisms](src/mechanism.rs) translate actual shaft travel, axle speed, load and cable movement into friction and tooth or joint passages.
6. **Trigger specialized sources.** [Signals](src/special/signals.tsv) distinguish audible actions from motion already covered or intrinsically silent markers. Notes carry resonator state across repeated strikes. Flow follows available volume, route and receiver height. Switching, motor movement and a buzzer have separate causes. See [instruments, air, power and water](SPECIAL.md) for individual designs and limits.

### Marbles on wooden ramps

On maple, walnut and lacquered red ramps, [the marble contact model](src/rolling/wood.rs) places small fibres and larger ridges along the run. As the marble speeds up it crosses more of them each second. Spin brings a small surface irregularity back into contact once per turn. The recording supplies the motion and support intervals. The fine grain is synthesized deterministically.

A change in compression excites short resonances in the ball and plank. The plank responds to changes in pressure so a slowly shifting load cannot drive a sustained rumble. Coupling to each resonance varies with distance. [Agarwal et al. (DAFx 2021)](https://dafx.de/paper-archive/2021/proceedings/papers/DAFx20in21_paper_33.pdf) informed the nonlinear contact and position-dependent response. The separate impact model still places the stop and rebounds on the recorded clock.

## Perspective and environment

[The listener](src/space.rs) starts near the stage centre, estimated from median object positions and the 90th percentile extent. The film controls up to 51% of the offset from this position and 34% of the stereo axis before normalization. The camera is sampled at 30 Hz in the shot clock, which uses film seconds in v2 and take seconds in v1. A roughly 150 ms filter in playback time keeps editorial cuts from swinging the whole room. A fixed microphone would miss close-up detail. A fully camera-bound position risked large pan reversals and exaggerated changes in distance. The hybrid is a design choice.

Direct sound has equal-power panning, bounded distance attenuation and separate ear filters for focus, distance and coarse shadows. Large authored supports, books, tanks, signs, pegboards and batteries approximate screens. The direct signal stays on its event sample. Six mirrored sources estimate the first reflected paths. Delay uses excess distance at 343 m/s, crossfading fixed taps as objects move. A continuously swept delay would create pitch changes on camera cuts.

[The room](src/room.rs) diffuses these arrivals with short all-pass stages and an eight-line orthogonal feedback delay network. Nominal low-band decay to −60 dB is 0.42 s on the table and 0.84 s in the room. High frequencies decay faster. A separate seeded, filtered, gently varying stereo layer supplies room tone after programme gain. With Ambience off, an idle machine can reach digital silence. The environment is an approximation based on the layout and scale. The model uses approximate boundaries and decay times.

## Timing and mastering

- [RG Film v2](../FORMAT.md#directed-time-in-v2) maps each hit to a sample at `round(48000 × filmTime)` for every traversal. A hold does not fire an additional hit on release. The master has `ceil(48000 × timing.duration)` stereo frames. The listener follows the film camera. Source motion and excitation come from the original recording.
- [Natural and Physical](src/retime.rs) apply to individual voices before room reflections and mastering. Natural places strikes on the film clock and lets them ring at their original pitch. Sustained motion uses short overlapping, waveform-matched grains. Physical samples the source waveform at the local playback rate, so a bell drops an octave at 0.5×. Sustained motion pauses on holds, with short edge fades to avoid clicks. Original always plays the workshop's saved mix.
- In version 1 a hit at recorded time `t` starts at sample `round(48000 × t / speed)`. The master has `ceil(48000 × duration / speed)` stereo frames. The original timestamp precision and recorded pose sampling are the lower bound on accuracy. A sound with a soft attack can cross a measurement threshold later.
- The v1 speeds 0.25×, 0.5×, 0.75×, 1×, 1.5× and 2× share the same clock. Changing speed moves strikes, flow changes and mechanical travel. A bell retains its authored pitch and rings for the same acoustic time. Rotation and tooth passage follow the played trajectory. Speed changes therefore affect rhythm and may change how tails overlap. There is no resampling of a premixed Studio track.
- A zero-based `--frames a-b --clip` slices the *completed* track from `round(a × 48000 / fps)` to `round((b+1) × 48000 / fps)` exclusive, capped at the master end. Using absolute boundaries avoids one-sample drift. This retains earlier excitation, room decay and the whole-programme gain. Seeking uses the same master. Effects end with the recording, with a short terminal fade. The last video frame can span the last fractional interval.
- [The master](src/master.rs) uses floating-point stereo and double-precision recursive filters where needed. A 27 Hz high-pass controls rumble. Gated, K-weighted programme loudness informs a single gain towards −22 LUFS, with at most 24 dB lift and a transient cap. Stereo-linked local protection uses 4 ms of look-ahead and 36 ms of release. Air is added separately. A 4× interpolated peak check trims to 0.835 before seeded triangular dither and final PCM24 quantization. Independent meters can differ slightly. Sound is never normalized per object.
- A Studio [movie](../encode.ts) contains AAC in MP4 and PCM24 in ProRes 422 HQ. The Original master retains PCM16. Verification compares the decoded track against the **selected** source, including exact lossless samples. Check onset timing separately against the recording. A source comparison between the two engines would conflate synchronization with timbre.

## Determinism, bounds and recovery

The locked CPU worker has no dependency on GPU, picture dimensions or frame rate. The measured workload fits a local CPU. Sequential accumulation in a stable order also keeps repeated generation reproducible. Dense timelines use one shared mix and finite work buffers by body or note. Storage scales with poses, events and programme duration. The loader checks dimensions, part counts, trace shape, sorted events, sample sizes, finite numbers and references before synthesis. A real-time voice budget would discard independent contacts.

The normal cache is `%LOCALAPPDATA%\RG Render\Studio Audio\v1`. Set `RG_STUDIO_CACHE` to an absolute test directory to isolate it. A Studio entry includes the engine version, worker digest, score, recorded Float32 poses, speed, any directed time map and sound treatment, environment, room, ambience, camera mode and actual camera edit. Original uses its own PCM digest. Picture quality, dimensions and sampling are excluded. WAV length, format and SHA-256 must agree with the receipt. An identical request on the same supported build produces identical WAV bytes. Rebuilding the executable can intentionally invalidate existing entries.

A private temporary directory isolates generation. A cancelled or incomplete WAV cannot pass as a cache hit. Known stale generation files are recoverable after 24 hours. An error is reported to the requesting application. Studio never falls back to Original. Exports are independent copies and refuse existing destinations. Cached completed tracks stay on disk for reuse. To reclaim them with RG Render closed, remove only the corresponding WAV and JSON in the audio cache. This does not change the take.

## Audit and reproduction

- [Research and milestone ledger](PLAN.md) · [tuning log](LISTENING.md) · [mechanism notes](SPECIAL.md)
- [Machine-readable acoustic coverage](coverage.json) · [materials](materials.tsv) · [part models](bodies.tsv)
- [Desktop operation](../../desktop/rg-render/README.md) · [listening lab and synchronization](../../scripts/listening/README.md) · [benchmarks](../../scripts/listening/benchmark.md)

In a full source checkout, use `cargo test --release --locked --manifest-path renderer/studio/Cargo.toml`, then build the release worker, set `RG_REQUIRE_STUDIO=1` and run the Vitest suite. [The inventory check](../../tests/studio-coverage.test.ts) compares the actual workshop, mechanisms, finish recipes and visual inventory. When extending the workshop, review the profiles and validation cases first. With `RG_WRITE_AUDIO_MATRIX=1` the coverage test rewrites the JSON for review. Clear that variable and rerun the test. The listening report generator reads only the checked JSON and scene index.
