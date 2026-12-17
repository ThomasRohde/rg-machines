//! A finite, shot-local window of independent exposures. Every slot holds
//! the result BEFORE temporal filtering and a pinhole visibility guide.
//! A seek pays for up to two extra exposures. A sequential walk reuses
//! those exposures, in either direction, without carrying filter feedback.
use super::{
    Image, Params, Renderer, Timings,
    atlas::interval,
    device::{Buffer, Device},
    pipeline::{FLOW_PTX, Pipeline},
    queue::Distribution,
};
use crate::{
    motion::{Exposure, Lens, MID},
    scene::{HistoryMask, Job, Scene},
};
use anyhow::{Context, Result, ensure};
use bytemuck::{Pod, Zeroable};
use serde::Serialize;
use std::time::Instant;

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Pass {
    base: Params,
    window: u64,
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Window {
    pixels: [u64; 3],
    steps: [u64; 2],
    adjacent: [Lens; 2],
    count: u32,
    pack: u32,
}

const _: () = {
    assert!(size_of::<Pass>() == 1024);
    assert!(size_of::<Window>() == 176);
};

const BYTES_PER_PIXEL: usize = 20;

struct Slot<'a> {
    pixels: Buffer<'a>,
    index: Option<u32>,
    distribution: Option<Distribution>,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct MotionStats {
    frames: Vec<u32>,
    generated: Vec<u32>,
    // One top-level operation for each newly traced exposure. A frame
    // computed entirely from the three slots leaves both lists empty.
    operations: Vec<&'static str>,
    traced_spp: f64,
    correspondence: f64,
    filter: f64,
    coverage: f64,
}

pub(super) struct Flow<'a> {
    device: &'a Device,
    pipeline: Pipeline<'a>,
    slots: [Slot<'a>; 3],
    transforms: [Buffer<'a>; 2],
    uniform: Buffer<'a>,
    mask: HistoryMask,
}

fn samples(first: u32, last: u32, index: u32) -> Vec<u32> {
    let mut keys = vec![index];
    if index > first {
        keys.push(index - 1);
    }
    if index < last {
        keys.push(index + 1);
    }
    keys
}

// Only evict a frame that the current exposure does not need.
fn select(slots: [Option<u32>; 3], keys: &[u32], index: u32) -> usize {
    slots
        .iter()
        .position(|k| *k == Some(index))
        .unwrap_or_else(|| {
            slots
                .iter()
                .position(|s| s.is_none_or(|k| !keys.contains(&k)))
                .expect("three slots are sufficient")
        })
}

impl<'a> Flow<'a> {
    pub(super) fn new(
        device: &'a Device,
        job: &Job,
        instances: usize,
        mask: HistoryMask,
    ) -> Result<Self> {
        ensure!(
            instances < 0x00ff_ffff,
            "Too many instances for the temporal guide"
        );
        let (pipeline, _) = Pipeline::new::<Pass>(device, job.shutter > 0., FLOW_PTX, 0)
            .context("Building the motion filter")?;
        let n = (job.width * job.height) as usize;
        let slot = || -> Result<Slot<'a>> {
            Ok(Slot {
                pixels: device.alloc(n * BYTES_PER_PIXEL)?,
                index: None,
                distribution: None,
            })
        };
        let steps = || device.alloc(instances * size_of::<[f32; 8]>());
        Ok(Self {
            mask,
            device,
            pipeline,
            slots: [slot()?, slot()?, slot()?],
            transforms: [steps()?, steps()?],
            uniform: device.alloc(size_of::<Window>())?,
        })
    }
    fn launch(&self, window: Window, mut base: Params) -> Result<()> {
        self.uniform.write(&[window])?;
        base.first_y = 0;
        let pass = Pass {
            base,
            window: self.uniform.addr,
        };
        self.pipeline.launch(&pass, base.width, base.height)?;
        self.device.sync()
    }

    pub(super) fn deliver(
        &mut self,
        renderer: &mut Renderer<'a>,
        scene: &Scene,
        index: u32,
        frame: &Exposure,
    ) -> Result<Image> {
        let (first, last) = interval(&scene.job, index);
        let keys = samples(first, last, index);
        let mut stats = MotionStats {
            frames: keys.clone(),
            ..MotionStats::default()
        };
        let mut window = Window {
            count: keys.len() as u32 - 1,
            ..Window::zeroed()
        };
        let mut center = None;
        let (mut acceleration, mut trace, mut denoise, mut readback, mut batches) =
            (0., 0., 0., 0., 0);
        let mut continued_pixels = 0;
        let mut solar = renderer
            .solar
            .as_ref()
            .map(|_| super::solar::Stats::default());
        let mut operation = "reuse";
        for (i, &key) in keys.iter().enumerate() {
            let slot = select(self.slots.each_ref().map(|x| x.index), &keys, key);
            let prep = Instant::now();
            let adjacent;
            let source = if i == 0 {
                frame
            } else {
                adjacent = scene.expose(key);
                let mut motion = renderer.world.steps(frame, &adjacent);
                if scene.job.flex_count() > 0 {
                    // The last instance contains world-space deformations. It
                    // has no single rigid step mapping one exposure to another.
                    motion.last_mut().context("Missing deforming instance")?[7] = 1.;
                }
                self.transforms[i - 1].write(&motion)?;
                window.steps[i - 1] = self.transforms[i - 1].addr;
                window.adjacent[i - 1] = adjacent.lenses[MID];
                &adjacent
            };
            stats.correspondence += prep.elapsed().as_secs_f64();
            let pixels = self.slots[slot].pixels.addr;
            if self.slots[slot].index != Some(key) {
                // Force the same build at a seek and during linear playback.
                let (color, t, mut p) = renderer.exposure(scene, key, source, true)?;
                acceleration += t.acceleration;
                trace += t.trace;
                if let Some(stats) = t.solar {
                    solar.as_mut().context("Unexpected solar pass")?.add(stats);
                }
                denoise += t.denoise;
                readback += t.readback;
                batches += t.batches;
                continued_pixels += t.continued_pixels;
                operation = t.operation;
                stats.traced_spp += t.samples_per_pixel;
                let pack = Instant::now();
                p.color = color.addr;
                self.launch(
                    Window {
                        pixels: [pixels, 0, 0],
                        pack: self.mask as u32,
                        ..Window::zeroed()
                    },
                    p,
                )?;
                stats.correspondence += pack.elapsed().as_secs_f64();
                self.slots[slot].index = Some(key);
                self.slots[slot].distribution = Some(t.distribution);
                stats.generated.push(key);
                stats.operations.push(t.operation);
            }
            window.pixels[i] = pixels;
            if i == 0 {
                center = self.slots[slot].distribution;
            }
        }
        let distribution = center.context("Missing centre exposure")?;
        let start = Instant::now();
        let mut parameters = renderer.params;
        parameters.lens = frame.lenses;
        parameters.color = renderer.color.addr;
        self.launch(window, parameters)?;
        stats.filter = start.elapsed().as_secs_f64();
        let start = Instant::now();
        let n = (parameters.width * parameters.height) as usize;
        let mut used = vec![0u16; n];
        renderer.counts.read(&mut used)?;
        stats.coverage = used.iter().filter(|&&c| c != 0).count() as f64 / n as f64;
        let mut pixels = vec![[0.; 3]; n];
        renderer.color.read(&mut pixels)?;
        readback += start.elapsed().as_secs_f64();
        Ok(Image {
            pixels,
            timings: Timings {
                acceleration,
                operation,
                trace,
                denoise,
                readback,
                batches,
                continued_pixels,
                samples_per_pixel: distribution.mean,
                distribution,
                reuse: None,
                temporal: Some(stats),
                solar,
            },
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn three_slots_cover_the_requested_shot_in_any_order() {
        for n in 1..=24 {
            let first = 7;
            let last = first + n - 1;
            let mut visits = (first..=last).collect::<Vec<_>>();
            visits.extend((first..=last).rev());
            visits.extend((0..100).map(|k| first + ((19 * k + 1) % n)));
            let mut slots = [None; 3];
            let mut generated = 0;
            for (step, i) in visits.into_iter().enumerate() {
                let keys = samples(first, last, i);
                assert_eq!(keys[0], i);
                assert!(keys.len() <= 3);
                let mut unique = keys.clone();
                unique.sort_unstable();
                assert_eq!(
                    unique,
                    (first.max(i - 1)..=last.min(i + 1)).collect::<Vec<_>>()
                );
                for &k in &keys {
                    let j = select(slots, &keys, k);
                    generated += usize::from(slots[j] != Some(k));
                    slots[j] = Some(k);
                }
                assert!(keys.iter().all(|&k| slots.contains(&Some(k))));
                if step + 1 == n as usize {
                    assert_eq!(generated, n as usize);
                }
            }
        }
        assert_eq!(samples(0, 0, 0), vec![0]);
        assert_eq!(samples(0, 5, 0), vec![0, 1]);
        assert_eq!(samples(39, 45, 39), vec![39, 40]);
        assert_eq!(samples(39, 45, 45), vec![45, 44]);
    }
}
