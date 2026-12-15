//! Stereo master, independent of the scene renderer. One gain decision for
//! the whole programme preserves attack/decay, simultaneity and quiet rests.
use crate::{
    RATE, Scene, Stereo,
    dsp::{Rng, smooth},
    room,
};
use anyhow::{Result, ensure};
use std::{
    fs::File,
    io::{BufWriter, Write},
    path::Path,
};

#[derive(Default, Copy, Clone)]
struct Filter {
    z1: f64,
    z2: f64,
}
impl Filter {
    #[inline]
    fn tick(&mut self, x: f64, b: [f64; 3], a: [f64; 2]) -> f64 {
        let y = b[0] * x + self.z1;
        self.z1 = self.z2 + b[1] * x - a[0] * y;
        self.z2 = b[2] * x - a[1] * y;
        // A quiet tail may last minutes in a slowed edit. Once both
        // memories are below -800 dB, do not chase denormal values to zero.
        if self.z1.abs() < 1e-40 && self.z2.abs() < 1e-40 {
            self.z1 = 0.;
            self.z2 = 0.;
        }
        y
    }
}
/// ITU-R BS.1770 K weighting at 48 kHz, stereo, 400 ms windows advanced
/// by 100 ms. For very short clips use one block with the available samples.
pub fn loudness(samples: &[Stereo]) -> f64 {
    let mut shelf = [Filter::default(); 2];
    let mut high = shelf;
    let mut energy = Vec::new();
    for block in samples.chunks(4800) {
        if block.len() < 4800 && samples.len() >= 19200 {
            break;
        }
        let mut sum = 0.;
        for pair in block {
            for c in 0..2 {
                let x = shelf[c].tick(
                    pair[c] as f64,
                    [1.53512485958697, -2.69169618940638, 1.19839281085285],
                    [-1.69065929318241, 0.73248077421585],
                );
                let y = high[c].tick(x, [1., -2., 1.], [-1.99004745483398, 0.99007225036621]);
                sum += y * y;
            }
        }
        energy.push(sum / block.len() as f64);
    }
    let blocks: Vec<f64> = energy
        .windows(energy.len().clamp(1, 4))
        .map(|w| w.iter().sum::<f64>() / w.len() as f64)
        .collect();
    let mean = |limit: f64| {
        let mut n = 0;
        let mut sum = 0.;
        for x in &blocks {
            if *x > limit {
                n += 1;
                sum += x
            }
        }
        sum / n.max(1) as f64
    };
    let floor = 10_f64.powf((-70. + 0.691) * 0.1);
    let e = mean((0.1 * mean(floor)).max(floor));
    if e > 0. {
        -0.691 + 10. * e.log10()
    } else {
        -120.
    }
}
/// Four-phase reconstruction, normalized windowed sinc. Keep inter-sample
/// headroom for the AAC encode, with no attack delay.
fn true_peak(samples: &[Stereo]) -> f32 {
    const N: usize = 16;
    let mut h = [[0.; N]; 3];
    for (j, phase) in h.iter_mut().enumerate() {
        let mut sum = 0.;
        for (i, x) in phase.iter_mut().enumerate() {
            let a = (i as f64 - 7. - (j + 1) as f64 * 0.25) * std::f64::consts::PI;
            let w = a / 8.;
            *x = ((a.sin() / a) * (0.42 + 0.5 * w.cos() + 0.08 * (2. * w).cos())) as f32;
            sum += *x;
        }
        for x in phase {
            *x /= sum;
        }
    }
    let mut peak = samples.iter().flatten().fold(0_f32, |a, x| a.max(x.abs()));
    for segment in samples.windows(N) {
        for c in 0..2 {
            // The sum of absolute taps of each phase is less than 2.2.
            if segment.iter().all(|v| v[c].abs() < 0.45 * peak) {
                continue;
            }
            for phase in h {
                let mut x = 0.;
                for i in 0..N {
                    x += segment[i][c] * phase[i]
                }
                peak = peak.max(x.abs());
            }
        }
    }
    peak
}
/// Stereo-linked transient protection. Only over-threshold peaks cast a
/// short envelope. The whole take is available so we can shape the attack
/// in place, without shifting even the first excitation by a sample.
fn protect(samples: &mut [Stereo], gain: f32) {
    const STRIDE: usize = 48; // 1 ms
    const ATTACK: usize = 4;
    const RELEASE: usize = 36;
    const LIMIT: f32 = 0.79;
    let mut envelope = vec![0.0_f32; samples.len().div_ceil(STRIDE) + 1];
    for (i, chunk) in samples.chunks(STRIDE).enumerate() {
        let p = chunk.iter().flatten().fold(0.0_f32, |a, v| a.max(v.abs())) * gain;
        if p <= LIMIT {
            continue;
        }
        let dip = (p / LIMIT).ln();
        // Both endpoints of the peak's own block are protected. Combine
        // overlapping envelopes by maximum, never by multiplying reductions.
        for j in 0..=i.min(ATTACK) {
            envelope[i - j] = envelope[i - j].max(dip * smooth(1. - j as f32 / ATTACK as f32));
        }
        for (j, e) in envelope[i + 1..].iter_mut().take(RELEASE).enumerate() {
            *e = e.max(dip * smooth(1. - j as f32 / RELEASE as f32));
        }
    }
    for (i, chunk) in samples.chunks_mut(STRIDE).enumerate() {
        let a = gain * (-envelope[i]).exp();
        let b = gain * (-envelope[i + 1]).exp();
        for (j, v) in chunk.iter_mut().enumerate() {
            let g = a + (b - a) * (j as f32 / STRIDE as f32);
            v[0] *= g;
            v[1] *= g;
        }
    }
}

