# RG Film integration for Cycles and Rust

Use the same revision of the workshop exporter, shared CLI and both workers. Rust/OptiX is the primary development backend. Select it with `--backend rust`. Blender Cycles is the optional reference and remains the CLI default for compatibility. See [setup and backend selection](README.md), [RG Film versions 1 and 2](FORMAT.md) and [native implementation checks](native/INTEGRATING.md).

## Supported films

This checkout supports the [full workshop catalog](COVERAGE.md), including
straight, eased and switchback ramps. Match the renderer and workshop
revisions. Older readers can reject the expanded geometry vocabulary.

| Input | Playback |
| --- | --- |
| `.rgtake` | Use the saved design, events, traces and pose samples. Reconstruct the Director edit at 1× with scenery. Start silent or select Studio Audio. |
| `.rgfilm` | Keep the exact saved camera keys, playback timing, scenery choice and mix if present. Both film versions support geometry 1 and 2. |

The [compatibility check](../src/documents/filmSupport.ts) runs in Share,
during serialization, at import and before scene compilation. The compiler
uses the workshop's actual meshes and replay functions. The turned weight
retains its profile adapter. The browser caps simultaneous spotlight shadow
maps at four. Additional lights still illuminate the workshop. Both film
workers evaluate all the recorded beams and their occlusion.

The recording budget applies to moving bodies. When the run fits, the
workshop keeps both the 60 Hz preview and the 240 Hz poses from the
same solve. An installation with no moving bodies needs neither pose
stream. Water and circuit traces are independent of these poses.
For example, the tipping can and screw record two moving tracks and
a 15 Hz water trace. Reopening their ordinary Take file preserves
that trace and uses the available 60 Hz motion.

Use the same original `.rgfilm` on both backends. Give each backend and build its own output directory. Preserve the exact input bytes, checkout, assets, device and settings for a resume. A fresh export can differ in measured compute time or audio rounding even when its motion matches.

## Follow one frame

| Stage | Shared responsibility | Source in this checkout |
| --- | --- | --- |
| Record | Capture tick zero and every completed 240 Hz step of the same solve. Copy every fourth sample to the 60 Hz preview. Bound allocation and preserve the preview-only fallback. | [Simulation](../src/physics/simulate.ts), [recording budget](../src/documents/recording.ts), [worker](../src/simulation.worker.ts) |
| Author | Resolve Director from the preview or save the Wide or Free view. Keep the 16:9 eye, target, focus, vertical FOV, shot times, speed, mute and scenery choices. | [Plan](../src/cinema/filmPlan.ts), [stage](../src/viewport/stage.ts), [Share controls](../src/ui/panels.tsx) |
| Pack | Render the stereo soundtrack once with the approved edit timing. Validate matching poses, take metadata, bounded ZIP members, checksums, timings and PCM. | [Export](../src/exportScript.ts), [movie reader and writer](../src/documents/movie.ts), [take reader](../src/documents/format.ts) |
| Build | Resolve each body key to a fixed transform or a moving index. Construct local body meshes and profiles. Sample deforming surfaces, particles and lights in exposure order. | [Scene compiler](scene.ts), [layout](../src/physics/layout.ts), [profiles](../src/art/profiles.ts) |
| Dispatch | Write a private `job.json` and `job.f32` under the job’s staging directory. Add trusted local asset paths and the selected device. | [Launcher](cli.ts), [runtime](platform.ts) |
| Finish | Check and publish each image pair, then encode the numbered display frames and the exported audio. Validate the masters and viewing copies. | [Job ownership and receipts](job.ts), [encoders](encode.ts), [read-only verifier](../scripts/verify-render.mjs) |

