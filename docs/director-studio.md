# Direct a recording

Start with **Across the Room** and press **Run**. One Take opens on the blue marble and travels through the entire performance. Watch the room open up as the marble approaches the first drop. Then choose **Direct**. The film is already there, ready to change.

For a finished project use **Project menu → Open library or file** and choose the downloaded `.rgdirection`. From inside Direct, open the direction library at top left and choose **Open directions…**. The project includes the recording.

## Choose a starting film

In Watch change **Camera** while paused on an event. The new version finds the corresponding moment of the recording. **Watch** from Build can open a matching recording immediately in the classic Director view. **Run** starts a fresh performance and plans One Take. The same menu keeps **Wide**, **Free**, **Director** and the named edits.

| Style | Where it helps |
| --- | --- |
| One Take | See how one machine fits together. The camera can wait for an arrival, lead a drop or drift back as the bell rings. |
| Cinematic | Stay through a readable handoff, change angle for the next mechanism and slow selected short exchanges. |
| Documentary | Check cause and effect at recorded speed. |
| Spectacular | Try a more energetic camera with stronger changes of speed. |

In **Direct → Film** choose a style and tune the available controls. **Create new direction** keeps the existing film. Pace sets the overall rhythm, Energy changes camera movement and Closeness changes framing. Slow motion and Cuts control the director’s freedom to stretch time or change shots. A planner can be cancelled. Automatic One Take always uses a single uninterrupted shot. Adding your own cuts or a replay creates an edited version.

## Try a first edit with Breakfast Bell

1. **Run** the machine. Select **Cinematic** in Watch and enter **Direct**. In the direction library choose **Duplicate**, then **Rename**. The original stays available for comparison.
2. Find the last domino and the lever on the event track. Click an event to seek. Shift-drag across the ruler to select the exchange, or set the in and out points with **I** and **O**. Drag either end to trim the selection. **L** loops the passage. Zoom in to separate close events.
3. Watch the two clocks. **Film** measures time for the audience. **Take** follows the recording. Slowing a passage adds film time. A hold stops the take clock. A replay returns to an earlier take time at a cut. The original impacts stay on the recording.
4. In **Timing** try **0.5×** and set a short ease at each end. Choose **Apply speed**. The ease is measured in recorded seconds. Try **Natural** for the bell's familiar pitch or **Physical** to hear it stretch with the action. The Watch rate is a temporary monitor control on a directed film. Use Direct for exported speed changes. Check mute before exporting.
5. In **Shot**, use **Try other angles**. Play the alternatives in the monitor. Keep one or close the comparison to return to the original. **Lock passage** protects the section. **Regenerate passage** replaces only eligible automatic material within the selection or current shot. Explicitly applying movement can replace the selected camera keys. Duplicate first when trying a different idea.
6. In **Film → Check movie**, jump to any warnings. Play the approach, the contact and the outcome at normal viewing speed. Save the project, then export a viewing copy.

## Set a camera path

Use **Split here**, **Join left** and the handles between shots to change cuts. Choose Follow, Lead, Await, Reveal, Handoff, Orbit, Hold or Pullback to direct a shot or selected passage. Set the subject and receiver for the handoff. **Hold** in Shot holds the camera. In **Timing**, **Insert hold** freezes the physical movement. **Insert replay** repeats the passage from your chosen angle.

In **Camera**, choose **Free camera**, orbit the view and press **Capture**, or set a key at the playhead. Turn on **3D overview**. Navigate around the machine separately from the audience preview. Drag the camera and target handles, then play through the result. Use the numeric fields for precise changes to position, aim, field of view and focus. Moving the focus alone can shift attention from the lever to the striker without panning. Choose easing, scrub and add a second key. Drag keys on the timeline to retime them. The browser shows framing and focus controls. Judge optical depth of field and shutter blur in RG Render.

The visibility check samples movement, clearance and sight lines. A clear result cannot guarantee the entire silhouette stays visible. On a constrained route, inspect the reported interval, try a wider framing or a manual target, or compare a Cinematic angle. The director keeps One Take continuous even if it has to compromise. Recordings with only 60 Hz poses use interpolation. A new run can provide denser movement for slow motion.

| Keys in Direct | Action |
| --- | --- |
| Space, M, L | Play or pause, mute, loop |
| ← or →, Shift with arrows | One 60 fps frame, one second |
| Home, End, I, O | Start, end, range in, range out |
| S, K, Delete | Split, set a camera key, remove the key at the playhead |
| Ctrl+D, Ctrl+S | Duplicate, save all directions |
| Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y | Undo and redo |
| Esc | Close the current overlay, preview or selection, then return to Watch |

## Keep the right files

**Compare versions** aligns the same physical moment across edits. **Restore original direction** retrieves the version as created or opened in this session. Undo can reverse the restore. Save a separate project to keep a permanent earlier version. Returning to Build keeps the edits for this recording. Before replacing unsaved work the workshop offers to save it. A browser download still needs to finish successfully.

| File | What travels with it |
| --- | --- |
| **Save directions** · `.rgdirection` | Recording and all named edits, including manual keys, timing, locks and the selected version. Undo history is local to the session. Ordinary design autosave and the Watch bookmark do not save directions. |
| **Export → Video** | Clean 1080p60 viewing copy with the selected sound setting. Browser encoding support determines the format. |
| **Export → RG Render** · `.rgfilm` | A single resolved edit for [the matching RG Render build](../desktop/rg-render/README.md), including the recorded poses and sound mix unless muted. RG Film v2 needs a v2 reader. The current reader also opens v1. |
| Take · `.rgtake` | Starting design, physical motion and contacts. Use this to direct a new film. |

If you have the local Windows build, open a film with the matching desktop executable from the repository root. This leaves your installed version alone.

```powershell
& '.\desktop\rg-render\target\debug\rg-render.exe' '.\output\director\showcase\table.rgfilm'
```

For a browser assistant, see [Direct a film through WebMCP](webmcp.md#direct-a-film-through-webmcp). For clocks, limits and file validation, see [Inside RG Machines](../src/contracts.md).

## Reproduce the checks

Use the [local setup](../README.md#quick-start). Run the unit, browser and renderer checks from the repository root. The optional Toy Shop regression uses `RG_TOY_TAKE` pointing to an existing local recording.

```powershell
npm.cmd test -- src/direction tests/renderer
npm.cmd run build
npm.cmd run test:browser -- tests/studio.spec.ts tests/director-webmcp.spec.ts
```

For a new local proof, run `npm run dev -- --host 127.0.0.1 --port 5187 --strictPort` in another terminal. Use a fresh name to avoid replacing an existing movie.

```powershell
$env:RG_PREVIEW = 'http://127.0.0.1:5187/'
node scripts/director-films.mjs room 'One Take' room-check preview
node scripts/director-films.mjs table Cinematic bell-check preview
```

The driver uses the actual browser modules and encoder. The preview setting makes a 960 × 540, 30 fps movie in `output/director/preview`. Use `showcase` for full size. Reopen the project in Direct, scrub around each contact and compare the camera and event against the movie. See [RG Film](../renderer/FORMAT.md) and [renderer checks](../renderer/README.md) for native output.
