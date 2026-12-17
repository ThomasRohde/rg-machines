# WebMCP workshop 2.0

Branch `codex/webmcp-workshop-2` starts at `5f08f62` (master, 17 December 2026). Changes belong to RG Machines. Keep generated recordings, browser profiles, traces and large test output in ignored local directories. The desktop renderer and mcpbrowser are independent products.

## Implementation plan and capability matrix

| Milestone | Baseline at 5f08f62 | Implementation and acceptance check | Status |
| --- | --- | --- | --- |
| 1 · Host contract | Secure top-level document registration, scoped abort signal, three replay tools or 15 with authoring | Keep existing calls. Add draft-spec registration, test revocation, compare native browser and published inventories | Complete |
| 2 · Discovery | Part listing and partial inspector metadata in authoring only | Surface context, scopes, examples, catalog configuration and graph. Check every kind, preset, finish and editable field against the actual shelf | Complete |
| 3 · Assembly | Atomic homogeneous edits, fixed snap pairs, blank or copy | Add examples, relative poses, spatial and connection options, clearance, mixed transactions, replacement, transforms, checkpoints and diffs. Exercise failed batches | Complete |
| 4 · Evidence | First outcomes and two retained event histories | Query time, bodies, trajectories, interactions and subsystem state. Trace measured evidence and label limits. Check known and imported runs | Complete |
| 5 · Experiments | One worker simulation per revision | Evaluate bounded goals, sweeps and explicit perturbations off-thread. Preserve drafts until a chosen candidate is applied. Test limits, cancellation and reproducibility | Complete |
| 6 · Presentation | Pause at a single event and preview a draft | Add reversible scene aids, camera, playback, Director framing and a human export handoff. Improve access and proposal review. Test rollback and film isolation | Complete |
| 7 · Evaluation | Browser tests for the original workflow | Exercise the twelve tasks, real mcpbrowser and ChatGPT where available, and blind assistants using only native site tools. Record metrics and host limitations | Complete |
| 8 · Handoff | One guide and a manual Pages deployment | Generate schema inventory and coverage, run regressions and the subpath build, open a draft PR. Merge and deploy only after separate authorization | Complete |

## Current inventory

