//! Linear half-float RGB and display RGB16 from one denoised HDR buffer.
use crate::color::Display;
use anyhow::{Result, ensure};
use glam::Vec3;
use rayon::prelude::*;
use serde::Serialize;
use std::{
    fs::File,
    io::{BufWriter, Write},
    path::Path,
    time::Instant,
};

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OutputTimes {
    pub color: f64,
    pub png: f64,
    pub exr: f64,
    pub output_wall: f64,
}

fn linear(path: &Path, w: u32, h: u32, rgb: &[[f32; 3]]) -> Result<f64> {
    use exr::prelude::*;
    let start = Instant::now();
    let channels = SpecificChannels::rgb(|Vec2(x, y): Vec2<usize>| {
        let [r, g, b] = rgb[y * w as usize + x].map(|f| f16::from_f32(f.clamp(-65504., 65504.)));
        (r, g, b)
    });
    let layer = Layer::new(
        (w as usize, h as usize),
        LayerAttributes::default(),
        Encoding::SMALL_LOSSLESS,
        channels,
    );
    Image::from_layer(layer).write().to_file(path)?;
    Ok(start.elapsed().as_secs_f64())
}

fn display(
    path: &Path,
    w: u32,
    h: u32,
    rgb: &[[f32; 3]],
    view: Option<&Display>,
    exposure: f32,
) -> Result<(f64, f64)> {
    let start = Instant::now();
    let mut pixels = vec![0u8; rgb.len() * 6];
    let gain = exposure.exp2();
    pixels
        .par_chunks_mut(6 * 1024)
        .zip(rgb.par_chunks(1024))
        .try_for_each(|(dst, src)| -> Result<()> {
            for (out, &pixel) in dst.as_chunks_mut::<6>().0.iter_mut().zip(src) {
                let v = Vec3::from_array(pixel);
                ensure!(v.is_finite(), "Invalid radiance returned by GPU");
                let color = if let Some(view) = view {
                    view.encode(v * gain)
                } else {
                    v.clamp(Vec3::ZERO, Vec3::ONE)
                };
                for (p, c) in out.as_chunks_mut::<2>().0.iter_mut().zip(color.to_array()) {
                    p.copy_from_slice(&((c * 65535. + 0.5) as u16).to_be_bytes());
                }
            }
            Ok(())
        })?;
    let color = start.elapsed().as_secs_f64();
    let now = Instant::now();
    let mut file = BufWriter::with_capacity(256 * 1024, File::create(path)?);
    encode_png(&mut file, w, h, &pixels)?;
    file.flush()?;
    Ok((color, now.elapsed().as_secs_f64()))
}

fn encode_png(file: impl Write, w: u32, h: u32, pixels: &[u8]) -> Result<()> {
    let mut encoder = png::Encoder::new(file, w, h);
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_depth(png::BitDepth::Sixteen);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header()?;
    // Cap individual IDAT chunks for streaming readers. A one-shot 4K
    // write can otherwise put the whole compressed frame in one chunk.
    let mut stream = writer.stream_writer_with_size(256 * 1024)?;
    stream.write_all(pixels)?;
    stream.finish()?;
    writer.finish()?;
    Ok(())
}

pub fn write(
    stem: &Path,
    w: u32,
    h: u32,
    rgb: &[[f32; 3]],
    view: Option<&Display>,
    exposure: f32,
) -> Result<OutputTimes> {
    ensure!(rgb.len() == (w * h) as usize, "Image shape mismatch");
    let start = Instant::now();
    let (a, b) = rayon::join(
        || linear(&stem.with_extension("exr"), w, h, rgb),
        || display(&stem.with_extension("png"), w, h, rgb, view, exposure),
    );
    let (color, png) = b?;
    Ok(OutputTimes {
        color,
        png,
        exr: a?,
        output_wall: start.elapsed().as_secs_f64(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn bounded_idat_chunks_preserve_all_rgb16_bits() -> Result<()> {
        // Odd dimensions exercise the final short write and row boundaries.
        let (width, height) = (577, 369);
        let mut x = 1u32;
        let pixels: Vec<u8> = (0..width * height * 6)
            .map(|_| {
                x ^= x << 13;
                x ^= x >> 17;
                x ^= x << 5;
                x as u8
            })
            .collect();
        let mut image = Vec::new();
        encode_png(&mut image, width, height, &pixels)?;
        let mut chunk = 8;
        let mut count = 0;
        while chunk < image.len() {
            let size = u32::from_be_bytes(image[chunk..chunk + 4].try_into()?) as usize;
            if &image[chunk + 4..chunk + 8] == b"IDAT" {
                assert!(size <= 256 * 1024);
                count += 1;
            }
            chunk += size + 12;
        }
        assert_eq!(chunk, image.len());
        assert!(count >= 4);
        let mut reader = png::Decoder::new(Cursor::new(&image)).read_info()?;
        let mut data = vec![0; pixels.len()];
        let frame = reader.next_frame(&mut data)?;
        assert_eq!((width, height), (frame.width, frame.height));
        assert_eq!(frame.color_type, png::ColorType::Rgb);
        assert_eq!(frame.bit_depth, png::BitDepth::Sixteen);
        assert_eq!(data, pixels);
        Ok(())
    }
}
