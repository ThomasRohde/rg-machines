//! Study the isolated flash left by a small, fast glass ball. Reuse the
//! delivery PTX, lenses and glass classification. Only change the split
//! front sun estimator. No pixel from these trials enters a timed film.
use super::{Device, Geometry, Renderer, Scene, shader_id, test_path};
use crate::gpu::{
    Params,
    device::Buffer,
    pipeline::{DISC_PTX, Pipeline},
    queue::Pass,
};
use crate::scene::{Denoising, Diagnostic, Experiment, Mode};
use anyhow::{Context, Result, ensure};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::time::Instant;

const MARK: u16 = 0x4000;
const LIMIT: u32 = 1 << 24;
const BLOCK: u32 = 32;
const MAX_PIXELS: u32 = 65_536;
const FULL: u32 = 65_536;
type Pixel = [f32; 3];

struct SampleList<'a> {
    ids: Buffer<'a>,
    chosen: Buffer<'a>,
    size: Buffer<'a>,
    scratch: Buffer<'a>,
    pipeline: Pipeline<'a>,
}

impl<'a> SampleList<'a> {
    fn new(device: &'a Device) -> Result<Self> {
        let list = || device.alloc(MAX_PIXELS as usize * size_of::<u32>());
        Ok(Self {
            ids: list()?,
            chosen: list()?,
            size: device.alloc(size_of::<u32>())?,
            scratch: device.alloc((LIMIT / BLOCK) as usize * size_of::<[f32; 2]>())?,
            pipeline: Pipeline::new::<Params>(device, true, DISC_PTX, 0)?.0,
        })
    }

    // Every row in the comparison uses the same compact list and launch
    // accounting. With no pilot, include every marked pixel unconditionally.
    fn apply(
        &self,
        device: &Device,
        mut p: Params,
        ids: &[u32],
        pilot: u32,
        floor: u32,
    ) -> Result<(u32, u64, f64)> {
        let limit = p.solar;
        let pixels = ids.len() as u32;
        ensure!(
            !ids.is_empty()
                && ids.len() <= MAX_PIXELS as usize
                && ids.iter().all(|i| *i < p.width * p.height)
                && matches!(limit, 16384 | FULL)
                && matches!(
                    (pilot, floor),
                    (0, 0) | (32, 128) | (32, 2048) | (1024, 128)
                )
        );
        let start = Instant::now();
        let pass = |stage, size| {
            Pass::disc(
                self.ids.addr,
                self.chosen.addr,
                self.size.addr,
                self.scratch.addr,
                stage,
                size,
            )
        };
        let active = if pilot == 0 {
            self.chosen.write(ids)?;
            pixels
        } else {
            self.size.write(&[0_u32])?;
            p.first_y = 0;
            p.solar = floor;
            p.pass = pass(0, pilot);
            for group in ids.chunks((LIMIT / (pilot + floor)) as usize) {
                self.ids.write(group)?;
                self.pipeline.launch(&p, group.len() as u32, 1)?;
            }
            let mut size = [0_u32];
            self.size.read(&mut size)?;
            ensure!(size[0] <= pixels);
            size[0]
        };
        p.solar = limit;
        let block = LIMIT / limit;
        for first in (0..active).step_by(block as usize) {
            let count = block.min(active - first);
            p.first_y = first;
            p.pass = pass(1, BLOCK);
            self.pipeline.launch(&p, limit / BLOCK, count)?;
            p.pass = pass(2, BLOCK);
            self.pipeline.launch(&p, 1, count)?;
        }
        device.sync()?;
        let rays = u64::from(pixels) * u64::from(pilot)
            + u64::from(pixels - active) * u64::from(floor)
            + u64::from(active) * u64::from(limit);
        Ok((active, rays, start.elapsed().as_secs_f64()))
    }
}

fn gather(buffer: &Buffer<'_>, pixels: &mut [Pixel], ids: &[u32]) -> Result<Vec<Pixel>> {
    buffer.read(pixels)?;
    let result: Vec<_> = ids.iter().map(|&i| pixels[i as usize]).collect();
    ensure!(result.iter().flatten().all(|v| v.is_finite() && *v >= 0.));
    Ok(result)
}

fn store<T: bytemuck::Pod>(path: &std::path::Path, value: &[T]) -> Result<String> {
    let bytes = bytemuck::cast_slice::<T, u8>(value);
    OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)?
        .write_all(bytes)?;
    Ok(format!("{:x}", Sha256::digest(bytes)))
}

