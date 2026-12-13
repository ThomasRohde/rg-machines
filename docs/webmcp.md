# WebMCP for RG Machines

Proposal · 13 December 2026 · [Published workshop](https://thomasrohde.github.io/rg-machines/) · [Source reviewed](https://github.com/ThomasRohde/rg-machines/tree/12129b473929d301f2771b2ce4410160d7f5bacc)

**Start with a replay assistant.** Give a browser agent three tools to inspect the open machine, read its recorded events and pause the replay at a specific handoff. Keep **Run** and all edits under the builder's control for the first release. If the agent can reliably explain a failed run, let it try one move on a copy and leave the decision to the builder.

## The first question it should answer

> The confetti went off. Why is the candle still burning? Show me the moment to inspect.

I ran [Make a Wish](https://thomasrohde.github.io/rg-machines/#example=wish) on GitHub Pages in a fresh Chrome session. I changed only **Birthday candle → Position → Z**, ran again, then used Undo and reran. These are the times shown in Run diagnostics, in seconds.

| Run | Candle Z | Puff | Candle out | Pinwheel turned | Confetti |
|---|---:|---:|---:|---:|---:|
| Original | −16 mm | 0.921 | 0.925 | 0.933 | 0.971 |
| Moved 120 mm | +104 mm | 0.921 | No event | 0.933 | 0.971 |
| After Undo | −16 mm | 0.921 | 0.925 | 0.933 | 0.971 |

The agent should pause the second take at the puff and explain what the recording shows.

> The bellows fired at 0.921 s. The pinwheel turned and triggered the confetti, but the candle never went out. It's 134 mm off the bellows centreline in Z. I'd try moving it back toward the jet.

The distinction matters. The [example](../src/collection/wish.ts) puts the bellows at Z = −30 mm. The [air model](../src/props/world.ts) checks wind at the wick. The recording establishes which events occurred. The explanation is a hypothesis the builder can test. Even a partially working run can replace `lastSuccess` because [Workshop.present](../src/workshop.ts) accepts **any** signal, bell or chime. An agent should report the outcomes the user asked about individually.

## Why this fits Pages

WebMCP is a [Community Group draft](https://webmachinelearning.github.io/webmcp/) dated 10 December 2026. A page offers JavaScript functions to a compatible agent. The functions run against the same live state the person sees. That gives the agent access to the selected part, unsaved geometry and precise event times that are difficult to infer from a 3D canvas. The person opens the workshop and asks for help in the host's chat. The workshop can stay on [static GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) with no embedded model, API key, account service or remote MCP server. Closing the page ends access to its tools.

| Environment | What to plan for |
|---|---|
| ChatGPT desktop app | [Site tools](https://learn.chatgpt.com/docs/webmcp) allow ChatGPT Work and Codex to discover page tools in the built-in browser, subject to model, workspace, browser and site permissions. This is the first agent experience I'd target. Verify it in the actual host. |
| Chrome and Edge | Both [Chrome](https://developer.chrome.com/docs/ai/webmcp) and [Edge](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/webmcp) document experimental access via testing flags and origin trials. API availability alone supplies no assistant. |
| Other visits | Keep every existing action available. Skip registration and its controls when the API is absent or blocked. Keep the [film viewer](https://thomasrohde.github.io/rg-machines/review/) unchanged. |

**What I verified.** With WebMCP enabled, the public workshop (bundle `index-QXj8rAT8.js`) and viewer both loaded over HTTPS and returned empty tool lists. On a separate disposable page, headless Chrome 158.0.8127.108 and Edge 159.0.4402.55 exposed no registration method by default. With `--enable-features=WebMCP`, both registered a read-only test tool, returned the requested value through [Playwright's WebMCP API](https://playwright.dev/docs/api/class-webmcp) and removed the tool on abort. The proposed workshop tools and their use by a real agent remain untested.

## First release

In a compatible browser, offer **Project menu → Allow site tools for this machine**. Explain that an agent can read part geometry and recorded events, and pause or seek playback. Leave this off by default because the workshop can restore a private draft on startup. When enabled, show an indicator with a Stop action in both Build and Watch. Clear the grant on project replacement or reload. A browser agent may send returned information to its model provider.

| Tool | Inputs | Result and effect |
|---|---|---|
| `rg_inspect_machine` | Optional part IDs or page cursor | Read the visible machine. Return mode, revision, selection in Build, active take ID if available, its relation to the draft, and a compact list of part IDs and kinds. Requested parts include positions, orientations, dimensions and attachments in inspector units. |
| `rg_read_take` | Take ID, optional target part IDs and event cursor | Read a completed take. Return duration, source, requested outcomes, event IDs, times in seconds and participating parts. Give each target an event time or an explicit “no event recorded”. If there is no matching take, direct the user to Run. |
| `rg_show_event` | Take ID and event ID | In Watch, pause and seek to a recorded event. Return the resulting time and paused state. The user can play from there at 0.25×. This changes the view and carries no read-only hint. |

For the example, inspect `candle` and `pump`, read the take for `pump`, `candle`, `wheel` and `party`, then show the puff by its event ID. The agent can only seek to events that exist. A missing candle event is never assigned a made-up timestamp.

### Implementation in this repository

1. Mount a small registration module alongside [Workshop](../src/workshop.ts) in [Application](../src/app.tsx). Check `typeof document.modelContext?.registerTool === 'function'`. Chrome [removed the old navigator API](https://developer.chrome.com/docs/ai/webmcp/updates) in version 152. Use the [imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api) with a name, description, JSON `inputSchema` and `execute` callback per tool. Register once per grant with a shared abort signal. Roll back partial registration on failure and dispose on Stop or unmount.
2. Read live state on each call. In Build use `doc` and `currentTake`. In Watch use the displayed `take.machine` and `take`, explicitly flagging `earlierTake`. Track imported recordings separately from local simulations. An [imported take](../src/contracts.md) can be structurally valid without proving how it was produced. Issue opaque IDs tied to the project, design and take. Reject stale references after edits or replacement. The UI refresh counter `snapshot()` changes even on toasts.
3. Extract a shared event summary from [RunStats](../src/ui/panels.tsx). Compute outcomes over all [Take.hits](../src/model.ts) before limiting results. The panel headline shows only the last four signals. For a signal, `a` is the acting part and `b` the optional source. For bell and chime strikes, check both participants. Keep ordinary impacts as contact pairs. Omit rolling samples. Return at most 25 events per page and never send pose buffers.
4. Route navigation through `Workshop.stop()` and `seek()` after checking the active take and event. Refuse when recording, busy, in a conflicting dialog or outside Watch. Return success only after the transport reflects the change. Use clear recoverable errors such as `NO_TAKE`, `STALE_TAKE` and `BUSY`.

Use strict input schemas and check IDs, bounds and state again in the handlers. Mark only the two reads with `readOnlyHint`. Treat user and imported labels as untrusted data, keep tool descriptions constant and follow [Chrome's tool security guidance](https://developer.chrome.com/docs/ai/webmcp/secure-tools). Register only in the top-level workshop. Omit cross-origin exposure. The [origin boundary](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy) is `https://thomasrohde.github.io`, shared across project paths. Exclude library enumeration, saved drafts from other projects, raw URL fragments, clipboard, file operations, sharing, exports and arbitrary code or document patches.

## Next release if the pilot works

> Try moving just the candle 120 mm back. Will both effects work? Let me decide whether to keep it.

Add **one** `rg_preview_move` tool in idle Build. Accept a design revision, one ungrouped part ID, one axis and a bounded delta in millimetres. Validate a copy with [Editor](../src/documents/editor.ts), [machineFrom](../src/documents/format.ts) and [placement checks](../src/documents/placement.ts). Run the unchanged design and candidate through the [simulation worker](../src/simulation.worker.ts) sequentially. Reuse an exact, locally simulated baseline when available. `Workshop.run(false)` can reuse a recording and enters Watch, so factor out the worker operation for this comparison.

Show one review card with the position change and measured outcomes. For this case the expected result is **Z +104 → −16 mm**, candle restored at **0.925 s**, confetti unchanged at **0.971 s**. Only display those numbers if the trials reproduce them. Leave playback, draft, history, shared link and last success alone. **Apply** commits through `Workshop.change` and one `Editor.commit` without a merge key, so normal autosave and a single Undo work. **Discard** drops the copy. Expose no apply tool. The [host may still operate the ordinary interface](https://learn.chatgpt.com/docs/webmcp), so retain its permission checks and make the consequences clear on the button.

Allow one comparison at a time. Cancel its worker on timeout, execution abort, Stop, project change or disposal. Recheck the revision before showing or applying a result. [Removing a registration does not cancel in-flight calls](https://developer.chrome.com/docs/ai/webmcp/updates).

## Release checks

- **Automated** — Test target-specific outcomes, missing events, stale IDs, imported and earlier takes, invalid inputs, recording conflicts and cleanup. Exercise the [existing Chrome and Edge projects](../playwright.config.ts) against `dist-pages/` mounted at `/rg-machines/`. With the flag on, use `page.webmcp.tools()` and `callTool()`. Expect zero tools before consent, three after, zero after Stop, and zero on `/review/`. Run the usual workshop tests with the flag off.
- **With a person** — Use the built-in browser's Site tools list and invocation history. Reproduce the candle experiment. The agent should name the missing event, preserve the successful branch, pause at the puff and leave the draft and Undo history intact. Repeat with [Rolling Chime](https://thomasrohde.github.io/rg-machines/#example=chime) after removing the roller. Confirm the agent reports a silent chime even if the previous take rang.
- **Publish** — Keep the [manual Pages workflow](../.github/workflows/pages.yml) and relative paths. Start with compatible hosts and developer flags. If wider Chromium testing is worthwhile, evaluate each vendor's [time-limited origin trial](https://developer.chrome.com/docs/web-platform/origin-trials) for the exact HTTPS origin and include its token only in the workshop HTML. Track expiry. For rollback, disable registration and republish. No saved format or storage migration is needed.
