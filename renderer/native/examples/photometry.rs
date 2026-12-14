//! Exercise the actual CUDA material model against controlled CPU Cycles
//! observations from blender_photometry.py. No driver context is created.
use anyhow::{Context, Result, ensure};
#[cfg(feature = "optix")]
use rg_native as _;
use serde::Deserialize;
use serde_json::json;
use std::{
    collections::BTreeMap,
    env,
    fs::{self, OpenOptions},
    io::BufWriter,
};

#[derive(Deserialize)]
struct Measurement {
    name: String,
    tilt: f64,
    color: [f32; 3],
    roughness: f32,
    coat: f32,
    metal: bool,
    view: [f32; 3],
    incoming: [f32; 3],
    reference: [f64; 3],
}
#[derive(Deserialize)]
struct Set {
    light: Option<[f64; 2]>,
    patches: Vec<Measurement>,
}
#[derive(Deserialize)]
struct Observations {
    version: String,
    sequence: Vec<Set>,
}

#[derive(Copy, Clone)]
enum Model {
    Original,
    Layered,
    Pigment,
    View,
    Balanced,
    Closed,
}

#[cfg(feature = "optix")]
fn response(p: &Measurement, world: bool, model: Model) -> [f64; 3] {
    unsafe extern "C" {
        fn rg_pigment_response(input: *const f32, metal: i32, world: i32, out: *mut f64);
        fn rg_original_response(input: *const f32, metal: i32, world: i32, out: *mut f64);
        fn rg_response(input: *const f32, metal: i32, world: i32, out: *mut f64);
        fn rg_view_response(input: *const f32, metal: i32, world: i32, out: *mut f64);
        fn rg_balanced_response(input: *const f32, metal: i32, world: i32, out: *mut f64);
        fn rg_closed_response(input: *const f32, metal: i32, world: i32, out: *mut f64);
    }
    let [r, g, b] = p.color;
    let [x, y, z] = p.view;
    let [u, v, w] = p.incoming;
    let input = [r, g, b, p.roughness, p.coat, x, y, z, u, v, w];
    let mut result = [0.; 3];
    // SAFETY: the C++ helper reads eleven floats and writes three doubles.
    let evaluate = match model {
        Model::Original => rg_original_response,
        Model::Layered => rg_response,
        Model::Pigment => rg_pigment_response,
        Model::View => rg_view_response,
        Model::Balanced => rg_balanced_response,
        Model::Closed => rg_closed_response,
    };
    unsafe {
        evaluate(
            input.as_ptr(),
            p.metal.into(),
            world.into(),
            result.as_mut_ptr(),
        )
    };
    result
}
#[cfg(not(feature = "optix"))]
fn response(_p: &Measurement, _world: bool, _model: Model) -> [f64; 3] {
    panic!("Use the default feature to compile the shader checks.")
}

fn main() -> Result<()> {
    let mut args = env::args_os().skip(1);
    let observations: Observations =
        serde_json::from_slice(&fs::read(args.next().context("Input chart JSON")?)?)?;
    let output = args.next().context("New output JSON")?;
    let model = match args.next() {
        Some(flag) if flag == "--original" => Model::Original,
        Some(flag) if flag == "--pigment" => Model::Pigment,
        Some(flag) if flag == "--view" => Model::View,
        Some(flag) if flag == "--balanced" => Model::Balanced,
        Some(flag) if flag == "--closed" => Model::Closed,
        None => Model::Layered,
        _ => anyhow::bail!(
            "Expected --original, --pigment, --view, --balanced, --closed or no additional argument"
        ),
    };
    let mut rows = Vec::new();
    let mut table: BTreeMap<String, Vec<f64>> = BTreeMap::new();
    for set in observations.sequence {
        for p in set.patches {
            let prediction = response(&p, set.light.is_none(), model);
            ensure!(
                prediction.iter().all(|&x| x.is_finite() && x >= 0.),
                "Invalid response"
            );
            let mut err = 0.;
            for (a, b) in p.reference.into_iter().zip(prediction) {
                err += ((a + 0.001).log2() - (b + 0.001).log2()).abs() / 3.;
            }
            if set.light.is_none() || p.incoming[2] > 0.0001 {
                let key = format!(
                    "{} {}",
                    p.name,
                    if set.light.is_some() { "sun" } else { "world" }
                );
                table.entry(key).or_default().push(err);
            }
            rows.push(
                json!({"light":set.light,"name":p.name,"tilt":p.tilt,"color":p.color,
                "reference":p.reference,"native":prediction,"error":err,"view":p.view,
                "incoming":p.incoming,"roughness":p.roughness,"coat":p.coat,"metal":p.metal}),
            );
        }
    }
    println!("MAE log2(channel + 0.001), positive incidence");
    for (name, values) in &mut table {
        values.sort_by(f64::total_cmp);
        let mean = values.iter().sum::<f64>() / values.len() as f64;
        println!(
            "{name:15} n={:3} mean={mean:.5}  median={:.5}  max={:.5}",
            values.len(),
            values[values.len() / 2],
            values[values.len() - 1]
        );
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(output)?;
    serde_json::to_writer(
        BufWriter::new(file),
        &json!({"cycles":observations.version,"rows":rows}),
    )?;
    Ok(())
}