The public container is **RG Film v1 or v2**. Both workers use the same TypeScript reader and compiler. The launcher selects the [private scene contract](FORMAT.md#internal-workshop-mesh-transport) for each recording. The private payload contains machine-local paths and device choices. Construct it locally after validating the archive. Never accept a worker job or an executable path as a movie member.

For output index `i` at frame rate `F`, a v1 film uses take time `i × speed / F`. Stop after `ceil(duration × F / speed)` frames. A [v2 edit](FORMAT.md#directed-time-in-v2) uses film time `i / F` and stops after `ceil(timing.duration × F)` frames. Apply the saved time map to each pose sample. Evaluate the camera, including vertical field of view, in film time. The inclusive end sample supports interpolation and stills. Select the shot at the centre of exposure, then clamp every shutter time to that shot. Interpolate focus independently of eye and target. The mix is already at playback speed.

For `K` moving roots, sample `j` and key index `k`, read seven little-endian floats at byte offset `28 × (j × K + k)` in `job.f32`. These are absolute XYZ in metres and quaternion XYZW. Use a linear position and the shorter rotation arc. Static geometry retains the authored root transform. A moving root gets its recorded transform once, including a lever that rotates around an offset pivot.

| Boundary | Blender Cycles | Rust OptiX |
| --- | --- | --- |
| Scene input | [Worker](blender/worker.py) builds the scene with [Builder.body](blender/geometry.py) | [Scene reader](native/src/scene.rs) validates the private layout. [Machine geometry](native/src/geometry/machine.rs) builds body meshes |
| Axes | Convert Y-up to Z-up at the adapter. Position becomes (x, −z, y), write Blender’s WXYZ quaternion as (w, x, −z, y) | Retain workshop Y-up. Read position XYZ and rotation XYZW |
| Time | [Motion](blender/motion.py) applies camera and body samples | [Motion](native/src/motion.rs) evaluates the shutter, lens and projections. [Worker](native/src/worker.rs) runs the exposure |
| Output | Linear half-float EXR and one AgX display PNG | [Colour](native/src/color.rs) and [output](native/src/output.rs) provide the corresponding colour and file stages. Compare display images at matched times |

## Maintaining the integrated workshop

The exporter and Cycles worker at `0087c7c` formed the base of the native renderer. The original comparison with the 80-kind workshop at `a68d29b` identified seven overlapping files. The later comparison with `master` at `5af97f8` used common ancestor `5c3000b` and found two more. The combined tree keeps the larger workshop as the authoring application. These are the boundaries to preserve when extending film coverage.

| File | What to preserve from each side |
| --- | --- |
| `scripts/verify-films.mjs` | Preserve workshop film checks and verify recorded cameras, poses and sound across both workers. |
| `vite.config.ts` | Retain workshop build rules and discover both TypeScript and MJS tests. |
| `src/art/maps.ts` | Retain the newer toast texture and import the common pip table. Avoid a second pip definition. |
| `src/art/parts.ts` | Keep roller, chime, prop drawing and animated details. Use the shared bell and weight profiles and preserve local transforms. The roller calls `b.turn` in its own local frame and needs its offset inlay to show rotation. |
| `src/cinema/timeline.ts` | Keep the mechanism-aware shot rules. Use explicit runtime import extensions or a built Node module graph. Continue exporting the resolved edit from the preview. |
| `src/contracts.md` | Describe both the expanded design and event vocabulary and the separate movie clocks and limits. |
| `src/documents/format.ts` | Keep the new validators for attachments, tuning, gearing, chimes and signals alongside the bounded take reader and dense-track checks. Validate compatibility before any field could be discarded. |
| `src/physics/README.md` | Distinguish the new mechanism forces and event types from the pose recording and playback rules. |
| `src/physics/simulate.ts` | Preserve `PropWorld.step`, `world.step`, contact collection, `PropWorld.contacts` and the event cap. Capture one pose per completed solver step at the same state seen by preview playback. Compare every shared sample and event. |

Keep the newer browser library, Share panel, camera modes, thumbnail paths and gallery checks intact. Exercise the normal film, design and take exports as well as local rendering.

### Add a prop once, test it twice

1. **Check compatibility before export.** Compare the whole take to the support of the target reader, including kind, ramp profile, tuned dimensions, connections and signal types. Name unsupported parts in Share and retain the other export choices. Preserve the existing reader for v1 files. Version any change to the meaning of geometry, the archive schema or the private worker payload independently.
2. **Share the visible construction.** Define the kind in `src/model.ts`, its dimensions and mounts in the catalog and its bodies in `src/physics/layout.ts` or `src/props/`. Construct the final surfaces in `src/art/`. Check their pivots and clearances against the colliders. Bind every visible mesh to a body key in the [scene compiler](scene.ts). Use [mesh sections](mesh.ts) for repeated parts, nested transforms, particles and flexible geometry.
3. **Record each state needed for replay.** For a moving mechanism, derive geometry from the recorded body poses and events or store a bounded sampled channel. Include contact transitions and the extremes of every variant. Run [catalog construction](../tests/catalog-variants.test.ts), [inventory](../src/documents/coverage.test.ts) and family-specific tests. Check matched frames in the workshop and both workers before updating the ledger. Rendering never starts a new solve.
4. **Preserve sound and seeking.** Update `src/cinema/voices.ts`, the offline mix and the take validator together. Chimes and mechanism signals are distinct from bell hits. Test silent movies, actions with no hit, quarter speed, random seeks, cut-adjacent frames and a failed chain.
5. **Check both dependency graphs.** The newer layout, timeline and voices import catalog and mechanism modules. The Node compiler can use Three.js objects without creating a graphics device, DOM or Rapier world. Include each transitive runtime dependency in [the package](../scripts/package-rg-render.ps1) and the renderer identity through [the shared source list](shared-sources.json). Test the extracted ZIP offline. Keep the Pages build independent of both workers and all film outputs.

## Repeat the comparison

Use the [export steps](README.md#export-and-render) to save one script and close the browser. For this comparison only, set up both workers in the same checkout. Run from the repository root with the pinned Node on PATH and adjust the download path as needed.

```powershell
$film = (Resolve-Path "$HOME\Downloads\Breakfast Bell.rgfilm").Path
.\rg-render.cmd inspect $film
```

For Cycles, use a fresh output directory for the three test frames. These are output indices at 24 fps.

```powershell
.\rg-render.cmd render $film --backend blender --preset cinema-hd --frames "14,42,56" --out "output\Check Cycles"
node scripts/check-projections.mjs $film "output\Check Cycles"
```

The [Rust worker](native/README.md) CPU check evaluates the entire edit without starting a GPU render. For a matched visual comparison, use the same frame indices.

```powershell
node scripts/check-projections.mjs $film --native-cpu
.\rg-render.cmd render $film --backend rust --mode cinematic --preset cinema-hd --frames "14,42,56" --out "output\Check Rust"
node scripts/check-projections.mjs $film "output\Check Rust"
```

For the room use `202,354,600`. Include the exact return impact at `2018/240` take seconds and the camera at `23.8167` seconds as separate stills. Compare the projected centres at 1920 × 1080 within one pixel, positions within 0.00001 m and rotations within 0.00002 radians. A projected centre can sit behind a rail. Inspect the images for contact, occlusion, texture scale, glass and shutter motion as well.

**Historical validation.** Native revision `368a63c` read all eight test movies and produced byte-identical scene descriptions to the eight-part compiler. Its CPU pose check against browser Three.js covered 4,008 output times at 24 fps, 67,848 moving-root samples and 20,507 in-frame projections. The maximum projected difference was below 0.000001 pixel. These checks cover geometry inputs, poses and cameras. They do not measure shading or Rust GPU performance.

## Catalog image regression

On a Windows workstation with the browser dependencies, both OptiX
workers and FFmpeg set up, run these checks from the repository root.
Use a fresh output directory with an existing parent.

```powershell
node scripts/check-catalog-workers.mjs output/wish-check
node scripts/check-catalog-workers.mjs output/sponge-check --wicking
node scripts/check-catalog-workers.mjs output/lamp-check --circuit
node scripts/check-catalog-workers.mjs output/relay-check --relay
node scripts/check-catalog-workers.mjs output/drive-check --actuators
node scripts/check-catalog-workers.mjs output/cableway-check --cableway
node scripts/check-catalog-workers.mjs output/crossings-check --crossings
node scripts/check-catalog-workers.mjs output/scenery-check --scenery
node scripts/check-catalog-workers.mjs output/titles-check --titles
node scripts/check-catalog-workers.mjs output/gallery-check --gallery
node scripts/check-catalog-workers.mjs output/spot-check --spotlight
node scripts/check-catalog-workers.mjs output/bell-check "examples/Breakfast Bell.rgfilm" 0,14,42,56,95
```

The first command exports Make a Wish in the browser and renders seven
matched close-ups at 640 × 360. It counts pixels in fixed regions to
check the flame against the sky, reflected light on the wax, the loaded
paper, airborne slips and empty drum. The second exports The Thirsty
Sponge and checks a wet front on changing geometry in a scene with
no rigid tracks. The third exports A Little Light and checks both
edges of the filament pulse, the pressure pad and the battery gauge.
The fourth exports The Holding Field and measures both transitions
across the silver contacts and the pole colour after discharge.
The fifth exports The Night Porter to check plunger travel, the switch,
the buzzer and crank motion. The sixth exports Night Mail to check the
release of a loaded trolley and the descent of a lift counterweight.
The seventh exports The Crossing. It measures the narrowing gap over a
bridge pad and the frame when the latch withdraws from under the hatch.
The eighth exports The Little Waltz. It measures the opening between
velvet panels and follows a red scarf across the revolving stage.
The titles check follows a clapper and cord as READY turns into ACTION!
The gallery check looks behind the scenery and verifies that a hidden
bench casts no shadow across the sign. The spotlight check measures a
partly blocked cone, a card beyond its reach, three reflector rings at
full and partial power, cutoff and the moving mirror faces.

Each fixture compares native playback with sparse seeks. The last command
uses a supplied film and frame list. All commands compare the camera
and projected centres with the browser and record mean absolute RGB error
per frame in `comparison.json`. Frame numbers use a 24 fps output clock
and zero shutter. The images stay in each worker's `frames` directory
for visual inspection. These hardware checks are separate from Vitest.

To check rigging on a moving attachment, export both versions of
Raising the bridge. In the first film watch the hanging weight,
the lower block travelling with the deck, then the full path back
to the head. In the second the drum winds the span up directly.
The last shot includes the support and both ends of the line.

```powershell
node scripts/catalog-export.mjs tackle-test output/tackle.rgfilm drum-test output/drum.rgfilm
node scripts/check-catalog-workers.mjs output/tackle-check output/tackle.rgfilm 0,1,3,7,8,9,10,12,15,20,29,30,31,47
node scripts/check-catalog-workers.mjs output/drum-check output/drum.rgfilm 0,1,2,3,5,6,8,11,20,28,29,31,47
```

For an end-to-end pump test, export the four-part fixture in a
browser and check both workers on the original Director edit.

```powershell
node scripts/catalog-export.mjs uphill-test output/uphill.rgfilm
node scripts/check-catalog-workers.mjs output/uphill-check output/uphill.rgfilm 0,6,16,24,31,34,41,57,65,75,82,86,90,107
```

Look for a stationary nozzle as the can tips, a level surface
behind the sight glass, and water rising between the screw flights.
After the inlet draws air, the last pockets should continue toward
the head. Check the tail of the jet and the clear grate at the end.

### Workshop grain

Porous sections of a mesh job (scene 2 through 6) share one optional
`job.grain` tile. A `porous: true` section uses its original UVs with
repeat sampling. The compiler copies the seeded 256 × 256 sRGB RGBA8
palette data in increasing V order. The workers check its exact length
and multiply by the linear pigment. Jobs without this flag need no
tile. Films still contain only designs, recorded motion, shots and mix.

### Check a packaged renderer

Use an extracted local build you trust. This test imports modules from
both the checkout and the package. Point it at the folder containing
`renderer/scene.ts`, either the CLI root or the desktop `Runtime` folder.
Supply one or more RG Film or recorded take paths. No GPU is required.

```powershell
node scripts/check-catalog-package.mjs "output/RG Render" "examples/Breakfast Bell.rgfilm" "examples/Across the Room.rgfilm"
```

The check compares SHA-256 digests of the imported motion, camera edit,
sound, events, design and compiled scene, including the binary geometry,
light, grain and deformation streams. It requests a nonsequential set
of times with a repeated exposure. The package test in Vitest does this
outside the checkout with only the declared dependencies. Use the
hardware check above to validate how the workers display the result.
