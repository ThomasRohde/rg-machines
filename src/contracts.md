# Inside RG Machines

The editable design, a physical trial and its playback have different lifetimes. The central types live in [model.ts](model.ts).

## Parts library

The [catalog](catalog/catalog.ts) validates the [inventory](catalog/inventory.ts) independently of React. A family groups presets of one mechanism. A saved choice points to a family, preset and finish. The [mechanism definitions](catalog/mechanisms.ts) supply defaults and capabilities to authoring and simulation. The worker imports physical definitions only. The [contributor guide](../docs/parts.md) covers presets and new mechanisms.

The compact shelf, resizable drawer, right dock and Quick insert share those choices. The grid windows visible rows with one extra row on either side. A [photo pool](catalog/photos.ts) bounds concurrent decodes to five and retains at most 40 decoded image references. Browser caching is separate. A [trial placement](documents/insert.ts) holds temporary geometry and the proposed position. The editor sees a single concrete part only on confirmation.

## From design to motion

1. **Authoring.** [Workshop](workshop.ts) connects the React interface, editor history, renderer, worker and playback controls. [Editor](documents/editor.ts) replaces the edited parts in a versioned `Machine`. Undo and redo retain the selection with the design. Drag previews belong to [PointerTools](viewport/tools.ts) until a valid drop. A design references stable part IDs. Examples and user projects have the same schema.
2. **Geometry.** [Layout](physics/layout.ts) expands each part into fixed, free or hinged bodies. A row is one editable part and one body per tile. The same geometry drives rendering, placement, picking and physics. The rail cross-section and sampled centreline feed a continuous [collision surface](physics/profile.ts) and a beveled [visible sweep](art/track.ts). The placement check uses oriented boxes, spheres and a cylinder clearance check for rollers. [Surfaces](physics/surfaces.ts) supplies finite boards, furniture and floors.
3. **Run.** A new [worker](simulation.worker.ts) owns the [Rapier world](physics/simulate.ts). Releasing every body to gravity starts the run. The controller can cancel by terminating the worker and discarding stale responses. The first stored frame is the authored pose. The worker sends a `Take` back to the main thread with the sample buffer transferred. Solver frequency and sample frequency are independent of display refresh. See the [physical checks](physics/README.md).
4. **Watch.** The [transport](transport.ts) keeps elapsed time in seconds. [Sculpture](viewport/sculpture.ts) applies interpolated absolute poses to body-local meshes. The [timeline](cinema/timeline.ts) finds the leading movement and real transfers. The [director](cinema/director.ts) selects sightlines, camera distances and framing from those samples for the current aspect ratio. Changing the camera or playback speed leaves all recorded data intact.
5. **Return to Build.** The app restores authored transforms and the editor camera. A current take can be reused after renaming or saving a view. An earlier success is available separately until another project opens. Save a take in the library or export its file to keep it across sessions.

## How Director plans a take

1. [Timeline](cinema/timeline.ts) and [theatre](cinema/theatre.ts) find beats in the recorded motion. Each beat keeps its navigation time, a representative thumbnail time, the points to follow and any known receiver or contact. Watch uses `chapters(take)` for the filmstrip. The existing `shots(take)` name is an alias for those markers.
2. [Editing](cinema/editing.ts) groups adjacent beats by time, location and shared movement. A relay can continue an existing track. A quick chain of tiles, lever and striker can stay in a single view. When there is room on the approach, a cut into that view happens while the marble is still rolling. The underlying contact and chapter times stay fixed. If a lone marble misses every receiver and leaves the tabletop set, the camera can hold the machine and board edge together as it rolls out of view.
3. [Framing](cinema/framing.ts) samples the path in time. A weighted window leads the subject and accounts for the run on either side of a cut. Contacts and other riders contribute to the perspective fit. An isolated contact at a hinge or on the floor does not steer the camera there. The lens can hold still for a local exchange, track over a longer run or ease in as a bell settles.
4. [Director](cinema/director.ts) compares a bounded set of angles. It projects the same recorded motion through the outgoing and incoming lenses to check position, magnification and direction. It can widen the outgoing shot in preparation for a change of scale. [Visibility](cinema/visibility.ts) checks eye segments against fixed geometry and samples the line of sight to the action. The checks use conservative bounds and channel triangles. Moving occluders and decorative meshes still need visual review.
5. A `WeakMap` caches one plan per take with up to four resolved aspect ratios. Each shot has a fixed field of view and evenly spaced eye and target keys, typically about 30 intervals per second. Seeking selects the last shot starting at or before the requested time and interpolates inside it. Only the camera path is filtered. Wide and Free retain their own views.

The [film plan](cinema/filmPlan.ts) uses the same keys and interpolation at 16:9. The encoder awaits a fresh scene and shadows for each exposure, including when two frames are requested in one display tick. The take clock sets the image and audio times independently of encoding speed.

For a visual regression check, play the [table](../review/table.rgtake) and [room](../review/room.rgtake) recordings at 1×. Check the last tile, lever and striker together, then step through the gate, second landing and the relay at 20.56 s. Repeat at phone width. [Director tests](cinema/director.test.ts) exercise random access, key ownership, geometry clearance and simultaneous riders.

