//! Conservation check before denoising, colour conversion and half precision.
//! The selected kernels fully sample every glass probe pixel. Use a matched
//! 128-ray estimate for the split and unsplit solar reflection on that set.
use super::{Device, Geometry, Renderer, Scene, shader_id, test_path};
use crate::scene::{Denoising, Diagnostic};
use anyhow::{Context, Result, ensure};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;

type Pixel = [f32; 3];
const N: u32 = 128;
const W: usize = 1920;
const PIXELS: usize = W * 1080;

fn write_crop(dir: &Path, mode: &str, name: &str, field: &[Pixel]) -> Result<()> {
    let path = dir.join(format!("{mode}-{name}.f32"));
    let mut file = OpenOptions::new().create_new(true).write(true).open(path)?;
    for y in 252..452 {
        file.write_all(bytemuck::cast_slice(&field[y * W + 840..y * W + 1040]))?;
    }
    Ok(())
}

#[test]
#[ignore = "Requires the research build, OptiX and the Breakfast Bell motion fixture"]
fn reflected_solar_closure() -> Result<()> {
    let mut s = Scene::load(&test_path("RG_TEST_SCENE")?)?;
    let out = test_path("RG_TEST_DIR")?;
    s.job.materials = test_path("RG_TEST_MAPS")?;
    s.job.denoiser = Denoising::Off;
    s.job.diagnostic = Diagnostic::Beauty;
    s.job.width = W as u32;
    s.job.height = 1080;
    s.job.samples = N;
    ensure!(s.job.shutter > 0. && s.job.frames.contains(&14) && s.job.frames.contains(&50));
    let device = Device::open()?;
    // Exercise both queues at an equal estimation budget before measuring
    // any benefit of the extra work. Pilot rays never affect the RGB sum.
    let adaptive =
        super::super::solar::Solar::new(&device, true, super::super::solar::focus(4096))?;
    let mut records = Vec::new();
    for (mode, stem) in [
        ("production", "footprint-depth-hard"),
        ("cinematic", "footprint-facing-hard"),
    ] {
        let kernel = format!("{stem}-solar{N}-queue");
        s.job.mode = serde_json::from_value(json!(mode))?;
        s.job.experiment = serde_json::from_value(json!(kernel))?;
        let (mut r, stats) = Renderer::new(&device, Geometry::build(&s.job)?, &s.job, false, &out)?;
        let q = r.queue.as_ref().context("Missing compact pass")?;
        let solar = r.solar.as_ref().context("Missing solar pass")?;
        ensure!(r.params.solar == N && stats.compact && !stats.temporal);
        for frame in [14, 50] {
            println!("{mode} {kernel}, {N} paths, frame {frame}");
            let e = s.expose(frame);
            r.world.update(&e, true)?;
            let mut p = r.params;
            p.world = r.world.handle();
            p.lens = e.lenses;
            let run = |split: u32| -> Result<_> {
                let mut launch = p;
                launch.solar = split;
                let schedule = q.render(&mut launch, &r.pipeline)?;
                device.sync()?;
                let mut histogram = vec![0u16; PIXELS];
                let mut color = vec![[0f32; 3]; PIXELS];
                r.counts.read(&mut histogram)?;
                let guides = |b: &super::super::device::Buffer<'_>| -> Result<_> {
                    let mut raw = vec![[0f32; 3]; PIXELS];
                    b.read(&mut raw)?;
                    ensure!(raw.iter().flatten().all(|v| v.is_finite()));
                    Ok(format!(
                        "{:x}",
                        Sha256::digest(bytemuck::cast_slice::<Pixel, u8>(&raw))
                    ))
                };
                let albedo = guides(&r.albedo)?;
                let normal = guides(&r.normal)?;
                r.color.read(&mut color)?;
                Ok((schedule, histogram, color, (albedo, normal)))
            };
            let (vanilla, counts, control, inputs) = run(0)?;
            let (split, mut marked, residual, guides) = run(N)?;
            ensure!(
                vanilla == split && inputs == guides,
                "Path schedule or guide changed"
            );
            let coverage = marked.iter().filter(|&&c| c & 0x4000 != 0).count();
            ensure!(
                marked
                    .iter()
                    .all(|&c| c & 0x4000 == 0 || u32::from(c & 0x3fff) == N)
            );
            let mut candidates = marked.clone();
            let addition = solar.add_to(&device, p, r.color.addr, &mut marked)?;
            ensure!(
                addition.pixels == coverage as u64 && counts == marked,
                "Changed per-pixel counts"
            );
            let mut combined = vec![[0f32; 3]; PIXELS];
            r.color.read(&mut combined)?;
            r.color.write(&residual)?;
            let focused = adaptive.add_to(&device, p, r.color.addr, &mut candidates)?;
            ensure!(
                focused.pixels == addition.pixels
                    && candidates == marked
                    && focused.camera_samples == focused.pixels * u64::from(N + 32)
            );
            if frame == 14 {
                ensure!(focused.focused > 0 && focused.focused < focused.pixels);
            }
            let mut concentrated = vec![[0f32; 3]; PIXELS];
            r.color.read(&mut concentrated)?;
            let mut regrouped = 0f32;
            for (a, b) in combined.iter().flatten().zip(concentrated.iter().flatten()) {
                ensure!(b.is_finite());
                regrouped = regrouped.max((a - b).abs() / (1. + a.abs()));
            }
            println!(
                "Disc pilot selected {} of {}, grouped sum difference {regrouped}",
                focused.focused, focused.pixels
            );
            ensure!(regrouped <= 5e-5, "Regrouped integral differs");
            let mut peak = 0f32;
            let mut relative = 0f32;
            let mut energy = 0f64;
            let mut changed = 0u32;
            for ((a, b), c) in control.iter().zip(&residual).zip(&combined) {
                if a != b {
                    changed += 1;
                }
                for i in 0..3 {
                    ensure!(a[i].is_finite() && b[i].is_finite() && c[i].is_finite());
                    let d = (a[i] - c[i]).abs();
                    peak = peak.max(d);
                    relative = relative.max(d / (1. + a[i].abs()));
                    ensure!(b[i] <= a[i] && b[i] <= c[i], "Negative direct energy");
                    energy += f64::from(c[i] - b[i]);
                }
            }
            println!(
                "{changed} lit, {coverage} selected, max error {peak}, scaled error {relative}"
            );
            ensure!(relative <= 5e-5, "Direct disc does not close");
            if frame == 14 {
                ensure!(changed > 0 && changed <= coverage as u32 && energy > 0.);
                write_crop(&out, mode, "control", &control)?;
                write_crop(&out, mode, "residual", &residual)?;
                write_crop(&out, mode, "combined", &combined)?;
            }
            records.push(json!({"mode":mode,"frame":frame,"kernel":kernel,
                "transport":stats.transport_sha256,"solar":stats.solar_sha256,
                "focus":focused,"groupError":regrouped,
                "guides":guides,"selection":addition,"lit":changed,"peak":peak,
                "scaled":relative,"sumRGB":energy,"schedule":vanilla}));
        }
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(out.join("closure.json"))?;
    serde_json::to_writer_pretty(
        file,
        &json!({"schema":"rg-solar-closure/1","programs":shader_id(),
        "device":device.info,"width":W,"height":1080,"samples":N,"crop":[840,252,200,200],
        "records":records}),
    )?;
    Ok(())
}
