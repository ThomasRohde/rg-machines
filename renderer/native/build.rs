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
    for (name, option) in [
        ("trace.ptx", None),
        ("reorder.ptx", Some("-DRG_SER=1")),
        ("regroup.ptx", Some("-DRG_REGROUP=1")),
        ("guides.ptx", Some("-DRG_GUIDES=1")),
        ("inlay.ptx", Some("-DRG_INLAY=1")),
        ("optics.ptx", Some("-DRG_OPTICS=1")),
        ("atlas.ptx", Some("-DRG_IRRADIANCE=1")),
        ("caustic.ptx", Some("-DRG_CAUSTICS=1")),
        ("grain.ptx", Some("-DRG_DETAIL=1")),
        ("panels.ptx", Some("-DRG_PANELS=1")),
        ("packed.ptx", Some("-DRG_PACKED=1")),
        ("compact.ptx", Some("-DRG_COMPACT=1")),
    ] {
        let mut cmd = Command::new(&nvcc);
        if let Some(option) = option {
            cmd.arg(option);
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
            .arg(out.join(name))
            .status()
            .expect("launch nvcc");
        assert!(status.success(), "CUDA shader compilation failed");
    }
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
