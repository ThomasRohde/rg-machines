//! Private RG Film v2 time map, shared by the independent audio and picture workers.
//! A span is affine in film time, with zero rate for a deliberate freeze.
//! Discontinuous source times are legal only at an explicit replay cut.
use anyhow::{Result, ensure};
use serde::Deserialize;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
pub enum Sound {
    Natural,
    Physical,
}

#[derive(Clone, Copy, Debug, Deserialize)]
pub struct Span {
    pub start: f64,
    pub end: f64,
    pub from: f64,
    pub to: f64,
}

impl Span {
    pub fn sample(&self, t: f64) -> f64 {
        if t <= self.start {
            self.from
        } else if t >= self.end {
            self.to
        } else {
            self.from + (self.to - self.from) * ((t - self.start) / (self.end - self.start))
        }
    }

    pub fn inverse(&self, t: f64) -> f64 {
        if t <= self.from {
            self.start
        } else if t >= self.to {
            self.end
        } else {
            self.start + (self.end - self.start) * ((t - self.from) / (self.to - self.from))
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct Timing {
    pub duration: f64,
    pub sound: Sound,
    pub spans: Vec<Span>,
}

impl Timing {
    pub fn validate(&self, duration: f64, cut: impl Fn(f64) -> bool) -> Result<()> {
        ensure!(
            self.duration > 0. && self.duration <= 240. && (1..=32768).contains(&self.spans.len()),
            "Invalid directed duration or span count"
        );
        let mut last = 0.;
        let mut source = 0.;
        for span in &self.spans {
            ensure!(
                span.start == last
                    && span.end > span.start
                    && (0.0..=duration).contains(&span.from)
                    && (span.from..=duration).contains(&span.to)
                    && span.to - span.from <= 4. * (span.end - span.start) + 1e-8
                    && ((span.from - source).abs() < 1e-8 || last > 0. && cut(last)),
                "Invalid directed time span"
            );
            last = span.end;
            source = span.to;
        }
        ensure!(
            last == self.duration && (source - duration).abs() < 1e-8,
            "Incomplete directed time map"
        );
        Ok(())
    }

    /// The centre on a cut belongs to the new shot. A shutter sample clamped
    /// to the outgoing shot's right edge still belongs to the outgoing shot.
    pub fn take_at(&self, t: f64, shot_end: f64) -> f64 {
        let i = self
            .spans
            .partition_point(|s| s.start <= t && s.start < shot_end);
        self.spans[i.saturating_sub(1)].sample(t)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn replays_are_two_sided_and_holds_are_flat() {
        let mut time = Timing {
            duration: 5.,
            sound: Sound::Physical,
            spans: vec![
                Span {
                    start: 0.,
                    end: 2.,
                    from: 0.,
                    to: 1.,
                },
                Span {
                    start: 2.,
                    end: 3.,
                    from: 1.,
                    to: 1.,
                },
                Span {
                    start: 3.,
                    end: 5.,
                    from: 0.,
                    to: 2.,
                },
            ],
        };
        assert!(time.validate(2., |_| false).is_err());
        time.validate(2., |t| t == 3.).unwrap();
        assert_eq!(time.take_at(1.5, 3.), 0.75);
        assert_eq!(time.take_at(2.5, 3.), 1.);
        assert_eq!(time.take_at(3., 3.), 1.);
        assert_eq!(time.take_at(3., 5.), 0.);
        assert_eq!(time.take_at(5., 5.), 2.);
        assert_eq!(time.spans[0].inverse(0.75), 1.5);
        time.spans[1].start = 2.1;
        assert!(time.validate(2., |_| true).is_err());
    }
}
