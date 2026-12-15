//! A marble on a wooden run. Small ridges in the grain carry the load
//! briefly. A point on the ball comes round again with each revolution.
//! Only a supported span of motion can drive the contact.
use super::{Contact, Grain, Surface};
use crate::{
    RATE,
    body::Body,
    dsp::{Low, Mode, Rng, lp},
};
use std::f32::consts::TAU;

/// Travel to the next ridge, in metres. Split arrivals between two samples
/// so a slow pass and a faster pass excite the same sequence of ridges.
struct Ridges {
    rng: Rng,
    gap: f32,
    left: f32,
    carry: f32,
}

impl Ridges {
    fn new(gap: f32, seed: u32) -> Self {
        let mut rng = Rng::new(seed);
        Self {
            gap,
            left: gap * rng.unit(),
            rng,
            carry: 0.,
        }
    }

    fn cross(&mut self, ds: f32) -> f32 {
        let mut force = std::mem::take(&mut self.carry);
        self.left -= ds;
        // At the highest transport speed several fibres can pass in a sample.
        while self.left < 0. {
            let f = (0.15 + self.rng.unit().powi(2)) * (0.6 + 0.4 * self.rng.unit());
            let w = (-self.left / ds).min(1.);
            force += w * f;
            self.carry += (1. - w) * f;
            self.left += self.gap * (0.34 + 1.32 * self.rng.unit());
        }
        force
    }
}

pub(super) struct Wood {
    fibres: Ridges,
    ridges: Ridges,
    patches: Grain,
    rng: Rng,
    turn: f32,
    load: Low,
    pulse: [Low; 2],
    last: f32,
    poles: [Mode; 10],
    shell: [Mode; 2],
    cutoff: f32,
    travel: f32,
    nodes: [(f32, f32); 10],
    grain: Grain,
    hardness: f32,
    gain: f32,
}

impl Wood {
    pub(super) fn new(ball: Body, bed: Body, diameter: f32, width: f32, seed: u32) -> Self {
        let mut rng = Rng::new(seed ^ ball.seed);
        let mut timber = Rng::new(bed.seed);
        let hard = (bed.m.hardness * ball.m.hardness).sqrt();
        let size = (0.036 / diameter.max(0.01)).clamp(0.5, 2.);
        let scale = (0.071 / width.max(0.02)).clamp(0.45, 1.9).powf(0.25)
            * bed.m.pitch.powf(0.72)
            * size.powf(0.19);
        // Use the velocity of the wood, not the displacement of the board.
        // Each displacement mode gets a differentiated impulse normalized
        // at its own frequency. The bottom mode belongs to the whole plank.
        let poles = std::array::from_fn(|i| {
            let f = if i == 0 {
                bed.hz.clamp(210., 570.)
            } else {
                [
                    0., 541., 716., 865., 1033., 1227., 1496., 1910., 2587., 3688.,
                ][i] * scale
                    * (1. + 0.028 * timber.noise())
            };
            let t = [
                0.046, 0.028, 0.025, 0.022, 0.021, 0.019, 0.016, 0.015, 0.014, 0.013,
            ][i] * bed.m.sustain;
            let a = [
                0.059, -0.116, 0.25, -0.32, 0.335, -0.306, 0.27, -0.208, 0.23, 0.222,
            ][i];
            Mode::new(f, t, a * RATE / (TAU * f))
        });
        let shell = [0, 2].map(|i| {
            let (f, t) = ball.mode(i);
            Mode::new(f, (t * 0.14).min(0.026), if i == 0 { 0.126 } else { 0.068 })
        });
        let grain = bed.m.grain;
        Self {
            fibres: Ridges::new(0.00026 * grain, seed ^ bed.seed),
            ridges: Ridges::new(0.0040 * grain, seed ^ bed.seed ^ 0x1127),
            patches: Grain::new(&mut rng),
            travel: 0.,
            nodes: std::array::from_fn(|i| {
                let rate = (1.2 + 0.21 * i as f32) * (0.071 / width.max(0.025)).sqrt();
                (rate * TAU, TAU * timber.unit())
            }),
            grain: Grain::new(&mut rng),
            turn: rng.unit(),
            rng,
            load: Low::default(),
            pulse: [Low::default(); 2],
            last: 0.,
            poles,
            shell,
            cutoff: lp(1680. + 6860. * hard * hard * size.sqrt()),
            hardness: hard,
            gain: 0.098
                * ball.m.radiation
                * bed.m.radiation
                * (ball.mass / 0.06).clamp(0.2, 4.).powf(0.3)
                * grain.sqrt(),
        }
    }
}

