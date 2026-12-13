//! Compare the actual nine-key exposure and ray generator to the CPU Cycles
//! card fixture. No driver context, scene traversal or denoiser is involved.
#[cfg(feature = "optix")]
#[path = "sensor/grids.rs"]
mod grids;
#[cfg(feature = "optix")]
#[path = "../src/gpu/pixel.rs"]
mod pixel;
use anyhow::{Context, Result, ensure};
use rg_native::{
    motion::{Exposure, KEYS},
    scene::Scene,
};
use serde::Deserialize;
use serde_json::json;
use std::{
    env,
    fs::{self, OpenOptions},
    io::BufWriter,
    path::PathBuf,
};

#[derive(Deserialize)]
struct Card {
    name: String,
    y: u32,
    width: f32,
    height: f32,
    profile: Vec<f64>,
}
#[derive(Deserialize)]
struct Fixture {
    blender: String,
    cards: Vec<Card>,
}

#[cfg(feature = "optix")]
fn measure(exp: &Exposure, i: usize, card: &Card, original: bool) -> [f64; 128] {
    use rg_native::motion::Lens;
    unsafe extern "C" {
        fn rg_sensor(
            lens: *const Lens,
            positions: *const [f32; 3],
            filter: *const f32,
            row: u32,
            width: f32,
            height: f32,
            original: i32,
            out: *mut f64,
        );
    }
    let table = pixel::lookup();
    let centers = exp.motion[i].map(|p| p.position);
    let mut result = [0.; 128];
    // SAFETY: the C++ helper reads nine lenses and centres, and the 257
    // filter knots. It writes one profile covering the central 128 pixels.
    unsafe {
        rg_sensor(
            exp.lenses.as_ptr(),
            centers.as_ptr(),
            table.as_ptr(),
            card.y,
            card.width,
            card.height,
            original.into(),
            result.as_mut_ptr(),
        )
    };
    result
}
#[cfg(not(feature = "optix"))]
fn measure(_: &Exposure, _: usize, _: &Card, _: bool) -> [f64; 128] {
    panic!("Use the default feature to compile the shader checks.")
}

fn stats(profile: &[f64]) -> (f64, f64, f64) {
    let mass = profile.iter().sum::<f64>();
    let moment = |n, offset: f64| {
        profile
            .iter()
            .enumerate()
            .map(|(i, f)| f * (i as f64 - 63.5 - offset).powi(n))
            .sum::<f64>()
            / mass
    };
    let center = moment(1, 0.);
    (mass, center, moment(2, center).sqrt())
}

fn main() -> Result<()> {
    let path = PathBuf::from(env::args_os().nth(1).context("Fixture folder")?);
    let dest = env::args_os().nth(2).context("New results file")?;
    let original = env::args_os().nth(3).is_some_and(|s| s == "--original");
    #[cfg(feature = "optix")]
    let mut grids = if original {
        None
    } else {
        grids::Grids::from_args()?
    };
    let mut records = Vec::new();
    let mut worst = [0f64; 4];
    for run in ["locked", "cut", "pan"] {
        let scene = Scene::load(&path.join(format!("{run}.json")))?;
        let exp = scene.expose(12);
        let fixture: Fixture =
            serde_json::from_slice(&fs::read(path.join(format!("{run}.ref.json")))?)?;
        ensure!(
            KEYS == 9
                && exp.motion.len() == 8
                && fixture.cards.len() == 8
                && scene.job.seed == 17
                && (scene.job.width, scene.job.height) == (512, 288),
            "Unexpected fixture"
        );
        println!("                mean   peak    center     Cycles     native    width");
        for (i, c) in fixture.cards.iter().enumerate() {
            ensure!(
                c.name == scene.job.keys[i]
                    && c.profile.len() == 128
                    && c.y == 18 + 36 * i as u32
                    && c.width > 0.
                    && c.height > 0.,
                "Malformed reference"
            );
            #[cfg(feature = "optix")]
            if let Some(g) = grids.as_mut() {
                g.capture(&exp, i, c)?;
            }
            let rendered = measure(&exp, i, c, original);
            let error = rendered.iter().zip(&c.profile).map(|(a, b)| (a - b).abs());
            let mae = error.clone().sum::<f64>() / 128.;
            let peak = error.fold(0., f64::max);
            let (ref_area, ref_pos, ref_width) = stats(&c.profile);
            let (area, pos, width) = stats(&rendered);
            let bias = pos - ref_pos;
            let spread = width - ref_width;
            println!(
                "{run:6} {:12} {mae:.4} {peak:.4} {bias:+.4} {ref_pos:9.4} {pos:9.4} {spread:+.4}",
                c.name
            );
            for (p, metric) in worst.iter_mut().zip([mae, peak, bias.abs(), spread.abs()]) {
                *p = p.max(metric)
            }
            records.push(json!({"run":run,"name":c.name,"blender":fixture.blender,
                "reference":c.profile,"native":rendered.as_slice(),"mae":mae,"peak":peak,
                "center":pos,"width":width,"area":area,"referenceArea":ref_area,
                "referenceCenter":ref_pos,"referenceWidth":ref_width}));
        }
    }
    println!("Maximum MAE, peak, centre and spread differences  {worst:.6?}");
    let out = OpenOptions::new().create_new(true).write(true).open(dest)?;
    #[cfg(feature = "optix")]
    let extra = grids.map(grids::Grids::finish).transpose()?;
    #[cfg(not(feature = "optix"))]
    let extra = None::<()>;
    serde_json::to_writer(
        BufWriter::new(out),
        &json!({"trials":records,"worst":worst,"grids":extra}),
    )?;
    ensure!(
        if original {
            worst[0] < 0.005 && worst[1] < 0.1 && worst[2] < 0.2 && worst[3] < 0.2
        } else {
            worst[0] < 0.003 && worst[1] < 0.02 && worst[2] < 0.06 && worst[3] < 0.04
        },
        "Exposure deviates from the Cycles controls"
    );
    Ok(())
}
