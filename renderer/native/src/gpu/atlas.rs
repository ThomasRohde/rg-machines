//! Optional diffuse-light reuse. Two pinhole grids bracket the requested
//! frame in its own shot. They contain irradiance divided by pi, not a
//! previous beauty image. A seek computes the same two grids as playback.
use super::{Device, Params, Pipeline, World, device::Buffer};
use crate::{
    geometry::Geometry,
    motion::{Lens, MID},
    scene::{Job, Scene},
};
use anyhow::Result;
use bytemuck::{Pod, Zeroable};
use glam::Vec3;
use serde::Serialize;

const STEP: u32 = 8;
const SPACING: u32 = 6;
const GRID_SAMPLES: u32 = 48;
const RECORD_BYTES: usize = 48;

#[derive(Copy, Clone, Pod, Zeroable)]
#[repr(C)]
struct Grid {
    lens: Lens,
    records: u64,
    weight: f32,
    pad: u32,
}

#[derive(Copy, Clone, Pod, Zeroable)]
#[repr(C)]
pub(super) struct History {
    grids: [Grid; 2],
    bounds: u64,
    count: u32,
    build: u32,
    width: u32,
    height: u32,
}
const _: () = assert!(size_of::<History>() == 184);

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub(super) struct ReuseStats {
    pub frames: Vec<u32>,
    pub generated: u32,
    pub precompute: f64,
    pub hit_fraction: f64,
    pub grid_samples: u32,
    pub dimensions: [u32; 2],
}

struct Slot<'a> {
    index: Option<u32>,
    records: Buffer<'a>,
    view: Lens,
}

pub(super) struct Cache<'a> {
    slots: [Slot<'a>; 2],
    radii: Vec<f32>,
    bounds: Buffer<'a>,
    width: u32,
    height: u32,
}

fn anchors(first: u32, last: u32, index: u32) -> [u32; 2] {
    let a = first + (index - first) / STEP * STEP;
    [a, if index == a { a } else { last.min(a + STEP) }]
}

// Use the same inequality as the actual edit, including fractions of a tick
// on either side of integer frame numbers.
pub(super) fn interval(job: &Job, index: u32) -> (u32, u32) {
    if job.at.is_some() {
        return (0, 0);
    }
    let shot = job.shot(job.time(index));
    let frame_at = |t: f64| {
        let mut i = (t * f64::from(job.rate) / job.speed) as u32;
        while i > 0 && job.time(i - 1) >= t {
            i -= 1;
        }
        while job.time(i) < t {
            i += 1;
        }
        i
    };
    (frame_at(shot.t), frame_at(shot.end) - 1)
}

