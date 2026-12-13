//! Parallel glass slab photometry using the same sampler as the CUDA kernel.
#[cfg(feature = "optix")]
fn main() -> anyhow::Result<()> {
    use anyhow::{Context, ensure};
    use serde::Deserialize;
    use serde_json::json;
    use std::{
        env,
        fs::{self, OpenOptions},
        io::BufWriter,
        path::PathBuf,
    };
    #[derive(Deserialize)]
    struct Patch {
        angle: f64,
        thickness: Option<f64>,
        rgb: [f64; 3],
    }
    #[derive(Deserialize)]
    struct Chart {
        version: String,
        build: String,
        samples: u32,
        rows: Vec<Patch>,
    }
    unsafe extern "C" {
        fn rg_pane(angle: f64, mm: f64, out: *mut f64);
    }
    let dir = PathBuf::from(env::args_os().nth(1).context("Glass fixture folder")?);
    let reference: Chart = serde_json::from_slice(&fs::read(dir.join("cycles.json"))?)?;
    ensure!(
        reference.rows.len() == 48 && reference.samples == 512,
        "Wrong chart dimensions or samples"
    );
    let mut rows = Vec::new();
    let mut peak = 0f64;
    let mut sum = [0.; 2];
    let mut count = 0;
    for p in &reference.rows {
        let Some(mm) = p.thickness else {
            ensure!(
                p.rgb.iter().all(|v| (v - 1.).abs() < 1e-5),
                "Emitter is not white"
            );
            continue;
        };
        ensure!(
            (0. ..=72.).contains(&p.angle) && (0. ..=32.).contains(&mm),
            "Outside fixture domain"
        );
        let mut v = [0.; 6];
        // SAFETY: the C++ host probe initializes exactly six doubles. Link
        // through rg_native to include the same bridge as the release build.
        unsafe { rg_pane(p.angle, mm, v.as_mut_ptr()) };
        let [r, g, b, f0, f1, c] = v;
        ensure!(
            (f0 - f1).abs() < 2e-6 && c > 0.74,
            "Inconsistent reciprocal interface"
        );
        let old = [r * 0.94, g * 0.986, b];
        for (i, q) in p.rgb.iter().enumerate() {
            sum[0] += (old[i] - q).abs();
            let delta = (v[i] - q).abs();
            peak = peak.max(delta);
            sum[1] += delta;
            count += 1;
        }
        rows.push(
            json!({"angle":p.angle,"mm":mm,"reference":p.rgb,"native":[r,g,b],
                        "old":old,"fresnel":f0,"cosRefracted":c}),
        );
    }
    ensure!(count == 3 * 42, "Missing samples");
    let [before, after] = sum.map(|s| s / f64::from(count));
    println!(
        "Glass across {} panes. RGB MAE {before:.7} to {after:.7}, max {peak:.7}",
        rows.len()
    );
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(dir.join("native.json"))?;
    serde_json::to_writer_pretty(
        BufWriter::new(file),
        &json!({"rows":rows,"before":before,
                "after":after,"peak":peak,"cycles":reference.version,"build":reference.build,
                "shader":rg_native::gpu::shader_id()}),
    )?;
    ensure!(
        after < 0.0008 && peak < 0.004 && after < before * 0.1,
        "Glass attenuation mismatch"
    );
    Ok(())
}

#[cfg(not(feature = "optix"))]
fn main() {
    panic!("Build the CPU material controls with the default optix feature")
}