## Site tools and temporary machines

[Site tools](webmcp.ts) register either three replay tools or those three plus the [authoring tools](site-tools/authoring.ts) for one open project. [Inputs](site-tools/inputs.ts) define both the exposed schemas and the callback validation. The [temporary draft](site-tools/draft.ts) holds a separate design. Each batch uses a short-lived editor and publishes a new immutable revision only after the batch succeeds. Physical placement issues can be repaired on subsequent calls. They block [simulation](simulation.ts). The last two trials retain events and only the latest draft trial needs pose samples.

The viewport renders the draft while the underlying editor, autosave and link remain intact. Watch suspends the original take during a draft preview. A proposal freezes edits and requires a simulation of that revision. The workshop's [review dialog](ui/draft.tsx) derives the changes and outcomes from the actual designs and recording. Accept commits the design to the editor in one step. Discard cancels pending work and restores the original view. Revoking the grant also invalidates callbacks and releases the draft.

## Coordinates and ownership

- World coordinates use metres with Y up, X to the right and Z toward the viewer in front view. Time is in seconds, masses in kilograms and part angles in radians. A camera's vertical field of view is in degrees. The inspector displays millimetres, grams and degrees.
- A part's position locates the bottom centre, or the first tile of a row. A lever rotates about the axle corresponding to its fractional pivot. A pendulum's angle rotates its rod and bob together about a stand. The [body specifications](physics/layout.ts) locate their shape geometry in body-local space.
- Each moving key is `partId:index`. Sample at index `(frame * keys.length + keyIndex) * 7`. The seven floats are absolute XYZ and the quaternion XYZW. Static bodies are rebuilt from the stored design. Contacts include time, participating part IDs, world position and a scalar impulse in N·s. The empty ID denotes a work surface. A rolling cue stores rolling momentum in the strength field.
- [Stage](viewport/stage.ts) owns the renderer, lens, scene, camera controls, resizing and animation loop. It redraws when the view changes or a take plays. [Studio](art/studio.ts) installs space-specific scenery, lighting and contact shadows. [Part builders](art/parts.ts) create meshes in local coordinates so a camera move never changes a physical dimension.
- [Voices](cinema/voices.ts) synthesizes material impacts, rolling texture, bell modes and chime notes from the recorded contacts. [Soundtrack](cinema/sound.ts) schedules the same cues for Web Audio playback and the offline stereo mix. Seeking abandons the previous audio graph. [Film export](film.ts) samples each output time directly. [Live recording](recorder.ts) instead captures the actual canvas and audio stream in real time.

## Files and validation

[Formats](documents/format.ts) keeps only known fields. It validates dimensions, unique IDs, counts, finite transforms, time ordering, sample length, quaternion norms, initial body poses and the location of bell and chime strikes. An explicit `straight` ramp uses a constant slope. Omitted profiles keep the legacy eased path, including a zero bend. Existing v1 designs and RGT1 recordings require no conversion. A take is a recording. Validation cannot prove that a third party obtained every frame by running the supplied physics engine.

| Format | Contents and limits |
| --- | --- |
| `.rg.json` | UTF-8 version 1 design up to 1 MiB. Up to 192 parts, 512 moving bodies, 200 tiles per row, 24 views and a 60 s run. |
| `#m=` | A gzipped design encoded as unpadded base64url. The encoded payload is limited to 24 KiB and unpacking to 1 MiB. |
| `.rgtake` | Four bytes `RGT1` then gzip of a little-endian uint32 header length, a UTF-8 JSON header and interleaved Float32 poses. The header includes the machine, keys, events and timing. Up to 96 MiB compressed or unpacked, a 12 MiB header and 80,000 events. |
| `.rgfilm` | [RG Film v1](../renderer/FORMAT.md), up to 160 MiB. A bounded ZIP with metadata, one take, resolved shots and a 48 kHz stereo mix unless muted. |

[Local film export](exportScript.ts) and the web encoder share a [camera plan](cinema/filmPlan.ts) at 16:9. The plan is composed from the preview even when the embedded take uses the denser solver track. [RG Render](../renderer/README.md) runs separately. The [compatibility check](documents/filmSupport.ts) limits only local film export. Unsupported designs retain web video, take and design exports. Neither rendering worker is part of the browser bundle.

The browser [library](documents/library.ts) stores copies in IndexedDB and a working draft with an unsaved flag in local storage. These are scoped to the current browser profile and origin. A shared design is read from the URL fragment. Editing it clears the fragment and autosaves a local draft. There is no remote storage, embedded script or account protocol.

[Library preferences](catalog/collection.ts) use a separate `rg.parts.1` key. The draft envelope can hold a local tray key. A link gets a local key derived from its fragment. No stars, trays, sets or project keys enter exports, shared designs, takes or simulation inputs. Limits are 128 distinct choices per tray or set, 128 favorites, 24 recent families, 48 sets and 64 recently edited project trays. Save a set to retain a tray independently of that limit. Unrecognized references are preserved for explicit removal. Unreadable preferences stay untouched and disable preference writes for the session. When an unreadable draft would be replaced, the app first preserves its text in `rg.workshop.draft.1.recovery`. If that fails, the original remains in place and the app warns that the new edits need exporting.
