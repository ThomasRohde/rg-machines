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

fn linear(
    path: &Path,
    w: u32,
    h: u32,
    rgb: &[[f32; 3]],
    compression: exr::prelude::Compression,
) -> Result<f64> {
    use exr::prelude::*;
    let start = Instant::now();
    let channels = SpecificChannels::rgb(|Vec2(x, y): Vec2<usize>| {
        let [r, g, b] = rgb[y * w as usize + x].map(|f| f16::from_f32(f.clamp(-65504., 65504.)));
        (r, g, b)
    });
    let layer = Layer::new(
        (w as usize, h as usize),
        LayerAttributes::default(),
        Encoding {
            compression,
            ..Encoding::SMALL_LOSSLESS
        },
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
    encode_png(&mut file, w, h, &pixels, view.is_some())?;
    file.flush()?;
    Ok((color, now.elapsed().as_secs_f64()))
}

/// Full-range RGB with BT.709 primaries, on the same reference display as
/// the Cycles PNG. This is a label on existing Rec.1886 code values.
/// Applying a second display transform here would corrupt the comparison.
fn reference_profile() -> Result<Vec<u8>> {
    use moxcms::{
        ColorProfile, ProfileText, SRGB_MATRIX, ToneReprCurve, XyY, Xyzd, adaption_matrix_d,
    };
    // Rec.709 shares the sRGB primaries. Use their D50-adapted ICC matrix
    // and the precise ICC PCS illuminant, avoiding approximations derived
    // from a correlated colour temperature.
    let mut profile = ColorProfile::new_srgb();
    let rgb = SRGB_MATRIX.v;
    let column = |i: usize| Xyzd::new(rgb[0][i], rgb[1][i], rgb[2][i]);
    profile.red_colorant = column(0);
    profile.green_colorant = column(1);
    profile.blue_colorant = column(2);
    profile.white_point = Xyzd::new(0.9642, 1., 0.8249);
    profile.media_white_point = Some(profile.white_point);
    profile.chromatic_adaptation = Some(adaption_matrix_d(
        XyY::new(0.3127, 0.329, 1.).to_xyz(),
        profile.white_point.to_xyz(),
    ));
    profile.cicp = None; // Written as a PNG chunk below.
    // The original display profile describes the zero-black Rec.1886
    // EOTF. Match its u8Fixed8 encoding of gamma 2.4 in an aligned v4 tag.
    let curve = ToneReprCurve::Parametric(vec![(2.4_f32 * 256.).round() / 256.]);
    profile.red_trc = Some(curve.clone());
    profile.green_trc = Some(curve.clone());
    profile.blue_trc = Some(curve);
    profile.description = Some(ProfileText::PlainString(
        "RG Machines BT.709 display".into(),
    ));
    profile.copyright = Some(ProfileText::PlainString("RG Machines 2026".into()));
    let mut bytes = profile.encode()?;
    // The writer puts the wall clock in the ICC header independently of
    // creation_date_time. Store the profile revision date so resumed and
    // single-frame outputs have identical checksums. No profile ID is set.
    ensure!(
        bytes.len() >= 128 && bytes[36..40] == *b"acsp" && bytes[84..100] == [0; 16],
        "Unexpected generated ICC header"
    );
    for (field, part) in bytes[24..36]
        .as_chunks_mut::<2>()
        .0
        .iter_mut()
        .zip([2026u16, 12, 14, 0, 0, 0])
    {
        *field = part.to_be_bytes();
    }
    Ok(bytes)
}

fn encode_png(file: impl Write, w: u32, h: u32, pixels: &[u8], graded: bool) -> Result<()> {
    let mut info = png::Info::with_size(w, h);
    if graded {
        info.icc_profile = Some(reference_profile()?.into());
        info.source_gamma = Some(png::ScaledFloat::new(1.0 / 2.4));
        info.source_chromaticities = Some(png::SourceChromaticities::new(
            (0.3127, 0.3290),
            (0.64, 0.33),
            (0.30, 0.60),
            (0.15, 0.06),
        ));
    }
    let mut encoder = png::Encoder::with_info(file, info)?;
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_depth(png::BitDepth::Sixteen);
    encoder.set_compression(png::Compression::Fast);
    let mut writer = encoder.write_header()?;
    if graded {
        // png 0.18 reads cICP but does not emit it from Info.
        writer.write_chunk(png::chunk::cICP, &[1, 1, 0, 1])?;
    }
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
    write_with(
        stem,
        w,
        h,
        rgb,
        view,
        exposure,
        // Among the measured codecs PIZ gave the smallest files and
        // finished within the display conversion and PNG write.
        exr::prelude::Compression::PIZ,
    )
}

fn write_with(
    stem: &Path,
    w: u32,
    h: u32,
    rgb: &[[f32; 3]],
    view: Option<&Display>,
    exposure: f32,
    compression: exr::prelude::Compression,
) -> Result<OutputTimes> {
    ensure!(rgb.len() == (w * h) as usize, "Image shape mismatch");
    let start = Instant::now();
    let (a, b) = rayon::join(
        || linear(&stem.with_extension("exr"), w, h, rgb, compression),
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
#[path = "packing.rs"]
mod packing;

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn rec709_tags_are_deterministic_and_do_not_regrade_the_pixels() -> Result<()> {
        let pixels = [0u8, 24, 91, 188, 130, 23, 254, 67, 87, 255, 0, 0];
        let mut previous = Vec::new();
        for graded in [false, true, true] {
            let mut image = Vec::new();
            encode_png(&mut image, 2, 1, &pixels, graded)?;
            let mut reader = png::Decoder::new(Cursor::new(&image)).read_info()?;
            let info = reader.info();
            assert!(info.srgb.is_none());
            assert_eq!(info.icc_profile.is_some(), graded);
            assert_eq!(info.coding_independent_code_points.is_some(), graded);
            if graded {
                let data = info.icc_profile.as_deref().unwrap();
                // libpng rejects a non-D50 illuminant and misaligned tags.
                assert_eq!(
                    data[68..80],
                    [0, 0, 0xf6, 0xd6, 0, 1, 0, 0, 0, 0, 0xd3, 0x2d]
                );
                let field = |i| u32::from_be_bytes(data[i..i + 4].try_into().unwrap()) as usize;
                assert_eq!(field(0), data.len());
                assert_eq!(data.len() % 4, 0);
                for i in 0..field(128) {
                    let start = field(136 + i * 12);
                    assert_eq!(start % 4, 0);
                    assert!(start + field(140 + i * 12) <= data.len());
                }
                let p = moxcms::ColorProfile::new_from_slice(data)?;
                assert_eq!(p.media_white_point, Some(p.white_point));
                assert_eq!(p.creation_date_time.year, 2026);
                assert!(
                    matches!(p.red_trc, Some(moxcms::ToneReprCurve::Parametric(ref values)) if values == &[614. / 256.])
                );
                let code = info.coding_independent_code_points.unwrap();
                assert_eq!(
                    (
                        code.color_primaries,
                        code.transfer_function,
                        code.matrix_coefficients
                    ),
                    (1, 1, 0)
                );
                assert!(code.is_video_full_range_image);
                if !previous.is_empty() {
                    assert_eq!(previous, image)
                }
                previous = image.clone();
            }
            let mut decoded = [0u8; 12];
            reader.next_frame(&mut decoded)?;
            assert_eq!(decoded, pixels);
        }
        Ok(())
    }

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
        encode_png(&mut image, width, height, &pixels, false)?;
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
