//! Replay the Blender palette chart using the Rust JPEG decoder and the
//! device shading functions on the host. A bilinear CPU sampler imitates
//! normalized wrapping and eight fractional bits of hardware interpolation.
#[cfg(feature = "optix")]
mod chart {
    use anyhow::{Context, Result, ensure};
    use exr::prelude::read_first_rgba_layer_from_file;
    use rg_native::scene::Finish;
    use serde::Deserialize;
    use std::{
        env,
        fs::{self, File},
        io::Write,
        path::PathBuf,
    };
    #[derive(Deserialize)]
    struct Trial {
        u: f32,
        v: f32,
        span: f32,
    }
    #[derive(Deserialize)]
    struct Chart {
        size: f32,
        width: usize,
        height: usize,
        pitch: usize,
        patches: Vec<Finish>,
        trials: Vec<Trial>,
    }

    fn sample<const N: usize>(data: &[u8], w: i32, u: f32, v: f32) -> [f32; N] {
        let xy = |a: f32| {
            let x = a * w as f32 - 0.5;
            (x.floor() as i32, ((x - x.floor()) * 256.).round() / 256.)
        };
        let (x, s) = xy(u);
        let (y, t) = xy(1. - v);
        let at = |x: i32, y: i32, k: usize| {
            let i = (y.rem_euclid(w) * w + x.rem_euclid(w)) as usize;
            data[i * N + k] as f32 / 255.
        };
        std::array::from_fn(|k| {
            let line = |j| at(x, j, k) * (1. - s) + at(x + 1, j, k) * s;
            line(y) * (1. - t) + line(y + 1) * t
        })
    }

    pub fn run() -> Result<()> {
        let path = PathBuf::from(env::args_os().nth(1).context("Stock chart folder")?);
        let dest = PathBuf::from(
            env::args_os()
                .nth(2)
                .context("Fresh directory for output")?,
        );
        let dir = PathBuf::from(env::args_os().nth(3).context("Material maps")?);
        fs::create_dir(&dest)?;
        rayon::ThreadPoolBuilder::new()
            .num_threads(1)
            .build_global()?;
        let chart: Chart = serde_json::from_slice(&fs::read(path.join("stocks.json"))?)?;
        let (w, h, size) = (chart.width, chart.height, chart.pitch);
        ensure!(
            w == 384
                && h == 512
                && size == 128
                && chart.patches.len() == 12
                && chart.trials.len() == 3,
            "Invalid layout"
        );
        let uvs = (0..chart.trials.len())
            .map(|i| {
                let image = read_first_rgba_layer_from_file(
                    path.join(format!("{i}-uv.exr")),
                    |dim, _| (dim.width(), vec![[0f32; 2]; dim.area()]),
                    |(width, values), p, (u, v, _, _): (f32, f32, f32, f32)| {
                        values[p.y() * *width + p.x()] = [u, v]
                    },
                )?;
                ensure!(
                    image.layer_data.size.width() == w && image.layer_data.size.height() == h,
                    "Bad chart"
                );
                Ok(image.layer_data.channel_data.pixels.1)
            })
            .collect::<Result<Vec<_>>>()?;
        let mut results = vec![vec![[0f32; 14]; w * h]; chart.trials.len()];
        for (group, name) in [
            "white_maple_veneer",
            "european_walnut_veneer_05",
            "fine_grained_wood",
        ]
        .iter()
        .enumerate()
        {
            let read = |kind: &str| image::open(dir.join(format!("{name}_{kind}.jpg")));
            let color = read(if group == 2 { "col_4k" } else { "diff_4k" })?.into_rgb8();
            let normal = read("nor_gl_2k")?.into_rgb8();
            let rough = read("rough_2k")?.into_luma8();
            ensure!(
                color.dimensions() == (4096, 4096)
                    && normal.dimensions() == (2048, 2048)
                    && rough.dimensions() == (2048, 2048),
                "Map dimensions"
            );
            for (i, t) in chart.trials.iter().enumerate() {
                for (idx, id) in chart
                    .patches
                    .iter()
                    .enumerate()
                    .filter(|(index, _)| index % 3 == group)
                {
                    let x0 = idx % 3 * size;
                    let y0 = idx / 3 * size;
                    for y in y0..y0 + size {
                        for x in x0..x0 + size {
                            let j = y * w + x;
                            let [u, v] = uvs[i][j];
                            let x = ((u - t.u) / t.span - 0.5) * chart.size;
                            let y = ((v - t.v) / t.span - 0.5) * chart.size;
                            let mut input = [0f32; 12];
                            input[..5].copy_from_slice(&[u, v, x, y, t.span / chart.size]);
                            if id.wood() {
                                input[5..8].copy_from_slice(&sample::<3>(&color, 4096, u, v));
                                input[8..11].copy_from_slice(&sample::<3>(&normal, 2048, u, v));
                                input[11] = sample::<1>(&rough, 2048, u, v)[0];
                            }
                            unsafe extern "C" {
                                fn rg_stock_check(id: u32, input: *const f32, output: *mut f32);
                            }
                            // SAFETY: the C++ routine takes 12 floats and
                            // writes seven floats each for two responses.
                            unsafe {
                                rg_stock_check(
                                    *id as u32,
                                    input.as_ptr(),
                                    results[i][j].as_mut_ptr(),
                                );
                            }
                        }
                    }
                }
            }
        }
        for (i, data) in results.into_iter().enumerate() {
            ensure!(
                data.iter().flatten().all(|v| v.is_finite()),
                "Invalid measurement"
            );
            File::create_new(dest.join(format!("{i}.f32")))?
                .write_all(bytemuck::cast_slice(&data))?;
        }
        Ok(())
    }
}
#[cfg(feature = "optix")]
fn main() -> anyhow::Result<()> {
    chart::run()
}
#[cfg(not(feature = "optix"))]
fn main() {
    panic!("Build with the default features to run physical checks")
}