#[test]
#[ignore = "Requires OptiX, Across the Room and the pinned maps"]
fn flight_reflection() -> Result<()> {
    let source = test_path("RG_TEST_SCENE")?;
    let out = test_path("RG_TEST_DIR")?;
    let mut scene = Scene::load(&source)?;
    let job = &mut scene.job;
    ensure!(
        job.shutter == 90.
            && job.rate == 24
            && job.exposure == 0.
            && job.scenery
            && job.at.is_none()
            && job.seed == 41
            && job.frames.contains(&354)
    );
    job.materials = test_path("RG_TEST_MAPS")?;
    job.mode = Mode::Cinematic;
    job.diagnostic = Diagnostic::Beauty;
    job.experiment = Experiment::Independent;
    job.denoiser = Denoising::Off;
    // The five lens probes classify coverage before beauty samples exist.
    job.samples = 4;
    job.frames = vec![200, 201, 202, 203, 354, 359];
    let device = Device::open()?;
    let list = SampleList::new(&device)?;
    let mut rows = vec![];
    for width in [1920, 3840] {
        scene.job.width = width;
        scene.job.height = width * 9 / 16;
        let (mut r, stats) = Renderer::new(
            &device,
            Geometry::build(&scene.job)?,
            &scene.job,
            false,
            &out,
        )?;
        let q = r.queue.as_ref().context("Missing primary classification")?;
        let original = r.solar.as_ref().context("Missing delivery solar program")?;
        ensure!(!r.vary_seed && stats.compact && !stats.temporal && r.params.solar == FULL);
        let len = (r.params.width * r.params.height) as usize;
        let mut counts = vec![0_u16; len];
        let zeros = vec![[0f32; 3]; len];
        let mut colors = zeros.clone();
        for &frame in &scene.job.frames {
            let e = scene.expose(frame);
            r.world.update(&e, true)?;
            let mut p = r.params;
            p.world = r.world.handle();
            p.lens = e.lenses;
            q.render(&mut p, &r.pipeline)?;
            device.sync()?;
            r.counts.read(&mut counts)?;
            let ids: Vec<_> = (0..len as u32)
                .filter(|&i| counts[i as usize] & MARK != 0)
                .collect();
            let dir = out.join(format!("{width}-{frame}"));
            fs::create_dir(&dir)?;
            let support = store(&dir.join("support.u32"), &ids)?;
            let mut estimates = vec![];
            for limit in [16384, FULL] {
                p.solar = limit;
                p.seed = scene.job.seed;
                r.color.write(&zeros)?;
                let checked = original.add_to(&device, p, r.color.addr, &mut counts.clone())?;
                let delivery = gather(&r.color, &mut colors, &ids)?;
                ensure!(checked.pixels == ids.len() as u64);
                for i in 0..3u32 {
                    // Scramble the camera estimator only. Keep the scene,
                    // texture seed, glass mask and motion transforms fixed.
                    p.seed = scene.job.seed ^ (i.wrapping_mul(0x9e37_79b9) & 0x7fff_ffff);
                    let mut methods = [
                        ("release", 32, 128),
                        ("floor", 32, 2048),
                        ("search", 1024, 128),
                        ("full", 0, 0),
                    ];
                    methods.rotate_left(((i + frame) % 4) as usize);
                    for (name, pilot, floor) in methods {
                        r.color.write(&zeros)?;
                        let (focused, rays, seconds) =
                            list.apply(&device, p, &ids, pilot, floor)?;
                        let values = gather(&r.color, &mut colors, &ids)?;
                        if i == 0 && name == "release" {
                            ensure!(
                                values == delivery
                                    && u64::from(focused) == checked.focused
                                    && rays == checked.camera_samples,
                                "Changed shipping estimate"
                            );
                        }
                        let file = format!("{name}-{limit}-{i}.f32");
                        let sha = store(&dir.join(&file), &values)?;
                        estimates.push(json!({"name":name, "limit":limit, "round":i, "seed":p.seed,
                            "pilot":pilot, "base":floor,"focused":focused, "cameraSamples":rays, "seconds":seconds,
                            "sha256":sha, "file":file}));
                    }
                }
            }
            p.solar = FULL;
            let mut reference = vec![];
            for i in 11..17u32 {
                p.seed = scene.job.seed ^ (i.wrapping_mul(0x9e37_79b9) & 0x7fff_ffff);
                r.color.write(&zeros)?;
                let (_, rays, seconds) = list.apply(&device, p, &ids, 0, 0)?;
                let file = format!("ref-{i}.f32");
                let sha = store(&dir.join(&file), &gather(&r.color, &mut colors, &ids)?)?;
                reference.push(json!({"seed":p.seed,"cameraSamples":rays,"seconds":seconds,"sha256":sha,"file":file}));
            }
            println!(
                "{width} F{frame}, {} marked pixels and {} tests",
                ids.len(),
                estimates.len()
            );
            rows.push(
                json!({"width":width,"frame":frame,"support":support,"pixels":ids.len(),
                "transport":stats.transport_sha256,"solar":stats.solar_sha256,
                "reference":reference,"estimates":estimates}),
            );
        }
    }
    let file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(out.join("study.json"))?;
    let hash = |path: &std::path::Path| -> Result<String> {
        Ok(format!("{:x}", Sha256::digest(fs::read(path)?)))
    };
    serde_json::to_writer_pretty(
        file,
        &json!({
            "schema":"rg-glass-flight/1","device":device.info,"programs":shader_id(),
            "scene":hash(&source)?,"motion":hash(&source.with_extension("f32"))?,
            "frameRate":scene.job.rate,"shutter":scene.job.shutter,"sceneSeed":scene.job.seed,
            "rows":rows
        }),
    )?;
    Ok(())
}
