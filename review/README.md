# Workshop review

[Tabletop film](table.mp4) · [Room film](room.mp4) · [Finale](curtain.mp4) · [Run locally](../README.md#quick-start) · [Launch and test commands](../README.md#verify-the-build)

Press **Run** on the table. After the bell rings, choose **Lever**, set the speed to **0.25×** and press **Play**. Look for the wooden arm lifting the suspended striker. In the room, choose **Wide** for the three levels, then **Director** and **Swing gate** for the contact that slows the marble.

## What to open

| Machine | Film with sound | Screen captures | Editable design | Recorded take |
| --- | --- | --- | --- | --- |
| Breakfast Bell | [5 s MP4](table.mp4) | [Build](table-build.png) · [Parts drawer](table-parts.png) · [Inspector](table-inspect.png) · [Dominoes](table-watch.png) · [Bell](table-strike.png) · [Wide](table-wide.png) · [Phone build](table-phone.png) · [Phone replay](table-phone-watch.png) | [JSON](table.rg.json) | [Replay](table.rgtake) |
| Across the Room | [27 s MP4](room.mp4) | [Build](room-build.png) · [Parts dock](room-parts.png) · [25 mm marble](room-inspect.png) · [Drop](room-drop.png) · [Gate](room-gate.png) · [Dominoes](room-watch.png) · [Wide](room-wide.png) · [Phone build](room-phone.png) · [Phone replay](room-phone-watch.png) | [JSON](room.rg.json) | [Replay](room.rgtake) |
| Around the Corner | [Built from scratch](corner-build.png) | Four shelf parts and a 35 mm domino spacing | [JSON](corner.rg.json) | [Replay](corner.rgtake) |
| The Curtain Call | [13 s MP4](curtain.mp4) | [Build](curtain-build.png) · [Room](curtain-wide.png) · [Sign](curtain-reveal.png) · [Candle](curtain-puff.png) | [JSON](curtain.rg.json) | [Replay](curtain.rgtake) |

On the [Pages build](../README.md#github-pages), choose **Project menu → Workshop films**. For local development, start the [preview](../README.md#quick-start) and open [the local viewer](http://127.0.0.1:4173/review/). Each **Open in workshop** link carries the complete design in its URL. For downloaded designs and recordings, use **Project menu → Open library or file**.

## The Curtain Call

Watch for the trolley reaching the music box at 2.404 s. The watering can tips, lifting a magnet on a cork. The spotlight comes on at 7.621 s. Seven cards spell ENCORE! by 9.217 s. The whistle and the puff at 11.375 s share a cause. A falling ice cube squeezes the bellows. Try removing the cube in the [editable machine](https://thomasrohde.github.io/rg-machines/#example=curtain) to leave the last flame burning.

The 13-second recording contains 28 moving bodies. The checks compare the recorded contacts, poses, volume transfers and electrical readings. See the [builder notes](../docs/collection.md#the-curtain-call) for the controls and a description of the models. The measurements below document the original examples.

## What drove the bell

The worker releases the machine from rest, solves contacts and hinges at **240 steps per second**, and records 60 poses per second for each moving body. The player interpolates the recorded motion. The contact list retains the original solver times.

| Measured from release | Breakfast Bell | Across the Room |
| --- | ---: | ---: |
| Marble diameter | 42 mm | 25 mm |
| Moving bodies | 13 | 18 |
| First tile | 1.725 s | 23.829 s |
| Last tile to lever | 2.208 s | 24.788 s |
| Lever to striker | 2.250 s | 24.863 s |
| **Striker to bell** | **2.317 s** | **24.996 s** |
| Successful fresh worlds | 10 of 10 | 10 of 10 |
| Contacts and rolling cues | 74 | 458 |
| Largest delay from a ±3 mm lateral shift | 79.2 ms | 50.0 ms |

The tabletop marble descends a 240 mm switchback to ten tiles. The room's first track spans 5.4 m. The marble starts just over 2.08 m above the floor, hits the first rebound plate at 8.221 s, swings the gate at 14.754 s and reaches the second plate at 15.758 s. Four groups of progressively heavier tiles transfer the motion at floor level.

- At 120 Hz, the tabletop finished ten times. The room missed the return channel ten times. At 240 Hz both machines finished ten times with identical pose bytes and matching event lists within each machine. A 480 Hz comparison put the room strike 0.57% earlier. [Measurements, free fall and pendulum calibration](../src/physics/README.md)
- Removing the starting marble left both machines completely still. Removing the lever kept the dominoes moving and the bell silent. Undo restored the original contact times. Removing the first rebound plate stopped the room machine. Removing the gate alone made the bell ring about 1.96 s sooner.
- In a [separate Chrome experiment](performance/cadence.json), the page received every frame, then every second frame, then every third frame. The worker and wall clock ran normally. The table played at **60, 30 and 20 fps** and the room at **60, 30 and 19.9 fps**. In the [earlier pass](performance/first-pass/cadence.json) both played at 20 fps on the slowest setting. For both designs, with and without the lever, every exported event and pose byte matched the corresponding full-rate take. Only the time spent computing was excluded from the comparison. The clock tests also covered synthetic 24, 60 and 144 fps intervals.
- Reopening **Watch** after **Edit** reused the complete recording at every frame rate. The four table thumbnails and eleven room thumbnails were identical. Only two simulation workers started per machine and frame rate, one for the missing lever and one for the restored design.

## Editing and sharing

- Fitted each machine, focused the glass marble through the assembly, nudged it 1 mm along X, saved the close view and design, opened another project and reopened the saved one. The tabletop X went from −454.43202 to −453.43202 mm. The room X went from −2517.83292 to −2516.83292 mm. Exported Y, Z and diameter were unchanged. Both original examples reopened with exactly the starting data.
- Built Around the Corner from a blank tabletop using **Ramp → Marble → Domino → Bell**. Changed spacing from 34 to 35 mm, tested undo and redo, saved, reloaded and ran it again. A domino struck the bell at **1.488 s**. Removing that row kept the bell silent.
- Opened a design link in a fresh browser context and compared its exported design with the source. Imported the saved take, played it and exported it again. All impact events and all pose bytes matched, including frames at 0, 0.5, 1.3, 1.75, 3 and 6 s. Replay started no new physics worker. A malformed file and a broken link both preserved the current design.
- Extended a blank build through a lever and light pendulum. A 14 g moving assembly rang the bell. A 36 g assembly did not. The solver tests also checked both switchback directions and removed each of the six parts in turn. No shortened version rang.
- Tested all three **Open in workshop** links on the [film page](index.html). In a clean browser context for each link, the exported designs, events and pose bytes matched the files supplied here. The table had 74 events and 109,564 pose bytes, the room 458 and 816,984, and the third design 112 and 90,972. The check used local files in Chrome and the preview server in Edge.

[Browser workflows](../tests/workshop.spec.ts) · [Solver trials](../src/physics/chains.test.ts) · [Raw solver log](physics.txt) · [Frame-rate experiment](../scripts/cadence.mjs) · [Recording format](../src/contracts.md)

## Picture and sound

The desktop screenshots show Chrome at 1920 × 1080. The phone views use a 384 × 832 Chrome viewport at 2× pixel density. The films, editable designs, recorded takes and performance measurements are from the original review.

The [opening frame](table-build.png) shows an ivory header, compact lever controls and a rendered shelf. The working lever balances at 50% and the pendulum hangs between its end and the bell. The [inspector](table-inspect.png) brings the assembly tree and precision controls into the same window. The [Director frame](table-watch.png) uses a low view, selective focus and a shot strip. The machine retains its wood track and blue marble across the cut.

The close-up review led to a clearer switchback, refracted window light through the marble and more contrast on the red tiles in shadow. The moving blue spot is an approximation on the shadow map. Watch the [first drop](room-drop.png) and the [gate](room-gate.png) before the [floor handoff](room-watch.png). The phone framing changed after a rail briefly obscured that handoff. A [visibility test](../tests/rail-obstruction.ts) checks sightlines to the approaching marble against track triangles in both scenes.

The films came from **Share → Export film** with sound enabled and Director selected at 1×. Both contain H.264 video at 1920 × 1080 and 60 fps with stereo AAC at 48 kHz. Listening checks covered rolling, the two rebounds, the gate, dominoes and both bell decays.

| Decoded film | Frames | Peak level | Bell waveform correlation | Best offset |
| --- | ---: | ---: | ---: | ---: |
| Breakfast Bell | 300 of 300 | −7.46 dBFS | 0.957 | 0 samples |
| Across the Room | 1,620 of 1,620 | −1.81 dBFS | 0.994 | 0 samples |

[The verification script](../scripts/verify-films.mjs) decodes both channels and searches ±50 ms around each contact for the first 54 ms of the synthesized bell. The match measures the encoded soundtrack. Device or speaker latency is outside the measurement. [Raw media checks](media.json)

## Playback on the test laptop

Measurements on 13 December 2026 used the production build on Windows, an Intel Core Ultra 9 185H, 32 GB RAM and an NVIDIA GeForce RTX 4060 Laptop GPU. Chrome 158.0.8127.108 and Edge 159.0.4402.55 ran headless at **1920 × 1080** with device scale factor 1 and sound enabled. WebGPU reported NVIDIA Lovelace. WebGL 2 reported the RTX 4060 Laptop GPU via ANGLE and Direct3D 11.

| Browser and graphics | Table fps | Room fps | Room mean / p95 | Room physics | Room ready |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Chrome · WebGPU](performance/chrome-auto.json) | 60.0 | 60.0 | 16.7 / 16.8 ms | 511 ms | 1.47 s |
| [Chrome · WebGL 2](performance/chrome-gl.json) | 60.0 | 60.0 | 16.7 / 16.8 ms | 989 ms | 1.70 s |
| [Edge · WebGPU](performance/msedge-auto.json) | 60.0 | 60.0 | 16.7 / 16.8 ms | 825 ms | 2.12 s |
| [Edge · WebGL 2](performance/msedge-gl.json) | 59.8 | 60.0 | 16.7 / 16.8 ms | 867 ms | 1.44 s |

These are individual full-take measurements, rounded to one decimal place. The frame intervals come from the page's animation loop during playback. Physics time covers creation of the world and computation of the whole take after the worker loads its solver. Ready time also includes worker startup, shot preparation and browser automation overhead. The raw `playbackMs` field includes waiting for the Play button to return. It is less precise than the in-app frame intervals.

An [earlier pass](performance/first-pass/chrome-auto.json) measured 59.6 fps for the room in Chrome WebGPU. The workshop now prepares the new shot strip before starting playback when the studio changes. The test measures browser scheduling on this machine. Other GPUs, thermal load, power settings and higher pixel densities can change it.

## What was verified

The strict TypeScript check, production build and **61 tests in seven files** passed. The [Playwright suite](../tests/workshop.spec.ts) passed **22 of 22** workflows, eleven each in Chrome and Edge. The desktop layouts included 1366 × 768 and 1920 × 1080. The mobile check used touch emulation at 390 × 844. It covered both examples, including seeking through the horizontally scrolling strip, camera selection, mute and speed. The local viewing page also fit at 375 px.

The check used installed Windows browsers. Physical phones, Safari and Firefox remain unverified. Supports are fixed mounts and the simulation omits material deformation and structural failure. Rolling resistance and the bell's collision surface are approximations. The [physics notes](../src/physics/README.md#model-and-limitations) describe the limits in detail. A live recording can drop frames under load. The supplied films used the frame-by-frame export.

## Static web build

The original editor-only archive contained the website, worker, encoder and notices. Every extracted file matched the production build and the isolated installation. Under a `/machines/` subpath, Chrome using WebGPU and Edge using WebGL 2 each exported the tabletop film with 300 decoded frames and stereo sound. Each browser opened its room link in a new context and matched the original recording's 458 events and 816,984 pose bytes.

Vite reports a size warning for the 1.28 MB entry script (372 kB gzipped). The 4.38 MB physics worker includes the solver and loads on the first simulation. The film encoder loads when requested. The measurements above used local files over loopback. A remote host should enable response compression, and first load will depend on the connection.

The [Pages build](../README.md#check-a-packaged-site-in-a-subfolder) includes a separate film viewer. The editor makes no initial requests for movies or recordings. On a server that ignores byte-range requests, choosing a cue loads that movie into memory for accurate seeking. The links use automatic graphics selection for the recipient and stay under the project path.
