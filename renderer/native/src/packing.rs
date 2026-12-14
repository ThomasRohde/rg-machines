//! Timed replay of the actual output path on a fixed high-resolution buffer.
//! Use an isolated, fresh directory. Only the last set of five pairs is kept.
use super::{Display, write_with};
use anyhow::{Context, Result, ensure};
use exr::prelude::{Compression, read_first_rgba_layer_from_file};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    path::{Path, PathBuf},
};

fn decode(path: &Path, dimensions: (usize, usize)) -> Result<(Compression, Vec<[f32; 3]>)> {
    let image = read_first_rgba_layer_from_file(
        path,
        |size, _| (size.width(), vec![[0f32; 3]; size.area()]),
        |(w, pixels), p, (r, g, b, _): (f32, f32, f32, f32)| {
            pixels[p.y() * *w + p.x()] = [r, g, b];
        },
    )?;
    let size = image.layer_data.size;
    ensure!(
        (size.width(), size.height()) == dimensions,
        "Unexpected output dimensions"
    );
    Ok((
        image.layer_data.encoding.compression,
        image.layer_data.channel_data.pixels.1,
    ))
}

fn source(path: &Path) -> Result<Vec<[f32; 3]>> {
    Ok(decode(path, (3840, 2160))?.1)
}

#[test]
fn delivery_preserves_half_float_values_and_partial_scanline_blocks() -> Result<()> {
    // Include a final short PIZ block, a flat black region, negative
    // channels, a half-subnormal, specular energy and half-float clipping.
    let folder = env::temp_dir().join(format!("rg-piz-{}", std::process::id()));
    fs::create_dir(&folder)?;
    let stem = folder.join("roundtrip");
    let (w, h) = (160, 90);
    let rgb: Vec<[f32; 3]> = (0..w * h)
        .map(|i| match i {
            0..=5119 => [0.; 3],
            5120 => [-0.125, 65536., -70000.],
            14399 => [2f32.powi(-24), -0., 97.],
            _ => [
                i as f32 * 0.125,
                (i % 67) as f32 / 64.,
                (i % 122) as f32 / 128.,
            ],
        })
        .collect();
    let expected: Vec<_> = rgb
        .iter()
        .map(|p| p.map(|x| exr::prelude::f16::from_f32(x.clamp(-65504., 65504.)).to_f32()))
        .collect();
    let exr = stem.with_extension("exr");
    super::write(&stem, w, h, &rgb, None, 0.)?;
    let first = digest(&exr)?;
    let (codec, pixels) = decode(&exr, (w as usize, h as usize))?;
    super::write(&stem, w, h, &rgb, None, 0.)?;
    let second = digest(&exr)?;
    fs::remove_file(exr)?;
    fs::remove_file(stem.with_extension("png"))?;
    fs::remove_dir(folder)?;
    assert_eq!(codec, Compression::PIZ);
    assert_eq!(first, second);
    assert!(bytemuck::cast_slice::<_, u8>(&pixels) == bytemuck::cast_slice::<_, u8>(&expected));
    Ok(())
}

fn digest(path: &Path) -> Result<String> {
    Ok(format!("{:x}", Sha256::digest(fs::read(path)?)))
}

fn folder(name: &str) -> Result<PathBuf> {
    Ok(env::var_os(name)
        .with_context(|| format!("Set {name}"))?
        .into())
}

#[test]
#[ignore = "reads a four-frame 4K sequence and writes lossless codec trials"]
fn lossless_packing() -> Result<()> {
    use Compression::{PIZ, RLE, Uncompressed, ZIP1, ZIP16};
    let codecs = [ZIP16, ZIP1, PIZ, RLE, Uncompressed];
    let input = folder("RG_PACKING_INPUT")?;
    let output = folder("RG_PACKING_OUTPUT")?;
    let display = Display::load(&folder("RG_PACKING_LUTS")?)?;
    fs::create_dir(&output)?;
    let pool = rayon::ThreadPoolBuilder::new().num_threads(6).build()?;
    let mut rows = vec![];
    for (index, frame) in [14u32, 41, 50, 56].into_iter().enumerate() {
        let path = input.join(format!("{frame:06}.exr"));
        let hash = digest(&path)?;
        let pixels = pool.install(|| source(&path))?;
        let mut png_hash = None;
        let mut exr_hashes = vec![None; codecs.len()];
        for pass in 0..3 {
            for i in 0..codecs.len() {
                // Rotate both within and between shots. Keep decode and
                // integrity checks outside the writer's measured interval.
                let k = (index * 3 + pass + i) % codecs.len();
                let codec = codecs[k];
                let stem = output.join(format!("{codec:?}"));
                let exr = stem.with_extension("exr");
                let png = stem.with_extension("png");
                let times = pool.install(|| {
                    write_with(&stem, 3840, 2160, &pixels, Some(&display), 0., codec)
                })?;
                let sum = digest(&exr)?;
                let checked = digest(&png)?;
                ensure!(
                    exr_hashes[k].get_or_insert_with(|| sum.clone()) == &sum,
                    "Unstable EXR"
                );
                ensure!(
                    png_hash.get_or_insert_with(|| checked.clone()) == &checked,
                    "Display changed"
                );
                let decoded = pool.install(|| source(&exr))?;
                ensure!(
                    bytemuck::cast_slice::<_, u8>(&decoded)
                        == bytemuck::cast_slice::<_, u8>(&pixels),
                    "Changed RGB"
                );
                rows.push(
                    json!({"frame":frame,"source":hash,"round":pass+1,"order":i+1,
                    "codec":format!("{codec:?}"), "exrSha256":sum, "pngSha256":checked,
                    "exrBytes":fs::metadata(&exr)?.len(),"pngBytes":fs::metadata(&png)?.len(),
                    "seconds":times}),
                );
            }
        }
        println!("Frame {frame}: {} outputs verified", rows.len());
    }
    fs::write(
        output.join("measurements.json"),
        serde_json::to_vec_pretty(&json!({
            "schema":"rg-packing/1","width":3840,"height":2160,"threads":6,"runs":rows
        }))?,
    )?;
    Ok(())
}
