# <img src="public/rg-mark.png" alt="" width="48" height="48" align="absmiddle"> RG Machines

An editable 3D Rube Goldberg workshop that runs in the browser. Release a marble, follow the mechanical chain to a brass bell, then rewind, change the machine and compare the next take.

[Open the workshop](https://thomasrohde.github.io/rg-machines/) · [Watch the films](https://thomasrohde.github.io/rg-machines/review/) · [Run locally](#quick-start) · [Director Studio](docs/director-studio.md) · [RG Render Desktop](desktop/rg-render/README.md) · [Windows installer](https://github.com/ThomasRohde/rg-machines/releases) · [Renderer CLI](renderer/README.md) · [Measurements](review/README.md) · [GitHub Pages](#github-pages)

[![Breakfast Bell on the workbench with the lever selected and the eight everyday parts on the shelf](review/table-build.png)](https://thomasrohde.github.io/rg-machines/#example=table)

## Quick start

Use the [pinned Node version](.node-version) and npm. From the project root, run

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open [Breakfast Bell](http://127.0.0.1:4173/#example=table), [Rolling Chime](http://127.0.0.1:4173/#example=chime) or [Across the Room](http://127.0.0.1:4173/#example=room) in Chrome or Edge. Press **Run** for an automatic **One Take** film. In Watch, choose **Cinematic** for a cut version with selective slow motion, or choose **Direct** to edit the movie. See [Direct a recording](docs/director-studio.md) for a first edit, shortcuts and examples. For live editing of the code, use `npm run dev`.

## Browser assistants

In a browser with WebMCP, choose **Site tools** in the header or project menu. Let an assistant inspect your machine, explain a recording, frame a handoff or test a draft against measurable goals. Access starts off. You review changes before accepting them as one undoable edit and confirm any prepared export. See the [workshop guide](docs/webmcp.md) for example prompts, a bell run, a candle repair and a timing experiment. The [tool reference](docs/webmcp/reference.md) and [gadget matrix](docs/webmcp/catalog.md) follow the current build.

## GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) installs locked dependencies, runs the tests and builds the site on pushes and pull requests. Publishing is manual, from the repository's default branch. The workflow uses the built-in GitHub token.

1. Push the project to a GitHub repository. Wait for the **build** check to pass.
2. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source. [GitHub's Pages setup guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow) explains the setting.
3. In **Actions → Build and publish Pages**, select **Run workflow**, choose the default branch and run it. Follow the deployment URL once the job finishes. Repeat this step to publish a later revision.

At the project URL, **Project menu → Workshop films** opens `./review/` with three films, four editable designs, recorded takes and stills. The editor loads the movies only when you open the viewer. Use **Open in workshop** to edit any example. You can also append `#example=table`, `#example=chime` or `#example=room` to the workshop URL.

| Build command | Output | Contents |
| --- | --- | --- |
| `npm run build` | `dist/` | Standalone editor, simulator, film encoder and third-party notices |
| `npm run build:pages` | `dist-pages/` | Workshop plus the [film viewer](scripts/review-page.mjs) and its selected media |

Both use relative URLs and work under a repository subpath or at a domain root. The [Pages packaging script](scripts/build-pages.mjs) checks the design and recording pairs and local links. Only `dist-pages/` goes into the Pages artifact. To check the exact upload locally, see [testing the packaged site](#check-a-packaged-site-in-a-subfolder).

## Start on Windows

In PowerShell, from this folder, run

```powershell
.\Start-Workshop.ps1
```

Open [127.0.0.1 on port 4173](http://127.0.0.1:4173/) in Chrome or Edge. If that preview is already running, use the existing tab. Use **Ctrl+C** in the terminal that started it to stop it. To switch ports, stop the first preview, then pass `-Port 4181`. The launcher installs dependencies when missing and builds the app. Use `-SkipBuild` to reuse an existing build or `-Development -Port 5173` for live development.

Use Node 26 LTS with npm. Node 24 LTS is also allowed by the package. This checkout was tested on Windows with Node 26.15.0. If npm is installed but the global Node version differs, the following optional setup installs the tested runtime under `.tools` and selects it for this shell. The launcher detects it automatically.

```powershell
npm.cmd install --prefix .tools --no-save --no-audit --no-fund node@26.15.0
$env:Path = (Resolve-Path '.tools\node_modules\node\bin').Path + ';' + $env:Path
node --version
```

## Try a machine

Open **Project menu → Machine collection** for twelve editable experiments. **Parts kit** opens a tray you can use in your current design. **Direct link** opens a fresh copy in another tab.

[![The theatre curtains open on the message ENCORE!](review/curtain-poster.webp)](https://thomasrohde.github.io/rg-machines/review/#curtain)

[Watch The Curtain Call](https://thomasrohde.github.io/rg-machines/review/#curtain) or [open it in the workshop](https://thomasrohde.github.io/rg-machines/#example=curtain). A 13-second journey brings together parts from all twelve sets. Follow the marble in **Director**, then switch to **Wide** to see how the whole room fits together.

| Experiment | Change one thing |
|---|---|
| [Make a Wish](https://thomasrohde.github.io/rg-machines/#example=wish) | Move the candle 120 mm towards you. The puff misses the wick, while the wheel still sets off the paper shower. |
| [The Great Pencil Escape](https://thomasrohde.github.io/rg-machines/#example=pencil) | Lift the coin off the page and move it aside. Can the pencil get past the jaws? |
| [The Impossible Turn](https://thomasrohde.github.io/rg-machines/#example=turns) | Lower the loop’s start to 850 mm. Watch for Lost contact at the crown, then undo and hear both routes. |
| [High Wire](https://thomasrohde.github.io/rg-machines/#example=wire) | Set Basket load to 10 g. The gate stays low and the marble misses its jump. Try 192 g to lift it sooner. |
| [Breakfast Is Served](https://thomasrohde.github.io/rg-machines/#example=breakfast) | Reduce the toaster spring from 68 to 20 N/m. The ladle still swings, but the egg stays on the board. |
| [The Clockmaker](https://thomasrohde.github.io/rg-machines/#example=clock) | Reduce Prewind to 2 turns. Only the first marble makes it to the mug. Disengage the spur gears and the whole column stays put. |
| [A Gust of Wind](https://thomasrohde.github.io/rg-machines/#example=wind) | Change Open to from 62° to 90°. The whistle still sings, but the cart falls short. Close the shutter at 0° to silence the reed too. |
| [The Kitchen Orchestra](https://thomasrohde.github.io/rg-machines/#example=music) | Shorten Melody ramp from 411 to 364 mm for an earlier beat. At 352 mm the marble misses the button. |
| [One Last Drop](https://thomasrohde.github.io/rg-machines/#example=water) | Reduce Opening from 86% to 25% to delay the chime. Close the stopcock to keep the lever still. |
| [Midnight in the Toy Shop](https://thomasrohde.github.io/rg-machines/#example=toy) | Reduce Prewind on the locomotive to 3 turns. Or lengthen the cord on the lid to 377 mm so Jack takes his bow alone. |
| [The Invisible Hand](https://thomasrohde.github.io/rg-machines/#example=power) | Change Stored energy to 2 J. Or set Field per amp to zero on the electromagnet. Watch the bulb flash and the motor stall. |
| [The Curtain Call](https://thomasrohde.github.io/rg-machines/#example=curtain) | Change the split-flap message. Remove the ice cube and see which sounds survive. Undo to bring back the last puff. |

See the [builder’s notes](docs/collection.md) for attachment points, forces and practical limits.

- **Breakfast Bell** starts with a 42 mm marble at the top of a bentwood switchback. Press **Run** and watch ten dominoes tip a lever. Click **Lever** in the filmstrip and choose **0.25×** to see how the lever hits the suspended striker.
- **Across the Room** sends a 25 mm marble from a high shelf to a workbench and then to the floor. Choose the project name at top left to switch examples. Use **One Take** to travel through both drops, the swinging gate and the growing domino rows. Switch to **Wide** to see the whole room.
- [**Rolling Chime**](examples/rolling-chime.rg.json) sends a wooden roller into eight dominoes. The last tile strikes the brass A5 at 1.008 s. In **Edit → Inspector**, select Roller and delete it. Run again, then undo the deletion in Build to hear the note return.
- **Build from scratch** with **Project menu → New tabletop**. Click **Ramp**, **Marble**, **Domino**, **Bell** in order. Clicks suggest a continuation when there is space. Dragging from the shelf gives you control over the location. Try setting domino spacing to 35 mm in the inspector. Use **Undo** and **Redo**, then run again. [Around the Corner](review/corner.rg.json) is a saved example built this way.

For a longer build, start empty with Snap on. Click **Ramp → Marble → Domino → Lever → Pendulum → Bell**. The pendulum suggested after a lever has a 14 g maple bob assembly. Run the machine once. Change the pendulum's moving mass to 36 g and the bell rings a little later. At 115 g the lever still hits the bob but the swing falls short. Undo both mass changes to restore the light striker.

The **Run** button starts a fresh physics trial. **Watch** opens a paused replay and reuses a matching take when available. Choose **Edit** to return to the exact authored starting positions. Removing the lever from Breakfast Bell or Across the Room silences the bell. Open **Run diagnostics** to jump to an impact and see which handoff is missing. **Project menu → Replay last success** lets you compare the working version without discarding the failed edit. Save the take to keep it after closing or changing projects.

In **Direct**, choose **Film → Create new direction** to keep several edits of a recording. Compare the same physical handoff across two versions, loop a range or move the camera and its target independently. **Save directions** keeps the recording and all versions in one portable `.rgdirection`. Open it through **Project menu → Open library or file**.

In the classic **Director** view, the filmstrip marks chapters. Try clicking **Dominoes**, **Lever** and **Bell** in Breakfast Bell. Each button takes you to the action within the same tracking shot. Play through **Floor run** and **Relay** in Across the Room to see the camera turn with the marble. **Wide** shows the whole machine and **Free** lets you choose the view. A saved take uses the current Director when you reopen it. A saved `.rgfilm` keeps the exact edit you exported.

## Find a part

The eight everyday parts stay on the shelf. Open **Parts** to browse 130 families, 189 presets and 411 combinations of preset and finish. Search by name, size, material or action. Select a family to see its presets, finishes and real dimensions. Drag the drawer handle to resize it. Wide screens also offer a right dock. Star a choice to keep it in Favorites. Recent shows the last preset used from each family.

| Tabletop · Browse all parts | Room · Filter by action |
| --- | --- |
| [![Breakfast Bell above the open drawer showing the first two rows of parts](review/table-parts-preview.webp)](review/table-parts.png) | [![Across the Room with the parts library docked on the right, filtered to Transfer motion with the roller selected](review/room-parts-preview.webp)](review/room-parts.png) |

- **Quick insert** opens with **/** or the Insert button. Type `cylinder`, `guide a marble` or `sound`. Use ↑ and ↓ to browse, **Tab** for presets, and the speaker to hear a bell or chime. Tap a surface to change the preview position. Press **Enter** in search to place or **Esc** to cancel. With Snap on, the **Fits** filter checks clearance at the selected connection. Run the machine to test whether motion transfers.
- **Kits** help you collect choices without placing any objects. On a new tabletop with Snap on, choose **Parts → Kits → Rolling chime → Fill tray → Use tray**. Add the straight ramp, roller, dominoes and chime in shelf order. Press **Run**.
- **Tray** belongs to the project. **Save set** keeps a reusable copy under **My sets** in this browser. You can rename it, fill another project's tray or remove a tray item without changing either design. Use the shelf icons to switch between Essentials, Favorites and Tray.

For contributors, [adding a preset or mechanism](docs/parts.md) includes an 18 mm marble, thumbnail capture, physics and review steps.

## Edit at any scale

| Action | Controls |
| --- | --- |
| Navigate | Drag empty space to orbit, right-drag to pan, scroll toward the pointer to zoom. Two fingers pan or pinch on touch. |
| Frame a part | Double-click it, press **F** on a selection or use the focus icon beside a part in the assembly. **Home** fits the machine. The view cube opens the view menu and bookmarks. |
| Make a precise edit | **I** opens the inspector. Search the assembly and press **Enter** to focus a match. Edit X, Y and Z in millimetres. Use arrow keys or **Page Up / Down** for 1 mm nudges outside fields. Hold **Shift** for 10 mm. |
| Drop to a surface | Select a part or assembly and press **D** or choose **Drop to surface** in the toolbar. The selection moves straight down until it touches another part, the board, the bench or the floor. Spacing and rotation stay intact. During a drag, **D** lowers the preview and **Esc** cancels. In Quick insert, use **Drop to surface** before **Place**. |
| Place and measure | **V** selects, **G** moves, **R** rotates and **M** measures between two points. Drag coloured handles for one axis. Hold **Shift** while moving to lift, or **Alt** to bypass snapping. |
| Adjust a ramp | Choose **Straight**, **Curve** or **Switchback** in the inspector. Negate the half span to mirror both turns. **Place marble on ramp** seats a marble at the high end. A marble seated exactly at the start follows a change of track profile. |
| Work on an assembly | Shift-click parts, then **Ctrl+G** to group. **Ctrl+Shift+G** ungroups. Alt-click selects a single member. Isolate a selection or hide surroundings from the view menu to work in tight spaces. |
| Manage edits | **Ctrl+D** duplicates, **Delete** removes, **Ctrl+Z** undoes and **Ctrl+Y** redoes. **Ctrl+S** saves a copy. Use **?** for the in-app guide. |
| Review | **Space** runs or toggles playback. While watching, **←** and **→** step a recorded frame, or one second with **Shift**. **M** mutes. **Esc** returns to the editor. |

Dimensions are in metres internally. The two example spaces set the surrounding furniture and the height of the working surface. Zooming changes only the view, grid and snap increments. For the 25 mm edit, choose **Across the Room → Inspector → Focus Glass marble**, nudge once, save a named view, then **Save as…** and reopen the saved copy from the library.

## Keep, film and share

- The [local film viewer](http://127.0.0.1:4173/review/) is available while the preview is running. It also [opens directly from disk](review/index.html). Use the labels under either movie to jump to a handoff, or choose **Open in workshop** to edit the machine.
- The current draft autosaves in this browser. **Save as…** stores a named design locally. The bookmark in Watch saves a recording separately. Reopen either through **Project menu → Open library or file**. Browser storage belongs to the current profile, protocol, host and port. Export files to keep an independent copy. Use one editing tab per origin.
- **Share → Copy link** includes a compressed design in the URL fragment. Anyone with the link and access to the same app can open, run and edit that copy without an account. For large machines use **Design file** (`.rg.json`). **Take file** (`.rgtake`) includes the starting design, sampled poses and real contacts. It can replay without recomputing physics.
- **Watch → Share → Export film** renders every frame at 1920 × 1080 and 60 fps, with the selected camera and sound. Directed movies use the timing saved in Direct. Watch speed changes only the preview for these films. Classic Director, Wide and Free use the selected playback rate. The export uses MP4 when the browser can encode H.264 and AAC, with WebM as an alternative. It omits the interface. A slow-motion movie is longer and takes more time and memory to encode.
- **Watch → Share → Export for local rendering** saves a single `.rgfilm` with recorded motion, camera cuts and the stereo mix. Close the browser and render with [RG Render for Windows](desktop/rg-render/README.md). It supports native 4K, linear EXR frames, MP4 and ProRes 422 HQ. Choose Rust/OptiX or the optional Blender Cycles reference. Both run locally. For directed movies, use an RG Render build from this revision with [RG Film v2 support](renderer/FORMAT.md). It can also open existing v1 films and supports [all 130 workshop families](renderer/COVERAGE.md).
- **Record video** captures the live view at the current canvas size. It can drop frames under load. Use **Export film** for a smooth finished copy. Neither approach records a microphone or the desktop.
- Generate public links from the hosted workshop. Localhost links work only on a computer running its own preview. The workshop uses browser storage and needs no account or database server. Use **Design file** and **Take file** to move work between localhost and the published site.

Serve the site over HTTP on localhost or HTTPS on another host. Opening the workshop HTML with `file://` prevents worker loading. To make an editor-only archive from the project root on Windows, run

```powershell
.\Start-Workshop.ps1 -Task build
New-Item -ItemType Directory -Path output -Force | Out-Null
Compress-Archive -Path 'dist\*' -DestinationPath 'output\rg-machines-web.zip' -Force
```

## Verify the build

Run these from the project root. With the project-local Node installation on Windows, use the launcher's `-Task` option so npm also runs under that version. A system-wide `npm.cmd` may select the Node executable installed beside it even when a different version is first on the path.

```powershell
.\Start-Workshop.ps1 -Task build
.\Start-Workshop.ps1 -Task test
.\Start-Workshop.ps1 -Task test:browser
```

The browser suite uses installed Chrome and Edge. It reuses the app on port 4173 or starts a preview of the last production build. Keep the preview running separately for the benchmark and capture scripts. Run each measurement on its own. Every script name below also works with `-Task`. With a supported system-wide Node and npm, use

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run test:browser
npm.cmd run test:cadence
npm.cmd run benchmark
npm.cmd run benchmark:parts
npm.cmd run review:parts
npm.cmd run review
npm.cmd run verify:gallery
npm.cmd run verify:films
```

`npm.cmd run build` includes the strict TypeScript check. For ten independent runs per solver rate, see [the physics report](src/physics/README.md).

- **benchmark:parts** builds an isolated catalog with 250, 1,000 and 5,000 extra families and measures opening, searching, scrolling, live cards and image use. **review:parts** captures the library layouts and builds, films, breaks and restores Rolling Chime through the public editor. Both write under `output/prop-library/`.
- **test:cadence** runs the actual editor in Chrome, then repeats the remove-and-restore test while delivering every second and every third animation frame. It compares all contacts and pose bytes in the downloaded recordings. It leaves wall time and the worker unchanged. It also checks that reopening Watch preserves the chapter strip and starts no new simulation.
- **benchmark** plays both machines at 1080p with sound on in Chrome and Edge, each on automatic graphics and WebGL 2. Both scripts write diagnostics to `output/performance/`.
- **review** saves the films, screen captures, downloadable designs, takes and a local viewing page in `output/review/`. **verify:gallery** opens each design in a fresh browser context, checks the files and replays the bell strikes and final puff. **verify:films** checks video timing, frame count, stereo output and the bell and whistle waveforms against the recordings. Only this last check needs FFmpeg and ffprobe on the path.

The browser scripts accept `RG_PREVIEW` for a different local origin. For the benchmarks and captures, set `RG_BROWSER` to `chrome` or `msedge`, `RG_RENDERER` to `auto` or `gl`, `RG_SKIP_VIDEO=1` for screenshots and machine files alone, `RG_FINALE_ONLY=1` to capture just The Curtain Call, or `RG_REVIEW_DIR` to change the output directory. To check the included viewer on the preview server, set `$env:RG_REVIEW_DIR='review'` and `$env:RG_VIEW_ON_SERVER='1'` for `verify:gallery`. In a browser, [force WebGL 2](http://127.0.0.1:4173/?gpu=gl) if the default graphics path has trouble.

### Check a packaged site in a subfolder

The optional static build test needs Python 3 for a temporary local server and ffprobe for the exported film. In one PowerShell window, from the project root, run

```powershell
.\Start-Workshop.ps1 -Task build:pages
New-Item -ItemType Directory -Force -Path 'output\pages-preview\rg-machines' | Out-Null
Get-ChildItem -LiteralPath 'dist-pages' | Copy-Item -Destination 'output\pages-preview\rg-machines' -Recurse -Force
python -m http.server 4182 --bind 127.0.0.1 --directory output/pages-preview
```

In a second window from the same folder, run

```powershell
$env:RG_PREVIEW = 'http://127.0.0.1:4182/rg-machines/'
$env:RG_REVIEW_DIR = 'dist-pages/review'
$env:RG_VIEW_ON_SERVER = '1'
try {
    .\Start-Workshop.ps1 -Task verify:gallery
    .\Start-Workshop.ps1 -Task verify:static
} finally {
    Remove-Item Env:RG_PREVIEW, Env:RG_REVIEW_DIR, Env:RG_VIEW_ON_SERVER
}
```

Stop the temporary server with **Ctrl+C**. [The viewer check](scripts/verify-gallery.mjs) exercises navigation, cue seeking, playback, downloads and all four design links. [The workshop check](scripts/verify-static.mjs) exports a tabletop film and verifies the decoded frame count against the edited duration and checks stereo sound. It then opens the room link in a clean browser context and compares the events and poses with the included recording.

## How it works

The project uses TypeScript, Vite, React, Three.js and deterministic Rapier 3D in a Web Worker. Shelf photos come from the same meshes as the scene. The design and recording drive the geometry, filmstrip and audio. The physics model uses rigid bodies and fixed structural mounts. It approximates rolling resistance, flexible connections, air jets and the bell surface. It does not model structural failure. See the [architecture and file formats](src/contracts.md), [solver calibration](src/physics/README.md) and [review results](review/README.md).
