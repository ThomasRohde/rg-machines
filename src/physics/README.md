# Why the bell rings

Both machines start at rest. Pressing Run releases the entire scene to gravity. The marble rolls because its support slopes downhill. The only other forces come from collisions, friction, joints and damping. No part name, example ID or clock time controls motion.

## Reproduce the measurements

From the repository root in PowerShell, with the project Node setup and dependencies installed, run

```powershell
$env:RG_PHYSICS_REPORT = '1'
node node_modules/vitest/vitest.mjs run src/physics --reporter=verbose
Remove-Item Env:RG_PHYSICS_REPORT
```

[The chain tests](chains.test.ts) serialize each design and parse a fresh copy for every world. With the report flag they run ten trials per design per frequency after warm-up. Ordinary tests run three trials at the shipping frequency. [The calibration tests](calibration.test.ts) exercise both frequencies every time.

## Choosing the step

The following measurements used Windows, an Intel Core Ultra 9 185H, Node 26.15.0 and deterministic Rapier 3D 0.21.0. Costs are median wall times for the full simulation, including world creation and pose sampling, after loading WASM. Browser rendering and worker startup are separate costs. The catalog verification was running concurrently, so these times include competition for CPU resources.

| Design | Take length | Solver | Bell strikes in 10 runs | First strike | Median compute |
| --- | ---: | ---: | ---: | ---: | ---: |
| Breakfast Bell | 5 s | 120 Hz | 10 | 2.3083 s | 133.76 ms |
| Breakfast Bell | 5 s | **240 Hz** | 10 | 2.3167 s | 211.71 ms |
| Across the Room | 27 s | 120 Hz | 0 | — | 404.52 ms |
| Across the Room | 27 s | **240 Hz** | 10 | 25.0000 s | 1309.33 ms |

At 120 Hz the 25 mm marble on the high shelf reached the east plate at 9.125 s. It grazed the return run, struck the plate a second time and hit the worktop at 9.4333 s. **240 Hz** resolves the first rebound well enough to keep the marble in the return channel and reduces the measured free-fall error.

A separate check at 480 Hz completed both chains. The tabletop bell rang at 2.31875 s. The room bell rang at 24.85625 s, about 0.58% earlier than at 240 Hz.

At 240 Hz all ten fresh runs of each design matched that design's reference recording byte for byte for every Float32 pose. The complete event lists, including impulses and positions, matched too. Each take ran through the playback clock at simulated 24, 60 and 144 frames per second. Every handoff appeared within one display interval. This checks clock independence. Actual GPU frame rates require a browser benchmark. Timings and byte equality apply to the tested runtime, solver version and starting state.

## Measured handoffs at 240 Hz

Times below are seconds after release. Each row is the first measured impact between the named pieces.

| Contact | Breakfast Bell | Across the Room |
| --- | ---: | ---: |
| Marble → east rebound plate | — | 8.2208 |
| Marble → return channel | — | 8.4083 |
| Marble → swing gate | — | 14.7542 |
| Marble → floor channel | — | 15.7167 |
| Marble → west rebound plate | — | 15.7583 |
| Marble → first domino | 1.7250 | 23.8292 |
| Domino row 1 → 2 | — | 24.0250 |
| Domino row 2 → 3 | — | 24.2917 |
| Domino row 3 → 4 | — | 24.5167 |
| Last domino row → lever | 2.2083 | 24.7875 |
| Lever → striker | 2.2500 | 24.8625 |
| Striker → bell | **2.3167** | **25.0000** |

On the tabletop a 42 mm glass marble descends 240 mm along a switchback with three straight sections and two 77.5 mm radius turns. The channel centreline has a constant grade. The angled line of ten tiles carries the motion from its outlet to a lever, which kicks a pendulum bob into the bell. The moving parts all start at rest.

The room layout has three runs oriented in alternating directions on a high shelf, a workbench and the floor. The two drops use physical rebound plates. A pendulum takes energy out of the marble on the middle level. The final row grows from 18 g tiles to 91 g tiles in four groups, transferring energy to a larger lever and striker.