impl<'a> Cache<'a> {
    pub fn new(device: &'a Device, geometry: &Geometry, job: &Job) -> Result<Self> {
        let mut radii = vec![0f32; job.keys.len()];
        for mesh in &geometry.meshes {
            if let Some(i) = mesh.binding {
                radii[i] = mesh
                    .vertices
                    .iter()
                    .map(|v| v.position.length())
                    .fold(radii[i], f32::max);
            }
        }
        let width = job.width.div_ceil(SPACING);
        let height = job.height.div_ceil(SPACING);
        let slot = || -> Result<Slot<'a>> {
            Ok(Slot {
                records: device.alloc((width * height) as usize * RECORD_BYTES)?,
                index: None,
                view: Lens::zeroed(),
            })
        };
        let bounds = device.alloc(radii.len() * size_of::<[f32; 4]>())?;
        Ok(Self {
            slots: [slot()?, slot()?],
            radii,
            bounds,
            width,
            height,
        })
    }

    // A conservative swept sphere for every recorded root. Include every
    // pose tick between the two adjacent anchors and a one-frame shutter
    // margin. No diffuse reuse close to a moving contact or a pivot.
    fn exclude(&self, scene: &Scene, k: u32) -> Vec<[f32; 4]> {
        let job = &scene.job;
        // A replay can rewind at the cut. Only take the swept region from
        // the current shot, where the time map is monotone including holds.
        let shot = job.shot(job.time(k));
        let tick = |i| job.source_time(shot, job.time(i).clamp(shot.t, shot.end)) * job.fps;
        let begin = tick(k.saturating_sub(STEP + 1)).floor() as usize;
        let end = tick(k + STEP + 1).ceil() as usize;
        let n = self.radii.len();
        let limit = scene.poses.len() / n - 1;
        self.radii
            .iter()
            .enumerate()
            .map(|(i, radius)| {
                let mut min = Vec3::splat(f32::INFINITY);
                let mut max = -min;
                for tick in begin.min(limit)..=end.min(limit) {
                    let p = Vec3::from_slice(&scene.poses[tick * n + i]);
                    min = min.min(p);
                    max = max.max(p);
                }
                let r = 0.5 * max.distance(min) + radius + 0.009;
                ((max + min) * 0.5).extend(r * r).to_array()
            })
            .collect()
    }

    pub fn prepare(
        &mut self,
        world: &mut World<'a>,
        pipeline: &Pipeline<'a>,
        device: &Device,
        params: &mut Params,
        scene: &Scene,
        index: u32,
    ) -> Result<ReuseStats> {
        let start = std::time::Instant::now();
        let (first, last) = interval(&scene.job, index);
        let keys = anchors(first, last, index);
        let blend = if keys[0] == keys[1] {
            0.
        } else {
            (index - keys[0]) as f32 / (keys[1] - keys[0]) as f32
        };
        let mut stats = ReuseStats {
            grid_samples: GRID_SAMPLES,
            dimensions: [self.width, self.height],
            ..ReuseStats::default()
        };
        params.history = History {
            width: self.width,
            height: self.height,
            ..History::zeroed()
        };
        for (i, key) in keys.into_iter().enumerate() {
            if i == 1 && blend == 0. {
                break;
            }
            stats.frames.push(key);
            let cached = self.slots.iter().position(|s| s.index == Some(key));
            let slot = cached.unwrap_or_else(|| {
                self.slots
                    .iter()
                    .position(|s| s.index.is_none_or(|k| !keys.contains(&k)))
                    .unwrap()
            });
            if cached.is_none() {
                let bounds = self.exclude(scene, key);
                self.bounds.write(&bounds)?;
                let frame = scene.expose(key);
                world.update(&frame, true)?;
                let mut launch = *params;
                launch.world = world.handle();
                launch.lens = frame.lenses;
                launch.samples = GRID_SAMPLES;
                launch.seed ^= key.wrapping_mul(0x9e3779b9);
                launch.history.build = 1;
                launch.history.bounds = self.bounds.addr;
                launch.history.count = bounds.len() as u32;
                launch.history.grids[0].records = self.slots[slot].records.addr;
                let rows = (2_000_000 / (self.width * GRID_SAMPLES)).max(1);
                for y in (0..self.height).step_by(rows as usize) {
                    launch.first_y = y;
                    pipeline.launch(&launch, self.width, rows.min(self.height - y))?;
                }
                device.sync()?;
                self.slots[slot].view = frame.lenses[MID];
                self.slots[slot].index = Some(key);
                stats.generated += 1;
            }
            params.history.grids[i] = Grid {
                records: self.slots[slot].records.addr,
                lens: self.slots[slot].view,
                weight: if i == 0 { 1. - blend } else { blend },
                pad: 0,
            };
        }
        stats.precompute = start.elapsed().as_secs_f64();
        Ok(stats)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn history_never_depends_on_seek_order_or_goes_beyond_a_cut() {
        for (first, last) in [(0, 38), (39, 45), (46, 53), (54, 119), (9, 9)] {
            for i in (first..=last).rev() {
                let [a, b] = anchors(first, last, i);
                assert!(first <= a && a <= i && i <= b && b <= last);
                assert!(b - a <= STEP);
                assert_eq!(anchors(first, last, a), [a, a]);
            }
        }
        assert_eq!(anchors(39, 45, 41), [39, 45]);
        assert_eq!(anchors(54, 119, 63), [62, 70]);
    }
}
