//! Exercise the real GPU traversal and films' primary ray generator with
//! calibrated motion cards. See scripts/render_analysis/blender_shutter.py.
//! No denoising, frame blending or display transform. The CPU checks each
//! ray against the moving rectangle directly, without OptiX or a BVH.
#[cfg(feature = "optix")]
#[path = "sensor/fixture.rs"]
mod fixture;
#[cfg(feature = "optix")]
#[path = "../src/gpu/pixel.rs"]
mod pixel;
#[cfg(feature = "optix")]
#[path = "sensor/traversal.rs"]
mod traversal;

#[cfg(feature = "optix")]
fn main() -> anyhow::Result<()> {
    traversal::run()
}
#[cfg(not(feature = "optix"))]
fn main() -> anyhow::Result<()> {
    anyhow::bail!("GPU traversal tests need the default optix feature")
}
