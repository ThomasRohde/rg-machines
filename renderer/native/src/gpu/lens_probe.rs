//! Compare light paths in fixed 4K sensor regions before any filtering.
//! Each capture preserves all shutter keys, ray indices, and scene layers.
//! Only the named transport program changes. No input supplies PTX or
//! determines a path outside the test's own output directory.
use super::{
    Denoising, Device, Diagnostic, Experiment, Geometry, Renderer, Scene, Sensor, shader_id,
    test_path,
};
use crate::gpu::{
    Params,
    balls::Balls,
    pipeline::{CINEMATIC_PROGRAM, PROGRAMS, Pipeline},
};
use crate::scene::Mode;
use anyhow::{Context, Result, ensure};
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Plan {
    scene: String,
    motion: String,
    samples: u32,
    windows: Vec<[usize; 5]>,
}

fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

#[test]
#[ignore = "Requires OptiX, original films, maps and the matched raw windows"]
fn lens_sensor() -> Result<()> {
    let source = test_path("RG_TEST_SCENE")?;
    let out = test_path("RG_TEST_DIR")?;
    let data = fs::read(out.join("plan.json"))?;
    let plan: Plan = serde_json::from_slice(&data)?;
    ensure!(
        digest(&fs::read(&source)?) == plan.scene
            && digest(&fs::read(source.with_extension("f32"))?) == plan.motion
            && (128..=2048).contains(&plan.samples)
            && (1..=64).contains(&plan.windows.len())
            && plan.windows.windows(2).all(|p| p[0][0] < p[1][0])
    );
    let mut scene = Scene::load(&source)?;
    let job = &mut scene.job;
    ensure!(
        job.seed == 41
            && job.shutter == 90.
            && job.rate == 24
            && job.exposure == 0.
            && job.scenery
            && job.at.is_none()
            && job.speed == 1.
    );
    job.materials = test_path("RG_TEST_MAPS")?;
    job.mode = Mode::Cinematic;
    job.diagnostic = Diagnostic::Beauty;
    job.experiment = Experiment::Fixed;
    job.denoiser = Denoising::Off;
    job.samples = plan.samples;
    job.width = 3840;
    job.height = 2160;
    let device = Device::open()?;
    let mut sensor = Sensor::new(job);
    let balls = Balls::new(&device, job)?;
    let geometry = Geometry::build(job)?;
    let triangles = geometry.triangles();
    let (mut r, stats) = Renderer::new(&device, geometry, job, false, &out)?;
    ensure!(
        balls.len() == 1
            && r.queue.is_some()
            && !stats.temporal
            && r.cache.is_none()
            && r.solar.is_none()
            && r.params.adaptive == 0
    );
    r.params.balls = balls.keys.addr;
    r.params.ball_count = balls.len();
    let mut captures = vec![];
    for (name, stem) in [
        ("film", CINEMATIC_PROGRAM),
        ("connect", "lens_connect"),
        ("primary", "lens_primary"),
        ("diffuse", "lens_diffuse"),
        ("coated", "lens_coated"),
        ("central", "lens_central"),
        ("surface", "lens_surface"),
        ("bounded", "lens_bounded"),
        ("shadow", "lens_shadow"),
    ] {
        let ptx = PROGRAMS
            .iter()
            .find(|k| k.0 == stem)
            .context("Missing lens program")?
            .1;
        if name == "film" {
            ensure!(digest(ptx) == stats.transport_sha256);
        } else {
            r.pipeline = Pipeline::new::<Params>(&device, true, ptx, 0)?.0;
        }
        let mut hashes = vec![];
        for &[frame, x, y, w, h] in &plan.windows {
            ensure!(
                (w, h) == (96, 96)
                    && (frame as f64) < scene.job.duration * f64::from(scene.job.rate)
            );
            let e = scene.expose(frame as u32);
            balls.update(&e)?;
            r.world.update(&e, true)?;
            r.params.world = r.world.handle();
            r.params.lens = e.lenses;
            let file = out.join(format!("{name}-{frame}.f32"));
            println!("{name} F{frame}, {} samples", plan.samples);
            sensor.record(&mut r, &file, [x, y, w, h])?;
            hashes.push(digest(&fs::read(file)?));
        }
        captures.push(json!({"name":name, "stem":stem, "transport":digest(ptx), "fields":hashes}));
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(out.join("capture.json"))?;
    serde_json::to_writer_pretty(
        file,
        &json!({
            "schema":"rg-lens-sensor/1","programs":shader_id(),"device":device.info,
            "triangles":triangles,"seed":scene.job.seed,"plan":digest(&data),"captures":captures,
        }),
    )?;
    Ok(())
}