impl Surface for Wood {
    fn section(&mut self, a: Contact, b: Contact, output: &mut [f32], speed: f32) {
        let n = output.len().max(1) as f32;
        let start = self.travel;
        self.travel += 0.5 * (a.speed + b.speed) * (n * speed / RATE);
        // Move between nodes, interpolating the coupling over the pose
        // interval. The frequencies and decays stay in output time.
        let mut shape = [0.; 10];
        let mut slope = [0.; 10];
        for (i, s) in shape.iter_mut().enumerate() {
            let (k, phase) = self.nodes[i];
            let response = |d: f32| 0.85 + 0.31 * (k * d + phase).sin();
            *s = response(start);
            slope[i] = response(self.travel) - *s;
        }
        for (i, sample) in output.iter_mut().enumerate() {
            let u = i as f32 / n;
            let v = a.speed + (b.speed - a.speed) * u;
            let spin = a.spin + (b.spin - a.spin) * u;
            let slip = a.slip + (b.slip - a.slip) * u;
            let load = self.load.tick(a.load + (b.load - a.load) * u, 0.0028);
            let ds = v * speed / RATE;
            self.turn += spin * speed / (TAU * RATE);
            let flaw = if self.turn >= 1. {
                self.turn -= 1.;
                0.48 + 0.12 * self.rng.noise()
            } else {
                0.
            };
            let wobble = (TAU * self.turn).cos();
            let patch = self.patches.at(ds * 18., &mut self.rng);
            let fine = self.fibres.cross(ds);
            let ridge = self.ridges.cross(ds);
            let grain = self.grain.at(ds * 134., &mut self.rng);
            let excitation = ridge * 0.66 + fine * (0.23 + 0.17 * slip) + flaw;
            let cutoff = self.cutoff
                * (0.61 + 0.30 * v.min(1.1) + 0.035 * wobble + 0.08 * patch + 0.06 * grain);
            let x = self.pulse[0].tick(excitation, cutoff);
            let indent = self.pulse[1].tick(x, cutoff);
            // A rounded contact pulse changes compression around the rolling
            // load. Use only the change in the depth^(3/2) force so steady
            // pressure and slow changes of weight cannot drive the wood.
            let preload = load.min(1.34) * (1. + 0.29 * wobble + 0.16 * patch + 0.42 * grain);
            let depth = preload + 2. * indent;
            let pressure = (depth * depth.sqrt() - preload * preload.sqrt()) / 3.;
            let drive = pressure - self.last;
            self.last = pressure;
            let mut board = 0.;
            for (j, m) in self.poles.iter_mut().enumerate() {
                board += m.tick(drive * (shape[j] + slope[j] * u));
            }
            let shell = self.shell[0].tick(pressure) + self.shell[1].tick(pressure);
            let gain = self.gain * load.min(1.34).sqrt() * (v / (1.35 + 0.66 * v * v)).sqrt();
            *sample = gain * (board + shell * self.hardness);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ridge_impulses_follow_distance_across_playback_speeds() {
        let integrate = |n: usize| {
            let mut fibres = Ridges::new(0.00021, 92);
            let mut force = 0.;
            for _ in 0..n {
                force += fibres.cross(0.125 / n as f32) as f64;
            }
            force + fibres.cross(0.) as f64
        };
        // Same travel at normal speed and eight times as many samples.
        // The first pass steps over more than one grain in places.
        let sum = integrate(512);
        assert!(sum > 0. && (integrate(4096) - sum).abs() < 0.001);
    }
}
