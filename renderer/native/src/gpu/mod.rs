//! OptiX path tracing. No Vulkan, display or Blender process is opened here.
mod accel;
mod atlas;
mod balls;
mod denoise;
mod device;
mod ffi;
#[cfg(test)]
mod film_probe;
mod flow;
mod oidn;
#[cfg(test)]
mod physical;
mod pipeline;
mod pixel;
mod queue;
mod spatial;
mod texture;

use crate::{
    geometry::Geometry,
    motion::{Exposure, KEYS, Lens},
    scene::{Denoising, Diagnostic, Experiment, Job, Mode, PixelFilter, Scene, Space},
};
use accel::World;
use anyhow::{Context, Result};
use bytemuck::{Pod, Zeroable};
use denoise::Denoiser;
use device::Buffer;
pub use device::Device;
use pipeline::Pipeline;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::time::Instant;
use texture::Textures;

pub fn shader_id() -> String {
    let mut sha = Sha256::new();
    for kernel in pipeline::SOURCES {
        sha.update((kernel.len() as u64).to_le_bytes());
        sha.update(kernel);
    }
    format!("{:x}", sha.finalize())
}

/// Mirrors shaders/layout.h. No device pointer or option comes from the film.
#[derive(Copy, Clone, Pod, Zeroable)]
#[repr(C)]
struct Params {
    world: u64,
    meshes: u64,
    poses: u64,
    color: u64,
    albedo: u64,
    normal: u64,
    counts: u64,
    textures: [u64; 6],
    width: u32,
    height: u32,
    first_y: u32,
    samples: u32,
    seed: u32,
    production: u32,
    room: u32,
    diagnostic: u32,
    adaptive: u32,
    shutter: u32,
    threshold: f32,
    tile_shift: u32,
    lens: [Lens; KEYS],
    history: atlas::History,
    balls: u64,
    ball_count: u32,
    joint: u32,
    pixel_filter: u64,
    energy: u64,
    pass: queue::Pass,
}
const _: () = assert!(size_of::<Params>() == 984);

pub struct Renderer<'a> {
    device: &'a Device,
    world: World<'a>,
    pipeline: Pipeline<'a>,
    // Denoisers must be destroyed before color and guide buffers.
    denoiser: Option<Denoiser<'a>>,
    oidn: Option<oidn::Oidn<'a>>,
    spatial: Option<spatial::Spatial<'a>>,
    _textures: Option<Textures<'a>>,
    _energy: texture::Texture<'a>,
    _filter_table: Option<Buffer<'a>>,
    color: Buffer<'a>,
    albedo: Buffer<'a>,
    normal: Buffer<'a>,
    counts: Buffer<'a>,
    params: Params,
    experiment: Experiment,
    queue: Option<queue::Queue<'a>>,
    cache: Option<atlas::Cache<'a>>,
    balls: Option<balls::Balls<'a>>,
    flow: Option<flow::Flow<'a>>,
}
#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Startup {
    compilation: pipeline::Compilation,
    pub pipeline: f64,
    pub textures: f64,
    pub geometry_upload_and_gas: f64,
    pub buffers_and_denoiser: f64,
    pub filter: &'static str,
    pub reconstruction: &'static str,
    pub meshes: usize,
    pub instances: usize,
    residency: accel::Residency,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Timings {
    pub acceleration: f64,
    pub operation: &'static str,
    pub trace: f64,
    pub denoise: f64,
    pub readback: f64,
    pub samples_per_pixel: f64,
    pub batches: u32,
    distribution: queue::Distribution,
    #[serde(skip_serializing_if = "Option::is_none")]
    reuse: Option<atlas::ReuseStats>,
    #[serde(skip_serializing_if = "Option::is_none")]
    temporal: Option<flow::MotionStats>,
}
pub struct Image {
    pub pixels: Vec<[f32; 3]>,
    pub timings: Timings,
}

