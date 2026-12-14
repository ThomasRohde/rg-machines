# Integrating RG Native

Work from the repository root on `master`. Both workers share the exporter, movie reader and scene compiler. See `renderer/INTEGRATION.md` in the full repository for the eight-part contract, frame layout, workshop compatibility decisions and matched camera checks.

## Native implementation map

| Area | Responsibility |
| --- | --- |
| `src/documents/filmSupport.ts`, `renderer/shared-sources.json` | RG Film v1 compatibility and the browser sources required by the CLI and package |
| `renderer/native/` | Locked Rust workspace, PTX generation, C++ OptiX bridge, shader sources, tests, installation and results |
| `renderer/{arguments,cli,job,platform,native-options}.ts` | Select the backend, build the same scene, launch a worker and validate receipts |
| `renderer/{benchmark,telemetry,encode}.ts` | Timed jobs, device monitoring, encoding and verification |
| `renderer/blender/worker.py` | Additional timing fields and a version check. Cycles sampling, rendering and output settings are unchanged |
| `scripts/setup-rg-{render,native}.ps1`, `scripts/package-rg-render.ps1` | Shared verified Node and texture bootstrap, optional native SDK setup and Windows source ZIP |
| `scripts/{check-native-programs,check-projections,verify-native}.mjs` | Shader, camera, interruption and cache checks |
| `tests/{native-renderer,renderer-package}.test.ts`, `tests/renderer-relocation.test.mjs`, `vite.config.ts` | CLI, cache, manifest and relocation checks and test discovery |

The browser build has no runtime dependency on Rust, OptiX, Blender or Python. The standard Rust build includes 14 GPU programs. The expanded shader set is opt-in. The full repository includes the offline viewer, Python analysis tools and tests.

The archived `RG-Native-runtime.patch` was verified against the historical Cycles snapshot `c4cb1e5`. Its changes are already present here. Keep SDKs, local results and generated frames outside Git.

## Acceptance checks

Use [the Windows guide](README.md) to prepare the worker and set the pinned Node version. The native check does not need Blender. In a repository checkout install locked app dependencies with `npm ci`. Install the [optional Cycles worker](../README.md) only for the last command below. Use a separate output directory for each render. A reusable job must have exactly the same backend, worker, film, assets, device, shaders, exposure and mode.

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

To use the reference renderer, select `--backend blender` and use a new output directory. Neither the old job nor the movie needs conversion.
