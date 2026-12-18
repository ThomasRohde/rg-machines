# Maintaining the WebMCP workshop

The browser contract lives in [src/webmcp.ts](../../src/webmcp.ts). The inputs and callbacks are shared by both hosts. There is no injected bridge, local network service, remote model call or globally accessible workshop object in this adapter.

## Where to change things

| Concern | Source and invariant |
| --- | --- |
| Registration | [Adapter](../../src/webmcp.ts) and [ordered access scopes](../../src/site-tools/access.ts). Register only after a grant in a secure top-level document. Unclassified tools are unavailable. Abort on teardown, registration failure or access change. Retained callbacks check the old signal. |
| Contract | [Input decoders](../../src/site-tools/inputs.ts) generate schema and validate independently on invocation. Reject unknown keys, invalid ranges, excessive input and invalid cross-field combinations. Give the assistant an actionable error. Mark reads and untrusted data. Declare useful chaining fields in the output schemas. |
| Catalog | [Part adapters](../../src/site-tools/parts.ts), [capabilities](../../src/site-tools/capabilities.ts) and [discovery](../../src/site-tools/discovery.ts) read the shelf, mechanism definitions, geometry fields, anchor layout and physical connection rules. Review trigger guidance when adding a mechanism. |
| Editing | [Draft](../../src/site-tools/draft.ts), [authoring](../../src/site-tools/authoring.ts) and [assembly](../../src/site-tools/assembly.ts) use a disposable editor and publish a validated batch once. Every write checks the draft revision, review state and mode. A checkpoint stores a design, without solver buffers. |
| Placement | [Spatial queries](../../src/site-tools/spatial.ts) share placement and drop rules. [Geometry](../../src/site-tools/geometry.ts) measures anchors, shafts, routed lengths and joint envelopes. Unbounded motion and conservative bounds need a simulation. |
| Evidence | [Evidence tools](../../src/site-tools/evidence.ts), [events](../../src/site-tools/events.ts), [motion](../../src/site-tools/motion.ts), [meters](../../src/site-tools/readings.ts) and [diagnosis](../../src/site-tools/diagnose.ts). Retain recording provenance, label calculations, and report missing channels. Never recover pose data from an unrelated run. |
| Experiments | [Goal checks](../../src/site-tools/goals.ts), [bounded plan](../../src/site-tools/sweep.ts) and [worker](../../src/site-tools/experiment.worker.ts). The worker evaluates trials sequentially. The draft holds compact results, progress and an abort signal. Never auto-apply a winner. |
| Guidance | [Presentation](../../src/site-tools/presentation.ts), [visual tools](../../src/site-tools/visual.ts) and [scene marks](../../src/viewport/annotations.ts) store temporary view state separately. Clear it on exit, revocation and export. |
| Film direction | [Inputs](../../src/site-tools/direction-input.ts) and [direction desk](../../src/site-tools/direction.ts) use the same validated edits as Direct. Check grant, recording, Studio revision, temporary revision and abort state before publishing any result. [Tests](../../tests/director-webmcp.spec.ts) cover visual proofs, acceptance, cancellation and confirmed export. |
| Delivery | [Cinema](../../src/site-tools/cinema.ts) examines the active take and proposes choices. [Export review](../../src/ui/export-review.tsx) requires a person to initiate the existing export path. Recheck project, grant and take when asynchronous preparation returns. |
| Workshop | [Access and proposal UI](../../src/ui/draft.tsx), [Watch](../../src/ui/watch.tsx) and [workshop state](../../src/workshop.ts) show the temporary machine, accepted design, review or recording. Acceptance belongs to the UI and creates one undoable edit. |

