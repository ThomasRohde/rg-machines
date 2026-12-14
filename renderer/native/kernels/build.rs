//! Compile OptiX programs separately from host bridge and analysis code.
//! Cargo still recomputes the whole kernel set if any shader changes.
mod variants;
use std::{
    env,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
};

// The standard package and the benchmark build select the very same
// catalog entries. Generate aliases to the embedded data, never copies.
const DELIVERY: [(&str, &str); 2] = [
    ("CINEMATIC", "footprint_facing_hard_queue"),
    ("PRODUCTION", "footprint_depth_hard_sparse_queue"),
];

fn main() {
    // SAFETY: this is a Cargo build script. Access the inherited jobserver
    // once, before spawning threads or launching any compiler processes.
    let server = unsafe { jobserver::Client::from_env() };
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
    let sdk = root.join("../../.tools/native");
    let headers = sdk.join("optix/include");
    let nvcc = sdk.join("cuda/bin/nvcc.exe");
    if !nvcc.is_file() || !headers.join("optix.h").is_file() {
        panic!(
            "Run scripts/setup-rg-native.ps1 first, or test host modules with --no-default-features"
        );
    }
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=variants.rs");
    println!("cargo:rerun-if-changed=../shaders");
    for path in [&headers, &nvcc, &sdk.join("cuda/include")] {
        println!("cargo:rerun-if-changed={}", path.display());
    }
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let tool = cc::Build::new().cpp(true).get_compiler();
    // Each entry both compiles a kernel and embeds its exact PTX in the
    // worker's identity. No experiment can quietly skip the digest.
    let mut kernels = vec![
        ("PTX", "trace", ""),
        ("FLOW_PTX", "flow", "FLOW"),
        ("SOLAR_PTX", "solar", "SOLAR"),
        ("DISC_PTX", "disc", "SOLAR,DISC"),
        ("SPATIAL_PTX", "spatial", "SPATIAL"),
        ("CACHE_PTX", "atlas", "IRRADIANCE"),
        ("BALL_PTX", "caustic", "CAUSTICS"),
        ("GRAIN_PTX", "grain", "DETAIL"),
        ("PANELS_PTX", "panels", "PANELS"),
        ("PACKED_PTX", "packed", "PACKED"),
        ("COMPACT_PTX", "compact", "COMPACT"),
        ("REGROUP_PTX", "regroup", "REGROUP"),
        ("GUIDES_PTX", "guides", "GUIDES"),
        ("INLAY_PTX", "inlay", "INLAY"),
        ("OPTICS_PTX", "optics", "OPTICS"),
        ("LIMITS_PTX", "limits", "LIMITS"),
        ("REFLECT_PTX", "reflection", "REFLECT"),
        ("ROULETTE_PTX", "roulette", "ROULETTE"),
        ("SINGLE_PTX", "single", "SINGLE"),
        ("LAYERED_PTX", "layered", "LAYERED"),
        ("PRIORITY_PTX", "priority", "PRIORITY"),
        ("FINE_PTX", "fine", "FINE"),
        ("LEAN_PTX", "lean", "LEAN"),
        ("EARLY_SER_PTX", "early_ser", "EARLY_SER"),
        ("SHADOW_PTX", "shadow", "SHADOW"),
        ("FILM_PTX", "pigment_fine", "PIGMENT_FINE"),
        ("IMPORTANCE_PTX", "pigment_priority", "PIGMENT_PRIORITY"),
        ("SEQUENCE_PTX", "pigment_queue", "PIGMENT_QUEUE"),
        ("IMPACT_PTX", "pigment_impact", "PIGMENT_IMPACT"),
        ("SHORT_PTX", "pigment_early", "PIGMENT_EARLY"),
        ("STATIC_PTX", "pigment_cache", "PIGMENT_CACHE"),
        ("PIGMENT_PTX", "pigment", "PIGMENT"),
        ("VIEW_PTX", "view", "VIEW"),
        ("MICRO_PTX", "microglass", "MICROGLASS"),
        ("GLASS_FILTER_PTX", "glass_filter", "GLASS_FILTER"),
        ("REGULAR_PTX", "regularized", "REGULARIZED"),
        ("CLOSED_PTX", "closed", "CLOSED"),
        ("CLOSED_GLASS_PTX", "closed_glass", "CLOSED,CONNECT"),
        ("CLOSED_SOFT_PTX", "closed_soft", "CLOSED,CONNECT,MILD"),
        ("CLOSED_ALL_PTX", "closed_all", "CLOSED,CONNECT_ALL"),
        (
            "CLOSED_QUEUE_PTX",
            "closed_queue",
            "CLOSED,PRIORITY,COMPACT",
        ),
        (
            "CLOSED_FINE_QUEUE_PTX",
            "closed_fine_queue",
            "CLOSED,FINE,PRIORITY,COMPACT",
        ),
        (
            "CLOSED_SOFT_QUEUE_PTX",
            "closed_soft_queue",
            "CLOSED,CONNECT,MILD,PRIORITY,COMPACT",
        ),
        (
            "CLOSED_SOFT_FINE_QUEUE_PTX",
            "closed_soft_fine_queue",
            "CLOSED,CONNECT,MILD,FINE,PRIORITY,COMPACT",
        ),
        (
            "CLOSED_GLASS_QUEUE_PTX",
            "closed_glass_queue",
            "CLOSED,CONNECT,PRIORITY,COMPACT",
        ),
        (
            "CLOSED_GLASS_FINE_QUEUE_PTX",
            "closed_glass_fine_queue",
            "CLOSED,CONNECT,FINE,PRIORITY,COMPACT",
        ),
        (
            "CLOSED_ALL_QUEUE_PTX",
            "closed_all_queue",
            "CLOSED,CONNECT_ALL,PRIORITY,COMPACT",
        ),
        (
            "CLOSED_ALL_FINE_QUEUE_PTX",
            "closed_all_fine_queue",
            "CLOSED,CONNECT_ALL,FINE,PRIORITY,COMPACT",
        ),
        (
            "HOLD_BUDGET_QUEUE_PTX",
            "hold_budget_queue",
            "CLOSED,PRIORITY,COMPACT,CACHED_BUDGET",
        ),
        ("CONNECT_PTX", "connect", "CONNECT"),
        ("CONNECT_ALL_PTX", "connect_all", "CONNECT_ALL"),
        ("UNSPLIT_PTX", "unsplit", "UNSPLIT"),
        ("BALANCE_PTX", "balance", "BALANCE"),
        ("BALANCE_ALL_PTX", "balance_all", "BALANCE_ALL"),
        ("MIXED_PTX", "mixed", "MIXED"),
        ("BALANCE_GLASS_PTX", "balance_glass", "BALANCE_GLASS"),
        ("VIEW_GLASS_PTX", "view_glass", "VIEW_GLASS"),
        ("VIEW_ALL_PTX", "view_all", "VIEW_ALL"),
        (
            "RECIPROCAL_GLASS_PTX",
            "reciprocal_glass",
            "RECIPROCAL_GLASS",
        ),
        ("RECIPROCAL_ALL_PTX", "reciprocal_all", "RECIPROCAL_ALL"),
        ("QUICK_PTX", "quick_queue", "QUICK_QUEUE"),
        ("FINISH_PTX", "finish_queue", "FINISH_QUEUE"),
        ("STUDIO_PTX", "studio_queue", "STUDIO_QUEUE"),
    ];

    // Preserve the established byte order of the embedded programs.
    // Form the same program names as QueueProgram. Both presets use
    // catalog entries and the other variants remain research-only.
    let mut queues: Vec<_> = variants::QUEUES
        .iter()
        .map(|(name, options)| {
            assert!(name.bytes().all(|c| c.is_ascii_lowercase() || c == b'-'));
            let stem = format!("{}_queue", name.replace('-', "_"));
            let symbol = format!("{}_PTX", stem.to_uppercase());
            let flags = format!("CLOSED,PRIORITY,COMPACT,{options}");
            (symbol, stem, flags)
        })
        .collect();
    // Optional raw-sensor controls. Derive them directly from the selected
    // cinematic program so the light intervention is the only change.
    if cfg!(feature = "lens-lab") {
        let film = queues
            .iter()
            .find(|q| q.1 == DELIVERY[0].1)
            .unwrap()
            .2
            .clone();
        let all_lamps = film.replace(",PANEL_GLASS,", ",");
        assert_ne!(film, all_lamps);
        for (case, flags) in [
            ("connect", all_lamps),
            ("primary", format!("{film},CAUSTICS")),
            ("diffuse", format!("{film},CAUSTICS,REFOCUS")),
            ("coated", format!("{film},CAUSTICS,REFOCUS,FOCUS_GLOSS")),
            (
                "surface",
                format!("{film},CAUSTICS,REFOCUS,FOCUS_GLOSS,FOCUS_SURFACE"),
            ),
            (
                "bounded",
                format!("{film},CAUSTICS,REFOCUS,FOCUS_GLOSS,FOCUS_SURFACE,FOCUS_BOUND"),
            ),
            (
                "shadow",
                format!(
                    "{film},CAUSTICS,REFOCUS,FOCUS_GLOSS,FOCUS_SURFACE,FOCUS_BOUND,FOCUS_CENTRAL,FOCUS_SOLID"
                ),
            ),
            (
                "central",
                format!("{film},CAUSTICS,REFOCUS,FOCUS_GLOSS,FOCUS_CENTRAL"),
            ),
        ] {
            let stem = format!("lens_{case}");
            queues.push((format!("{}_PTX", stem.to_uppercase()), stem, flags));
        }
    }
    // Retain every ordinary module for a byte-for-byte comparison. A
    // separate installation can select these two programs for film tests.
    if cfg!(feature = "focused-light") {
        for (mode, stem) in DELIVERY {
            let film = &queues.iter().find(|q| q.1 == stem).unwrap().2;
            let flags = format!(
                "{film},CAUSTICS,REFOCUS,FOCUS_GLOSS,FOCUS_SURFACE,FOCUS_BOUND,FOCUS_CENTRAL,FOCUS_SOLID,FOCUS_REDUCED"
            );
            queues.push((
                format!("FOCUSED_{mode}_PTX"),
                format!("focused_{}", mode.to_ascii_lowercase()),
                flags,
            ));
        }
    }
    let at = kernels.iter().position(|k| k.1 == "closed").unwrap();
    kernels.splice(
        at..at,
        queues
            .iter()
            .map(|(a, b, c)| (a.as_str(), b.as_str(), c.as_str())),
    );

    // Duplicate names overwrite the same PTX file. Reject the entire
    // table before invoking nvcc, including programs outside this build.
    let mut symbols = std::collections::BTreeSet::new();
    let mut filenames = std::collections::BTreeSet::new();
    for &(symbol, stem, _) in &kernels {
        assert!(
            symbols.insert(symbol),
            "Duplicate Rust kernel name {symbol}"
        );
        assert!(
            filenames.insert(stem),
            "Duplicate shader filename {stem}.ptx"
        );
    }

    // Ordinary installations need the two presets, their recovery checks,
    // the auxiliary passes and a few controls. Additional programs are
    // reserved for the dedicated benchmark build.
    let research = cfg!(feature = "research");
    let enabled = |stem: &str| {
        research
            || (cfg!(feature = "lens-lab") && stem.starts_with("lens_"))
            || (cfg!(feature = "focused-light") && stem.starts_with("focused_"))
            || DELIVERY.iter().any(|k| k.1 == stem)
            || matches!(
                stem,
                "trace"
                    | "flow"
                    | "spatial"
                    | "solar"
                    | "disc"
                    | "atlas"
                    | "priority"
                    | "closed"
                    | "closed_queue"
                    | "closed_fine_queue"
                    | "closed_soft_queue"
                    | "closed_soft_fine_queue"
            )
    };

    // One slot belongs to the build script. Use at most three additional
    // NVCC processes, and only when Cargo has a free slot for each one.
    // Avoid waiting for parallelism, which can deadlock on a serial build.
    let cursor = AtomicUsize::new(0);
    let compile = || {
        while let Some(&(_, stem, option)) = kernels.get(cursor.fetch_add(1, Ordering::Relaxed)) {
            if !enabled(stem) {
                continue;
            }
            let mut cmd = Command::new(&nvcc);
            cmd.current_dir(root);
            for feature in option.split(',').filter(|s| !s.is_empty()) {
                cmd.arg(format!("-DRG_{feature}=1"));
            }
            for (name, value) in tool.get_envs() {
                cmd.env(name, value);
            }
            let status = cmd
                .args([
                    "--ptx",
                    "-std=c++17",
                    "--gpu-architecture=compute_75",
                    "-lineinfo",
                    "-O3",
                ])
                .arg("--compiler-bindir")
                .arg(tool.path().parent().expect("MSVC tools"))
                .arg("-I")
                .arg(&headers)
                .arg("shaders/trace.cu")
                .arg("-o")
                .arg(out.join(format!("{stem}.ptx")))
                .status()
                .expect("launch nvcc");
            assert!(status.success(), "Failed to compile {stem}.ptx");
        }
    };
    std::thread::scope(|scope| {
        if let Some(server) = server {
            for _ in 1..4 {
                let Ok(Some(token)) = server.try_acquire() else {
                    break;
                };
                let worker = &compile;
                scope.spawn(move || {
                    let _slot = token;
                    worker();
                });
            }
        }
        compile();
    });

    // The binary identity is independent of task completion order.
    // Keep an empty symbol for every excluded experiment. This makes the
    // dispatch table exhaustive in either build. Requests for unavailable
    // programs are rejected before creating a CUDA context.
    let mut registry = format!("pub const RESEARCH: bool={research};\n");
    for &(symbol, stem, _) in &kernels {
        if enabled(stem) {
            // Give the bytes themselves a stable address. An anonymous
            // include_bytes! promoted through slices and const tables can
            // silently embed a separate PTX payload in each codegen unit.
            let bytes = std::fs::metadata(out.join(format!("{stem}.ptx")))
                .expect("measure compiled PTX")
                .len();
            registry.push_str(&format!(
                "static DATA_{symbol}: [u8;{bytes}]=*include_bytes!(concat!(env!(\"OUT_DIR\"), \"/{stem}.ptx\"));\npub const {symbol}: &[u8]=&DATA_{symbol};\n"));
        } else {
            registry.push_str(&format!("pub static {symbol}: &[u8]=&[];\n"));
        }
    }
    for (mode, stem) in DELIVERY {
        let option = format!("focused_{}", mode.to_ascii_lowercase());
        let stem = if cfg!(feature = "focused-light") {
            option.as_str()
        } else {
            stem
        };
        let (source, _, _) = kernels
            .iter()
            .find(|k| k.1 == stem)
            .unwrap_or_else(|| panic!("Missing delivery program {stem}"));
        assert!(enabled(stem));
        registry.push_str(&format!(
            "pub const {mode}_PTX: &[u8]={source};\npub const {mode}_PROGRAM: &str={stem:?};\n"
        ));
    }
    registry.push_str("pub static PROGRAMS: &[(&str,&[u8])]=&[");
    for &(symbol, stem, _) in &kernels {
        if enabled(stem) {
            registry.push_str(&format!("(\"{stem}\",{symbol}),"));
        }
    }
    registry.push_str("];\n");
    std::fs::write(out.join("kernels.rs"), registry).expect("write kernel index");
}
