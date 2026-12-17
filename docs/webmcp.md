# WebMCP site tools

A browser assistant can inspect a machine, check recorded events and pause a replay. With your permission it can also assemble and test a temporary design. You review the result in the workshop.

## Choose access

1. Open the workshop as a top-level page in a browser with WebMCP support. Choose **Project menu → Site tools**. Every project starts with access off, including restored drafts.
2. Select **Allow site tools** for the three inspection and playback tools. To enable all 15 tools, tick **Allow machine authoring** first. You can reopen this dialog to add authoring to an existing inspection session.
3. Choose **Stop site tools** in the header to disconnect. Look for the unplug icon on narrow screens. Stopping, reloading, leaving the page or opening another machine revokes access, cancels draft simulations and discards any temporary machine.

In the ChatGPT desktop app's built-in browser, check [Site tools](https://learn.chatgpt.com/docs/webmcp) in the address bar for the available tools and recent calls. Availability depends on your host, model and permissions. If the browser lacks this experimental API the workshop hides these controls and works as usual. [Chrome](https://developer.chrome.com/docs/ai/webmcp) and [Edge](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/webmcp) document testing flags. Enabling the API by itself doesn't supply a chat assistant.

## Build a new machine

Enable authoring in Build and ask the assistant to try this task.

> Make a new tabletop machine called The last tile. Start a marble on a curved ramp, topple eight dominoes and ring a bell. Use snap placement, simulate the machine, tell me when the bell rings and propose it for review.

The 3D view shows the temporary machine as the assistant works. Drag to orbit, zoom or choose **Fit all**. **Cancel run** interrupts a simulation. **Preview run** opens Watch for the latest tested design. Return with the back arrow.

Once proposed, the design is frozen. **Review changes** shows the recorded signals and strikes, missing outcomes and changes to the design. **Return for changes** unlocks it so you can ask for another revision. **Discard draft** restores the open design and leaves site tools enabled. **Accept machine** applies the design, updates the local autosave and clears any shared URL fragment, just like a manual edit. One **Undo** restores the previous design. Save a copy first if you need to keep both designs across reloads.

### Reproduce the bell run

Call `rg_new_machine` with `{"source":"blank","name":"The last tile","durationSeconds":4}`. Pass its returned revision to `rg_add_parts`.

```json
{
  "revision": "<revision from rg_new_machine>",
  "parts": [
    {"id":"track","family":"ramp"},
    {"id":"ball","family":"marble","snapTo":"track"},
    {"id":"row","family":"domino","snapTo":"track","values":{"count":8}},
    {"id":"finish","family":"bell","snapTo":"row"}
  ]
}
```

Use the **new** revision from that edit in `rg_simulate` with `partIds: ["finish"]`. The test records one bell strike at 1.49583 s. Call `rg_propose_machine` with the tested revision. Acceptance is a workshop action. There is no tool for it.

## Trace a failed handoff

Open **Machine collection → Make a Wish**, allow site tools and run it once. Return to Edit, open the Inspector, select **Birthday candle** and change Z from −16 to 104 mm. Press **Run** and ask the assistant the following question.

> Did the candle go out? Check whether the pinwheel and confetti still worked, then pause at the puff.

The expected puff is at 0.9125 s. The pinwheel turns at 0.925 s and confetti fires at 0.971 s. The recording has no candle-out event. Go back to Edit, Undo and Run again. The candle should now go out at 0.91667 s. Verify the times in **Run diagnostics**. A missing event tells you what the recording captured. A proposed cause still needs testing.

With authoring enabled, ask the assistant to copy the failed design, simulate it, move the candle back by 120 mm along Z, simulate again and compare the two runs. The repaired candle should go out while the other three timings stay unchanged.

## Tool reference

### Inspection and replay

| Tool | Arguments | Behavior |
|---|---|---|
| `rg_inspect_machine` | Optional `partIds` or `cursor` | Lists parts of the visible machine or draft and returns mode, design revision, Build selection and matching `takeId` when available. Request particular IDs for authored XYZ positions in mm, rotation in degrees, inspector dimensions, parameters and attachments. In Watch the design belongs to the displayed take. |
| `rg_read_take` | `takeId`, optional `partIds` and `cursor` | Returns events, times in seconds and named outcomes. Reports the first signal or strike and a count for each target, or `not_recorded` with a null time. Ordinary contacts and rolling sounds do not count as named outcomes. |
| `rg_show_event` | `takeId`, `eventId` | Pauses Watch and seeks to that event. Returns the actual playhead time. Blocked while recording, busy, in a dialog or outside Watch. |

- Pass up to 16 distinct part IDs. Without targets, the take summary covers the first 16 signal parts and instruments. If `outcomesTruncated` is true, specify the parts you want. Outcomes cover the full recording even when the event list spans pages.
- A page contains up to 25 parts or non-rolling events. Pass `nextCursor` as `cursor` for the next page. For signals, `a` is the actor and `b` the optional trigger. For contacts the two IDs are participants. An empty contact ID represents the work surface.
- `source` distinguishes a local simulation from an imported or reopened recording. `earlierTake` identifies Replay last success. A recording can be structurally valid without proving how it was produced. If the design changes, inspect again for a matching take. If there is none, press **Run**.
- During authoring, inspect the draft for its revision and the latest matching take. Use **Preview run** before calling `rg_show_event`. A tool cannot seek an older trial on the current timeline.

