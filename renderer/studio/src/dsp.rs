//! Elementary building blocks shared by contact, mechanism and spatial DSP.
use crate::RATE;
use std::f32::consts::TAU;

pub fn seed(id: &str) -> u32 {
    id.bytes()
        .fold(0x811c9dc5, |h, x| (h ^ x as u32).wrapping_mul(0x01000193))
}
pub struct Rng(u32);
impl Rng {
    pub fn new(seed: u32) -> Self {
        let mut x = seed.wrapping_add(0x9e3779b9);
        x = (x ^ (x >> 16)).wrapping_mul(0x7feb352d);
        x = (x ^ (x >> 15)).wrapping_mul(0x846ca68b);
        Self((x ^ (x >> 16)).max(1))
    }
    #[inline]
    pub fn unit(&mut self) -> f32 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        (x >> 8) as f32 * (1. / 16_777_216.)
    }
    #[inline]
    pub fn noise(&mut self) -> f32 {
        self.unit() * 2. - 1.
    }
}

/// Resonator with unity peak impulse-response envelope. Double precision
/// poles keep low modes stable. T60 is seconds to -60 dB in amplitude.
#[derive(Clone, Copy, Default)]
pub struct Mode {
    a: f64,
    b: f64,
    k: f64,
    y: f64,
    z: f64,
}
impl Mode {
    pub fn new(hz: f32, t60: f32, amp: f32) -> Self {
        if !(15.0..RATE * 0.46).contains(&hz) || t60 <= 0. {
            return Self::default();
        }
        let loss = (-std::f64::consts::LN_10 * 3. / (RATE * t60) as f64).exp();
        let (s, c) = (std::f64::consts::TAU * hz as f64 / RATE as f64).sin_cos();
        Self {
            a: 2. * loss * c,
            b: -loss * loss,
            k: s * amp as f64,
            y: 0.,
            z: 0.,
        }
    }
    #[inline]
    pub fn tick(&mut self, x: f32) -> f32 {
        let y = self.k * x as f64 + self.a * self.y + self.b * self.z;
        self.z = self.y;
        self.y = y;
        y as f32
    }
}
pub fn ring(out: &mut [f32], freq: f32, t60: f32, amp: f32) {
    let mut mode = Mode::new(freq, t60, amp);
    if mode.k == 0. {
        return;
    }
    let n = out.len().min((RATE * t60 * 1.35) as usize);
    let mut x = 1.;
    for v in &mut out[..n] {
        *v += mode.tick(x);
        x = 0.;
    }
}
#[derive(Default, Clone, Copy)]
pub struct Low(pub f32);
impl Low {
    #[inline]
    pub fn tick(&mut self, x: f32, k: f32) -> f32 {
        self.0 += k * (x - self.0);
        self.0
    }
}
#[inline]
pub fn lp(hz: f32) -> f32 {
    1. - (-TAU * hz / RATE).exp()
}
#[inline]
pub fn smooth(t: f32) -> f32 {
    let x = t.clamp(0., 1.);
    x * x * (3. - 2. * x)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn decay_and_band_limit() {
        let mut wave = vec![0.; 48000];
        ring(&mut wave, 24000., 1., 1.);
        assert!(wave.iter().all(|x| *x == 0.));
        ring(&mut wave, 100., 0.5, 1.);
        assert!((wave[24119] / wave[119] - 0.001).abs() < 0.000001);
    }
}
