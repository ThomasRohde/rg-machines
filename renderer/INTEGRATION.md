# RG Film integration for Cycles and Rust

Both renderers start with the same workshop download. Keep the existing eight-part reader and its geometry reproducible while the workshop adds new props. This note describes the tested release and a proposed path for the larger catalog. The expanded catalog is outside the released renderer.

## Which checkout does what

| Snapshot | Role | What to use |
| --- | --- | --- |
| `codex/rg-render` at `0087c7c` | Eight-part browser exporter and Blender Cycles worker | [Windows setup](README.md), [movie format](FORMAT.md) |
| `codex/rg-native-renderer` at `368a63c` | Adds the Rust OptiX worker on top of `0087c7c` | The same launcher plus `--backend rust`. See `renderer/native/README.md` and `renderer/native/ARCHITECTURE.md` in that checkout |
| Workshop `master` at `a68d29b` | Reference for integration planning | 80 kinds, including roller, chime and 70 additional props. This snapshot does not contain the new film exporter |

The first eight are marble, ramp, domino, lever, weight, pendulum, bell and support. They cover both spaces and all eight authored finishes. The later workshop can also author a straight-slope ramp. Simply checking kind names would miss that change. A legacy ramp with an omitted profile and zero bend keeps its eased path.

Use the same original `.rgfilm` on both backends. Give each backend and build its own output directory. Preserve the exact input bytes, checkout, assets, device and settings for a resume. A fresh export can differ in measured compute time or audio rounding even when its motion matches.

## Follow one frame

| Stage | Shared responsibility | Source in this checkout |
| --- | --- | --- |
| Record | Capture tick zero and every completed 240 Hz step of the same solve. Copy every fourth sample to the 60 Hz preview. Bound allocation and preserve the preview-only fallback. | [Simulation](../src/physics/simulate.ts), [recording budget](../src/documents/recording.ts), [worker](../src/simulation.worker.ts) |
| Author | Resolve Director from the preview or save the Wide or Free view. Keep the 16:9 eye, target, focus, vertical FOV, shot times, speed, mute and scenery choices. | [Plan](../src/cinema/filmPlan.ts), [stage](../src/viewport/stage.ts), [Share controls](../src/ui/panels.tsx) |
| Pack | Render the stereo soundtrack once at the chosen speed. Validate matching poses, take metadata, bounded ZIP members, checksums, timings and PCM. | [Export](../src/exportScript.ts), [movie reader and writer](../src/documents/movie.ts), [take reader](../src/documents/format.ts) |
| Build | Resolve each body key to a fixed transform or a moving index. Construct local rail paths, surfaces, turned profiles and pip layouts from the design. | [Scene compiler](scene.ts), [layout](../src/physics/layout.ts), [profiles](../src/art/profiles.ts) |
| Dispatch | Write a private `job.json` and `job.f32` under the job’s staging directory. Add trusted local asset paths and the selected device. | [Launcher](cli.ts), [runtime](platform.ts) |
| Finish | Check and publish each image pair, then encode the numbered display frames and the exported audio. Validate the masters and viewing copies. | [Job ownership and receipts](job.ts), [encoders](encode.ts), [read-only verifier](../scripts/verify-render.mjs) |

The public container is **RG Film v1**. The two worktrees share the TypeScript reader and compiler. In the native checkout the worker payload also carries `contract: "rg-scene/1"`. The private payload contains machine-local paths and device choices. Construct it locally after validating the archive. Never accept a worker job or an executable path as a movie member.

For output index `i` at frame rate `F`, take time is `i × speed / F`. Stop after `ceil(duration × F / speed)` frames. The inclusive end sample supports interpolation and stills. Select the shot at the centre of exposure, then clamp every shutter time to that shot. Interpolate focus independently of eye and target. The mix is already at playback speed.

For `K` moving roots, sample `j` and key index `k`, read seven little-endian floats at byte offset `28 × (j × K + k)` in `job.f32`. These are absolute XYZ in metres and quaternion XYZW. Use a linear position and the shorter rotation arc. Static geometry retains the authored root transform. A moving root gets its recorded transform once, including a lever that rotates around an offset pivot.

| Boundary | Blender Cycles | Rust OptiX in the native checkout |
| --- | --- | --- |
| Scene input | [Worker](blender/worker.py) builds the scene with [Builder.body](blender/geometry.py) | `renderer/native/src/scene.rs` validates the private layout. `src/geometry/machine.rs` inside that crate builds body meshes |
| Axes | Convert Y-up to Z-up at the adapter. Position becomes (x, −z, y), write Blender’s WXYZ quaternion as (w, x, −z, y) | Retain workshop Y-up. Read position XYZ and rotation XYZW |
| Time | [Motion](blender/motion.py) applies camera and body samples | `renderer/native/src/motion.rs` evaluates the shutter, lens and projections. `worker.rs` runs the exposure |
| Output | Linear half-float EXR and one AgX display PNG | `renderer/native/src/color.rs` and `output.rs` provide the corresponding colour and file stages. Compare display images at matched times |

## Bringing the newer workshop across

No merge was applied. A Git merge simulation against `a68d29b` found the same seven conflicting paths for `0087c7c` and native revision `f92d9d5`. The later native revision `368a63c` added analysis and documentation. These are the decisions to make during a future integration.