impl<'a> Renderer<'a> {
    pub fn new(
        device: &'a Device,
        geometry: Geometry,
        job: &Job,
        probe: bool,
        luts: &std::path::Path,
    ) -> Result<(Self, Startup)> {
        let w = job.width;
        let h = job.height;
        let mut stats = Startup::default();
        let start = Instant::now();
        let use_atlas = matches!(
            job.experiment,
            Experiment::Irradiance | Experiment::PigmentCache
        ) && job.diagnostic == Diagnostic::Beauty;
        let use_lens =
            job.experiment == Experiment::Caustic && job.diagnostic == Diagnostic::Beauty;
        let use_queue = matches!(
            job.experiment,
            Experiment::Compact
                | Experiment::PigmentQueue
                | Experiment::QuickQueue
                | Experiment::QuickTemporal
                | Experiment::FinishQueue
                | Experiment::ClosedQueue
                | Experiment::ClosedTemporal
                | Experiment::ClosedFineQueue
                | Experiment::ClosedFineTemporal
                | Experiment::ClosedSoftQueue
                | Experiment::ClosedSoftTemporal
                | Experiment::ClosedSoftFineQueue
                | Experiment::ClosedSoftFineTemporal
                | Experiment::ClosedGlassQueue
                | Experiment::ClosedGlassTemporal
                | Experiment::ClosedGlassFineQueue
                | Experiment::ClosedGlassFineTemporal
                | Experiment::ClosedAllQueue
                | Experiment::ClosedAllTemporal
                | Experiment::ClosedAllFineQueue
                | Experiment::ClosedAllFineTemporal
                | Experiment::HoldBudgetQueue
                | Experiment::SeparateQueue
                | Experiment::StudioQueue
                | Experiment::StudioTemporal
        ) && job.diagnostic == Diagnostic::Beauty;
        let ptx = match job.experiment {
            Experiment::Microglass => pipeline::MICRO_PTX,
            Experiment::GlassFilter => pipeline::GLASS_FILTER_PTX,
            Experiment::Regularized => pipeline::REGULAR_PTX,
            Experiment::Closed => pipeline::CLOSED_PTX,
            Experiment::ClosedGlass => pipeline::CLOSED_GLASS_PTX,
            Experiment::ClosedSoft => pipeline::CLOSED_SOFT_PTX,
            Experiment::ClosedAll => pipeline::CLOSED_ALL_PTX,
            Experiment::ClosedQueue | Experiment::ClosedTemporal | Experiment::SeparateQueue => {
                pipeline::CLOSED_QUEUE_PTX
            }
            Experiment::ClosedFineQueue | Experiment::ClosedFineTemporal => {
                pipeline::CLOSED_FINE_QUEUE_PTX
            }
            Experiment::ClosedSoftQueue | Experiment::ClosedSoftTemporal => {
                pipeline::CLOSED_SOFT_QUEUE_PTX
            }
            Experiment::ClosedSoftFineQueue | Experiment::ClosedSoftFineTemporal => {
                pipeline::CLOSED_SOFT_FINE_QUEUE_PTX
            }
            Experiment::ClosedGlassQueue | Experiment::ClosedGlassTemporal => {
                pipeline::CLOSED_GLASS_QUEUE_PTX
            }
            Experiment::ClosedGlassFineQueue | Experiment::ClosedGlassFineTemporal => {
                pipeline::CLOSED_GLASS_FINE_QUEUE_PTX
            }
            Experiment::ClosedAllQueue | Experiment::ClosedAllTemporal => {
                pipeline::CLOSED_ALL_QUEUE_PTX
            }
            Experiment::ClosedAllFineQueue | Experiment::ClosedAllFineTemporal => {
                pipeline::CLOSED_ALL_FINE_QUEUE_PTX
            }
            Experiment::HoldBudgetQueue => pipeline::HOLD_BUDGET_QUEUE_PTX,
            Experiment::Connect => pipeline::CONNECT_PTX,
            Experiment::ConnectAll => pipeline::CONNECT_ALL_PTX,
            Experiment::Unsplit => pipeline::UNSPLIT_PTX,
            Experiment::Balance => pipeline::BALANCE_PTX,
            Experiment::BalanceAll => pipeline::BALANCE_ALL_PTX,
            Experiment::Mixed => pipeline::MIXED_PTX,
            Experiment::BalanceGlass => pipeline::BALANCE_GLASS_PTX,
            Experiment::ViewGlass => pipeline::VIEW_GLASS_PTX,
            Experiment::ViewAll => pipeline::VIEW_ALL_PTX,
            Experiment::ReciprocalGlass => pipeline::RECIPROCAL_GLASS_PTX,
            Experiment::ReciprocalAll => pipeline::RECIPROCAL_ALL_PTX,
            Experiment::QuickQueue | Experiment::QuickTemporal => pipeline::QUICK_PTX,
            Experiment::FinishQueue => pipeline::FINISH_PTX,
            Experiment::StudioQueue | Experiment::StudioTemporal => pipeline::STUDIO_PTX,
            Experiment::Shadow => pipeline::SHADOW_PTX,
            Experiment::PigmentPriority | Experiment::PigmentTemporal => pipeline::IMPORTANCE_PTX,
            Experiment::PigmentFine => pipeline::FILM_PTX,
            Experiment::PigmentImpact => pipeline::IMPACT_PTX,
            Experiment::PigmentEarly => pipeline::SHORT_PTX,
            Experiment::PigmentCache => pipeline::STATIC_PTX,
            Experiment::PigmentQueue | Experiment::PigmentHold => pipeline::SEQUENCE_PTX,
            Experiment::Pigment => pipeline::PIGMENT_PTX,
            Experiment::View => pipeline::VIEW_PTX,
            Experiment::Layered => pipeline::LAYERED_PTX,
            Experiment::Priority | Experiment::Spread | Experiment::Temporal => {
                pipeline::PRIORITY_PTX
            }
            Experiment::Fine => pipeline::FINE_PTX,
            Experiment::Lean => pipeline::LEAN_PTX,
            Experiment::EarlySer => pipeline::EARLY_SER_PTX,
            // With a zero pass boundary, compile and run exactly the same
            // kernel as Compact, but keep each pixel in its original thread.
            Experiment::Hold => pipeline::COMPACT_PTX,
            Experiment::Ser => pipeline::PTX,
            Experiment::Regroup => pipeline::REGROUP_PTX,
            Experiment::Compact if use_queue => pipeline::COMPACT_PTX,
            Experiment::Irradiance if use_atlas => pipeline::CACHE_PTX,
            Experiment::Caustic if use_lens => pipeline::BALL_PTX,
            Experiment::Guides => pipeline::GUIDES_PTX,
            Experiment::Inlay => pipeline::INLAY_PTX,
            Experiment::Optics => pipeline::OPTICS_PTX,
            Experiment::Panels => pipeline::PANELS_PTX,
            Experiment::Packed => pipeline::PACKED_PTX,
            Experiment::Grain => pipeline::GRAIN_PTX,
            Experiment::Limits => pipeline::LIMITS_PTX,
            Experiment::Reflection => pipeline::REFLECT_PTX,
            Experiment::Roulette => pipeline::ROULETTE_PTX,
            Experiment::Single => pipeline::SINGLE_PTX,
            _ => pipeline::PTX,
        };
        let register_limit = match job.experiment {
            Experiment::Regs64 => 64,
            Experiment::Regs96 => 96,
            Experiment::Regs128 => 128,
            _ => 0,
        };
        let (pipeline, compilation) =
            Pipeline::new::<Params>(device, job.shutter > 0., ptx, register_limit)
                .context("Compiling the OptiX ray pipeline")?;
        stats.pipeline = start.elapsed().as_secs_f64();
        stats.compilation = compilation;
        let start = Instant::now();
        let energy = texture::Texture::energy(device)?;
        let textures = if probe {
            None
        } else {
            Some(Textures::load(device, &job.materials)?)
        };
        device.sync()?;
        stats.textures = start.elapsed().as_secs_f64();
        let start = Instant::now();
        let balls = use_lens
            .then(|| balls::Balls::new(device, job))
            .transpose()?;
        let cache = use_atlas
            .then(|| atlas::Cache::new(device, &geometry, job))
            .transpose()?;
        let queue = use_queue
            .then(|| queue::Queue::new(device, job))
            .transpose()?;
        let world = World::new(
            device,
            &geometry,
            job.shutter > 0.,
            job.experiment != Experiment::SeparateQueue,
        )?;
        drop(geometry);
        stats.geometry_upload_and_gas = start.elapsed().as_secs_f64();
        (stats.meshes, stats.instances) = world.counts();
        stats.residency = world.residency();
        let start = Instant::now();
        let bytes = (w * h) as usize * 12;
        let color = device.alloc(bytes)?;
        let albedo = device.alloc(bytes)?;
        let normal = device.alloc(bytes)?;
        let counts = device.alloc(bytes / 6)?;
        let filter_table = if job.pixel_filter == PixelFilter::BlackmanHarris {
            stats.reconstruction = "Blackman-Harris 1.5 px";
            Some(device.upload(&pixel::lookup())?)
        } else {
            stats.reconstruction = "Box 1 px";
            None
        };
        let filtered = job.diagnostic == Diagnostic::Beauty
            && job.experiment != Experiment::NoDenoise
            && job.denoiser != Denoising::Off;
        let spatial = (filtered && job.denoiser == Denoising::OidnSpatial)
            .then(|| spatial::Spatial::new(device, bytes))
            .transpose()?;
        let oidn = if filtered && job.denoiser != Denoising::Optix {
            stats.filter = match job.denoiser {
                Denoising::Oidn => "OIDN 2.5.1 CUDA + prefilter",
                Denoising::OidnBalanced => "OIDN 2.5.1 CUDA + balanced prefilter",
                Denoising::OidnSpatial => "OIDN 2.5.1 CUDA + spatial prefilter",
                Denoising::OidnQuick => "OIDN 2.5.1 CUDA + fast prefilter",
                Denoising::OidnFast => "OIDN 2.5.1 CUDA",
                _ => anyhow::bail!("Unexpected filter selection"),
            };
            // SAFETY: all three allocations move into this renderer and
            // are dropped after the filter, on the primary context thread.
            Some(
                unsafe {
                    oidn::Oidn::new(
                        device,
                        luts,
                        [w, h],
                        if let Some(pass) = &spatial {
                            [&color, &pass.tint, &pass.axis]
                        } else {
                            [&color, &albedo, &normal]
                        },
                        job.denoiser,
                    )
                }
                .context("Creating CUDA Open Image Denoise filters")?,
            )
        } else {
            None
        };
        let denoiser = if filtered && oidn.is_none() {
            stats.filter = "OptiX HDR";
            Some(Denoiser::new(device, w, h).context("Creating OptiX HDR denoiser")?)
        } else {
            None
        };
        if !filtered {
            stats.filter = "Off";
        }
        let flow = (matches!(
            job.experiment,
            Experiment::Temporal
                | Experiment::PigmentTemporal
                | Experiment::ClosedTemporal
                | Experiment::ClosedFineTemporal
                | Experiment::ClosedSoftTemporal
                | Experiment::ClosedSoftFineTemporal
                | Experiment::ClosedGlassTemporal
                | Experiment::ClosedGlassFineTemporal
                | Experiment::ClosedAllTemporal
                | Experiment::ClosedAllFineTemporal
                | Experiment::QuickTemporal
                | Experiment::StudioTemporal
        ) && job.diagnostic == Diagnostic::Beauty
            && job.at.is_none())
        .then(|| flow::Flow::new(device, job, stats.instances))
        .transpose()?;
        let production = job.mode == Mode::Production;
        let params = Params {
            energy: energy.object,
            width: w,
            height: h,
            pixel_filter: filter_table.as_ref().map_or(0, |t| t.addr),
            samples: job.samples,
            seed: job.seed,
            production: production.into(),
            room: (job.space == Space::Room).into(),
            diagnostic: job.diagnostic as u32,
            shutter: (job.shutter > 0.).into(),
            adaptive: (job.experiment != Experiment::Fixed).into(),
            threshold: job.threshold,
            // Zero encodes independent per-pixel nets. Reserve enough distinct
            // low bits for every possible sample in the current selection.
            joint: matches!(job.experiment, Experiment::Joint | Experiment::JointTiled).into(),
            tile_shift: if matches!(job.experiment, Experiment::Tiled | Experiment::JointTiled) {
                job.samples.next_power_of_two().ilog2().max(1)
            } else {
                0
            },
            balls: balls.as_ref().map_or(0, |b| b.keys.addr),
            ball_count: balls.as_ref().map_or(0, |b| b.len()),
            meshes: world.pointers.addr,
            poses: world.poses.addr,
            color: color.addr,
            albedo: albedo.addr,
            normal: normal.addr,
            counts: counts.addr,
            textures: textures.as_ref().map_or([0; 6], |t| t.handles),
            ..Params::zeroed()
        };
        stats.buffers_and_denoiser = start.elapsed().as_secs_f64();
        Ok((
            Self {
                device,
                world,
                pipeline,
                denoiser,
                oidn,
                spatial,
                _textures: textures,
                _energy: energy,
                _filter_table: filter_table,
                color,
                albedo,
                normal,
                counts,
                params,
                experiment: job.experiment,
                queue,
                cache,
                balls,
                flow,
            },
            stats,
        ))
    }

