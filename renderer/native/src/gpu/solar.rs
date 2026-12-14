//! Splitting the direct solar disc keeps a very small reflected light from
//! being rejected as an outlier by a spatial filter. Only independently
//! classified coverage pays for a second, short path integral.
use super::{
    Device, Params,
    pipeline::{DISC_PTX, Pipeline, SOLAR_PTX},
};
use anyhow::{Result, ensure};
use serde::Serialize;

#[path = "disc.rs"]
mod disc;

#[derive(Clone, Copy, Serialize)]
pub(super) struct Focus {
    pilot: u32,
    base: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    search: Option<disc::Search>,
}
pub(super) fn focus(limit: u32) -> Option<Focus> {
    (limit > 2048).then_some(Focus {
        pilot: disc::PILOT,
        base: disc::BASE,
        search: disc::SEARCH,
    })
}
pub(super) fn program(config: Option<Focus>) -> &'static [u8] {
    if config.is_some() {
        DISC_PTX
    } else {
        SOLAR_PTX
    }
}

const MARK: u16 = 0x4000;
// Even a full-width 8K row at the highest probe setting fits one launch.
const LIMIT: u32 = 16 * 1024 * 1024;

#[derive(Default, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(super) struct Stats {
    pub pixels: u64,
    pub focused: u64,
    pub camera_samples: u64,
    // Preserve each exposure separately. The search cost depends on
    // coverage before the central and neighbouring records are summed.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub exposure_pixels: Vec<u32>,
    // A temporal delivery can pay for several independent lists. Report
    // these explicitly because their last, partial batches cannot be merged.
    pub pilot_batches: u32,
    pub batches: u32,
    pub seconds: f64,
}
impl Stats {
    pub fn add(&mut self, other: Self) {
        self.pixels += other.pixels;
        self.focused += other.focused;
        self.camera_samples += other.camera_samples;
        self.exposure_pixels.extend(other.exposure_pixels);
        self.pilot_batches += other.pilot_batches;
        self.batches += other.batches;
        self.seconds += other.seconds;
    }
}

pub(super) struct Solar<'a> {
    pipeline: Pipeline<'a>,
    disc: Option<disc::Disc<'a>>,
}

// Strip the classification bit from the host copy of the sample histogram.
// The GPU copy is still used by the supplementary pass. Include every marked
// pixel in exactly one launch even on a long shot or a tiny, distant ball.
fn stripes(
    counts: &mut [u16],
    width: u32,
    samples: u32,
    limit: u32,
) -> Result<(u64, Vec<(u32, u32)>)> {
    ensure!(
        width > 0
            && samples > 0
            && width <= limit / samples
            && counts.len().is_multiple_of(width as usize),
        "Invalid solar pass dimensions"
    );
    let maximum = limit / samples;
    let (mut pixels, mut pending) = (0u64, 0u32);
    let (mut first, mut end) = (0u32, 0u32);
    let mut launches = Vec::new();
    for (y, row) in counts.chunks_exact_mut(width as usize).enumerate() {
        let mut selected = 0;
        for count in row {
            if *count & MARK != 0 {
                *count &= !MARK;
                selected += 1;
            }
        }
        if selected == 0 {
            continue;
        }
        if pending + selected > maximum {
            launches.push((first, end - first));
            pending = 0;
        }
        if pending == 0 {
            first = y as u32;
        }
        end = y as u32 + 1;
        pending += selected;
        pixels += u64::from(selected);
    }
    if pending > 0 {
        launches.push((first, end - first));
    }
    Ok((pixels, launches))
}

impl<'a> Solar<'a> {
    pub fn new(device: &'a Device, motion: bool, config: Option<Focus>) -> Result<Self> {
        Ok(Self {
            pipeline: Pipeline::new::<Params>(device, motion, program(config), 0)?.0,
            disc: config.map(|_| disc::Disc::new(device)).transpose()?,
        })
    }

    pub fn add_to(
        &self,
        device: &Device,
        mut p: Params,
        color: u64,
        counts: &mut [u16],
    ) -> Result<Stats> {
        let start = std::time::Instant::now();
        ensure!(
            p.joint == 0
                && p.tile_shift == 0
                && p.adaptive == 1
                && p.width as usize * p.height as usize == counts.len(),
            "Unsupported solar sample layout"
        );
        p.color = color;
        if let Some(disc) = &self.disc {
            let mut stats = disc.apply(device, &self.pipeline, p, counts)?;
            stats.seconds = start.elapsed().as_secs_f64();
            return Ok(stats);
        }
        let (pixels, launches) = stripes(counts, p.width, p.solar, LIMIT)?;
        let batches = launches.len() as u32;
        for (start, height) in launches {
            p.first_y = start;
            self.pipeline.launch(&p, p.width, height)?;
        }
        device.sync()?;
        Ok(Stats {
            pixels,
            focused: 0,
            pilot_batches: 0,
            camera_samples: pixels * u64::from(p.solar),
            exposure_pixels: Vec::new(),
            batches,
            seconds: start.elapsed().as_secs_f64(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_selected_rows_are_launched_once() {
        for mask in 0u32..1 << 12 {
            let mut bins: Vec<_> = (0..12)
                .map(|p| if mask & (1 << p) != 0 { MARK | 32 } else { 8 })
                .collect();
            let (total, ranges) = stripes(&mut bins, 3, 4, 16).unwrap();
            assert_eq!(total, u64::from(mask.count_ones()));
            let mut coverage = [0u32; 12];
            for (row, height) in ranges {
                let mut n = 0;
                for i in row * 3..(row + height) * 3 {
                    coverage[i as usize] += 1;
                    n += (mask >> i) & 1;
                }
                assert!((1..=4).contains(&n));
            }
            for (i, &sample) in bins.iter().enumerate() {
                if mask & (1 << i) != 0 {
                    assert_eq!((coverage[i], sample), (1, 32));
                } else {
                    assert_eq!(sample, 8);
                }
            }
        }
    }

    #[test]
    fn checks_batch_limits_and_separate_exposure_costs() {
        assert!(stripes(&mut [8; 4], 4, 128, 511).is_err());
        assert!(stripes(&mut [8; 5], 4, 128, 512).is_err());
        let mut row = vec![MARK | 4096; 8192];
        assert_eq!(
            stripes(&mut row, 8192, 2048, LIMIT).unwrap(),
            (8192, vec![(0, 1)])
        );
        assert!(row.iter().all(|&x| x == 4096));
        let one = Stats {
            pixels: 35,
            focused: 0,
            pilot_batches: 0,
            camera_samples: 35 * 128,
            batches: 1,
            seconds: 0.25,
            exposure_pixels: vec![35],
        };
        let mut window = Stats::default();
        for _ in 0..3 {
            window.add(one.clone());
        }
        assert_eq!(window.exposure_pixels, [35, 35, 35]);
        assert_eq!(
            (
                window.pixels,
                window.camera_samples,
                window.batches,
                window.seconds
            ),
            (105, 105 * 128, 3, 0.75)
        );
    }
}
