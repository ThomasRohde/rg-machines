//! Isolate shutter coverage from light transport using the film's real
//! meshes, nine-key motion hierarchy, lens and shader programs. Every
//! surface uses a constant emitter: bright glass and inlaid pips, black
//! elsewhere. Misses see the same sky in all tests. The cut and focus
//! still come from the original motion stream. Only a diagnostic.
#[cfg(feature = "optix")]
#[path = "sensor/film.rs"]
mod film;
#[cfg(feature = "optix")]
fn main() -> anyhow::Result<()> {
    film::run()
}
#[cfg(not(feature = "optix"))]
fn main() -> anyhow::Result<()> {
    anyhow::bail!("Requires OptiX")
}