    /// Exercise the exact OptiX program in a short, moving exposure.
    /// Both launches are deliberately unfiltered and use identical camera
    /// samples. Primary visibility must be independent of later bounces.
    pub(crate) fn check_card(&mut self, frame: &Exposure) -> Result<u32> {
        self.world.update(frame, true)?;
        let mut p = self.params;
        p.world = self.world.handle();
        p.lens = frame.lenses;
        p.first_y = 0;
        p.adaptive = 0;
        let size = (p.width * p.height) as usize;
        anyhow::ensure!(size == 160 * 90, "Invalid probe chart size");
        let read = |diagnostic: Diagnostic| -> Result<_> {
            let mut k = p;
            k.diagnostic = diagnostic as u32;
            self.pipeline.launch(&k, p.width, p.height)?;
            self.device.sync()?;
            let mut a = vec![[0f32; 3]; size];
            let mut b = a.clone();
            self.albedo.read(&mut a)?;
            self.normal.read(&mut b)?;
            Ok((a, b))
        };
        let single = read(Diagnostic::Albedo)?;
        let full = read(Diagnostic::Beauty)?;
        anyhow::ensure!(
            single.0[0].iter().all(|v| (v - 0.05).abs() < 1e-5),
            "Probe miss should see the neutral workshop background"
        );
        let changed = |a: &[[f32; 3]], b: &[[f32; 3]]| {
            a.iter()
                .zip(b)
                .filter(|(x, y)| {
                    x.iter()
                        .zip(y.iter())
                        .any(|(s, t)| !(s - t).is_finite() || (s - t).abs() > 1.0e-5)
                })
                .count() as u32
        };
        Ok(changed(&single.0, &full.0) + changed(&single.1, &full.1))
    }

