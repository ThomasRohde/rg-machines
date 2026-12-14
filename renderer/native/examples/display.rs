//! Isolate display conversion by running the same scene-linear source through
//! the native writer. For validation only. Source files are never modified.
use anyhow::{Result, ensure};
use exr::prelude::read_first_rgba_layer_from_file;
use rg_native::{color::Display, output};
use std::path::PathBuf;

fn main() -> Result<()> {
    let args: Vec<PathBuf> = std::env::args_os().skip(1).map(Into::into).collect();
    ensure!(args.len() == 3, "display INPUT.exr LUTS NEW_OUTPUT_STEM");
    let stem = &args[2];
    ensure!(
        !stem.with_extension("exr").exists() && !stem.with_extension("png").exists(),
        "Choose a fresh output stem"
    );
    rayon::ThreadPoolBuilder::new()
        .num_threads(
            std::env::var("RAYON_NUM_THREADS")
                .ok()
                .and_then(|n| n.parse().ok())
                .filter(|n| *n > 0)
                .unwrap_or(6),
        )
        .build_global()?;
    let image = read_first_rgba_layer_from_file(
        &args[0],
        |size, _| (size.width(), vec![[0f32; 3]; size.area()]),
        |(w, pixels), p, (r, g, b, _): (f32, f32, f32, f32)| pixels[p.y() * *w + p.x()] = [r, g, b],
    )?;
    let size = image.layer_data.size;
    let display = Display::load(&args[1])?;
    let pixels = image.layer_data.channel_data.pixels.1;
    let times = output::write(
        stem,
        size.width() as u32,
        size.height() as u32,
        &pixels,
        Some(&display),
        0.,
    )?;
    println!("{}", serde_json::to_string(&times)?);
    Ok(())
}
