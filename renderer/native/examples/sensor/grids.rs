//! Noise controls across full-resolution pixels. Keep rows and columns,
// including the first seed, so spatial covariance can be measured later.
use super::{Card, Exposure, pixel};
use anyhow::{Context, Result, ensure};
use rg_native::motion::Lens;
use serde_json::json;
use std::{
    env,
    fs::OpenOptions,
    io::{BufWriter, Write},
    path::PathBuf,
};

const WIDTH: usize = 128;
const HEIGHT: usize = 6;
const CAPS: [u32; 7] = [4, 8, 12, 16, 24, 32, 48];
const METHODS: [(u32, bool); 8] = [
    (0, false),
    (1, false),
    (2, false),
    (3, false),
    (4, false),
    (0, true),
    (2, true),
    (3, true),
];
pub(super) struct Grids {
    writer: BufWriter<std::fs::File>,
    samples: u32,
}

impl Grids {
    pub fn from_args() -> Result<Option<Self>> {
        let Some(arg) = env::args_os().nth(3) else {
            return Ok(None);
        };
        let output = PathBuf::from(arg);
        let samples: u32 = env::args()
            .nth(4)
            .context("Seed count required for grids")?
            .parse()?;
        ensure!(
            (2..=64).contains(&samples),
            "Use two to 64 independent seeds"
        );
        let file = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(output)?;
        Ok(Some(Self {
            writer: BufWriter::new(file),
            samples,
        }))
    }
    pub fn capture(&mut self, exp: &Exposure, i: usize, card: &Card) -> Result<()> {
        unsafe extern "C" {
            fn rg_sample_grid(
                lenses: *const Lens,
                positions: *const [f32; 3],
                filter: *const f32,
                row: u32,
                width: f32,
                height: f32,
                bits: u32,
                shift: u32,
                salt: u32,
                cap: u32,
                joint: u32,
                out: *mut f32,
            );
        }
        let table = pixel::lookup();
        let centers = exp.motion[i].map(|p| p.position);
        let mut values = [0f32; WIDTH * HEIGHT];
        for (bits, joint) in METHODS {
            for n in CAPS {
                for seed in 0..self.samples {
                    // SAFETY: the same validated camera, card and pixel table as
                    // rg_sensor. The shader probe writes six rows of 128 floats.
                    unsafe {
                        rg_sample_grid(
                            exp.lenses.as_ptr(),
                            centers.as_ptr(),
                            table.as_ptr(),
                            card.y,
                            card.width,
                            card.height,
                            bits,
                            n.next_power_of_two().ilog2(),
                            17 + seed,
                            n,
                            joint.into(),
                            values.as_mut_ptr(),
                        )
                    }
                    self.writer.write_all(bytemuck::cast_slice(&values))?;
                }
            }
        }
        Ok(())
    }
    pub fn finish(mut self) -> Result<serde_json::Value> {
        self.writer.flush()?;
        Ok(
            json!({"methods":METHODS,"caps":CAPS,"firstSeed":17,"seeds":self.samples,
                  "height":HEIGHT,"width":WIDTH,"dtype":"<f4"}),
        )
    }
}