    pub fn render(&mut self, scene: &Scene, index: u32, frame: &Exposure) -> Result<Image> {
        if let Some(mut flow) = self.flow.take() {
            let result = flow.deliver(self, scene, index, frame);
            self.flow = Some(flow);
            return result;
        }
        let (color, mut timings, p) = self.exposure(scene, index, frame, false)?;
        let start = Instant::now();
        let mut pixels = vec![[0.; 3]; (p.width * p.height) as usize];
        color.read(&mut pixels)?;
        timings.readback += start.elapsed().as_secs_f64();
        Ok(Image { pixels, timings })
    }

    fn exposure(
        &mut self,
        scene: &Scene,
        index: u32,
        frame: &Exposure,
        rebuild: bool,
    ) -> Result<(&Buffer<'a>, Timings, Params)> {
        let mut reuse = if let Some(cache) = &mut self.cache {
            Some(cache.prepare(
                &mut self.world,
                &self.pipeline,
                self.device,
                &mut self.params,
                scene,
                index,
            )?)
        } else {
            None
        };
        let start = Instant::now();
        if let Some(balls) = &self.balls {
            balls.update(frame)?;
        }
        let operation = self
            .world
            .update(frame, rebuild || self.experiment == Experiment::Rebuild)?;
        let acceleration = start.elapsed().as_secs_f64();
        let p = &mut self.params;
        p.world = self.world.handle();
        p.lens = frame.lenses;
        let n = (p.width * p.height) as usize;
        let start = Instant::now();
        // Bound the work per dispatch on Windows display drivers. Rows are
        // independent and seeded by absolute pixel, never by batch or frame order.
        let budget = match self.experiment {
            Experiment::Wide
            | Experiment::Spread
            | Experiment::Temporal
            | Experiment::PigmentHold
            | Experiment::PigmentPriority
            | Experiment::PigmentEarly
            | Experiment::PigmentFine
            | Experiment::PigmentImpact
            | Experiment::PigmentTemporal => 6_000_000,
            Experiment::Narrow => 500_000,
            _ => 2_000_000,
        };
        let rows = (budget / (p.width * p.samples)).clamp(1, p.height);
        let batches = if let Some(queue) = &self.queue {
            queue.render(p, &self.pipeline)?
        } else {
            for y in (0..p.height).step_by(rows as usize) {
                p.first_y = y;
                self.pipeline.launch(p, p.width, rows.min(p.height - y))?;
            }
            p.height.div_ceil(rows)
        };
        self.device.sync()?;
        let trace = start.elapsed().as_secs_f64();
        let start = Instant::now();
        let final_color = if let Some(d) = &self.oidn {
            if let Some(pass) = &self.spatial {
                pass.prepare(*p)?;
                self.device.sync()?;
            }
            let buffer = d.filter()?;
            self.device.sync()?;
            buffer
        } else if let Some(d) = &self.denoiser {
            let buffer = d.filter(&self.color, &self.albedo, &self.normal)?;
            self.device.sync()?;
            buffer
        } else {
            &self.color
        };
        let denoise = start.elapsed().as_secs_f64();
        let start = Instant::now();
        let mut counts = vec![0u16; n];
        self.counts.read(&mut counts)?;
        if let Some(stats) = reuse.as_mut() {
            stats.hit_fraction =
                counts.iter().filter(|&&s| s & 0x8000 != 0).count() as f64 / n as f64;
        }
        let distribution = queue::distribution(&counts, p.samples)?;
        let samples_per_pixel = distribution.mean;
        let readback = start.elapsed().as_secs_f64();
        Ok((
            final_color,
            Timings {
                acceleration,
                operation,
                trace,
                denoise,
                readback,
                samples_per_pixel,
                distribution,
                batches,
                reuse,
                temporal: None,
            },
            *p,
        ))
    }
}