fn finish(scene: &Scene, samples: &mut [Stereo]) -> Result<(f64, f32, f32)> {
    let n = samples.len();
    let mut high = [Filter::default(); 2];
    let k = (std::f64::consts::PI * 27. / RATE as f64).tan();
    let w = 2_f64.sqrt() * k;
    let a = 1. / (1. + w + k * k);
    for (i, pair) in samples.iter_mut().enumerate() {
        let fade = smooth((n - 1 - i) as f32 / 390.);
        for c in 0..2 {
            let value = high[c].tick(
                pair[c] as f64,
                [a, -2. * a, a],
                [2. * (k * k - 1.) * a, (1. - w + k * k) * a],
            );
            ensure!(value.is_finite(), "Non-finite Studio sample");
            pair[c] = value as f32 * fade;
        }
    }
    let measured = loudness(samples);
    // Bound the lift on extremely quiet machinery. Leave genuinely soft
    // motion soft. Never include background air in this programme decision.
    let peak = samples.iter().flatten().fold(0_f32, |a, v| a.max(v.abs()));
    let gain = 10_f32
        .powf(((-22. - measured as f32) / 20.).min(1.2))
        .min(5. / peak.max(1e-10));
    protect(samples, gain);
    room::tone(
        samples,
        scene.environment == "room",
        scene.ambience,
        scene.seed,
    );
    let tail = n.min(2000);
    for (i, pair) in samples[n - tail..].iter_mut().rev().enumerate() {
        let f = smooth(i as f32 / tail as f32);
        for v in pair {
            *v *= f
        }
    }
    let actual = true_peak(samples);
    let trim = (0.835 / actual.max(1e-10)).min(1.);
    if trim < 1. {
        for v in samples.iter_mut().flatten() {
            *v *= trim;
        }
    }
    Ok((loudness(samples), actual * trim, gain * trim))
}

fn wav_header(n: usize) -> [u8; 44] {
    let mut h = [0; 44];
    h[..4].copy_from_slice(b"RIFF");
    h[8..16].copy_from_slice(b"WAVEfmt ");
    h[36..40].copy_from_slice(b"data");
    let bytes = n as u32 * 6;
    for (at, value) in [
        (4, 36 + bytes),
        (16, 16),
        (24, 48000),
        (28, 288000),
        (40, bytes),
    ] {
        h[at..at + 4].copy_from_slice(&value.to_le_bytes());
    }
    for (at, value) in [(20, 1_u16), (22, 2), (32, 6), (34, 24)] {
        h[at..at + 2].copy_from_slice(&value.to_le_bytes());
    }
    h
}
pub fn write(path: &Path, scene: &Scene, mut samples: Vec<Stereo>) -> Result<()> {
    let (lufs, peak, gain) = finish(scene, &mut samples)?;
    let mut out = BufWriter::with_capacity(256 * 1024, File::create_new(path)?);
    let mut rng = Rng::new(scene.seed ^ 0x39c14ac6);
    out.write_all(&wav_header(samples.len()))?;
    for f in samples.iter().flatten() {
        ensure!(f.is_finite() && f.abs() < 1., "Studio master overflow");
        // Preserve digital black when no sound or room tone is present.
        let noise = if f.abs() < 1e-9 {
            0.
        } else {
            rng.unit() - rng.unit()
        };
        let q = (f * 8388608. + noise).round() as i32;
        out.write_all(&q.to_le_bytes()[..3])?;
    }
    out.flush()?;
    println!("MASTER {lufs:.4} {peak:.7} {gain:.6} {}", samples.len());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_ambience_means_silent_idle() {
        let mut x = vec![[0.; 2]; 48000];
        let (lufs, peak, _) = finish(&Scene::default(), &mut x).unwrap();
        assert_eq!((lufs, peak), (-120., 0.));
        assert!(x.iter().all(|s| *s == [0.; 2]));
    }
    #[test]
    fn protection_is_local_stereo_linked_and_does_not_shift_peaks() {
        let mut x = vec![[0.02, -0.01]; 48000];
        for i in [0, 10001, 10055, 47999] {
            x[i] = [2., -1.];
        }
        protect(&mut x, 2.);
        assert!(x.iter().all(|v| v[0] <= 0.79001 && v[0] == -2. * v[1]));
        for i in [0, 10001, 10055, 47999] {
            assert!(x[i][0] > 0.789);
        }
        for i in [4800, 9600, 12000, 46500] {
            assert_eq!(x[i], [0.04, -0.02]);
        }
    }
    #[test]
    fn k_weight_and_inter_sample() {
        let sine: Vec<_> = (0..48000)
            .map(|i| [(i as f32 * std::f32::consts::TAU / 48.).sin() * 0.1; 2])
            .collect();
        assert!((loudness(&sine) + 20.).abs() < 0.1);
        let x: Vec<_> = (0..200)
            .map(|i| [if i % 4 < 2 { 0.7 } else { -0.7 }; 2])
            .collect();
        assert!(true_peak(&x) > 0.96);
    }
}
