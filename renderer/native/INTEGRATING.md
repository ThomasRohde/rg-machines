# Integrating RG Native

The first target is the working RG Film exporter and Cycles backend on `codex/rg-render`. The native branch starts at `0087c7c4`. Its current sibling at `c4cb1e5` adds integration notes and a README link. Preserve those notes. The native changes do not modify `src/`, the movie reader, the browser exporter or the scene compiler.

## What to take

| Area | Responsibility |
| --- | --- |
| `renderer/native/` | Locked Rust workspace, PTX generation, C++ OptiX bridge, shader sources, tests, installation and results |
| `renderer/{arguments,cli,job,platform,native-options}.ts` | Select the backend, build the same scene, launch a worker and validate receipts |
| `renderer/{benchmark,telemetry,encode}.ts` | Timed jobs, device monitoring, encoding and verification |
| `renderer/blender/worker.py` | Additional timing fields and a version check. Cycles sampling, rendering and output settings are unchanged |
| `scripts/setup-rg-{render,native}.ps1`, `scripts/package-rg-render.ps1` | Shared verified Node and texture bootstrap, optional native SDK setup and Windows source ZIP |
| `scripts/{check-native-programs,check-projections,verify-native}.mjs` | Shader, camera, interruption and cache checks |
| `tests/{native-renderer,renderer-package}.test.ts`, `tests/renderer-relocation.test.mjs`, `vite.config.ts` | CLI, cache, manifest and relocation checks and test discovery |

The accompanying local `RG-Native-runtime.patch` focuses on this set and its documentation. It excludes historical analysis tools. The complete branch additionally contains the offline viewer source, Python image analysis, measurement support and tests. The browser build has no runtime dependency on Rust, OptiX, Blender or Python. The standard Rust build includes 14 GPU programs. The expanded shader set is opt-in.

Check the patch from the root of a clean Blender checkout with `git apply --check --whitespace=error-all PATH-TO-PATCH`. Choose the patch or the complete native branch for review. Applying both would duplicate the changes. Keep local results, SDKs and all generated frames out of Git.

## Compatibility with the newer workshop

The local `master` snapshot at `5af97f8` has 130 part kinds and lacks the corresponding RG Film v1 exporter. The product here supports the eight kinds in its committed movie contract, in both workspaces and all eight finishes. These are marble, ramp, domino, lever, weight, pendulum, bell and support. A document from a newer workshop may also contain semantics such as an alternate rail profile or attachment points. Reject unsupported input before losing information. Do not silently drop, flatten or substitute unfamiliar components.

A read-only three-way comparison against that workshop used common ancestor `5c3000b`. It showed overlapping hunks in the following paths. These are review points for a future workshop integration. No change was applied to either checkout.

| Paths | Preserve |
| --- | --- |
| `scripts/verify-films.mjs`, `vite.config.ts` | New film checks, existing build rules and native test discovery |
| `src/art/maps.ts`, `src/art/parts.ts` | The current part library, materials, local transforms and the shared geometric profiles needed by the two renderers |
| `src/cinema/timeline.ts`, `src/contracts.md` | Authored camera logic, recorded lens and shot timing, document limits and clear versioning |
| `src/documents/format.ts` | Validation for both old takes and newer mechanism data, including bounds before allocation |
| `src/physics/README.md`, `src/physics/simulate.ts` | Mechanism forces, solver sequence, contacts, event caps and a dense pose sample at each completed step |

Also review export, playback and editor files that combine without textual conflicts. Resolve the common film contract before adding geometry for new kinds. Test each addition at loading, shutter motion, visibility and final output in both backends. The eight saved inputs give a regression set.

## Acceptance checks

Use [the Windows guide](README.md) to prepare the worker and set the pinned Node version. The native check does not need Blender. In a repository checkout install locked app dependencies with `npm ci`. Use a separate output directory for each render. A reusable job must have exactly the same backend, worker, film, assets, device, shaders, exposure and mode.

```powershell
$env:PATH="$PWD\.tools\node_modules\node\bin;$env:PATH"
npm test
npm run build
npm run test:browser
cargo test --manifest-path renderer/native/Cargo.toml --release --locked
cargo clippy --manifest-path renderer/native/Cargo.toml --locked --release --all-targets -- -D warnings
.\rg-render.cmd doctor --backend rust
.\rg-render.cmd doctor --backend blender --device optix
```

With a copy of the exact Bell export and a free GPU, `node scripts/verify-native.mjs $film output/recovery-test` tests recovery within its own new folder. It intentionally damages its own test files. The [measured results](RESULTS.md) describe the verified release, the known glass differences and the tests performed. The [longer protocol](BENCHMARK.md) describes optional tooling from the complete branch. It is not required for normal use.

To revert to the reference renderer, omit `--backend rust` and choose a new output directory. Neither the old job nor the movie needs conversion.
