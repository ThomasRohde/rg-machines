# RG Film versions 1 and 2

An RG Film is the recorded instruction set for a single edit. The workshop owns the design, run, shots and mix. RG Render owns geometry construction, lens evaluation, lighting, image sampling and encoding. The renderer never runs Rapier.

**Version 2** keeps the recorded performance intact. It stores a resolved edit in film seconds, with a separate mapping to recorded time. The same file can play in the workshop, Rust/OptiX, Blender Cycles and RG Render Desktop. Editable direction choices stay in the workshop and its direction file. **Version 1** films remain playable at their saved constant speed.

See [catalog coverage](COVERAGE.md) for individual adapters and review results.

### Workshop scenery

The private scene may carry a room `gallery` with the back and side wall
positions and the step below the parquet. These coordinates move the
cabinets, bench and skirting clear of the entire usable surface. The aisle
is scenery. The colliders, surface list and original recorded poses are
unchanged. Jobs without this field use the original room dimensions.

A camera outside the set opens the near wall for its shot. Both workers
examine every eye key in that shot, including on a single-frame seek.
The walls still contribute light and shadow. A shot looking in through
the back also removes the bench and its contents from the lighting so
the legs leave no dark footprints in the aisle. The next cut gets its
own choice of walls.

### Internal workshop mesh transport

The CLI can also stage `rg-scene/2`. This adds ordered mesh sections to
selected bodies. Both workers read the same triangles constructed by
[the workshop](../src/art/parts.ts) with the locked Three.js runtime.
Each section of `job.mesh` contains vertex count × 8 little-endian floats
(position, normal, UV), followed by triangle count × 3 unsigned 32-bit
indices. The scene records finish, sRGB, roughness, counts and binding.
Rigid vertices are body-local. Flexible vertices are world-space.
For each scheduled exposure `job.flex` repeats the flexible vertex blocks
in section order at the frame centre. Rigid transforms retain shutter
sampling. Deformation currently has no intra-shutter blur.

Native motion jobs can include an indexed `exposures` list alongside
the output `frames`. It includes adjacent frames for the temporal filter
within the same shot, even on a seek or resume. Both animated streams
use this index. The worker reads a record when tracing the corresponding
exposure, including look-ahead frames. It excludes deforming surfaces
from rigid motion reprojection. Without the list, records follow
`frames` as before. Cycles uses this latter ordering.

The `clear` finish represents polished acrylic. Build both the inner and
outer surfaces with outward winding. Both workers trace reflections and
refraction with an index of 1.49 and a pale edge tint. Direct shadow rays
pass through rigid panes. The blue bulk absorption of a `glass` marble
does not apply to a clear guard.

A liquid section uses a refractive index of 1.333 and the sRGB
through-colour of its water layer. Shadow rays cross the fluid and
acrylic to test for solid obstructions. Flow, fill and overflow come
from the validated 15 Hz water trace in the take. Recorded signals
locate the opening instant within an interval. Wave crests and spray
are deterministic visual reconstructions. The trace stores volume
and rates, without individual particle trajectories.

A tipping can combines its recorded hinge pose with the recorded
fill fraction. The level is horizontal inside the tilted liner.
A screw combines its recorded angular travel with the change in
stored volume and measured discharge. Reconstruct the occupied
intervals along the three turns from the beginning of the take,
including for a partial render. The trace cannot distinguish
individual drops entering or leaving within a 15 Hz interval.
Retain the lower axle in older recordings by matching the original
initial height and adjusting the fixed fittings. Re-running a design
uses the current clearance above the work surface.

An overshot wheel or sponge uses `rg-scene/4`. Runoff can split or
disappear and a soaking sponge partitions the same skin into two
changing finishes. A section with `topology` has
no entry in `job.mesh`. The list gives the vertex and triangle counts
for each exposure. In its normal section slot in `job.flex`, write
world-space vertices and then the three unsigned indices per face in
the same binary format as a static mesh. A dry frame has two zero
counts and no payload. Cycles replaces the surface. OptiX reserves
three corners per triangle up to the workshop mesh's index capacity.
This bound is independent of the requested frames. The worker expands
the live faces and collapses unused corners at every frame. This keeps the
acceleration structure layout stable through seeks and filter look-ahead.
The recording itself still contains only poses, measurements and cues.

A fixed installation can have no moving keys. Its pose stream is empty.
Water and electrical installations select at least `rg-scene/3`, even
with just a coil of spare lead or a pack with an idle charge gauge.
It still has real geometry and can carry time-varying `job.flex` and
`job.lights` data. Both projection probes use fixed body origins for
these scenes. They do not insert any tracks in the recording.

