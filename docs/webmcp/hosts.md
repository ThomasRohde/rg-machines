# Browser verification and troubleshooting

## Director Studio on loopback · 18 December 2026

These checks used the local production build on Windows. The online deployment was untouched.

| Real host | Evidence |
| --- | --- |
| ChatGPT built-in browser | Zero tools initially. Draft authoring exposed 38. Inspected Breakfast Bell and the recorded handoff, duplicated One Take, changed the lens and sound, received three rendered images directly and opened a proposal with six review frames. Discarding and revoking returned to zero. |
| mcpbrowser 1.7.0 · WebView2 | Isolated profile, zero tools before access. Export review passed 43/43 inspector checks. The MCP hub returned 43 tools including 22 read-only hints. Inspected the recording and mapped bell time, allowed one review and received three JPEGs through the hub. Revoking removed all tools. |

Separate Chrome and Edge tests check ordered edits, invalid transactions, review, undo, cancellation, stale versions and download confirmation. A separate agent used the Chrome WebMCP interface to review, revise and propose the High Wire film. Neither real-host check above depended on exporting a movie from that host.

## Earlier workshop checks

These are separate integration checks on Windows, 17 December 2026. **Production** was still the original [Pages deployment](https://github.com/ThomasRohde/rg-machines/actions/runs/49383702125) at `5fa1a4a`. **Preview** used the static Pages build on loopback under `/rg-machines/`. The checks below used the website's registered tools. UI actions opened examples, set access, inspected the result or exercised the human controls. No injected website tools or direct application state access were used to implement the calls.

## What passed

| Environment | Observations |
| --- | --- |
| mcpbrowser 1.5.3 · WebView2 · preview | A disposable profile saw zero registrations before access. Inspector reported all 38 checks passing at Export review. The MCP hub returned 38 imperativeDocument tools, 21 read-only hints and no missing input schemas. Tested scalar Form, Raw JSON, individual host approvals, temporary draft creation, goal setup, worker cancellation, downgrade, project change, reload, two-tab routing and an agent-selected inspection. |
| mcpbrowser · production | Make a Wish went from zero to three tools. A native hub call returned the correct 11 parts and no take. Stop returned the inventory to zero. |
| ChatGPT in-app browser · preview | The desktop browser identified itself as **ChatGPT in-app browser**. Its native WebMCP inventory changed from zero to 37 with simulations enabled and export preparation off. The assistant used registered tools to inspect Rolling Chime, assemble a blank four-part draft, run it, pause at the 1.49583 s bell strike at ¼ speed and propose it from Watch. The review retained the paused cue, note and result. The UI's Accept and Undo restored the exact original revision and four part IDs. Stop and reload each left zero tools. |
| ChatGPT in-app browser · production | With inspection and replay enabled the browser exposed the original three descriptions and schemas. Native calls returned the 11-part machine and bellows and candle positions [−118, 0, −30] and [217, 0, −16] mm. Reload returned zero tools. Automatic approval review declined expanding the public tab to authoring. No public edit or acceptance was performed in this host. |
| Chrome and Edge | The Playwright suite calls Chromium's WebMCP implementation with the feature enabled, and separately exercises a browser launched with the API disabled. The six [independent trials](evaluation.md) used Chrome. |
| Unit suite | Mocked registration tests cover permission boundaries, validation, rollback, stale callbacks and the draft window API. They cannot establish compatibility with a shipping host. |

### mcpbrowser findings

The Inspector and hub exercise used `cb5bd32`. The reloaded second tab and the ChatGPT preview used the changes in `d21cc7e`. The actual mcpbrowser agent connected to Codex, with the *Rolling Chime* tab active. Asked what was open, its tile count and whether a recording proved success, it chose `rg_get_context` and two `rg_inspect_machine` calls. Trace showed all three succeeding in tab 2. It reported the four correct part IDs, eight tiles and no recording.

For the cancellation check, create a 30 s draft of the water example, define an event goal on `chime`, then vary `tap`'s `settings.open` from 10 to 98 in 36 steps with an explicit 36-candidate budget. Cancel as soon as the counter advances. Repeat and turn off **Run simulations** during the sweep. Both calls returned `CANCELLED` to the hub. The latter retained the draft and reduced the 38-tool inventory to 33.

In **All Tabs**, the active Rolling Chime tab had 21 tools and four parts. The namespaced background tab had 33 tools and a 23-part water draft. Their project and revision IDs differed. The background inspector found `tap` while the same active-tab query returned `UNKNOWN_PART`. Stopping and reloading the second tab removed its tools without affecting the first. Re-granting produced a fresh project ID. Opening Make a Wish from Machine collection removed the second grant via AbortSignal.

**Reproduced host issue.** In [mcpbrowser 1.5.3's form builder](https://github.com/ThomasRohde/mcpbrowser/blob/fbfde22/crates/app/src/browser.rs#L1745), scalar input works. In Make a Wish, run `rg_describe_part` with family `candle` to check. Then choose `rg_check_clearance`, type `["pump","candle"]` into the Form's partIds field and set paddingMm to 2. The Form serializes the array as a string and the workshop rejects it. In **Raw JSON**, this succeeds and returns 2 mm padding with no placement error.

```json
{"partIds":["pump","candle"],"paddingMm":2}
```

Use Raw JSON for all arrays, nested objects and mixed edits. A host fix could select raw mode for complex schemas, or parse and type-check these fields as JSON before invoking the tool, omitting unset optional values. The workshop continues to reject strings where arrays are required. No mcpbrowser code changed.

## Recheck on a new deployment

1. Open [Make a Wish](https://thomasrohde.github.io/rg-machines/#example=wish) in a fresh top-level tab in each host. Check that the ordinary 3D workshop opens and no `rg_` tools are available. In mcpbrowser use Tools and Trace. In ChatGPT use the built-in browser's Site tools inventory and recent calls.
2. Open **Site tools** in the workshop. Uncheck **Guide the replay** for inspection only. Allow this tab. Expect 19 tools. Ask “Which part connects the cup to the bellows, and is there a recording to show whether the candle went out?” Expect the band `tie`, and no recorded outcome on a fresh page.
3. Enable **Guide the replay** for 23 tools. Ask for the distance between pump and candle, shown in the scene. Clear the guides. With explicit permission on a disposable project, enable **Allow machine authoring**. Turning **Run simulations** off gives 38 tools, on gives 42. **Prepare exports** would give 43 and opens only a review step. It is unnecessary for this check.
4. Ask “Build a blank tabletop chain with a curved ramp, marble, eight dominoes and a bell. Test it, pause on the strike and propose it. Leave acceptance to me.” Confirm the draft is visible, the result comes from a take and Watch pauses at the reported strike. Open **Review changes**. Check **Return for changes**, ask for a rename and retest, then review again. Use **Accept machine** only for your own test fixture and confirm **Undo** restores the original.
5. Stop access and verify the host inventory empties. Grant again, reload and verify zero tools. In mcpbrowser repeat with a second project in another tab. Match the project IDs before any write. Change projects in the active tab and check the previous grant disappears.

## If something is missing

- **No Site tools in the workshop.** Use a secure top-level context in a supported browser. A normal browser without a registrar continues to work. A WebMCP testing flag alone does not supply an assistant.
- **No tools in the host.** Check the page grant, tab, project and host origin policy. Site access in ChatGPT is separate from access in mcpbrowser. Wait for the workshop to finish connecting, then compare its registered count with the host's list. Refresh the inventory after changing access or navigating. ChatGPT's tool IDs can carry a per-registration suffix. Use the current identifiers from the browser. Results can arrive as JSON text. Never hard-code session IDs.
- **Only a few custom tools appear.** In mcpbrowser, open **Tools** and choose **Use native tools** if a saved pack is selected. This keeps the pack. Use **Rescan page WebMCP tools** to refresh the list without reloading. Ask the agent to check `browser_get_page_info`, then `rg_get_context`. Reloading the tab ends access and discards an unaccepted draft. A grant with **Run simulations** has 42 tools. The optional 43rd tool prepares exports.
- **No permission to run or edit.** Inspect the current access level and mode. Site access and the host's approval of each action are separate. A frozen proposal needs **Return for changes**. A recording alone has no editable draft.
- **The agent is offline.** The Inspector and native MCP hub can work independently. Choose an already configured agent, connect and inspect Trace for the actual site calls. A conformance report covers metadata, not the physical outcome.
- **A cue returns NOT_WATCHING.** Use `rg_control_playback` with `action:"seek"`, a matching takeId and eventId to enter draft preview. The original `rg_show_event` seeks an already open Watch replay.
- **Stale IDs or no recording.** Read context again. After any design edit simulate the new revision. Distinguish a missing event from an unavailable recording or a recording of an earlier design.
