//! Compile OptiX programs separately from host bridge and analysis code.
//! Cargo still recomputes the whole kernel set if any shader changes.
use std::{
    env,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
};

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
    println!("cargo:rerun-if-changed=../shaders");
    for path in [&headers, &nvcc, &sdk.join("cuda/include")] {
        println!("cargo:rerun-if-changed={}", path.display());
    }
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let tool = cc::Build::new().cpp(true).get_compiler();
    // Each entry both compiles a kernel and embeds its exact PTX in the
    // worker's identity. No experiment can quietly skip the digest.
    let kernels = [
        ("PTX", "trace", ""),
        ("FLOW_PTX", "flow", "FLOW"),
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
        (
            "WEIGHTED_QUEUE_PTX",
            "weighted_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION",
        ),
        (
            "WEIGHTED_PRIMARY_QUEUE_PTX",
            "weighted_primary_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION,SELECT_PRIMARY",
        ),
        (
            "WEIGHTED_SOFT_QUEUE_PTX",
            "weighted_soft_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION,CONNECT,MILD",
        ),
        (
            "WEIGHTED_SOFT_PRIMARY_QUEUE_PTX",
            "weighted_soft_primary_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION,CONNECT,MILD,SELECT_PRIMARY",
        ),
        (
            "WEIGHTED_GLASS_QUEUE_PTX",
            "weighted_glass_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION,CONNECT",
        ),
        (
            "WEIGHTED_GLASS_PRIMARY_QUEUE_PTX",
            "weighted_glass_primary_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION,CONNECT,SELECT_PRIMARY",
        ),
        (
            "WEIGHTED_FINE_QUEUE_PTX",
            "weighted_fine_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION,FINE",
        ),
        (
            "WEIGHTED_FINE_PRIMARY_QUEUE_PTX",
            "weighted_fine_primary_queue",
            "CLOSED,PRIORITY,COMPACT,SELECTION,FINE,SELECT_PRIMARY",
        ),
        (
            "FOOTPRINT_QUEUE_PTX",
            "footprint_queue",
            "CLOSED,PRIORITY,COMPACT,FOOTPRINT",
        ),
        (
            "FOOTPRINT_SPARSE_QUEUE_PTX",
            "footprint_sparse_queue",
            "CLOSED,PRIORITY,COMPACT,FOOTPRINT,SPARSE",
        ),
        (
            "FOOTPRINT_FINE_QUEUE_PTX",
            "footprint_fine_queue",
            "CLOSED,PRIORITY,COMPACT,FINE,FOOTPRINT",
        ),
        (
            "FOOTPRINT_SOFT_QUEUE_PTX",
            "footprint_soft_queue",
            "CLOSED,PRIORITY,COMPACT,CONNECT,MILD,FOOTPRINT",
        ),
        (
            "RELIEF_QUEUE_PTX",
            "relief_queue",
            "CLOSED,PRIORITY,COMPACT,FINE,RELIEF",
        ),
        (
            "PACKED_LIGHT_QUEUE_PTX",
            "packed_light_queue",
            "CLOSED,PRIORITY,COMPACT,PACKED",
        ),
        (
            "HALF_QUEUE_PTX",
            "half_queue",
            "CLOSED,PRIORITY,COMPACT,HALF_LIGHT",
        ),
        (
            "HALF_PACKED_QUEUE_PTX",
            "half_packed_queue",
            "CLOSED,PRIORITY,COMPACT,HALF_LIGHT,PACKED",
        ),
        (
            "HALF_FINE_QUEUE_PTX",
            "half_fine_queue",
            "CLOSED,PRIORITY,COMPACT,HALF_LIGHT,FINE",
        ),
        (
            "WARPED_QUEUE_PTX",
            "warped_queue",
            "CLOSED,PRIORITY,COMPACT,PANELS",
        ),
        (
            "HALF_WARP_QUEUE_PTX",
            "half_warp_queue",
            "CLOSED,PRIORITY,COMPACT,HALF_LIGHT,PANELS",
        ),
        (
            "BRIGHT_WARP_QUEUE_PTX",
            "bright_warp_queue",
            "CLOSED,PRIORITY,COMPACT,BRIGHT_SUN,PANELS",
        ),
        (
            "ANGULAR_QUEUE_PTX",
            "angular_queue",
            "CLOSED,PRIORITY,COMPACT,HALF_LIGHT,SPHERICAL",
        ),
        (
            "BRIGHT_ANGULAR_QUEUE_PTX",
            "bright_angular_queue",
            "CLOSED,PRIORITY,COMPACT,BRIGHT_SUN,SPHERICAL",
        ),
        (
            "NEAR_QUEUE_PTX",
            "near_queue",
            "CLOSED,PRIORITY,COMPACT,NEAR",
        ),
        (
            "NEAR_HALF_QUEUE_PTX",
            "near_half_queue",
            "CLOSED,PRIORITY,COMPACT,NEAR,HALF_LIGHT",
        ),
        (
            "NEAR_WARP_QUEUE_PTX",
            "near_warp_queue",
            "CLOSED,PRIORITY,COMPACT,NEAR,PANELS,HALF_LIGHT",
        ),
        (
            "NEAR_ANGLE_QUEUE_PTX",
            "near_angle_queue",
            "CLOSED,PRIORITY,COMPACT,NEAR,SPHERICAL,HALF_LIGHT",
        ),
        (
            "SOFT_FILTER_QUEUE_PTX",
            "soft_filter_queue",
            "CLOSED,PRIORITY,COMPACT,GLASS_FILTER,MILD",
        ),
        (
            "LIGHT_FILTER_QUEUE_PTX",
            "light_filter_queue",
            "CLOSED,PRIORITY,COMPACT,GLASS_FILTER,SLIGHT",
        ),
        (
            "PANEL_GLASS_QUEUE_PTX",
            "panel_glass_queue",
            "CLOSED,PRIORITY,COMPACT,CONNECT,PANEL_GLASS",
        ),
        (
            "PANEL_ALL_QUEUE_PTX",
            "panel_all_queue",
            "CLOSED,PRIORITY,COMPACT,CONNECT_ALL,PANEL_GLASS",
        ),
        (
            "PANEL_SOFT_QUEUE_PTX",
            "panel_soft_queue",
            "CLOSED,PRIORITY,COMPACT,CONNECT,MILD,PANEL_GLASS",
        ),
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

    // Ordinary installations need the two presets, their recovery checks,
    // the auxiliary passes and a few controls. Additional programs are
    // reserved for the dedicated benchmark build.
    let research = cfg!(feature = "research");
    let enabled = |stem: &str| {
        research
            || matches!(
                stem,
                "trace"
                    | "flow"
                    | "spatial"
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
    for (symbol, stem, _) in kernels {
        if enabled(stem) {
            registry.push_str(&format!(
                "pub static {symbol}: &[u8]=include_bytes!(concat!(env!(\"OUT_DIR\"), \"/{stem}.ptx\"));\n"));
        } else {
            registry.push_str(&format!("pub static {symbol}: &[u8]=&[];\n"));
        }
    }
    registry.push_str("pub const PROGRAMS: &[(&str,&[u8])]=&[");
    for (symbol, stem, _) in kernels {
        if enabled(stem) {
            registry.push_str(&format!("(\"{stem}\",{symbol}),"));
        }
    }
    registry.push_str("];\n");
    std::fs::write(out.join("kernels.rs"), registry).expect("write kernel index");
}
