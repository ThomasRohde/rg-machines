//! Offline difference experiment on the existing analytic caustic shader.
//! Leave every triangle and shutter key in both renders. Only change the
//! number of sphere centres passed to the optional light solver.

use super::{
    Denoising, Device, Diagnostic, Experiment, Geometry, Renderer, Scene, Sensor, shader_id,
    test_path,
};
use anyhow::{Result, ensure};
use serde::Deserialize;
use serde_json::json;
use std::fs::{self, OpenOptions};

#[derive(Deserialize)]
struct Windows {
    seed: u32,
    windows: [[usize; 5]; 6],
}

#[test]
#[ignore = "Requires the Across the Room exposure study, OptiX and original maps"]
fn focused_sunlight() -> Result<()> {
    let mut scene = Scene::load(&test_path("RG_TEST_SCENE")?)?;
    let out = test_path("RG_TEST_DIR")?;
    let plan: Windows = serde_json::from_slice(&fs::read(out.join("windows.json"))?)?;
    let job = &mut scene.job;
    ensure!(
        (job.width, job.height) == (3840, 2160)
            && job.seed == plan.seed
            && job.shutter == 90.
            && job.rate == 24
            && job.exposure == 0.
            && job.at.is_none()
    );
    job.materials = test_path("RG_TEST_MAPS")?;
    job.experiment = Experiment::Caustic;
    job.diagnostic = Diagnostic::Beauty;
    job.denoiser = Denoising::Off;
    job.samples = 2048;
    let device = Device::open()?;
    let mut sensor = Sensor::new(job);
    let (mut r, stats) = Renderer::new(&device, Geometry::build(job)?, job, false, &out)?;
    ensure!(
        r.params.ball_count == 1
            && r.balls.is_some()
            && !stats.temporal
            && r.cache.is_none()
            && r.params.samples == 2048
    );
    r.params.adaptive = 0;
    for (i, [frame, x, y, w, h]) in plan.windows.into_iter().enumerate() {
        ensure!(frame == 578 + i && (w, h) == (96, 96));
        let e = scene.expose(frame as u32);
        r.balls.as_ref().unwrap().update(&e)?;
        r.world.update(&e, true)?;
        r.params.world = r.world.handle();
        r.params.lens = e.lenses;
        for count in [0, 1] {
            r.params.ball_count = count;
            println!("F{frame} · analytic lenses {count}");
            sensor.record(
                &mut r,
                &out.join(format!("{frame}-{count}.f32")),
                [x, y, w, h],
            )?;
        }
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(out.join("native.json"))?;
    serde_json::to_writer_pretty(
        file,
        &json!({"schema":"rg-focused-sun/1", "device":device.info, "programs":shader_id(),
            "transport":stats.transport_sha256, "windows":plan.windows, "seed":plan.seed, "samples":2048}),
    )?;
    Ok(())
}
