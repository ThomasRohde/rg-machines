use std::{env, path::PathBuf};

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
        .flag_if_supported("/permissive-")
        .file("bridge/optix.cpp")
        .file("bridge/furnace.cpp")
        .file("bridge/view.cpp")
        .file("bridge/balanced.cpp")
        .file("bridge/closed.cpp")
        .compile("rg_optix");
    println!(
        "cargo:rustc-link-search=native={}",
        cuda.join("lib/x64").display()
    );
    println!("cargo:rustc-link-lib=cuda");
    println!("cargo:rustc-link-lib=advapi32");
}
