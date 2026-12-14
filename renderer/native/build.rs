use std::{env, path::PathBuf, process::Command};

mod energy;

fn main() {
    println!("cargo:rerun-if-changed=energy.rs");
    println!("cargo:rerun-if-changed=build.rs");
    if env::var_os("CARGO_FEATURE_OPTIX").is_none() {
        return;
    }
    let sdk = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../.tools/native");
    let cuda = sdk.join("cuda");
    let headers = sdk.join("optix/include");
    let nvcc = cuda.join("bin/nvcc.exe");
    if !nvcc.is_file() || !headers.join("optix.h").is_file() {
        panic!(
            "Run scripts/setup-rg-native.ps1 first, or test CPU modules with --no-default-features"
        );
    }
    for path in ["shaders", "bridge"] {
        println!("cargo:rerun-if-changed={path}");
    }
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    energy::generate(&out);
    let mut build = cc::Build::new();
    build
        .cpp(true)
        .define("NOMINMAX", None)
        .std("c++17")
        .include(&out)
        .include(&headers)
        .include(cuda.join("include"))
        .flag_if_supported("/EHsc")
        .flag_if_supported("/permissive-");
    let tool = build.get_compiler();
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
    let mut registry = String::new();
    for (symbol, stem, option) in kernels {
        let name = format!("{stem}.ptx");
        let mut cmd = Command::new(&nvcc);
        if !option.is_empty() {
            cmd.arg(format!("-DRG_{option}=1"));
        }
        registry.push_str(&format!(
            "pub(super) static {symbol}: &[u8]=include_bytes!(concat!(env!(\"OUT_DIR\"), \"/{name}\"));\n"));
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
            .arg(out.join(name))
            .status()
            .expect("launch nvcc");
        assert!(status.success(), "CUDA shader compilation failed");
    }
    registry.push_str("pub(super) const SOURCES: &[&[u8]]=&[");
    for (symbol, _, _) in kernels {
        registry.push_str(symbol);
        registry.push(',');
    }
    registry.push_str("];\n");
    std::fs::write(out.join("kernels.rs"), registry).expect("write kernel index");
    build
        .file("bridge/optix.cpp")
        .file("bridge/furnace.cpp")
        .compile("rg_optix");
    println!(
        "cargo:rustc-link-search=native={}",
        cuda.join("lib/x64").display()
    );
    println!("cargo:rustc-link-lib=cuda");
    println!("cargo:rustc-link-lib=advapi32");
}
