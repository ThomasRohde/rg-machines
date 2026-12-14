//! Offline GPU regression probe. Keep the scene, all BSDF branches and
//! the production ray program intact, including indirect bounces. Read the
//! unfiltered guides from exactly the same invocation as the RGB output.
//! No changes to the ray program, which can hide compilation differences.
use super::{Device, Geometry, Renderer, Scene, shader_id};
use crate::scene::{Denoising, Diagnostic, Experiment};
use anyhow::{Context, Result, ensure};
use serde_json::json;
use std::{
    env,
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

#[path = "flight_probe.rs"]
mod flight_probe;
#[cfg(feature = "research")]
#[path = "focus_probe.rs"]
mod focus_probe;
#[cfg(all(feature = "lens-lab", not(feature = "focused-light")))]
#[path = "lens_probe.rs"]
mod lens_probe;
#[path = "solar_probe.rs"]
mod solar_probe;
#[path = "visibility_probe.rs"]
mod visibility_probe;

fn test_path(key: &str) -> Result<PathBuf> {
    env::var_os(key)
        .map(PathBuf::from)
        .with_context(|| format!("Set {key} to an absolute path"))
}

fn dump(path: &Path, cpu: &[[f32; 3]], y: usize, end: usize) -> Result<()> {
    let rgb = &cpu[y * 1920..end * 1920];
    let mut file = OpenOptions::new().create_new(true).write(true).open(path)?;
    file.write_all(bytemuck::cast_slice(rgb))?;
    Ok(())
}

#[test]
#[ignore = "Requires OptiX, the verified Breakfast Bell job, and its material maps"]
fn raw_film_guides() -> Result<()> {
    let mut s = Scene::load(&test_path("RG_TEST_SCENE")?)?;
    let out = test_path("RG_TEST_DIR")?;
    if !out.is_dir() {
        fs::create_dir(&out)?;
    }
    let names = env::var("RG_TEST_KERNELS").unwrap_or_else(|_| "default ser".into());
    let modes = env::var("RG_TEST_EXPOSURE").unwrap_or_else(|_| "full still camera bodies".into());
    let samples = env::var("RG_TEST_SAMPLES").unwrap_or_else(|_| "1 2 4 16".into());
    s.job.materials = test_path("RG_TEST_MAPS")?;
    let qualities = env::var("RG_TEST_QUALITY").unwrap_or_else(|_| "cinematic".into());
    s.job.diagnostic = Diagnostic::Beauty;
    s.job.denoiser = Denoising::Off;
    s.job.width = 1920;
    s.job.height = 1080;
    s.job.samples = 16;
    s.job.threshold = 0.;
    let device = Device::open()?;
    let mut data = vec![[0f32; 3]; 1920 * 1080];
    let mut batches = vec![];
    for quality in qualities.split_whitespace() {
        s.job.mode = serde_json::from_value(json!(quality))?;
        for name in names.split_whitespace() {
            let experiment: Experiment = serde_json::from_value(json!(name))?;
            s.job.experiment = experiment;
            let (mut r, _) = Renderer::new(&device, Geometry::build(&s.job)?, &s.job, false, &out)?;
            for (frame, y) in [(50, 348), (14, 310)] {
                ensure!(s.job.frames.contains(&frame));
                for mode in modes.split_whitespace() {
                    let mut e = s.expose(frame);
                    ensure!(matches!(mode, "still" | "full" | "bodies" | "camera"));
                    if mode == "still" || mode == "bodies" {
                        let frozen = e.lenses[4];
                        e.lenses.fill(frozen);
                    }
                    if mode == "still" || mode == "camera" {
                        for keys in &mut e.motion {
                            let frozen = keys[4];
                            keys.fill(frozen);
                        }
                    }
                    if let Some(balls) = &r.balls {
                        balls.update(&e)?;
                    }
                    r.world.update(&e, true)?;
                    let p = &mut r.params;
                    p.world = r.world.handle();
                    p.lens = e.lenses;
                    p.first_y = y;
                    p.adaptive = 0;
                    let rows = 96;
                    for spp in samples.split_whitespace() {
                        let n = spp.parse::<u32>()?;
                        ensure!((1..=64).contains(&n));
                        p.samples = n;
                        let prefix = format!("{frame}-{mode}-{name}-{quality}-{n}");
                        println!("Reading {prefix}");
                        r.pipeline.launch(p, 1920, rows)?;
                        device.sync()?;
                        for (g, b) in [
                            ("albedo", &r.albedo),
                            ("normal", &r.normal),
                            ("beauty", &r.color),
                        ] {
                            b.read(&mut data)?;
                            ensure!(
                                data[(y * 1920) as usize..((y + rows) * 1920) as usize]
                                    .iter()
                                    .flatten()
                                    .all(|x| x.is_finite())
                            );
                            dump(
                                &out.join(format!("{prefix}-{g}.f32")),
                                &data,
                                y as usize,
                                (y + rows) as usize,
                            )?;
                        }
                        // Launch the same kernel with identical rays and no
                        // secondary transport. The primary-hit guides must agree.
                        p.diagnostic = Diagnostic::Albedo as u32;
                        r.pipeline.launch(p, 1920, rows)?;
                        device.sync()?;
                        for (g, b) in [("primary", &r.albedo), ("axis", &r.normal)] {
                            b.read(&mut data)?;
                            dump(
                                &out.join(format!("{prefix}-{g}.f32")),
                                &data,
                                y as usize,
                                (y + rows) as usize,
                            )?;
                        }
                        p.diagnostic = Diagnostic::Beauty as u32;
                        batches.push(json!({"prefix":prefix,"frame":frame,"quality":quality,"kernel":name,"samples":n,"mode":mode,"y":y,"rows":rows}));
                    }
                }
            }
        }
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(out.join("guides.json"))?;
    serde_json::to_writer(
        file,
        &json!({"schema":"rg-filter-input/1","width":1920,"device":device.info,"shaders":shader_id(),"batches":batches}),
    )?;
    Ok(())
}

// Preserve full-frame indices and sample scrambling in the path tracer.
// Launch a horizontal prefix, then read the exact requested window. Limit
// the number of paths per invocation to avoid a device timeout at high spp.
struct Sensor {
    width: usize,
    height: usize,
    pixels: Vec<[f32; 3]>,
    counts: Vec<u16>,
}

impl Sensor {
    fn new(job: &crate::scene::Job) -> Self {
        let (width, height) = (job.width as usize, job.height as usize);
        Self {
            width,
            height,
            pixels: vec![[0.; 3]; width * height],
            counts: vec![0; width * height],
        }
    }

    // In a uniform control each pixel continues to the same cap. Launch
    // sample zero across the prefix for the unmodified ray generator,
    // then resume just the absolute indices in the measured window.
    // The full prefix remains available to verify identical sums.
    fn continue_window(r: &Renderer<'_>, x: usize, y: usize, w: usize, h: usize) -> Result<()> {
        let mut p = r.params;
        let width = p.width as usize;
        ensure!(width * h <= 2_000_000 && p.adaptive == 0);
        let ids: Vec<_> = (y..y + h)
            .flat_map(|j| (x..x + w).map(move |i| (j * width + i) as u32))
            .collect();
        let active = r.device.upload(&ids)?;
        let scratch = r.device.alloc((x + w) * h * size_of::<u32>())?;
        let size = r.device.alloc(size_of::<u32>())?;
        let moments = r.device.alloc(width * h * size_of::<[f32; 2]>())?;
        p.first_y = y as u32;
        let mut start = 0;
        let step = (3_000_000 / ids.len() as u32).min(256);
        while start < p.samples {
            let end = if start == 0 {
                1
            } else {
                (start + step).min(p.samples)
            };
            p.pass = super::queue::Pass::disc(
                active.addr,
                scratch.addr,
                size.addr,
                moments.addr,
                start,
                end,
            );
            let (cols, rows) = if start == 0 {
                ((x + w) as u32, h as u32)
            } else {
                (ids.len() as u32, 1)
            };
            size.write(&[0_u32])?;
            r.pipeline.launch(&p, cols, rows)?;
            let mut count = [0_u32];
            size.read(&mut count)?;
            ensure!(count[0] == if end == p.samples { 0 } else { cols * rows });
            start = end;
        }
        Ok(())
    }

    fn record(
        &mut self,
        r: &mut Renderer<'_>,
        path: &Path,
        [x, y, w, h]: [usize; 4],
    ) -> Result<()> {
        ensure!(
            w > 0
                && h > 0
                && x < self.width
                && y < self.height
                && w <= self.width - x
                && h <= self.height - y,
            "Outside the sensor"
        );
        let p = &mut r.params;
        let n = p.samples;
        ensure!(
            p.width as usize == self.width
                && p.height as usize == self.height
                && p.adaptive == 0
                && (8..=2048).contains(&n)
        );
        let width = (x + w) as u32;
        if r.queue.is_some()
            && w * h <= 65536
            && self.width * h <= 2_000_000
            && x > w
            && n >= 128
            && env::var_os("RG_TEST_PREFIX").is_none()
        {
            Self::continue_window(r, x, y, w, h)?;
        } else {
            let step = (3_000_000 / (width * n)).clamp(1, 32) as usize;
            for row in (y..y + h).step_by(step) {
                p.first_y = row as u32;
                let rows = (y + h - row).min(step);
                r.pipeline.launch(p, width, rows as u32)?;
                r.device.sync()?;
            }
        }
        r.color.read(&mut self.pixels)?;
        r.counts.read(&mut self.counts)?;
        let mut file = OpenOptions::new().create_new(true).write(true).open(path)?;
        for row in y..y + h {
            let start = row * self.width + x;
            let range = start..start + w;
            ensure!(
                self.counts[range.clone()]
                    .iter()
                    .all(|&c| u32::from(c) == n),
                "Use a uniform sample kernel"
            );
            let values = &self.pixels[range];
            ensure!(values.iter().flatten().all(|v| v.is_finite()));
            file.write_all(bytemuck::cast_slice(values))?;
        }
        Ok(())
    }
}

// Cropped raw exposures isolate Beer absorption, the fused pigment and
// workshop transport.
#[test]
#[ignore = "Requires the verified Breakfast Bell export, maps and a CUDA GPU"]
fn raw_marble_lab() -> Result<()> {
    use crate::scene::{Finish, Mode};
    let mut scene = Scene::load(&test_path("RG_TEST_SCENE")?)?;
    ensure!(scene.job.frames.contains(&14));
    let out = test_path("RG_TEST_DIR")?;
    let n: u32 = env::var("RG_TEST_SPP")?.parse()?;
    ensure!((8..=2048).contains(&n));
    let kernel = env::var("RG_TEST_KERNEL")?;
    let job = &mut scene.job;
    job.mode = Mode::Cinematic;
    job.experiment = serde_json::from_value(json!(kernel))?;
    job.diagnostic = Diagnostic::Beauty;
    job.denoiser = Denoising::Off;
    ensure!(job.width == 1920 && job.height == 1080 && job.shutter == 90.);
    let device = Device::open()?;
    const X: usize = 840;
    const Y: usize = 252;
    const SIZE: usize = 200;
    let mut sensor = Sensor::new(&scene.job);
    let exposure = scene.expose(14);
    let mut cases = Vec::new();
    let seeds: u32 = env::var("RG_TEST_SEEDS")
        .unwrap_or_else(|_| "0".into())
        .parse()?;
    ensure!(seeds == 0 || (8..=64).contains(&seeds));
    for (condition, studio, ribbon) in [
        ("bare", false, false),
        ("isolated", false, true),
        ("shell", true, false),
        ("full", true, true),
    ] {
        if seeds > 0 && condition != "full" {
            continue;
        }
        let mut geometry = Geometry::build(&scene.job)?;
        let mut balls = 0;
        for mesh in &mut geometry.meshes {
            let outer = |finish: u32| (finish & 255) == Finish::Glass as u32;
            let is_ball = mesh.triangles.iter().any(|t| outer(t.surface));
            if is_ball {
                balls += 1;
            }
            mesh.triangles.retain(|t| {
                if is_ball {
                    ribbon || outer(t.surface)
                } else {
                    studio
                }
            });
        }
        ensure!(balls == 1, "Expected a single glass ball for this test");
        geometry.meshes.retain(|m| !m.triangles.is_empty());
        let triangles = geometry.triangles();
        println!("Raw substrate test {condition}, {n} spp, {triangles} triangles");
        let (mut r, _) = Renderer::new(&device, geometry, &scene.job, false, &out)?;
        r.world.update(&exposure, true)?;
        let p = &mut r.params;
        p.world = r.world.handle();
        p.lens = exposure.lenses;
        p.adaptive = 0;
        p.samples = n;
        for i in 0..seeds.max(1) {
            // Only scramble the ray sequence. Geometry, pigments, aperture,
            // camera and all motion transforms are already resident.
            let name = if seeds == 0 {
                condition.to_owned()
            } else {
                format!("seed-{i:02}")
            };
            r.params.seed = scene.job.seed ^ (i.wrapping_mul(0x9e37_79b9) & 0x7fff_ffff);
            sensor.record(&mut r, &out.join(format!("{name}.f32")), [X, Y, SIZE, SIZE])?;
            cases.push(json!({"name":name,"triangles":triangles,"studio":studio,
                              "inlay":ribbon,"scramble":r.params.seed}));
        }
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(out.join("native.json"))?;
    serde_json::to_writer_pretty(
        file,
        &json!({"schema":"rg-glass-workshop/1","device":device.info,"shaders":shader_id(),"sampleLimit":n,"kernel":kernel,"frame":14,"crop":[X,Y,SIZE,SIZE],"cases":cases}),
    )?;
    Ok(())
}

#[derive(serde::Deserialize)]
struct DetailControl {
    schema: String,
    windows: Vec<[usize; 5]>,
    kernels: Vec<String>,
    samples: u32,
    seed: u32,
}

#[test]
#[ignore = "Requires Breakfast Bell, OptiX, maps and a raw detail control"]
fn raw_detail_lab() -> Result<()> {
    use crate::scene::Mode;
    let mut scene = Scene::load(&test_path("RG_TEST_SCENE")?)?;
    let out = test_path("RG_TEST_DIR")?;
    let meridian_control = env::var_os("RG_TEST_MERIDIAN").is_some_and(|s| s == "1");
    let c: DetailControl = serde_json::from_slice(&fs::read(out.join("control.json"))?)?;
    let job = &mut scene.job;
    ensure!(
        c.schema == "rg-detail/1"
            && c.samples == job.samples
            && c.seed == job.seed
            && (8..=2048).contains(&job.samples)
            && (1..=16).contains(&c.kernels.len())
    );
    ensure!(
        matches!((job.width, job.height), (1920, 1080) | (3840, 2160))
            && job.shutter == 90.
            && job.rate == 24
            && job.exposure == 0.
            && job.at.is_none()
    );
    ensure!(
        c.windows
            .iter()
            .map(|w| w[0])
            .eq(job.frames.iter().map(|&f| f as usize))
    );
    job.mode = Mode::Cinematic;
    job.diagnostic = Diagnostic::Beauty;
    job.denoiser = Denoising::Off;
    let device = Device::open()?;
    let mut sensor = Sensor::new(job);
    let mut renders = vec![];
    for code in &c.kernels {
        ensure!(
            code.ends_with("-queue") && code.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')
        );
        scene.job.experiment = serde_json::from_value(json!(code))?;
        let geometry = if meridian_control {
            Geometry::meridian_control(&scene.job)?
        } else {
            Geometry::build(&scene.job)?
        };
        let triangles = geometry.triangles();
        let (mut r, stats) = Renderer::new(&device, geometry, &scene.job, false, &out)?;
        ensure!(!stats.temporal && r.cache.is_none() && r.balls.is_none());
        r.params.samples = c.samples;
        r.params.adaptive = 0;
        for &[frame, x, y, w, h] in &c.windows {
            let e = scene.expose(frame as u32);
            r.world.update(&e, true)?;
            r.params.world = r.world.handle();
            r.params.lens = e.lenses;
            println!(
                "Raw detail {code} at frame {frame}, {w}x{h}, {} spp",
                c.samples
            );
            sensor.record(
                &mut r,
                &out.join(format!("{code}-{frame}.f32")),
                [x, y, w, h],
            )?;
        }
        renders
            .push(json!({"kernel":code, "triangles":triangles,"transport":stats.transport_sha256}));
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(out.join("native.json"))?;
    serde_json::to_writer_pretty(
        file,
        &json!({"schema":"rg-detail-native/1", "device":device.info,
        "smooth":if meridian_control {"meridian"} else {"angle"},
        "programs":shader_id(), "renders":renders, "windows":c.windows, "samples":c.samples, "seed":c.seed}),
    )?;
    Ok(())
}