#[cfg(test)]
mod tests {
    unsafe extern "C" {
        fn rg_sample(pixel: u32, index: u32, out: *mut f32);
    }

    #[test]
    fn neighbouring_pixels_use_disjoint_stratified_blocks() {
        unsafe extern "C" {
            fn rg_grid_sample(
                x: u32,
                y: u32,
                bits: u32,
                shift: u32,
                seed: u32,
                index: u32,
                out: *mut f32,
            );
        }
        for bits in 1..=4 {
            let size = 1u32 << bits;
            for shift in [2, 3, 4, 5, 6, 8, 12] {
                let cap = 1u32 << shift;
                let cells = (size * size * cap) as usize;
                let mut image = vec![0u8; cells];
                let mut columns = vec![0u8; cap as usize];
                let mut times = vec![0u8; cap as usize];
                let low = 1usize << (shift / 2);
                for y in 80..80 + size {
                    for x in 64..64 + size {
                        columns.fill(0);
                        times.fill(0);
                        for n in 0..cap {
                            let mut v = [0f32; 6];
                            // SAFETY: The probe writes six f32 components.
                            unsafe { rg_grid_sample(x, y, bits, shift, 87, n, v.as_mut_ptr()) };
                            assert!(v.iter().all(|u| *u > 0. && *u < 1.));
                            let [_, _, _, a, b, t] = v;
                            times[(t * cap as f32) as usize] += 1;
                            let bin = |w: usize, h: usize| {
                                (a * w as f32) as usize * h + (b * h as f32) as usize
                            };
                            columns[bin(low, cap as usize / low)] += 1;
                            image[bin(low * size as usize, cells / (low * size as usize))] += 1;
                        }
                        assert!(columns.iter().all(|v| *v == 1));
                        assert!(times.iter().all(|v| *v == 1));
                    }
                }
                assert!(image.iter().all(|v| *v == 1));
            }
        }
    }

    #[test]
    fn digital_net_stratifies_pairs_and_decorrelates_light_choices() {
        let mut squared = 0.;
        let seeds = 4096;
        for seed in 0..seeds {
            let mut bins = [0u64; 4];
            let mut corr = 0.;
            for index in 0..64 {
                let mut values = [0f32; 3];
                // SAFETY: rg_sample initializes exactly three floats.
                unsafe { rg_sample(seed, index, values.as_mut_ptr()) };
                assert!(values.iter().all(|v| *v > 0. && *v < 1.));
                let [x, _, z] = values;
                let [a, b, c] = values.map(|v| (v * 64.) as usize);
                for (bits, k) in bins.iter_mut().zip([a, b, c, (a / 8) * 8 + b / 8]) {
                    *bits |= 1 << k;
                }
                corr += 12. * (x - 0.5) * (z - 0.5) / 64.;
            }
            assert_eq!(bins, [u64::MAX; 4], "seed {seed}");
            squared += corr * corr;
        }
        let rms = (squared / seeds as f32).sqrt();
        assert!(rms < 0.18, "Sample dimensions correlate. RMS {rms}");
    }
}
