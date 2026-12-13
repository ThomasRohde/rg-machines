use anyhow::{Context, Result, ensure};
use rg_native::{
    geometry::Geometry,
    gpu::{Device, Renderer, shader_id},
    motion::{Exposure, KEYS, MID},
    scene::{Denoising, Diagnostic, Experiment, Finish, Scene},
};
use serde_json::{Value, json};
use std::{
    env,
    fs::{self, OpenOptions},
    io::BufWriter,
    path::{Path, PathBuf},
};

fn masks(scene: &Scene) -> Result<Geometry> {
    let mut model = Geometry::build(&scene.job)?;
    for m in &mut model.meshes {
        for t in &mut m.triangles {
            let id = t.surface & 255;
            let white = id == Finish::Pip as u32 || id == Finish::Glass as u32;
            t.surface = Finish::Sky as u32 | if white { 65535 << 8 } else { 0 };
        }
    }
    Ok(model)
}

fn record(path: &Path, name: &str, v: &[f32]) -> Result<()> {
    let out = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path.join(format!("{name}.png")))?;
    let mut file = png::Encoder::new(BufWriter::new(out), 1920, 1080);
    file.set_color(png::ColorType::Grayscale);
    file.set_depth(png::BitDepth::Sixteen);
    let bytes: Vec<_> = v
        .iter()
        .flat_map(|x| ((x.clamp(0., 1.) * 65535.).round() as u16).to_be_bytes())
        .collect();
    let mut w = file.write_header()?;
    w.write_image_data(&bytes)?;
    w.finish()?;
    Ok(())
}

fn capture(renderer: &mut Renderer, scene: &Scene, index: u32, e: &Exposure) -> Result<Vec<f32>> {
    let image = renderer.render(scene, index, e)?;
    ensure!(
        image.timings.samples_per_pixel == 16.0,
        "Unexpected sample count"
    );
    Ok(image.pixels.iter().map(|p| p[2] / 5.).collect())
}

fn still(e: &mut Exposure, key: usize) {
    e.lenses = [e.lenses[key]; KEYS];
    for poses in &mut e.motion {
        *poses = [poses[key]; KEYS];
    }
}

fn frozen(renderer: &mut Renderer, scene: &Scene, index: u32, dir: &Path) -> Result<()> {
    // Approximate the shutter with nine static scene snapshots. Use
    // trapezoidal weights and preserve the original focus and aperture.
    let mut avg = vec![0f32; 1920 * 1080];
    for k in 0..KEYS {
        let mut pose = scene.expose(index);
        still(&mut pose, k);
        let sample = capture(renderer, scene, index, &pose)?;
        let w = if k == 0 || k == KEYS - 1 { 0.5 } else { 1.0 };
        for (sum, s) in avg.iter_mut().zip(sample) {
            *sum += w * s / ((KEYS - 1) as f32);
        }
    }
    record(dir, &format!("{index}-slices"), &avg)?;
    let mut pose = scene.expose(index);
    for poses in &mut pose.motion {
        *poses = [poses[MID]; KEYS];
    }
    record(
        dir,
        &format!("{index}-camera"),
        &capture(renderer, scene, index, &pose)?,
    )?;
    still(&mut pose, MID);
    record(
        dir,
        &format!("{index}-still"),
        &capture(renderer, scene, index, &pose)?,
    )?;
    let mut pose = scene.expose(index);
    pose.lenses = [pose.lenses[MID]; KEYS];
    record(
        dir,
        &format!("{index}-bodies"),
        &capture(renderer, scene, index, &pose)?,
    )?;
    let mut pose = scene.expose(index);
    for poses in &mut pose.motion {
        poses.reverse()
    }
    record(
        dir,
        &format!("{index}-reverse"),
        &capture(renderer, scene, index, &pose)?,
    )?;
    Ok(())
}

fn compare(a: &[f32], b: &[f32]) -> Value {
    let mut changed = 0;
    let mut peak = 0f32;
    let mut sum = 0.;
    let mut mass = [0f64; 2];
    for (&x, &y) in a.iter().zip(b) {
        let e = (x - y).abs();
        if e > 0.00001 {
            changed += 1;
        }
        peak = peak.max(e);
        sum += e as f64;
        mass[0] += x as f64;
        mass[1] += y as f64;
    }
    json!({"changed":changed,"peak":peak,"total":sum,"mass":mass})
}

pub fn run() -> Result<()> {
    let mut args = env::args_os().skip(1);
    let mut scene = Scene::load(&PathBuf::from(args.next().context("Input scene")?))?;
    let dir = PathBuf::from(args.next().context("New destination")?);
    fs::create_dir(&dir)?;
    let variants: Vec<_> = env::args().skip(3).collect();
    ensure!(!variants.is_empty(), "Choose experiments");
    let device = Device::open()?;
    scene.job.width = 1920;
    scene.job.height = 1080;
    scene.job.diagnostic = Diagnostic::Beauty;
    scene.job.denoiser = Denoising::Off;
    scene.job.threshold = 0.;
    let mut readings = vec![];
    let mut first: Vec<Vec<f32>> = vec![];
    for (n, name) in variants.iter().enumerate() {
        let experiment: Experiment = serde_json::from_value(json!(name))?;
        scene.job.experiment = experiment;
        scene.job.samples = if matches!(
            experiment,
            Experiment::Priority | Experiment::Lean | Experiment::Spread | Experiment::Temporal
        ) {
            64
        } else {
            16
        };
        let (mut renderer, _) = Renderer::new(&device, masks(&scene)?, &scene.job, true, &dir)?;
        for (k, index) in [14u32, 41, 50, 56].into_iter().enumerate() {
            ensure!(scene.job.frames.contains(&index), "Missing film frame");
            let a = capture(&mut renderer, &scene, index, &scene.expose(index))?;
            record(&dir, &format!("{index}-{name}"), &a)?;
            if n == 0 {
                first.push(a.clone());
                frozen(&mut renderer, &scene, index, &dir)?;
            }
            let delta = compare(&first[k], &a);
            println!("{name:15} {index:3} {delta}");
            readings.push(json!({"variant":name,"index":index,"delta":delta}));
        }
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(dir.join("motion.json"))?;
    serde_json::to_writer(
        BufWriter::new(file),
        &json!({"schema":"rg-primary-motion/1","build":shader_id(),
        "gpu":device.info,"samples":16,"variants":variants,"measurements":readings}),
    )?;
    Ok(())
}