For instanced meshes `rg-scene/3` stores a local prototype per tint.
Particles carry per-instance colours. Untinted assemblies retain their
named finish, including the brass of a tambourine. Each pair of discs
slides on a pin. Playback reconstructs their positions from the recorded
frame acceleration at the available sample rate, then interpolates between
samples. Standalone takes retain their original motion and events.

A detail with its own moving frame and constant geometry can use a
single instance. Its prototype stays in the detail's local coordinates.
The transform includes every parent up to and including the recorded
body. This keeps high-resolution turnings out of the per-frame vertex
stream. The travelling block and the two wheels of a tackle use these
frames, including an optional shank above a turned weight. The shank
keeps the sheave above the rotating load without moving the builder's
eye or adding a track. Cords still have independent vertex samples.

A flexible section with `instances` copies has just one prototype in
`job.mesh`. In place of a vertex block in `job.flex`, each copy carries
12 float32 values in column order (world X, Y, Z axes then translation).
All zeros hide one copy. Both workers expand the triangles, preserve the
UVs and use the inverse transpose for the normals. The memory limits
apply to the expanded geometry. This changes only the private staging
format, so existing RG Film and take files need no conversion.

Scenes with practical lights also write `job.lights` in exposure order.
Each light stores 12 little-endian floats per exposure. They describe its
world position, range (zero for unlimited), linear RGB times intensity,
half angle (zero for a point source), forward unit vector and penumbra
fraction. All positions are in metres. A switched-off light keeps its
slot with zero RGB. Effects include emitting surfaces and translucent smoke.

A lamp selects `rg-scene/5`. It can include all v4 data. A rigid
`filament` section carries an `emitter` pair of integers. The first
is the zero-based slot of a practical light in this job (0–511).
The second is a radiance gain (1–32767). Both workers light the wire
with the same linear RGB values that illuminate the set, multiplied
by this gain. With zero power the same wire reflects as dark metal.
Changing the power needs no extra geometry or animation stream.
A fitted detail can have its own local transform. The compiler folds
it into the vertices and normals once, excluding the body transform.

A spotlight selects `rg-scene/6`. It can include all v5 data. A rigid
`reflector` binds to the same light stream as a filament. Its second
integer stores gain in units of 1/1024. This keeps the illuminated
rings behind the lens distinct as the beam power increases with stand
height. Integer filament gains are unchanged, including in mixed jobs.

None of these streams are accepted from a movie. They live under the job's private
staging directory. Six million triangles and 512 MiB of staged mesh data
are upper bounds. The launcher limits each worker invocation to 4 GiB of
deformation, instance and light data. It reserves three vertices and
three indices per face of a surface that can change topology. If the
request is larger, the launcher stages successive batches automatically.
Each batch includes every adjacent exposure needed by the OptiX filter,
stopping at shot boundaries. Repeated exposures use the same source
poses, edit, sample indices and seed. Frame receipts, job identity and
audio belong to the entire request. Earlier scenes retain their formats.

## Geometry and recording compatibility

The writer and reader share [filmSupport.ts](../src/documents/filmSupport.ts).
Geometry 1 retains the original eight kinds, including eased and switchback
ramps. Geometry 2 adds straight ramps and the remaining workshop
kinds, including their recorded mechanism signals. A film with any of
these additions must declare geometry 2. See the [coverage ledger](COVERAGE.md). Older readers reject this value before rendering.
The geometry number is independent of the film version and time unit.
A standalone take uses its validated design to select the adapter.
Unknown settings and unsupported kinds are rejected before scene compilation.

### Electrical playback

Every terminal device and flexible lead contributes one circuit
channel in design order. [Validation](../src/props/power-recording.ts)
checks the part IDs, initial states, tick bounds and monotonic battery
charge. Each change records four integers, in order.

| Value | Unit |
| --- | --- |
| Tick | Solver steps from the start of the take |
| Signed current | mA |
| Voltage across A and B | mV |
| State | Fraction of full scale times 10,000 |

Use the last row at or before the exposure. Switch edges survive
between ordinary readings, even for a closure shorter than one
display frame. The recorded state selects charge, switch closure
or lamp brightness. A dark filament stays in the glass. The gauge
uses six steps. Run the tracer along the lead in the direction of
the recorded current.

Lead positions follow the fixed terminals. Fit plugs in design
order and solve the insulation path against the specified length.
The rotation of a lead gives the builder control of its lay.
A free end is visible when only one pin is assigned or the second
pin is out of reach. Wiring has no independent mass, collisions
or automatic obstacle avoidance. As with other fixed scenery the
author controls routing around nearby parts. A prior take can
retain overtravel from its original switch solver. Replaying a
take preserves those samples and the electrical trace.

