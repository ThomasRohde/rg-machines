//! Experimental continuation queues. Each thread still owns exactly one
//! pixel, including its running sum and variance. Only the unfinished pixel
//! indices are shuffled. No floating point operation depends on list order.
use super::{Device, Params, Pipeline, device::Buffer};
use crate::scene::{Job, Mode, Schedule};
use anyhow::{Result, ensure};
use bytemuck::{Pod, Zeroable};
use serde::Serialize;

const WORK: u32 = 6_000_000;
const GROUP: usize = 32;

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub(super) struct Pass {
    active: u64,
    next: u64,
    size: u64,
    moments: u64,
    start: u32,
    end: u32,
}
const _: () = assert!(size_of::<Pass>() == 40);

impl Pass {
    /// The supplementary disc shader uses these slots independently
    /// after every continuation of the main camera walk has finished.
    pub(super) fn disc(
        active: u64,
        next: u64,
        size: u64,
        moments: u64,
        start: u32,
        end: u32,
    ) -> Self {
        Self {
            active,
            next,
            size,
            moments,
            start,
            end,
        }
    }
}

pub(super) struct Queue<'a> {
    slots: [Buffer<'a>; 2],
    size: Buffer<'a>,
    moments: Buffer<'a>,
    pub rows: u32,
    pub step: u32,
}

fn block(width: u32, height: u32, cap: u32, mode: Mode, schedule: Schedule) -> (u32, u32) {
    // At the usual background cap most paths can retire in the first
    // stripe. Limit large user overrides to preserve launch parallelism.
    let step = match schedule {
        Schedule::Aligned => cap.div_ceil(4).min(48),
        Schedule::Sparse => (3 * cap).div_ceil(16).min(48),
        _ => cap.min(if mode == Mode::Production { 8 } else { 16 }),
    };
    ((WORK / (width * step)).clamp(1, height), step)
}

impl<'a> Queue<'a> {
    pub fn new(device: &'a Device, job: &Job) -> Result<Self> {
        let (rows, step) = block(
            job.width,
            job.height,
            job.samples,
            job.mode,
            job.experiment.schedule(),
        );
        let capacity = (rows * job.width) as usize;
        let slot = || device.alloc(capacity * size_of::<u32>());
        Ok(Self {
            slots: [slot()?, slot()?],
            size: device.alloc(size_of::<u32>())?,
            moments: device.alloc(capacity * size_of::<[f32; 2]>())?,
            rows,
            step,
        })
    }

    pub fn render(&self, params: &mut Params, pipeline: &Pipeline) -> Result<(u32, u64)> {
        let mut batches = 0;
        let mut continued = 0u64;
        for y in (0..params.height).step_by(self.rows as usize) {
            params.first_y = y;
            let h = self.rows.min(params.height - y);
            let mut active = h * params.width;
            let mut input = 0;
            let mut start = 0;
            while active != 0 {
                let end = (start + self.step).min(params.samples);
                let last = end == params.samples;
                params.pass = Pass {
                    active: self.slots[input].addr,
                    next: self.slots[1 - input].addr,
                    size: self.size.addr,
                    moments: self.moments.addr,
                    start,
                    end,
                };
                if !last {
                    self.size.write(&[0u32])?;
                }
                if start == 0 {
                    pipeline.launch(params, params.width, h)?;
                } else {
                    pipeline.launch(params, active, 1)?;
                }
                batches += 1;
                if last {
                    break;
                }
                // A stream-ordered, four-byte synchronous read is the only
                // CPU dependency of each queue step. It is included in trace.
                let mut count = [0u32];
                self.size.read(&mut count)?;
                ensure!(count[0] <= active, "More pending pixels than launched");
                active = count[0];
                continued += u64::from(active);
                input = 1 - input;
                start = end;
            }
        }
        Ok((batches, continued))
    }
}

/// A row-major model of lockstep loop waste, independent of physical launch
/// ordering. This is not a measurement of SM occupancy or ray divergence.
#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub(super) struct Distribution {
    minimum: u32,
    median: u32,
    p95: u32,
    maximum: u32,
    at_cap: f64,
    row_efficiency: f64,
    pub mean: f64,
}

