//! Matched compact launches. A lamp selection policy may change radiance
//! on ordinary pixels, never which camera ray lands on which surface.
//! At the protected tiers the path walk itself must remain equivalent.
use super::{Device, Geometry, Renderer, Scene, shader_id, test_path};
use crate::scene::{Denoising, Diagnostic, Mode};
use anyhow::{Context, Result, ensure};
use serde_json::json;
use std::fs::OpenOptions;

const N: u32 = 32;
const NUM: usize = 1920 * 1080;

type Color = [f32; 3];
struct Capture {
    samples: Vec<u16>,
    rgb: Vec<Color>,
    albedo: Vec<Color>,
    normal: Vec<Color>,
    program: String,
}

fn capture(device: &Device, scene: &mut Scene, code: &str, frame: u32) -> Result<Capture> {
    let out = test_path("RG_TEST_DIR")?;
    scene.job.experiment = serde_json::from_value(json!(format!("footprint-{code}-queue")))?;
    let (mut r, stats) = Renderer::new(
        device,
        Geometry::build(&scene.job)?,
        &scene.job,
        false,
        &out,
    )?;
    ensure!(stats.compact && !stats.temporal && r.solar.is_none());
    let e = scene.expose(frame);
    r.world.update(&e, true)?;
    let mut p = r.params;
    p.world = r.world.handle();
    p.lens = e.lenses;
    ensure!(p.adaptive == 1 && p.samples == N);
    let queue = r.queue.as_ref().context("Missing compact pass")?;
    let (_, continued) = queue.render(&mut p, &r.pipeline)?;
    device.sync()?;
    let mut samples = vec![0u16; NUM];
    r.counts.read(&mut samples)?;
    super::super::queue::distribution(&samples, N, queue.step, continued)?;
    let read = |b: &super::super::device::Buffer<'_>| -> Result<Vec<Color>> {
        let mut v = vec![[0f32; 3]; NUM];
        b.read(&mut v)?;
        ensure!(v.iter().flatten().all(|v| v.is_finite()));
        Ok(v)
    };
    Ok(Capture {
        samples,
        rgb: read(&r.color)?,
        albedo: read(&r.albedo)?,
        normal: read(&r.normal)?,
        program: stats.transport_sha256,
    })
}

fn error(a: Color, b: Color) -> f32 {
    (a[0] - b[0])
        .abs()
        .max((a[1] - b[1]).abs())
        .max((a[2] - b[2]).abs())
}

#[test]
#[ignore = "Requires OptiX, the research programs and the Breakfast Bell motion fixture"]
fn protected_visibility() -> Result<()> {
    let mut s = Scene::load(&test_path("RG_TEST_SCENE")?)?;
    s.job.materials = test_path("RG_TEST_MAPS")?;
    s.job.denoiser = Denoising::Off;
    s.job.mode = Mode::Production;
    s.job.diagnostic = Diagnostic::Beauty;
    s.job.width = 1920;
    s.job.height = 1080;
    s.job.samples = N;
    s.job.threshold = 0.;
    let device = Device::open()?;
    let mut results = vec![];
    for frame in [14, 50] {
        ensure!(s.job.frames.contains(&frame));
        for (reference, variants) in [
            (
                "depth-hard",
                &[
                    "matte",
                    "matte-camera",
                    "matte-indirect",
                    "matte-rare",
                    "matte-glass",
                ][..],
            ),
            ("depth-hard-sparse", &["matte-sparse"][..]),
            ("matte-fine", &["matte-coated"][..]),
        ] {
            let anchor = capture(&device, &mut s, reference, frame)?;
            for &code in variants {
                let v = capture(&device, &mut s, code, frame)?;
                // At a zero threshold a black path may stop exactly at the
                // minimum. Count any such ambiguous pixels separately.
                let floor = (if code == "matte-glass" { N } else { N / 2 }) as u16;
                let (mut protected, mut different, mut ambiguous) = (0, 0, 0);
                let (mut guide, mut rgb) = (0f32, 0f32);
                for i in 0..NUM {
                    let n = anchor.samples[i];
                    if n != v.samples[i] {
                        ensure!(
                            n != N as u16 && v.samples[i] != N as u16,
                            "Fixed coverage changed"
                        );
                        ambiguous += 1;
                        continue;
                    }
                    guide = guide
                        .max(error(v.normal[i], anchor.normal[i]))
                        .max(error(v.albedo[i], anchor.albedo[i]));
                    let d = error(v.rgb[i], anchor.rgb[i]);
                    if n >= floor {
                        protected += 1;
                        rgb = rgb.max(d);
                    } else if d > 1e-5 {
                        different += 1;
                    }
                }
                println!(
                    "{frame}, {reference} vs {code}, {protected} fixed, {different} changed, {ambiguous} ambiguous, guide {guide}, RGB {rgb}"
                );
                ensure!(
                    guide <= 1e-5
                        && rgb <= 1e-5
                        && protected > 0
                        && different > 0
                        && ambiguous < NUM / 1000,
                    "Check protected paths or primary-hit invariance"
                );
                results.push(json!({"frame":frame,"reference":reference,"variant":code,
                    "programs":[anchor.program,v.program], "floor":floor, "protected":protected,
                    "changed":different,"ambiguous":ambiguous,"guide":guide,"rgb":rgb}));
            }
        }
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(test_path("RG_TEST_DIR")?.join("visibility.json"))?;
    serde_json::to_writer_pretty(
        file,
        &json!({"schema":"rg-visibility-control/1","programs":shader_id(),
        "device":device.info,"samples":N,"pixels":NUM,"results":results}),
    )?;
    Ok(())
}