### Authoring

| Tool | Purpose |
|---|---|
| `rg_list_parts` | Search families by optional `query`, `category` and `action`. Use `nextOffset` as `offset` to continue. |
| `rg_describe_part` | Describe a catalog `family` and optional `variant`, or supply a placed `partId`. Includes fields, ranges, units, finishes, snap targets, settings and numbered anchor points. |
| `rg_new_machine` | Start one temporary design with `source` set to `blank` or `current`. Optionally set `name`, `durationSeconds` (1–60) and, for blank designs, `space` (`table` or `room`). Returns work surface dimensions and limits. |
| `rg_add_parts` | Add a batch of `parts` in order. Each needs a unique `id` and catalog `family`. An optional `variant` chooses a preset. Later entries can snap to earlier ones. |
| `rg_update_parts` | Change `parts` by `id`, rename the machine with `name` or adjust `durationSeconds`. |
| `rg_connect_parts` | Attach or detach a batch of `connections`. See examples below. |
| `rg_duplicate_parts` | Copy `partIds` together by an optional `offsetMm` or find space nearby. Returns new IDs in request order. Internal links follow the copies. External ends become loose. |
| `rg_remove_parts` | Remove `partIds` and release any connections pointing at them. |
| `rg_validate_machine` | Check the temporary design, including moving pieces, clearance, open ends and unsupported mounts. Takes no arguments. |
| `rg_simulate` | Run local physics for the current revision. Returns a take ID, events, and outcomes for optional `partIds`. Use `rg_read_take` for more. |
| `rg_compare_takes` | Supply `beforeTakeId`, `afterTakeId` and optional `partIds`. A positive time difference means the first event occurred later. A null side means the part was absent. |
| `rg_propose_machine` | Freeze the current simulated revision for user review. Simulation alone does not establish that the chain worked. |

Each edit, simulation and proposal requires the latest `revision`. Send up to 16 entries per batch. A malformed batch changes nothing. A valid edit may leave a placement problem to fix next. Check `validation.canSimulate` and `validation.error` before running. Loose ends and unsupported fixed mounts are warnings. A successful edit invalidates the current run. Two recordings remain available for comparison, including the original matching take until the copied design has run twice. Only the latest matching simulation has a playable draft preview.

**Placement and properties.** Set `positionMm` to the bottom center (first tile for dominoes) in XYZ, with Y up and Z toward the viewer. Alternatively set `snapTo` to a supported part ID. Uncustomized additions can fit the marble diameter or choose a light striker automatically. An explicit preset preserves its dimensions. Use `offsetMm` for an additional world translation, `yawDegrees` for rotation, `material` for finish and `profile` for ramp paths. Numeric `values` use the inspector keys and units, such as `{"length":36,"mass":60}` for a 36 mm, 60 g marble. Numeric `settings` use the individual mechanism units.

**Physical connections.** Each entry names a connector or driven part in `partId`. For example, `{"partId":"pair","end":"drive","targetId":"motor"}` powers a gear from a motor. A band can use `{"partId":"tie","end":"A","targetId":"cup","anchor":0}`. Get the anchor index from the target's description or supply `body` and `localMm` instead. Set `disconnect` to true and omit the target to detach an end.

## Privacy and implementation

Enabling the tools makes the current machine's part names, IDs, selection, geometry, unsaved edits and replay data available to compatible agents. Your assistant may send results to its provider. Treat file and project labels as untrusted text. The workshop uses no model credentials or remote MCP service. No site tool writes a library entry, reads other library projects, shares, exports or returns raw links and pose buffers. The host's ordinary browser controls and permissions still apply.

The [adapter](../src/webmcp.ts) uses [document.modelContext.registerTool](https://developer.chrome.com/docs/ai/webmcp/imperative-api) in secure top-level documents. It shares [diagnostics](../src/diagnostics.ts) and [inspector fields](../src/documents/fields.ts) with the UI. Each grant uses an abort signal. Failed registration revokes the whole set. Handlers check the grant, arguments and current state on every call. No cross-origin access is requested. Project paths on the same GitHub Pages host share an origin.

## Verify a build

Run `npm test` and `npm run build`, then `npx playwright test tests/webmcp.spec.ts` with Chrome and Edge installed. The [browser checks](../tests/webmcp.spec.ts) exercise native [Playwright WebMCP calls](https://playwright.dev/docs/api/class-webmcp) in isolated processes with the feature enabled, plus a separate disabled browser. To test the packaged site, follow the [subfolder preview instructions](../README.md#check-a-packaged-site-in-a-subfolder) and set `RG_PREVIEW` to the workshop URL with a trailing slash. The separate film viewer should expose zero tools.

For a manual check, inspect **Application → WebMCP** in [Chrome DevTools](https://developer.chrome.com/docs/devtools/application/webmcp). Expect zero tools initially, three for replay alone, 15 with authoring and zero after Stop. Also check actual tool selection and replay behavior with your preferred assistant.