[38 tools](docs/webmcp/reference.md) · [Schemas](docs/webmcp/inventory.json) · [130 gadget kinds](docs/webmcp/catalog.md) · [Host results](docs/webmcp/hosts.md) · [Six independent trials](docs/webmcp/evaluation.md) · [PR #6](https://github.com/ThomasRohde/rg-machines/pull/6)

## Original inventory

Inspection and replay expose `rg_inspect_machine`, `rg_read_take`, `rg_show_event`. Authoring adds `rg_list_parts`, `rg_describe_part`, `rg_new_machine`, `rg_add_parts`, `rg_update_parts`, `rg_connect_parts`, `rg_duplicate_parts`, `rg_remove_parts`, `rg_validate_machine`, `rg_simulate`, `rg_compare_takes`, `rg_propose_machine`. Preserve these names, input units, atomicity and machine-scoped IDs. Review and acceptance are user actions.

## Baseline verification

- 12 simulated-registration unit tests passed. Production build passed. 16 local Playwright checks passed across installed Chrome and Edge, including disabled API behavior, revocation, cancellation, draft preview, acceptance and Undo.
- Actual mcpbrowser and ChatGPT are separate checks. An installed Chromium run or a registration mock cannot establish either result.

## Delivery log

### 1 · Host contract

- Published [Pages run 49383702125](https://github.com/ThomasRohde/rg-machines/actions/runs/49383702125) serves `5fa1a4a` with `index-BXa6erPV.js`. Native Chrome observed three tools with replay and all 15 with authoring. Two tests from that deployed revision passed, including revocation, project replacement, reload, four-part bell chain, preview, accept and Undo. The first run with master's assertions failed on the recorded bell time. Pages records 1.4875 s as expected at its revision. Current master records 359/240 s. No timing assertion was relaxed.
- [ChatGPT](https://learn.chatgpt.com/docs/webmcp), [Chrome](https://developer.chrome.com/docs/ai/webmcp/imperative-api) and [Edge](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/webmcp) document the imperative document API. The [16 December community draft](https://webmachinelearning.github.io/webmcp/#toolmanager-interface) places registration on the window with nested natural language properties. Use that shape only if the document registrar is absent. Both paths use the same validated callback, top-level secure context, per-grant abort signal and rollback. Do not retry a denied grant via another API.
- Reviewed mcpbrowser `4d20219` locally. Its [WebView2 host](https://github.com/ThomasRohde/mcpbrowser/blob/4d20219/crates/webview-host/src/lib.rs) installs the [bridge](https://github.com/ThomasRohde/mcpbrowser/blob/4d20219/crates/webmcp-bridge-js/src/bridge.js) on document creation. Registration emits imperativeDocument snapshots. Aborting registration unregisters tools, while cancelling an invocation aborts the second callback argument's signal. [Inspector](https://github.com/ThomasRohde/mcpbrowser/blob/4d20219/crates/app/src/browser.rs) forms handle scalar fields and enums. Use Raw JSON for arrays and nested objects. [Conformance](https://github.com/ThomasRohde/mcpbrowser/blob/4d20219/crates/app/src/report.rs) checks descriptions, object schema and readOnlyHint. The bridge preserves that hint but drops untrustedContentHint, so label user content in results too. Origin approvals and page grants are separate. The [hub](https://github.com/ThomasRohde/mcpbrowser/blob/4d20219/crates/mcp-hub/src/lib.rs) excludes private tabs, uses bare names for active tools and optionally adds tabN__ names for background tabs.
- With adapter changes, typecheck, 13 unit tests and four representative native browser checks passed. The alternate draft descriptor is mock-tested only. No injected tools, public deployment or host changes.

Milestone 1 at [`0297721`](https://github.com/ThomasRohde/rg-machines/commit/0297721f7bc0bcc51b6e9ba2002ad8ef34f3d6f3) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50048679764)

### 2 · Discovery and catalog

- Added `rg_get_context`, `rg_list_examples` and `rg_get_machine_graph`. Catalog search and description are available for inspection. Physical endpoints, power terminals and drive references are distinct from nearby bounding boxes and recorded event pairs. Access tiers are enforced by registration. The final preparation tier remains reserved until milestone 6.
- Support every public example as a draft, split-flap messages, terminal A/B, measurements and settings with defaults, ranges and integer constraints. The part search accepts engineering capabilities and minimum lift travel. Project names are data. A story is supplied only when a built-in design matches.
- Typecheck, 17 unit tests and eight Chrome/Edge cases passed. The catalog guard enumerated 130 kinds, 130 families, 189 presets, 411 shelf combinations and 540 editable preset/finish pairs. All were round-tripped through the adapter. A new kind must map to a family and pass the same checks. Native calls verified a scoped inspection grant, camera, example lookup, two-hop graph, mechanical drive, bell run, reload, review and Undo.
- Large anchor arrays are paged. Travel is geometric capacity until tested. Proximity is only a candidate, and imported labels and actions are untrusted.

Milestone 2 at [`f0b0446`](https://github.com/ThomasRohde/rg-machines/commit/f0b0446c4b4284304170e36fe7d175b0fe0b69d0) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50050064802)

### 3a · Assembly and rollback

- Added `rg_assemble`, `rg_checkpoint` and `rg_compare_draft`. Use stable IDs across mixed steps, local coordinates in a reference part's frame, a pivot for rigid assembly transforms and explicit decisions if replacement would break a connection. Up to six in-memory checkpoints. No edit writes the original. Restoring issues a new revision.
- Typecheck and 20 unit tests passed. Four native Chrome and Edge cases verified simulation, review, return for a revision, re-simulation, acceptance and Undo. Failed transactions retained the draft and revision. Tests include rewiring a replacement, group rotation, copying, workspace changes and checkpoint comparison.

Milestone 3a at [`b1f380d`](https://github.com/ThomasRohde/rg-machines/commit/b1f380d572f1d4583320fce29464944e3c47a010) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50051066931)

### 3b · Spatial queries

- Added `rg_measure`, `rg_find_placement` and `rg_check_clearance`. Calculate authored shape and surface bounds, anchor transforms, drive geometry and conservative mechanical envelopes. Check slack and segment crossings. Find snap, free, drop, alignment, exit, drive and sampled trajectory placements. Unsatisfied relationships are marked separately from free-space alternatives.
- Typecheck, production build and 24 unit tests passed, including finite geometry for all 130 kinds, rotated frames, a routed pulley and an obstructed cord. Four native Chrome/Edge checks passed. In scenario 3 the placement results drove a new motor, spur and rack assembly with zero perpendicular shaft error and a −2/3 gear ratio. The simulation recorded both the gear and rack signals.
- Conservative bounds may overlap intentionally. Static checks do not prove a handoff. Trajectory placement uses the most recent matching recording and requires a new simulation after editing. No known blocking defects in this increment.

Milestone 3 at [`cefc76a`](https://github.com/ThomasRohde/rg-machines/commit/cefc76a2a1208a6e195095ee1d4f000c7651670a) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50052228238)

### 4a · Recorded evidence

- Added `rg_get_state_at_time`, `rg_get_trajectory`, `rg_query_events` and `rg_trace_chain`. Filter by participant, actor, time, type and impulse. Follow shared identifiers in either direction. Separate measured events, sampled poses, interpolation and inferred links. Old summaries without poses explicitly refuse state queries. Water readings report completed rate bins. Circuit samples carry forward the last recorded change.
- Typecheck, build, 28 unit and eight native Chrome/Edge cases passed. In scenario 3 the gears rotated at +7.528 and −5.019 rad/s at 80 ms, the rack travelled 62 mm from its start. Scenario 1 checked the bell contact, a backward trace and trajectory placement. Scenario 2 retained the earlier outcomes without stale poses.
- Scenario 9 opened the user-supplied 60 Hz recording in both browsers. SHA-256 `03c1180e5fe386d7cd7737866cab487888b22f8f719dca34d8464c682b543018` unchanged. The box triggered at 2.4625 s. The clown's head centre crossed the rim between 2.5333 and 2.5500 s (linear estimate 2.5474 s) and reached its sampled peak at 2.6000 s. The ladder signalled six flips ending at 3.075 s. Set `RG_TOY_TAKE` to rerun this opt-in test. Slow motion follows in milestone 6.
- Contact points and impulses can be estimates. Velocity is a finite difference. A shared participant is evidence for investigation, not proof of cause. No pose arrays or personal recordings in Git.

Milestone 4a at [`485a814`](https://github.com/ThomasRohde/rg-machines/commit/485a8144dd2cb9f73bbb6f1b8fef6d67809647fd) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50053146850)

### 4b · Diagnosis and subsystem runs

- Added `rg_diagnose_machine` to separate recorded outcomes and repeats from calculated wiring, water routing, direct jet geometry and sampled closest approach. It supplies testable hypotheses. Reed-field estimates and the solver share the same field calculation. Shutters, unknown pressure, displaced water and sparse electrical readings limit inference.
- Typecheck, build, 43 unit tests including the existing electrical suite and 12 native Chrome/Edge cases passed. Scenario 2 identified a silent candle outside the projected jet. Scenario 4 increased the stopcock opening from 8% to 86%, reducing recorded spill from 1043.24 mL to zero, increasing estimated gutter throughput from 316.53 to 1415.87 mL and restoring the chime at 2.06667 s.
- In scenario 5 a loose lead reduced peak actuator current to zero. Reattaching the free terminal restored the plunger at 0.14167 s with 0.399 A. Separately checked the magnetic relay. Scenario 6 tested three falling strikers. An initial free-fall estimate gave a late chime. With a 250 mm release height the snare, chime and bell sounded at 0.10833, 0.21667 and 0.325 s. Interval difference fell from 133.33 ms to zero at solver resolution.
- In scenario 7 all five stage actions were observed. Light 0.00417 s, mirrors 0.02083 s, curtains 0.075 s, stage 0.13333 s and ENCORE! sign 0.95833 s. Cinematic presentation follows in milestone 6. No known blocking defects in this increment.

Milestone 4 at [`4af98ee`](https://github.com/ThomasRohde/rg-machines/commit/4af98ee5a4b2406c48bf5032b3452e5e0798c156) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50054457196)

### 5a · Measurable goals

- Added `rg_define_goals` and `rg_evaluate_goals`. Up to eight requirements or minimizing objectives. Cover first outcome timing, counts, strict order, note indices or nominal pitches, thresholded water transfer and loss, sampled path deviation, impacts and the number of changed parts. The comparison baseline belongs to the definition. One-off checks need only inspection access.
- Each result gives a measurement, met or missed status and score. Missing measurements fail explicitly. Proposal review includes unmet requirements. A sampled route checks centreline distance over the given interval and cannot establish continuous track contact.
- Typecheck, build, 32 unit tests and four Chrome/Edge cases passed. The restricted tap missed three goals and the repaired water route met all three. Review revealed a missed change budget after a requested revision.

Milestone 5a at [`5612daa`](https://github.com/ThomasRohde/rg-machines/commit/5612daaf698427af2354538494d64a4e830ce10c) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50055393825)

### 5b · Bounded experiments

- Added `rg_run_experiment`, `rg_compare_experiments` and `rg_apply_candidate`. The user can inspect all tested values, before/after measurements, errors and explicit perturbation results. A candidate is never applied automatically. A selected draft must be simulated and approved. Three recent experiment summaries remain in memory. An aborted run publishes no partial result.
- One worker per experiment, sequential trials. Up to three parameters, 12 grid points by default, explicit maximum 36, four distinct signed offsets (one at a time), 72 trials and 1200 simulated seconds total. Preflight checks budgets and ranges. Error rows cannot win. Original design wins a tie when unchanged. Scores describe tested cases only.
- Typecheck, production build, 36 unit tests and six Chrome/Edge cases passed. Scenario 8 moved a first drum strike from 0.10833 s to 0.20000 s in a 0.19–0.21 s window. Tested heights 200, 240, 280, 320 mm plus the 143 mm baseline, each nominal and ±2 mm in X. At 280 mm all three trials passed, against none at baseline. 15 actual simulations. Applying and simulating the choice reproduced its score. Cancellation, conflicting edits, draft isolation and revocation also passed.

Milestone 5 at [`589b172`](https://github.com/ThomasRohde/rg-machines/commit/589b172d1f44c0214ba508e3dbf82bf3ba294960) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50056418617)

### 6a · Visual collaboration

- Added `rg_present` and `rg_control_playback`. Focus and highlight without touching the editor selection, isolate parts, frame an event, draw a recorded path or measured distance, show clearance envelopes and follow a moving body. Pause at a time or just before a handoff, loop a slow interval, or restore the original mode, camera and playhead. Temporary guides are cleared before export, recording and thumbnail generation.
- Typecheck, build, 36 unit tests and eight Chrome/Edge cases passed. Checked restore after isolation, bad input without camera changes, cancellation on revocation, draft preview, tracked motion, measured strike and removal of guides before Share. Scenario 9 opened the user file in both hosts, framed the jack-in-the-box and looped the rise at ¼ speed with the original digest intact. Reviewed scene screenshots and increased distance line contrast on pale wood.

Milestone 6a at [`450fe4d`](https://github.com/ThomasRohde/rg-machines/commit/450fe4d6d8fe0f3f27addc95ff13e59bcaa78a3b) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50057885338)

### 6b · Film preparation

- Added `rg_inspect_film` and `rg_prepare_export`. Inspect Director cuts, moments, body framing, fixed obstacles on the centre ray and browser or RG Render readiness. The fifth permission opens a review dialog only. Drafts must be accepted. A user chooses whether to download the whole take. Moving occluders, self-occlusion and pixel visibility remain untested by the ray check.
- Typecheck, build, 36 unit tests and six native Chrome/Edge cases passed. Scenario 7 framed all five stage components at 0.95833 s, including the visible ENCORE! sign, and replayed the reveal at half speed. Checked that Cancel starts no download, reopened .rgfilm choices, shots and recorded events after isolation, then decoded a 1920 × 1080 MP4 in each browser (0.65 s for a 1.3 s take at 2×).

Milestone 6b at [`eeede3a`](https://github.com/ThomasRohde/rg-machines/commit/eeede3a1fe9c30540e12eb097c68a2a59e3c9280) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50059251495)

### 6c · Site tools and human control

- Added a workshop and Watch toolbar entry for supported hosts, with the current permission, latest operation, stop control and five copyable prompts. People can expand access or cancel simulation permission and keep the authorized draft. Removing authoring warns the user, cancels work and discards the draft. Review includes changed connections, sign messages, the assistant's reason and measured results.
- Typecheck, build, Pages build, 36 unit tests and 16 native Chrome/Edge cases passed. Scenario 11 exercised literal instruction-like names, malformed or excessive edits, failed batches, stale revisions, a permission change during a sweep, and project navigation during simulation. No result or access crossed projects. Checked 320 px controls, unsupported browsers, up/down grants, sign and wire review, acceptance and Undo. The subpath build contains three films and four linked designs.

Milestone 6 at [`cb5bd32`](https://github.com/ThomasRohde/rg-machines/commit/cb5bd3290ae8bf6db2b2fb5741b798aee15992bd) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50060609392)

### 7a · Independent evaluation

- [Six fresh assistants](docs/webmcp/evaluation.md) completed the tasks in isolated Chrome sessions using only native inventory and calls. 180 site calls, three recoverable rejections and no intervention after setup. Scenario 12 produced [Last Train Home](docs/webmcp/last-train-home.json). Its three runs replayed in both browsers, including all 17 plucks, train start, sign reveal and spring release.
- Corrected design scoring under explicit perturbations, allowed proposal from the guided draft preview and clarified and batched body framing. Typecheck, Pages build, 37 WebMCP unit tests and 12 targeted Chrome/Edge checks passed. The blind repair needed a 70 mm shift on Z, with 69 mm failing. The independent timing task met 0.90–0.95 s at nominal and ±2 mm offsets.

Milestone 7a at [`d21cc7e`](https://github.com/ThomasRohde/rg-machines/commit/d21cc7e70feaf3728f05f7ce4cfa81a92bd77ba7) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50069437838)

### 7b · Host verification

- [Windows host results, procedure and troubleshooting](docs/webmcp/hosts.md). mcpbrowser 1.5.3 reported 38/38 conformance checks, with scoped API registration, real Inspector, hub, agent, two-tab isolation and cancellation checks. Its Form quotes array input. Raw JSON works. The minimal reproduction and proposed host correction are documented.
- In the actual ChatGPT in-app browser, local registration, construction, bell simulation, quarter-speed seek, proposal from Watch, manual acceptance, Undo, Stop and reload passed. Both target hosts also inspected the currently published 11-part example with the existing three-tool replay grant. Automatic review blocked expanding public ChatGPT access to authoring. There was no public ChatGPT write. Disposable mcpbrowser profiles removed.

Milestone 7 at [`0ed505d`](https://github.com/ThomasRohde/rg-machines/commit/0ed505d2c89e5fea39d6aa245e4e0bb186c734d0) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50071744392)

### 8a · Reference and reproducible calls

- [Workshop guide](docs/webmcp.md), [complete reference](docs/webmcp/reference.md), [machine-readable inventory](docs/webmcp/inventory.json), [preset matrix](docs/webmcp/catalog.md) and [maintenance and release checks](docs/webmcp/maintenance.md) now cover the workflows and all 38 registrations. Access levels expose 18, 21, 33, 37 and 38 tools respectively. The original 15 names remain available. A new test compares generated files with actual definitions and catalog entries.
- Typecheck passed. All 27 calls in the guide's JSON sequences passed via native Chrome against the Pages build. Checked registered descriptions and input schemas at simulation and replay levels, all guide links, the original recording digest and zero tools in the film viewer.
- Full unit run passed 1,080 tests with four optional Studio worker cases skipped. Built the locked Studio worker offline and ran that suite and the documentation tests with `RG_REQUIRE_STUDIO=1`. All 12 passed including the four optional cases.

Milestone 8a at [`2e48d04`](https://github.com/ThomasRohde/rg-machines/commit/2e48d0406fa19fdf5a14e98e983c1d77603e5d7b) · [CI passed](https://github.com/ThomasRohde/rg-machines/actions/runs/50073740933)

### 8b · Publication readiness

- Both production builds passed. Across Chrome and Edge 160 browser cases passed. The /rg-machines/ build covered 64 WebMCP cases and 26 collection cases. The root build covered another 70 editor, touch, file, link and Share cases. All twelve [acceptance scenarios](docs/webmcp/maintenance.md#regression-checklist) ran. The imported Toy Shop file retained SHA-256 `03c1180e5fe386d7cd7737866cab487888b22f8f719dca34d8464c682b543018`.
- In each browser, gallery and static checks reopened four linked designs, verified archived playback without a worker, reproduced fresh runs and decoded a 300-frame 1920 × 1080, 60 fps film with stereo AAC. RG Render export retained 240 Hz poses, two shots and 960,044 audio bytes. Around the Corner and The Curtain Call have different event counts in their older archives and current simulations. Both replay paths matched their own reference as intended.
- Build 2e48d04 produced `index-BHjkBVsX.js` (local SHA-256 `7e6743e31047fe24204e9326a0e9de782c55f2b822d370dd733fa0a35a9c941a`), `experiment.worker-Se53df9i.js` and `simulation.worker-V2ZtIH3v.js`. The branch CI build reported the same filenames. It skipped deployment. Vite still warns about large chunks. The named assets refer to this tested build and need checking against the actual deployment job.
- [Pull request #6](https://github.com/ThomasRohde/rg-machines/pull/6) tracks this branch. Check its current head and checks before publishing. No known application blockers. Complex Inspector inputs in mcpbrowser require Raw JSON. The public ChatGPT authoring check requires permission. See the [host report](docs/webmcp/hosts.md) for what was verified on each revision.

**Next action** · Obtain explicit approval for the verified PR head before merging or publishing. Then dispatch Pages on the merged master revision, verify both jobs and compare the public bundle, ordinary experience and native tools using the [release checklist](docs/webmcp/maintenance.md#package-and-publish).
