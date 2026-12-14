//! Concentrate a second camera integral at a moving sun reflection.
//! Count every pilot ray. Exclude them from the estimate. Both classes
//! start the same pixel sequence at zero with a nonzero sample budget.
use super::{LIMIT, MARK, Stats};
use crate::gpu::{
    Params,
    device::{Buffer, Device},
    pipeline::Pipeline,
    queue::Pass,
};
use anyhow::{Result, ensure};
use serde::Serialize;

pub(super) const PILOT: u32 = 32;
pub(super) const BASE: u32 = 128;
const BUNDLE: u32 = 32;
const CAPACITY: u32 = 65_536;
// A slow or large reflection is easy to find, even with 32 tests.
// Small glass in motion can smear the reflection over its entire
// silhouette. Search longer when it fits a fixed budget. Count just the
// lens mask for this shutter, never the light samples or a previous frame.
#[derive(Clone, Copy, Serialize)]
pub(super) struct Search {
    budget: u32,
    maximum: u32,
}
const EXTENDED: Search = Search {
    budget: 1 << 22,
    maximum: 1024,
};
pub(super) const SEARCH: Option<Search> = if cfg!(feature = "extended-search") {
    Some(EXTENDED)
} else {
    None
};
const _: () = assert!(CAPACITY * (PILOT + BASE) <= LIMIT);
const _: () = assert!(EXTENDED.budget + CAPACITY * BASE <= LIMIT);

impl Search {
    fn pilot(self, pixels: u32) -> u32 {
        // Stop at a complete dyadic stratum of the scrambled Sobol net.
        let available = self.budget / pixels.max(1);
        1 << available.clamp(PILOT, self.maximum).ilog2()
    }
}

pub(super) struct Disc<'a> {
    input: Buffer<'a>,
    selected: Buffer<'a>,
    size: Buffer<'a>,
    partials: Buffer<'a>,
}

fn samples(covered: u64, selected: u64, limit: u32, pilot: u32) -> u64 {
    covered * u64::from(pilot)
        + (covered - selected) * u64::from(BASE)
        + selected * u64::from(limit)
}

fn gather(counts: &mut [u16], first: usize, indices: &mut Vec<u32>) -> usize {
    indices.clear();
    for (i, c) in counts.iter_mut().enumerate().skip(first) {
        if *c & MARK != 0 {
            *c &= !MARK;
            indices.push(i as u32);
            if indices.len() == CAPACITY as usize {
                return i + 1;
            }
        }
    }
    counts.len()
}

impl<'a> Disc<'a> {
    pub(super) fn new(device: &'a Device) -> Result<Self> {
        let list = || device.alloc(CAPACITY as usize * size_of::<u32>());
        Ok(Self {
            input: list()?,
            selected: list()?,
            size: device.alloc(size_of::<u32>())?,
            partials: device.alloc((LIMIT / BUNDLE) as usize * size_of::<[f32; 2]>())?,
        })
    }

    pub(super) fn apply(
        &self,
        device: &Device,
        pipeline: &Pipeline<'_>,
        mut p: Params,
        counts: &mut [u16],
    ) -> Result<Stats> {
        let limit = p.solar;
        // The small budget is also used in a paired conservation test.
        ensure!(
            matches!(limit, BASE | 4096 | 16384 | 65536) && counts.len() <= u32::MAX as usize,
            "Unsupported concentrated solar pass"
        );
        let mut stats = Stats::default();
        let pilot = if let Some(policy) = SEARCH {
            let pixels = counts.iter().filter(|&&c| c & MARK != 0).count() as u32;
            stats.exposure_pixels.push(pixels);
            policy.pilot(pixels)
        } else {
            PILOT
        };
        let mut batch = Vec::with_capacity(CAPACITY as usize);
        let mut cursor = 0;
        while cursor < counts.len() {
            cursor = gather(counts, cursor, &mut batch);
            if batch.is_empty() {
                break;
            }
            let pixels = batch.len() as u32;
            self.input.write(&batch)?;
            self.size.write(&[0u32])?;
            let pass = |stage, count| {
                Pass::disc(
                    self.input.addr,
                    self.selected.addr,
                    self.size.addr,
                    self.partials.addr,
                    stage,
                    count,
                )
            };
            p.first_y = 0;
            p.solar = BASE;
            ensure!(
                pixels * (pilot + BASE) <= LIMIT,
                "Solar list exceeds launch budget"
            );
            p.pass = pass(0, pilot);
            pipeline.launch(&p, pixels, 1)?;
            let mut selected = [0u32];
            self.size.read(&mut selected)?;
            let active = selected[0];
            ensure!(active <= pixels, "Too many disc candidates");
            stats.pixels += u64::from(pixels);
            stats.focused += u64::from(active);
            stats.pilot_batches += 1;
            stats.batches += 1;
            p.solar = limit;
            let block = LIMIT / limit;
            for first in (0..active).step_by(block as usize) {
                let rows = (active - first).min(block);
                p.first_y = first;
                p.pass = pass(1, BUNDLE);
                pipeline.launch(&p, limit / BUNDLE, rows)?;
                p.pass = pass(2, BUNDLE);
                pipeline.launch(&p, 1, rows)?;
                stats.batches += 2;
            }
        }
        device.sync()?;
        if let Some(&expected) = stats.exposure_pixels.first() {
            ensure!(u64::from(expected) == stats.pixels, "Lost a pilot pixel");
        }
        stats.camera_samples = samples(stats.pixels, stats.focused, limit, pilot);
        Ok(stats)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn longer_search_is_stateless_stratified_and_bounded() {
        let mut previous = EXTENDED.maximum;
        for pixels in 0..=2 * CAPACITY + 1 {
            let p = EXTENDED.pilot(pixels);
            assert!(p.is_power_of_two() && (PILOT..=previous).contains(&p));
            assert!(pixels.min(CAPACITY) * (p + BASE) <= LIMIT);
            assert!(p == PILOT || pixels * p <= EXTENDED.budget);
            previous = p;
        }
        for (n, pilot) in [
            (1, 1024),
            (4096, 1024),
            (4097, 512),
            (65536, 64),
            (u32::MAX, 32),
        ] {
            assert_eq!(EXTENDED.pilot(n), pilot);
        }
        assert_eq!(
            samples(1024, 8, 65536, 1024),
            1024 * 1024 + 1016 * 128 + 8 * 65536
        );
    }

    #[test]
    fn bounded_lists_retain_all_candidates_and_primary_counts() {
        let mut bins: Vec<u16> = (0..4 * CAPACITY + 17)
            .map(|i| (1 + i % 4096) as u16 | if i % 3 == 0 { 0 } else { MARK })
            .collect();
        let expected: Vec<u32> = (0..bins.len() as u32).filter(|i| i % 3 != 0).collect();
        let mut combined = Vec::new();
        let mut batch = Vec::new();
        let mut first = 0;
        while first < bins.len() {
            let next = gather(&mut bins, first, &mut batch);
            assert!(next > first && batch.len() <= CAPACITY as usize);
            combined.extend_from_slice(&batch);
            first = next;
        }
        assert_eq!(combined, expected);
        assert!(
            bins.iter()
                .enumerate()
                .all(|(i, &s)| s == (1 + i % 4096) as u16)
        );
        assert_eq!(samples(7, 3, 16384, PILOT), 7 * 32 + 4 * 128 + 3 * 16384);
        assert_eq!(samples(6, 0, 65536, PILOT), 6 * (32 + 128));
        assert_eq!(samples(6, 6, 65536, PILOT), 6 * (32 + 65536));
        assert_eq!(samples(0, 0, 4096, PILOT), 0);
    }
}
