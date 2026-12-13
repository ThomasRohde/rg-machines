# WebMCP site tools

A browser assistant can inspect the machine you have open, read a completed run and pause the replay at a recorded event. You control when to run the simulation and whether to change the design.

## Try it

1. Open the workshop as a top-level page in a browser with WebMCP support. Choose **Project menu → Site tools → Allow site tools**. Access starts off for every project, including restored drafts.
2. Press **Run**. In the browser assistant's chat, ask “Which parts moved the action forward? Show me the moment the bell rang.” The assistant can pause Watch at the recorded strike. You can play from there at 0.25×.
3. Choose **Stop site tools** in the Build or Watch header to disconnect. On narrow screens look for the unplug icon. Opening another machine, leaving the page or reloading also ends access.

In the ChatGPT desktop app's built-in browser, check [Site tools](https://learn.chatgpt.com/docs/webmcp) in the address bar for the available tools and recent calls. Availability depends on your host, model and permissions. If the browser lacks this experimental API the workshop hides these controls and works as usual. [Chrome](https://developer.chrome.com/docs/ai/webmcp) and [Edge](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/webmcp) document testing flags. Enabling the API by itself doesn't supply a chat assistant.

### Trace a failed handoff

Open **Machine collection → Make a Wish**, allow site tools and run it once. Return to Edit, open the Inspector, select **Birthday candle** and change Z from −16 to 104 mm. Press **Run** and ask the assistant the following question.

> Did the candle go out? Check whether the pinwheel and confetti still worked, then pause at the puff.

The expected puff is at 0.921 s. The pinwheel turns at 0.933 s and confetti fires at 0.971 s. The recording has no candle-out event. Go back to Edit, Undo and Run again. The candle should now go out at 0.925 s. Verify the times in **Run diagnostics**. A missing event tells you what the recording captured. A proposed cause still needs testing.

## What the tools expose

| Tool | Arguments | Behavior |
|---|---|---|
| `rg_inspect_machine` | Optional `partIds` or `cursor` | Lists parts and returns mode, design revision, Build selection and matching `takeId` when available. Request particular IDs for authored XYZ positions in mm, rotation in degrees, inspector dimensions, parameters and attachments. In Watch the design belongs to the displayed take. |
| `rg_read_take` | `takeId`, optional `partIds` and `cursor` | Returns events, times in seconds and named outcomes. Reports the first signal or strike and a count for each target, or `not_recorded` with a null time. Ordinary contacts and rolling sounds do not count as named outcomes. |
| `rg_show_event` | `takeId`, `eventId` | Pauses Watch and seeks to that event. Returns the actual playhead time. Blocked while recording, busy, in a dialog or outside Watch. |

- Pass up to 16 distinct part IDs. Without targets, the take summary covers the first 16 signal parts and instruments. If `outcomesTruncated` is true, specify the parts you want. Outcomes cover the full recording even when the event list spans pages.
- A page contains up to 25 parts or non-rolling events. Pass `nextCursor` as `cursor` for the next page. For signals, `a` is the actor and `b` the optional trigger. For contacts the two IDs are participants. An empty contact ID represents the work surface.
- `source` distinguishes a local simulation from an imported or reopened recording. `earlierTake` identifies Replay last success. A recording can be structurally valid without proving how it was produced. If the design changes, inspect again for a matching take. If there is none, press **Run**.
- The two read tools return structured data. The third changes only playback. No tool edits, saves, shares, exports, reads other library entries or returns raw links and pose buffers. The browser's ordinary controls and permissions still apply.

## Privacy and implementation

Enabling the tools makes the current machine's part names, IDs, selection, geometry, unsaved edits and replay data available to compatible agents. Your assistant may send results to its provider. Treat file and project labels as untrusted text. The workshop uses no model credentials or remote MCP service.

The [adapter](../src/webmcp.ts) uses [document.modelContext.registerTool](https://developer.chrome.com/docs/ai/webmcp/imperative-api) in secure top-level documents. It shares [diagnostics](../src/diagnostics.ts) and [inspector fields](../src/documents/fields.ts) with the UI. Each grant uses an abort signal. Failed registration revokes the whole set. Handlers check the grant, arguments and current state on every call. No cross-origin access is requested. Project paths on the same GitHub Pages host share an origin.

## Verify a build

Run `npm test` and `npm run build`, then `npx playwright test tests/webmcp.spec.ts` with Chrome and Edge installed. The [browser checks](../tests/webmcp.spec.ts) exercise native [Playwright WebMCP calls](https://playwright.dev/docs/api/class-webmcp) in isolated processes with the feature enabled, plus a separate disabled browser. To test the packaged site, follow the [subfolder preview instructions](../README.md#check-a-packaged-site-in-a-subfolder) and set `RG_PREVIEW` to the workshop URL with a trailing slash. The separate film viewer should expose zero tools.

For a manual check, inspect **Application → WebMCP** in [Chrome DevTools](https://developer.chrome.com/docs/devtools/application/webmcp). Expect zero tools initially, three after allowing access and zero after Stop. Also check actual tool selection and replay behavior with your preferred assistant.

## Authoring workflow

The authoring tools build a temporary machine from scratch or from the current design. The assistant can discover parts, place and connect them, run the physics simulation and compare results before asking for review. Review happens in the workshop. Only the person at the workshop can accept the proposal. Accepting creates one undoable edit. Discarding leaves the open project intact.

Inspection and replay remain available independently. Authoring needs a separate opt-in and ends with the site tools session. An assistant cannot accept its own proposal, save to the library, share a link or export a film.