pub(super) fn distribution(
    counts: &[u16],
    cap: u32,
    step: u32,
    continued: u64,
) -> Result<Distribution> {
    let mut bins = [0u32; 4097];
    let mut samples = 0u64;
    let mut lockstep = 0u64;
    ensure!(
        !counts.is_empty()
            && counts.len().is_multiple_of(GROUP)
            && cap <= 4096
            && (1..=cap).contains(&step),
        "Sample histogram dimensions"
    );
    for lane in counts.as_chunks::<GROUP>().0 {
        let mut longest = 0;
        for &s in lane {
            let n = (s & 0x7fff) as usize;
            ensure!(
                n != 0 && n <= cap as usize,
                "Invalid device sample count {n} of {cap}"
            );
            bins[n] += 1;
            samples += n as u64;
            longest = longest.max(n);
        }
        lockstep += (longest * GROUP) as u64;
    }
    // Audit dispatch counts independently from the per-pixel histogram.
    // A pixel retiring exactly at a step boundary is never enqueued again.
    let expected: u64 = bins[1..=cap as usize]
        .iter()
        .enumerate()
        .map(|(i, &n)| u64::from(n) * u64::from(i as u32 / step))
        .sum();
    ensure!(
        continued == expected,
        "Unexpected number of resumed pixels: {continued} vs {expected}"
    );
    let count = counts.len() as u32;
    let percentile = |p: u32| {
        let rank = (u64::from(count) * u64::from(p)).div_ceil(100) as u32;
        let mut total = 0;
        for (i, &n) in bins.iter().enumerate() {
            total += n;
            if total >= rank.max(1) {
                return i as u32;
            }
        }
        unreachable!()
    };
    Ok(Distribution {
        minimum: percentile(0),
        median: percentile(50),
        p95: percentile(95),
        maximum: percentile(100),
        at_cap: f64::from(bins[cap as usize]) / f64::from(count),
        mean: samples as f64 / f64::from(count),
        row_efficiency: samples as f64 / lockstep as f64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stripes_are_bounded_and_cover_odd_final_steps() {
        for (w, h) in [
            (160, 90),
            (640, 360),
            (1920, 1080),
            (3840, 2160),
            (7680, 4320),
        ] {
            for mode in [Mode::Cinematic, Mode::Production] {
                for scheme in [Schedule::Standard, Schedule::Aligned, Schedule::Sparse] {
                    for cap in [1, 4, 8, 12, 16, 17, 31, 48, 96, 257, 4096] {
                        let (rows, step) = block(w, h, cap, mode, scheme);
                        assert!((1..=cap.min(48)).contains(&step));
                        assert!(rows * w * step <= WORK);
                        let mut area = 0u64;
                        for y in (0..h).step_by(rows as usize) {
                            let height = rows.min(h - y);
                            for start in (0..cap).step_by(step as usize) {
                                area += u64::from(height * w * step.min(cap - start));
                            }
                        }
                        assert_eq!(area, u64::from(h * w) * u64::from(cap));
                    }
                }
            }
        }
    }

    #[test]
    fn histogram_includes_capped_pixels_and_masks_only_cache_flag() {
        let mut v = [8u16; 64];
        v[0] = 0x8000 | 32;
        v[1..4].fill(16);
        for (step, expected) in [(8, 6), (16, 1), (24, 1), (32, 0)] {
            distribution(&v, 32, step, expected).unwrap();
            assert!(distribution(&v, 32, step, expected + 1).is_err());
        }
        assert!(distribution(&v, 32, 0, 0).is_err());
        let stats = distribution(&v, 32, 32, 0).unwrap();
        assert_eq!(
            (stats.minimum, stats.median, stats.p95, stats.maximum),
            (8, 8, 16, 32)
        );
        assert_eq!(stats.mean, 8.75);
        assert_eq!(stats.at_cap, 1. / 64.);
        assert_eq!(stats.row_efficiency, 560. / 1280.);
        v[1] = 0;
        assert!(distribution(&v, 32, 32, 0).is_err());
        v[1] = 33;
        assert!(distribution(&v, 32, 32, 0).is_err());
    }
}
