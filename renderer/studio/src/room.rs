//! Orthogonal eight-line feedback delay network. Delays decorrelate the
//! two channels, with independent low and high frequency decay per line.
use crate::{
    RATE,
    dsp::{Low, Rng, lp, smooth},
    space::Stereo,
};

struct Delay {
    samples: Vec<f32>,
    head: usize,
    low: Low,
    lo: f32,
    hi: f32,
}
impl Delay {
    fn new(n: usize, t60: f32) -> Self {
        let lo = 10_f32.powf(-3. * n as f32 / (RATE * t60));
        Self {
            samples: vec![0.; n],
            head: 0,
            low: Low::default(),
            lo,
            hi: lo.powf(1.94),
        }
    }
    #[inline]
    fn put(&mut self, x: f32) {
        // Flush inaudible residuals here for both the diffusion stages
        // and the feedback network. Otherwise silent tails retain subnormals.
        self.samples[self.head] = if x.abs() < 1e-20 { 0. } else { x };
        self.head += 1;
        if self.head == self.samples.len() {
            self.head = 0
        }
    }
    fn allpass(&mut self, x: f32) -> f32 {
        let y = self.samples[self.head] - 0.59 * x;
        self.put(x + 0.59 * y);
        y
    }
}
fn scatter(v: &mut [f32; 8]) {
    for width in [1, 2, 4] {
        for block in v.chunks_exact_mut(2 * width) {
            for k in 0..width {
                let x = block[k];
                let y = block[k + width];
                block[k] = x + y;
                block[k + width] = x - y;
            }
        }
    }
    for x in v {
        *x *= 0.35355338
    }
}
pub fn diffuse(dry: &mut [Stereo], early: &[Stereo], large: bool, level: f32) {
    let time = if large { 0.84 } else { 0.42 };
    let delays = if large {
        [1103, 1327, 1559, 1783, 1907, 2081, 2357, 2591]
    } else {
        [571, 683, 809, 953, 1033, 1229, 1471, 1601]
    };
    let mut lines = delays.map(|n| Delay::new(n, time));
    let mut spread = [107, 191, 337, 479].map(|n| Delay::new(n, time));
    let absorb = lp(if large { 3550. } else { 4600. });
    let send = if large { 0.12 } else { 0.083 };
    for (out, e) in dry.iter_mut().zip(early) {
        let mut feed = [0.; 2];
        for i in 0..2 {
            let x = spread[i].allpass((out[i] * level + e[i] * 1.3) * send);
            feed[i] = spread[2 + i].allpass(x);
        }
        let mut v = [0.; 8];
        for (i, d) in lines.iter_mut().enumerate() {
            let x = d.samples[d.head];
            let lo = d.low.tick(x, absorb);
            if lo.abs() < 1e-20 {
                d.low.0 = 0.;
            }
            v[i] = lo * d.lo + (x - lo) * d.hi;
        }
        out[0] += e[0] + 0.52 * (v[0] - v[2] + v[5] - v[7]);
        out[1] += e[1] + 0.52 * (v[1] + v[3] - v[4] - v[6]);
        scatter(&mut v);
        for (i, d) in lines.iter_mut().enumerate() {
            let x = v[i] + feed[i % 2] * [1., -1., -1., 1., 1., 1., -1., -1.][i];
            d.put(x);
        }
    }
}
/// Quiet correlated air plus two diffuse components. No captured loop. Added
/// *after* programme gain so silent takes cannot boost their own background.
pub fn tone(out: &mut [Stereo], large: bool, amount: f32, seed: u32) {
    if amount == 0. {
        return;
    }
    let mut rng = Rng::new(seed ^ 0x309a622d);
    let mut bands = [[Low::default(); 5]; 3];
    let mut drift = Low::default();
    let poles = [53., 145., 440., 1300., 3900.].map(lp);
    let gain = amount * if large { 0.015 } else { 0.012 };
    for (j, pair) in out.iter_mut().enumerate() {
        let mut field = [0.; 3];
        for (k, bank) in bands.iter_mut().enumerate() {
            let x = rng.noise();
            let [sub, body, air, mid, hiss] = std::array::from_fn(|i| bank[i].tick(x, poles[i]));
            field[k] =
                2.4 * (body - sub) + 1.2 * (air - body) + 0.48 * (mid - air) + 0.13 * (hiss - mid);
        }
        let f = 1. + drift.tick(rng.noise(), 0.00006) * 24.;
        let g = smooth(j as f32 / 3500.) * gain * f.clamp(0.78, 1.16);
        pair[0] += g * (field[0] + field[1] * 0.64);
        pair[1] += g * (field[0] + field[2] * 0.64);
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lossless_scatter() {
        let mut v = [1., -7., 2., 0.2, 0.1, 3., 0.8, -1.];
        let a: f32 = v.iter().map(|x| x * x).sum();
        scatter(&mut v);
        let b: f32 = v.iter().map(|x| x * x).sum();
        assert!((a - b).abs() < 0.0001)
    }
    #[test]
    fn room_has_tail_without_background() {
        let mut x = vec![[0.; 2]; 96000];
        x[0] = [1.; 2];
        diffuse(&mut x, &vec![[0.; 2]; 96000], true, 1.);
        assert!(x[8000..12000].iter().any(|a| a[0].abs() > 0.0001));
        assert!(x[90000..].iter().all(|a| a[0].abs() < 0.00001));
    }
}
