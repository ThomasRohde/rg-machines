//! Noise and bias check for the three finite rectangular emitters.
//! This is an isolated host measurement, independent of GPU run times.
#[cfg(feature = "optix")]
fn main() -> anyhow::Result<()> {
    use anyhow::{Context, ensure};
    use serde_json::json;
    use std::{env, fs::OpenOptions, io::BufWriter};

    unsafe extern "C" {
        fn rg_panel_reference(room: i32, p: *const f32, steps: i32) -> f64;
        fn rg_panel_draw(
            room: i32,
            p: *const f32,
            seed: u32,
            count: i32,
            mode: i32,
            values: *mut f64,
        ) -> f64;
    }
    const N: usize = 96;
    const SEEDS: u32 = 512;
    const CAPS: [usize; 8] = [4, 8, 12, 16, 24, 32, 48, 96];
    const METHODS: [(i32, &str); 13] = [
        (0, "independent"),
        (1, "packed"),
        (2, "warp"),
        (3, "packed-warp"),
        (5, "solid-angle"),
        (9, "local"),
        (11, "local-warp"),
        (13, "local-angle"),
        (25, "facing"),
        (27, "facing-warp"),
        (29, "facing-angle"),
        (59, "blend-warp"),
        (61, "blend-angle"),
    ];
    let extended = env::args_os().nth(2);
    ensure!(env::args_os().nth(3).is_none());
    let modes = &METHODS[..match extended.as_deref().and_then(|v| v.to_str()) {
        None if extended.is_none() => 4,
        Some("--extended") => 8,
        Some("--receiver") => METHODS.len(),
        _ => anyhow::bail!("Use --extended or --receiver"),
    }];
    let file = env::args_os()
        .nth(1)
        .context("Usage: panels NEW_FILE.json [--extended | --receiver]")?;
    let mut rows = Vec::new();
    let mut pdf_error = 0f64;
    let mut accum = [[[0.; 8]; METHODS.len()]; 2];
    let mut signal = [0.; 2];
    let mut dc = [[0.; METHODS.len()]; 2];
    for room in 0..=1 {
        let scale = if room == 1 { 2.1 } else { 1. };
        for [x, y, z] in [
            [0., 0.08, 0.],
            [-0.52, 0.06, 0.31],
            [0.61, 0.24, -0.28],
            [-0.5, 0.45, -0.25],
            [0.4, 0.6, 0.23],
        ] {
            for [u, v, w] in [
                [0., 1., 0.],
                [0.6, 0.7, 0.3],
                [-1., 0., 0.],
                [1., 0., 0.],
                [0., 0., -1.],
                [0., 0., 1.],
                [-0.4, 0.8, -0.7],
            ] {
                for (blocked, level) in [0., 1.].into_iter().enumerate() {
                    let p: [f32; 7] = [x * scale, y * scale, z * scale, u, v, w, level];
                    let truth = unsafe { rg_panel_reference(room, p.as_ptr(), 384) };
                    ensure!(truth.is_finite() && truth >= 0.);
                    signal[blocked] += truth * truth;
                    for (method, &(code, label)) in modes.iter().enumerate() {
                        let mut sums = [0.; 8];
                        let mut mse = [0.; 8];
                        for seed in 0..SEEDS {
                            let mut values = [0.; N];
                            // The bridge reads seven floats and writes exactly N doubles.
                            let pdf = unsafe {
                                rg_panel_draw(
                                    room,
                                    p.as_ptr(),
                                    seed,
                                    N as i32,
                                    code,
                                    values.as_mut_ptr(),
                                )
                            };
                            ensure!(
                                pdf.is_finite() && pdf < 2e-5,
                                "Invalid or inconsistent emitter density {pdf}"
                            );
                            pdf_error = pdf_error.max(pdf);
                            let mut total = 0.;
                            let mut last = 0;
                            for (i, n) in CAPS.into_iter().enumerate() {
                                total += values[last..n].iter().sum::<f64>();
                                last = n;
                                let mean = total / n as f64;
                                sums[i] += mean / f64::from(SEEDS);
                                mse[i] += (mean - truth).powi(2) / f64::from(SEEDS);
                            }
                        }
                        for (slot, e) in accum[blocked][method].iter_mut().zip(mse) {
                            *slot += e;
                        }
                        dc[blocked][method] += (sums[7] - truth).powi(2);
                        rows.push(
                            json!({"room":room,"point":p,"reference":truth,"method":label,
                               "mean":sums,"mse":mse}),
                        );
                    }
                }
            }
        }
    }
    let mut summary = Vec::new();
    for b in 0..2 {
        for (m, &(_, method)) in modes.iter().enumerate() {
            let rms = accum[b][m].map(|s| (s / signal[b]).sqrt());
            let bias = (dc[b][m] / signal[b]).sqrt();
            ensure!(
                rms.iter().all(|v| v.is_finite()) && bias < 0.015,
                "Integrated power mismatch {bias}"
            );
            println!(
                "blocked={b} {method:12} 12={:.5} 48={:.5} 96={:.5} DC={bias:.5}",
                rms[2], rms[6], rms[7]
            );
            summary
                .push(json!({"occluder":b!=0,"method":method,"relativeRms":rms,"dcError96":bias}));
        }
    }
    println!("Max relative density mismatch {pdf_error}");
    let out = OpenOptions::new().create_new(true).write(true).open(file)?;
    serde_json::to_writer_pretty(
        BufWriter::new(out),
        &json!({"seeds":SEEDS,"limits":CAPS,
        "shader":rg_native::gpu::shader_id(),"maximumPdfError":pdf_error,"rows":rows,"summary":summary}),
    )?;
    Ok(())
}
#[cfg(not(feature = "optix"))]
fn main() {
    panic!("Build the CPU material controls with the default optix feature")
}