## Container

The file extension is `.rgfilm`. The [ZIP profile](../src/documents/archive.ts) uses contiguous ZIP32 records with method STORE. Its capacity is 160 MiB. The already gzipped take is the only compressed payload. The writer emits the following members in order.

| Member | Required | Byte limit | Content |
| --- | --- | --- | --- |
| `manifest.json` | Always | 16 KiB | UTF-8 transfer metadata and SHA-256 digests |
| `take.rgtake` | Always | 96 MiB | RGT1 recording with design, events and absolute poses |
| `shots.json` | Always | 12 MiB | UTF-8 shot array in v1, object with `shots` and `timing` in v2 |
| `mix.wav` | When sound is enabled | 45 MiB | PCM16LE stereo, 48,000 sample frames per second |

The version fields in local and central records are 20. Names are literal ASCII, the DOS date is 1980-01-01 at midnight, and the general purpose flags, attributes, disk numbers, extra fields and comments are zero or empty. Sizes and CRC-32 appear in both headers. The central records match the local order, followed immediately by the end-of-central-directory record. The reader reconstructs the headers and compares their bytes, including names, sizes, offsets and CRCs. Only these regular files are accepted. Paths, links, duplicate or unlisted members, data descriptors, encryption and ZIP64 are outside this profile.

The CLI checks input size before reading. It never extracts a user-supplied path. The validator parses fixed members in memory, checks their hashes and verifies the structure and timing before starting either worker. Only generated JSON, binary motion and PCM pass to the local tools. Checksums detect corruption. They cannot authenticate the author or prove a recording physically truthful. Treat a movie as data, and run trusted copies of the renderer and its dependencies.

## Manifest

JSON field names and values are case sensitive. Additional fields require a new version. See the [writer and validator](../src/documents/movie.ts).

| Field | Meaning |
| --- | --- |
| `format`, `version` | `"RGFilm"`, `1` or `2` |
| `geometry`, `look`, `seed` | `1` or `2`, `"morning-workshop/1"`, unsigned 32-bit integer used for stable surface variation |
| `axes`, `distanceUnit` | `"Y-up"`, `"metres"` |
| `timeUnit`, `fovUnit` | `"take-seconds"` in v1 or `"film-seconds"` in v2, `"vertical-degrees"` |
| `aspect`, `keySpacing` | `"16:9"`, `"uniform-inclusive"` |
| `camera` | `"Director"` in both versions. v1 also supports `"Wide"` or `"Free"`. |
| `scenery`, `muted` | Boolean values. Hiding scenery leaves physical work surfaces in place. |
| `speed` | v1 uses 0.25, 0.5, 0.75, 1, 1.5 or 2 take seconds per playback second. v2 always uses 1 here and resolves all rates in `timing`. |
| `duration` | Recorded take duration in seconds |
| `solverHz`, `previewHz`, `poseHz` | Solver step rate, preview sampling rate and embedded pose sampling rate. Typical values are 240, 60 and 240. |
| `sha256` | Object mapping each other member name to its lowercase 64-digit SHA-256 digest over the stored bytes |

## Motion and timing