### Controls and sensitivity

| Edit from the original | Breakfast Bell | Across the Room |
| --- | ---: | ---: |
| Remove marble | No events | No events |
| Remove lever | Dominoes topple, silent bell | Dominoes topple, silent bell |
| Undo lever removal | 2.3167 s | 25.0000 s |
| Move marble −3 mm along world Z | 2.3958 s | 25.0458 s |
| Move marble +3 mm along world Z | 2.3792 s | 25.0250 s |

Both lateral shifts finish. The largest observed delay was 79.2 ms on the table and 45.8 ms in the room. These are individual perturbations, with all other settings held fixed. Removing the east rebound plate breaks the room run. Removing only its swing gate gives an earlier ring at 23.0333 s. A separate blank design built by adding a ramp, marble, domino row and bell rings from a domino strike and stays silent when the row is removed. The same test passes for both directions of the switchback.

### Falling off an edge

The [surface dimensions](surfaces.ts) feed both the renderer and the solver. A test deliberately sends a marble off the 1.28 × 0.50 m board. It touches the board at 0.7667 s, drops to the 2.68 × 1.12 m bench 33.5 mm below at 0.8583 s, then strikes the lower floor 845 mm below the board at 1.7333 s. Beyond that 7 × 7 m floor it keeps falling. A separate drop 100 mm outside the 8.62 × 6.12 m room floor also falls freely without a contact.

## Calibration

| Experiment | Calculation | 120 Hz | 240 Hz |
| --- | ---: | ---: | ---: |
| Free fall of 1 m | 0.451524 s | 0.458333 s | 0.454167 s |
| Bottom height after 0.4 s | 215.20 mm | 212.48 mm | 213.84 mm |
| Rebound impulse | 0.29766 N·s | 0.30185 N·s | 0.29926 N·s |
| Small-angle pendulum period | 1.130645 s | 1.131650 s | 1.131654 s |
| Sphere speed near channel exit, fraction of ideal | 100% | 97.4% | 97.9% |

- **Fall.** A 60 g marble starts with its bottom 1 m above the floor. At gravity *g* = 9.81 m/s², height follows *h − gt²/2*. For impact speed *v* = √(2gh), normal impulse is *mv(1 + e)*. Combined restitution *e* is 0.12. Impact time records the end of the resolving tick.
- **Pendulum.** A 320 mm rod carries a 36 mm diameter solid bob. Rod and bob have 5% and 95% of the moving mass. For inertia *I* about the axle, total mass *m* and centre distance *d* = 0.975 × rod length, the small-angle period is 2π√(*I / mgd*). Starting angle is 0.12 rad. The test interpolates between recorded samples to estimate successive downward zero crossings.
- **Rolling.** A 36 mm sphere rolls down a straight 540 mm channel with 80 mm drop. The lossless speed √(10*g*Δ*h*/7) uses the measured centre height change at the sampled station, allowing rotational energy. At 240 Hz measured speed is 0.98167 m/s against 1.00299 m/s ideal. Removing friction on both surfaces causes sliding with negligible spin and no rolling cues on the track.
- **Other tests.** A fast 16 mm marble lands on a 4 mm shelf. A 180 g falling weight rotates a lever farther than a 2 g weight. Moving the fulcrum to opposite sides of the balance point reverses the initial rotation.

## Rolling Chime

[Rolling Chime](../../examples/rolling-chime.rg.json) was assembled on a new tabletop in the workshop. The straight ramp has a 380 mm horizontal run and 130 mm drop. One continuous bed and two rails avoid seams under a rolling cylinder. A 40 mm diameter, 36 mm wide maple roller has 31 g of moving mass, a free horizontal axis and solid-cylinder inertia with the same rounded edge as its turned profile. The eight 72 mm tiles stand on 34 mm centres. At 240 Hz the last tile hits the brass A5 at step 242, or 1.00833 s.