The shipping [ChatGPT](https://learn.chatgpt.com/docs/webmcp), [Chrome](https://developer.chrome.com/docs/ai/webmcp/imperative-api) and [Edge](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/webmcp) integration uses the imperative document registrar. The [December 2026 draft](https://webmachinelearning.github.io/webmcp/#toolmanager-interface) describes a window registrar with nested natural language properties. Use that shape only when the document API is absent. A denial must end the attempt. The window path has simulated-registration coverage. See [host checks](hosts.md) for what was invoked in real browsers.

## Refreshing the reference

Use the repository's pinned Node version and `npm ci`. Add the definition to the adapter and its minimum level to the scope list. Whenever a tool, field, preset or finish changes, refresh the generated files, then review the diff. Ordinary tests compare the files without writing them.

```powershell
$env:RG_WRITE_WEBMCP_DOCS = '1'
try {
    npm.cmd test -- tests/webmcp-reference.test.ts
} finally {
    Remove-Item Env:RG_WRITE_WEBMCP_DOCS
}
npm.cmd test -- src/webmcp.test.ts tests/webmcp-
npm.cmd run typecheck
```

[Reference generation](../../tests/webmcp-reference.test.ts) reads the actual definitions. [Catalog coverage](../../tests/webmcp-coverage.test.ts) compares all current kinds, presets, shelf choices, materials, parameter units, defaults and ranges against their sources. It authors and reopens the combinations through the model adapters. This checks editability. Physics behavior still needs mechanism and scenario tests.

## Regression checklist

Run `npm test`, `npm run build` and `npm run test:browser` with Chrome and Edge installed. For the private imported-recording scenario set `RG_TOY_TAKE` to the absolute path of the original `Midnight in the Toy Shop.rgtake`. The test skips only that case if the path is unset. It checks SHA-256 before and after the replay. Keep the fixture, profiles, screenshots, traces, generated films and takes outside Git.

[Playwright's WebMCP API](https://playwright.dev/docs/api/class-webmcp) supplies tool discovery and invocation in the Chromium tests. Ordinary browser actions set up a project or grant access, check visible feedback and exercise human decisions. Unit tests register against a mock and check callback behavior independently.

| Scenario | Verification |
| --- | --- |
| 1 · Curved ramp, marble, eight tiles and bell | [Native chain and handoffs](../../tests/webmcp.spec.ts) and [guided preview](../../tests/webmcp-visual.spec.ts) |
| 2 · Missing candle | [Failed puff, comparison and repair](../../tests/webmcp.spec.ts) and the [blind repair](evaluation.md) |
| 3 · Mechanical drive | [Shafts, rotation and rack travel](../../tests/webmcp.spec.ts) |
| 4 · Water | [Valve, spill, channel and chime](../../tests/webmcp-systems.spec.ts) |
| 5 · Circuit | [Battery, switch, disconnected lead, voltage and plunger](../../tests/webmcp-systems.spec.ts) |
| 6 · Rhythm | [Measured instrument strikes and timing adjustment](../../tests/webmcp-systems.spec.ts) |
| 7 · Theatre | [Five actions](../../tests/webmcp-systems.spec.ts) and [framing and confirmed exports](../../tests/webmcp-cinema.spec.ts) |
| 8 · Optimization | [Downbeat and Rolling Chime, perturbations, cancellation and repeated selection](../../tests/webmcp-experiment.spec.ts) |
| 9 · Imported recording | [Clown body, interpolated crossing and replay](../../tests/webmcp.spec.ts) |
| 10 · Collaboration | [Review, return, revision, acceptance and Undo](../../tests/webmcp.spec.ts) |
| 11 · Failure handling | [Access, untrusted text and navigation](../../tests/webmcp-access.spec.ts), [invalid requests](../../src/webmcp.test.ts) and [concurrent calls](../../tests/webmcp-experiment.spec.ts) |
| 12 · Independent design | [Blind evaluation](evaluation.md), [captured inputs](last-train-home.json) and [native replay](../../tests/webmcp-creative.spec.ts) |

## Package and publish

1. Build with `npm run build:pages`. Follow the [subfolder preview instructions](../../README.md#check-a-packaged-site-in-a-subfolder) to serve the static files at `/rg-machines/`. Set `RG_PREVIEW` to that exact URL with a trailing slash. Run `npx playwright test tests/webmcp tests/releases.spec.ts`, `npm run verify:gallery` and `npm run verify:static` in the preview environment. The root-only workshop and parts suites use the regular preview at `/`.
2. Check both the branch head and pull request build. Confirm the deployment is authorized and master still contains the reviewed changes without an unverified concurrent change. The [Pages workflow](../../.github/workflows/pages.yml) builds pushes and pull requests but uploads and deploys only on a manual dispatch from the default branch.
3. After approval, merge the verified revision and identify the resulting master SHA. Dispatch **Build and publish Pages** on `master`. Compare its head SHA to the merge. Verify both jobs and the github-pages deployment. Record the workflow URL and deployed SHA.
4. Fetch [the live site](https://thomasrohde.github.io/rg-machines/) without a stale cache. Compare the HTML module URL and SHA-256 of the public script with the deployed artifact for that revision. Check the experiment worker, editor, viewer and design links under the subpath. Repeat [real host checks](hosts.md) against the live bundle within the permissions granted, including revocation and the normal non-WebMCP path. Record public checks separately from preview checks.