The [take format](../src/contracts.md#files-and-validation) begins with the four bytes `RGT1`, followed by gzip of a uint32 little-endian header length, JSON header and Float32LE samples. Both decoded payload and file are bounded at 96 MiB. Header limit is 12 MiB. The reader checks design dimensions and counts, event timing and references, key order, finite positions, near-unit quaternions and the authored opening pose. Geometry comes from the same layout and profiles as the browser.

The solver captures tick zero and each completed step of the same run. For normal 240 Hz solves the browser copies every fourth tick into the 60 Hz preview. A library recording can retain both buffers. **Take file** exports only the normal recording. Local film export compares overlapping poses and embeds the dense stream with the same keys and contacts. Budget checks include the entire header allowance and compression overhead. Oversized tracks, durations whose solver and preview end ticks do not coincide, unavailable buffers and older recordings use their recorded preview rate. The app displays that fact and the CLI warns when the pose rate is below the solver rate.

Let `K` be the number of moving keys. At tick `j` the pose of key `k` starts at float offset `7 × (j × K + k)`. It stores XYZ position and quaternion XYZW. The pose stream includes the end sample. All shapes are local to the root, including the offset of a lever plank around its axle. The worker applies each absolute transform once. Positions interpolate linearly. Unit rotations follow the shorter quaternion arc. Blender uses Z up. Points transform to `(x, −z, y)`, and Blender quaternions in WXYZ order are `(w, x, −z, y)`.

In v1, at frame rate `F`, frame `i` represents `i × speed / F` take seconds, starting at zero. There are `ceil(duration × F / speed)` frames. A still uses its precise requested take time. Film FPS does not change the stored poses, edit or pitch. The audio length is `ceil(48000 × duration / speed)` stereo sample frames. The canonical 44-byte WAV header precedes interleaved signed 16-bit samples. The browser has already applied speed, panning, reverberation and level control using the same offline mix as its own movie exporter.

### Directed time in v2

The manifest duration remains the original take length. The `timing` object inside `shots.json` supplies the film duration in seconds, the sound treatment and an ordered array of resolved linear spans. For example, a two-second recording can run at half speed for its first second, hold the picture for half a second and finish at normal speed.

```json
{
  "duration": 3.5,
  "sound": "Natural",
  "spans": [
    {"start": 0, "end": 2, "from": 0, "to": 1},
    {"start": 2, "end": 2.5, "from": 1, "to": 1},
    {"start": 2.5, "end": 3.5, "from": 1, "to": 2}
  ]
}
```

- Film spans cover zero through `timing.duration` contiguously with increasing `start` and `end`. The limits are 240 film seconds and 32,768 spans.
- `from` and `to` are seconds in the recorded take. The first span starts at take zero and the last reaches the final take sample. A span advances at 0–4×. Equal endpoints hold the recording while the camera remains free to move. A source jump, including a replay, requires a shot boundary.
- At film time `t` interpolate from `from` to `to` using `(t - start) / (end - start)`. Use the span beginning at a shared boundary. When clamping an outgoing shutter sample to a replay cut, use the outgoing endpoint. Sample poses, recorded lights, flexible meshes and traces in take seconds. Camera keys and cuts use film seconds. See the [clock](../src/direction/time.ts) and its [worker implementation](clock.rs).
- Frame `i` has film time `i / F`. Render `ceil(timing.duration × F)` frames. Stills accept exact film seconds including the end. Use `ceil(48000 × timing.duration)` sample frames for the complete mix. The embedded WAV can play directly.
- `sound` is `Natural` or `Physical`. Natural keeps the pitch of a strike. Physical varies the playback rate with the action. A hold owns a cue at its entry, and each actual replay of that cue sounds again. See [Studio Audio](studio/README.md#timing-and-mastering).

## Camera evaluation

The [film plan](../src/cinema/filmPlan.ts) is composed at 16:9 from the preview, before selecting the pose stream. Each element of the shot array contains `t`, `end`, `label`, `fov` and `frames`. Shots cover the take in v1 or the film in v2 from zero to the end without overlaps or gaps. A shot owns its start and excludes its end, except for the final still. Each key contains an `eye` point, a `target` point and a positive `focus` distance in metres. Wide and Free have one shot with one key. Director can have up to 256 shots and a total of 16,384 keys.

A Director shot can span several workshop chapters or begin on the approach to a chapter. Its label describes the opening action. Only the resolved shot boundaries define cuts. The current Director usually bakes about 30 intervals per second. Read the actual key count for every shot, including exports from earlier versions. Reopening an existing film plays its saved edit without running the current Director.

For N keys, map time linearly from the closed interval [t, end] to [0, N − 1]. Interpolate the two adjacent eyes, targets and focus distances separately. A single key is constant. Use world up. Version 1 uses the shot's fixed vertical field of view. In v2 each key also contains `fov` from 2 to 120 vertical degrees. Interpolate the key values linearly. Select the shot at the centre of exposure. Clamp every shutter sample to its bounds, even if the neighbouring shot starts during exposure. This preserves a hard cut. Rebuilding the edit from the embedded 240 Hz track can select a different sightline, so RG Render reads the explicit keys.

The [tests](../src/documents/movie.test.ts) exercise the quarter-speed landing, the room approach at 23.8167 s (now inside the final shot), static cameras, silent exports and invalid data. [Projection checks](../scripts/check-projections.mjs) compare worker receipts to the browser's camera and pose math. The native CPU check uses the same scene compiler.

## Worker interchange

After validation, the CLI creates a temporary [compiled scene](native/ARCHITECTURE.md#scene-boundary) for either worker. The compiled file contains local trusted staging paths and device choices. It is an internal IPC format and is never read out of a movie archive. The CLI supplies the original recorded pose bytes to both workers. For a v2 film the staged job includes the time map and the worker must acknowledge support before the CLI accepts frames. The Rust worker keeps the Y-up basis. The Blender adapter converts to Z-up at its boundary.