[The prop tests](props.test.ts) compare travel with the no-slip solid-cylinder estimate `s = g sin(θ) t² / 3` and integrated angle with rolling distance. They exercise all three sizes. Removing the roller leaves the bar silent. Undo restores every contact and pose. The same transfer occurred at 1.02500 s at 120 Hz, 1.00417 s at 480 Hz and 1.00729 s at 960 Hz. These times differ by less than 30 ms from the 240 Hz result.

A roller placed at rest on a level tabletop, floor or support retains its exact pose until the first contact with another part or an applied impulse. This prevents a small asymmetric contact force from rolling a cylinder off a shelf on its own. Slopes, unsupported edges, falling rollers and moving platforms use free dynamics from the start.

The [bar](chime.ts) has a fixed wooden base, two pads and a metal face. Only an incoming impact on that face qualifies as a note. The same strike gate as the bell rejects static loads. The sound is a calibrated modal approximation with nominal pitch `880 × (140 mm / span)² × (height / 28 mm)` Hz, clamped to 70–3,500 Hz. The thinner steel blank has a different timbre at the same tuning. The geometry stays rigid.

## Model and limitations

- [Layout](layout.ts) defines dimensions, anchors and collision primitives in metres, kilograms and seconds. Y points up. The room floor or raised tabletop board is at Y = 0. The tabletop scene includes fixed colliders for the board, the bench under it, the four legs, two aprons and the lower floor. Plank seams, trim and edge rounding are cosmetic. The room machine's shelves, brackets, workbench and legs are editable solids. Decorative walls, plants and cabinetry have no collider. A marble starts about 0.3 mm clear of its track to prevent initial interpenetration.
- [The channel collider](channel.ts) sweeps a closed U-section along the same sampled curve used for the rendered track. It corrects internal triangle edges. Contact on a tight curve can still dissipate energy. The editor uses oriented boxes for an inexpensive approximation of the bed and rails. Small bevels, trim and fasteners are visual details. The bell collider follows the turned shell and its rolled rim.
- [The solver](simulate.ts) uses six solver iterations, 0.04 mm allowed linear error and a 0.8 mm prediction distance. Marbles, rollers and hinge bodies enable continuous collision detection with at most two substeps. Each lever or pendulum rotates freely about a revolute joint on its own stand. The arm and its own mounting hardware do not collide. A lever's mass is uniformly distributed along its board.
- Friction and restitution combine by pairwise averaging. Materials set the visual finish and sound. Mechanical parameters remain editable independently. Angular damping approximates rolling resistance and bearing loss. The rigid-body model omits deformation, air drag and a full acoustic simulation.
- Impact events come from measured contact forces, with normal impulses read from contact manifolds. When a substep has already separated the bodies, force times step length estimates impulse. For a rebounding marble on a fixed surface, the estimate is capped by the measured change in momentum after accounting for gravity. Rolling cues require contact, lateral speed and spin, and store rolling momentum as their strength.
- A bell strike requires contact above the foot and incoming speed at the contact point over 45 mm/s, accounting for spin around the centre of mass. The impulse must reach the moving mass times the greater of 0.055 m/s and 1.7 × gravity × step length. A load touching the bell at release must first separate by over 0.5 mm. Further impulses in the same 65 ms contact train are merged. Tests cover a resting stack, a resting weight and a genuine drop at 120, 240 and 480 Hz.
- Tracks, chime bars, bell bases, stands and supports are fixed mounts. The editor warns about gaps below them. Removing a leg or bracket does not cause a structural collapse. The placement check catches folded track surfaces, intersecting parts and inadequate clearances using a conservative approximation. It cannot predict every path a moving part will take.
- Each take starts at the authored pose. It stores absolute positions and quaternions at 60 samples per second for playback and contacts at physics-step resolution. For machines supported by RG Film v1, when the [recording budget](../documents/recording.ts) permits, the same run keeps every 240 Hz solver pose for [local rendering](../../renderer/README.md) and copies every fourth into the preview. Playback can interpolate and slow these data without running the solver again. Extremely fast rotations can alias at this recording rate. Encounters shorter than a recorded frame remain represented in the impact list.
