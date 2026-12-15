//! Small excitation primitives. A tap has both a pressure transient and
//! short resonances of the striking edge, even on a long ringing instrument.
use super::{RATE, Rng, samples};
use crate::dsp::{Low, lp, ring, smooth};
use std::f32::consts::TAU;

#[derive(Default)]
pub(super) struct Phase(f32);
impl Phase {
    #[inline]
    pub fn advance(&mut self, hz: f32) -> f32 {
        self.0 += hz / RATE;
        self.0 -= self.0.floor();
        TAU * self.0
    }
}

/// Difference of two single-pole responses, calibrated for constant noise
/// power before the final soft treble roll-off. The covariance matters when
/// the two poles get close. Input is uniform noise on [-1, 1].
pub(super) struct Band {
    low: Low,
    high: Low,
    edge: Low,
    lo: f32,
    hi: f32,
    roll: f32,
    gain: f32,
}
impl Band {
    pub fn new(lo: f32, hi: f32) -> Self {
        let roll = lp((hi * 1.65).min(10500.));
        let (lo, hi) = (lp(lo), lp(hi));
        let power = hi / (2. - hi) + lo / (2. - lo) - 2. * hi * lo / (lo + hi - lo * hi);
        Self {
            low: Low::default(),
            high: Low::default(),
            edge: Low::default(),
            lo,
            hi,
            roll,
            gain: (3. / power.max(0.00001)).sqrt(),
        }
    }

    #[inline]
    pub fn tick(&mut self, x: f32) -> f32 {
        let v = self.high.tick(x, self.hi) - self.low.tick(x, self.lo);
        self.edge.tick(v, self.roll) * self.gain
    }
}

/// A filtered burst, in seconds to -60 dB. The attack stops the first random
/// sample from making an artificial broadband discontinuity.
pub(super) fn burst(out: &mut [f32], rng: &mut Rng, band: (f32, f32), t60: f32, level: f32) {
    let mut tone = Band::new(band.0, band.1);
    let loss = (-6.907755 / (RATE * t60)).exp();
    let mut gain = level;
    let rise = (samples(t60) as f32 * 0.013).clamp(3., 66.);
    for (i, v) in out.iter_mut().take(samples(t60 * 1.27)).enumerate() {
        *v += tone.tick(rng.noise()) * gain * smooth(i as f32 / rise);
        gain *= loss;
    }
}

/// Handle the end of the score without indexing beyond a truncated attack.
pub(super) fn after(out: &mut [f32], seconds: f32) -> &mut [f32] {
    let offset = samples(seconds).min(out.len());
    &mut out[offset..]
}

pub(super) fn tap(out: &mut [f32], rng: &mut Rng, hz: f32, t60: f32, hardness: f32, gain: f32) {
    let h = hardness.clamp(0., 1.);
    let frequency = hz.clamp(68., 5400.);
    let edge = (1900. + 7300. * h, 0.008 + 0.012 * (1. - h));
    burst(
        out,
        rng,
        (frequency * 0.28, edge.0),
        edge.1,
        gain * (0.10 + 0.15 * h),
    );
    ring(out, frequency, t60, gain * 0.57);
    ring(
        out,
        frequency * 1.73,
        t60 * 0.64,
        -gain * (0.23 + 0.08 * rng.unit()),
    );
    ring(
        out,
        frequency * 3.17,
        t60 * 0.32,
        gain * h * (0.14 + 0.15 * rng.unit()),
    );
}

/// A frequency excursion that relaxes as the stored energy decays. Used for
/// nonlinear metal flexure and spring motion, never for a tuned comb's root.
pub(super) fn bend(out: &mut [f32], hz: f32, depth: f32, t60: f32, gain: f32) {
    let loss = (-6.907755 / (RATE * t60)).exp();
    let mut level = 1.;
    let mut phase = Phase::default();
    for x in out.iter_mut().take(samples(1.25 * t60)) {
        let f = hz * (1. + depth * level * level);
        *x += gain * level * phase.advance(f.min(RATE * 0.42)).sin();
        level *= loss;
    }
}

/// Follow a slowly sampled positive control with separate attack and release
/// times. No residual state remains when a long inactive span is skipped.
#[derive(Default)]
pub(super) struct Envelope(pub f32);
impl Envelope {
    #[inline]
    pub fn follow(&mut self, target: f32, rise_ms: f32, fall_ms: f32) -> f32 {
        let tau = if target > self.0 { rise_ms } else { fall_ms };
        self.0 += (target - self.0) * (1000. / RATE / tau);
        if self.0 < 1e-8 {
            self.0 = 0.;
        }
        self.0
    }
}