| File | What to preserve from each side |
| --- | --- |
| `src/art/maps.ts` | Retain the newer toast texture and import the common pip table. Avoid a second pip definition. |
| `src/art/parts.ts` | Keep roller, chime, prop drawing and animated details. Use the shared bell and weight profiles and preserve local transforms. The roller calls `b.turn` in its own local frame and needs its offset inlay to show rotation. |
| `src/cinema/timeline.ts` | Keep the mechanism-aware shot rules. Use explicit runtime import extensions or a built Node module graph. Continue exporting the resolved edit from the preview. |
| `src/contracts.md` | Describe both the expanded design and event vocabulary and the separate movie clocks and limits. |
| `src/documents/format.ts` | Keep the new validators for attachments, tuning, gearing, chimes and signals alongside the bounded take reader and dense-track checks. Validate compatibility before any field could be discarded. |
| `src/physics/README.md` | Distinguish the new mechanism forces and event types from the pose recording and playback rules. |
| `src/physics/simulate.ts` | Preserve `PropWorld.step`, `world.step`, contact collection, `PropWorld.contacts` and the event cap. Capture one pose per completed solver step at the same state seen by preview playback. Compare every shared sample and event. |

A conflict-free file can still need changes. In particular, keep the newer browser library, Share panel, camera modes, thumbnail paths and gallery checks intact. Exercise the normal film, design and take exports as well as local rendering.

### Add a prop once, test it twice

1. **Check compatibility before export.** Compare the whole take to the support of the target reader, including kind, ramp profile, tuned dimensions, connections and signal types. For a future workshop with only the older renderer available, name unsupported parts in Share and retain the other export choices. Preserve the existing reader for v1 files. Version any change to the meaning of geometry, the archive schema or the private worker payload independently.
2. **Compile the visual geometry explicitly.** Start with `src/model.ts`, `src/physics/layout.ts` and the per-family files under `src/props/`. Match `src/art/props.ts` and `src/art/detail.ts` for visual detail. A collision solid can omit a visible surface. Transmit local rotations and repeated primitives in order. The current Blender builder indexes some shapes by tag, which would collapse repeated tags. Rust’s `Kind` and `Tag` are closed enums and its current `Shape` reads tag, position and size. Extend both adapters together.
3. **Prove two small additions first.** A roller tests a rotated cylinder on a straight ramp. A chime tests fixed geometry with tone bars, felt, a soundbox and a non-bell contact. Then cover a sliding or jointed multi-body prop and a detail driven by changing endpoints. For a rope or a signal-driven effect, derive its pose from recorded endpoints and events or store a bounded sampled channel. Never rerun the simulation inside a worker.
4. **Preserve sound and seeking.** Update `src/cinema/voices.ts`, the offline mix and the take validator together. Chimes and mechanism signals are distinct from bell hits. Test silent movies, actions with no hit, quarter speed, random seeks, cut-adjacent frames and a failed chain.
5. **Check both dependency graphs.** The newer layout, timeline and voices import catalog and mechanism modules. Keep the Node path independent of WebGPU, the DOM and Rapier. Include each transitive runtime dependency in [the package](../scripts/package-rg-render.ps1) and the renderer identity. Test the extracted ZIP offline. Keep the Pages build independent of both workers and all film outputs.

## Repeat the comparison

Use the [export steps](README.md#export-and-render) to save one script and close the browser. Run from each checkout with its documented setup and pinned Node on PATH. The following test uses the exact same absolute script path in both shells. Replace it with the path to your download.

```powershell
$film = (Resolve-Path "$HOME\Downloads\Breakfast Bell.rgfilm").Path
.\rg-render.cmd inspect $film
```

In the Cycles checkout, use a fresh output directory for the three test frames. These are output indices at 24 fps.

```powershell
.\rg-render.cmd render $film --preset cinema-hd --frames "14,42,56" --out "output\Check Cycles"
node scripts/check-projections.mjs $film "output\Check Cycles"
```

In the native checkout, build the Rust worker as described in `renderer/native/README.md`. Its CPU check evaluates the entire edit without starting a GPU render. For a matched visual comparison, use the same frame indices.

```powershell
node scripts/check-projections.mjs $film --native-cpu
.\rg-render.cmd render $film --backend rust --mode cinematic --preset cinema-hd --frames "14,42,56" --out "output\Check Rust"
node scripts/check-projections.mjs $film "output\Check Rust"
```

For the room use `202,354,600`. Include the exact return impact at `2018/240` take seconds and the camera at `23.8167` seconds as separate stills. Compare the projected centres at 1920 × 1080 within one pixel, positions within 0.00001 m and rotations within 0.00002 radians. A projected centre can sit behind a rail. Inspect the images for contact, occlusion, texture scale, glass and shutter motion as well.

**Observed at the revisions above.** The native checkout read all eight test movies and produced byte-identical scene descriptions to the eight-part compiler. Its CPU pose check against browser Three.js covered 4,008 output times at 24 fps, 67,848 moving-root samples and 20,507 in-frame projections. The maximum projected difference was below 0.000001 pixel. These checks cover geometry inputs, poses and cameras. They do not measure shading or Rust GPU performance.
