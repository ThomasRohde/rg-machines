//! Air motion comes from the recorded rotor or piston, never the control
//! knob. A receiver must also have actually caught the stream. The take
//! records its first catch, but not a subsequent per-sample pressure trace.
use super::exciter::{Band, Envelope, Phase};
use super::{Event, Mix, Part, Rng, Scene, samples, seed, tune};
use crate::dsp::{Low, lp};
use crate::{Point, angle, norm, sub};
use std::f32::consts::{PI, TAU};

/// Real travel per take second. The fan geometry has four blades.
fn jet(scene: &Scene, p: &Part, key: usize, tick: usize) -> f32 {
    let (a, q) = scene.pose(key, tick);
    let (b, r) = scene.pose(key, tick + 1);
    let rate = scene.fps as f32;
    if p.kind == "bellows" {
        let v = (a[1] - b[1]) * rate;
        let area = PI * (p.height * 0.065).powi(2);
        (v * p.length * p.width * 0.55 / area).clamp(-35., 35.)
    } else {
        angle(q, r) * rate * p.length * 0.273
    }
}

fn drive(scene: &Scene, p: &Part, event: Option<&Event>) -> Vec<f32> {
    let kind = p.kind.as_str();
    let key = scene.tracks.get(&p.id).and_then(|v| v.first()).copied();
    let mut controls = vec![0.; scene.ticks().saturating_sub(1)];
    match kind {
        "fan" | "bellows" => {
            let Some(k) = key else { return controls };
            for (j, x) in controls.iter_mut().enumerate() {
                let v = jet(scene, p, k, j);
                if v.abs() > if kind == "fan" { 0.2 } else { 0.41 } {
                    *x = v;
                }
            }
        }
        "whistle" | "blower" => {
            let Some(e) = event else { return controls };
            let Some(src) = scene.part(&e.h.b) else {
                return controls;
            };
            let Some(&k) = scene.tracks.get(&src.id).and_then(|v| v.first()) else {
                return controls;
            };
            if !matches!(src.kind.as_str(), "fan" | "bellows") {
                return controls;
            }
            let at = (e.h.t * scene.fps as f64) as usize;
            let source = jet(scene, src, k, at).max(jet(scene, src, k, at.saturating_sub(1)));
            let transfer = (e.h.impulse / source.max(0.01)).min(1.);
            let threshold = if kind == "whistle" {
                tune(p, "threshold", 2.2)
            } else {
                tune(p, "wind", 0.8)
            };
            for (j, x) in controls.iter_mut().enumerate().skip(at) {
                let air = jet(scene, src, k, j) * transfer;
                // A tiny hysteresis prevents rounding a grazing jet on and
                // off at the threshold. A closed or depleted source is silent.
                if air > threshold * 0.95 {
                    *x = air / threshold;
                }
            }
        }
        _ => {
            let (Some(k), Some(e)) = (key, event) else {
                return controls;
            };
            let at = (e.h.t * scene.fps as f64) as usize;
            let rate = scene.fps as f32;
            for (j, x) in controls.iter_mut().enumerate().skip(at) {
                let (a, q) = scene.pose(k, j);
                let (b, r) = scene.pose(k, j + 1);
                let speed = norm(sub(b, a)) * rate;
                let tip = angle(q, r) * rate * p.length * 0.5;
                *x = match kind {
                    "windsock" => tip * e.h.impulse.sqrt(),
                    "pinwheel" => tip,
                    "sailcart" => speed * (tune(p, "area", 100.) * 0.01),
                    "parachute" => {
                        ((a[1] - b[1]) * rate).max(0.) * (1. - tune(p, "vent", 4.) * 0.01)
                    }
                    "balloon" => ((b[1] - a[1]) * rate).max(0.),
                    "glider" | "pingpong" => speed,
                    _ => 0.,
                };
                if *x < 0.018 {
                    *x = 0.;
                }
            }
        }
    }
    controls
}

struct Source {
    rng: Rng,
    lower: Band,
    upper: Band,
    phase: Phase,
    shaft: Phase,
    flutter: Low,
    jitter: Low,
    pressure: Envelope,
    tone: Envelope,
    sustained: Envelope,
    rpm: Low,
    freq: f32,
}

impl Source {
    fn new(scene: &Scene, p: &Part) -> Self {
        let (lo, mid, hi) = match p.kind.as_str() {
            "fan" => (76., 437., 2910.),
            "blower" | "bellows" => (315., 1560., 5770.),
            "whistle" => (594., 2390., 6400.),
            "windsock" | "parachute" | "sailcart" => (98., 683., 2710.),
            "glider" | "pinwheel" => (474., 2460., 5390.),
            _ => (275., 932., 2570.),
        };
        let freq = if p.kind == "blower" {
            396. * (0.124 / p.length).powf(0.45).clamp(0.6, 1.8)
        } else {
            818. * (0.104 / p.length).clamp(0.45, 2.)
        };
        Self {
            rng: Rng::new(scene.seed ^ seed(&p.id)),
            lower: Band::new(lo, mid),
            upper: Band::new(mid * 0.89, hi),
            phase: Phase::default(),
            shaft: Phase::default(),
            jitter: Low::default(),
            flutter: Low::default(),
            pressure: Envelope::default(),
            tone: Envelope::default(),
            sustained: Envelope::default(),
            rpm: Low::default(),
            freq,
        }
    }

    fn tick(&mut self, kind: &str, diameter: f32, jet: f32) -> f32 {
        let w = self.rng.noise();
        let low = self.lower.tick(w);
        let high = self.upper.tick(w);
        let variation = self.flutter.tick(self.rng.noise(), lp(12.)) * 39.;
        let jitter = self.jitter.tick(self.rng.noise(), lp(127.)) * 12.;
        match kind {
            "fan" => {
                let v = self.rpm.tick(jet, lp(39.));
                let blade_hz = (4. * v / (TAU * diameter * 0.273)).min(400.);
                let a = self.phase.advance(blade_hz);
                let shaft = self.shaft.advance(blade_hz * 0.25);
                let dynamic = (v / 5.41).clamp(0., 1.69);
                // Individual blades move slightly different volumes of air.
                let wake = 0.81 + 0.14 * a.sin() + 0.12 * shaft.cos() + 0.085 * variation;
                let rotor =
                    0.0067 * a.sin() + 0.0043 * (2. * a + 0.31).sin() + 0.0019 * (3. * a).sin();
                let air = wake * dynamic.sqrt() * (0.0092 * low + 0.0054 * high);
                dynamic * (air + rotor)
            }
            "bellows" => {
                let v = self.pressure.follow(jet.abs() / 35., 4.1, 11.);
                let out = self.tone.follow(jet.max(0.) / 35., 2.4, 8.6);
                v * (0.016 * low + 0.005 * high) + out * 0.015 * high * (1. + 0.08 * variation)
            }
            "whistle" | "blower" => {
                let paper = kind == "blower";
                let k = self.pressure.follow(jet.min(2.8), 3.8, 12.4);
                let voice = self.tone.follow(
                    if jet > 0. { 1. } else { 0. },
                    if paper { 9. } else { 14. },
                    17.,
                );
                let bend = if paper { 0.22 } else { 0.056 };
                let hz = self.freq
                    * (1. - bend * (1. - voice) + 0.009 * k + 0.0031 * jitter + 0.002 * variation);
                let phi = self.phase.advance(hz);
                let reed = if paper {
                    0.039
                        * (phi.sin() + 0.45 * (2. * phi).sin() - 0.29 * (3. * phi).sin()
                            + 0.16 * (5. * phi).sin())
                } else {
                    0.024 * (phi.sin() + 0.127 * (2. * phi).sin() + 0.078 * (3. * phi).sin())
                };
                let breath = 0.0034 * low + 0.0026 * high;
                if paper {
                    let edge = 0.022 * high * (1. - voice);
                    return voice * k.sqrt() * (1. + 0.034 * variation) * reed
                        + k * (breath + edge);
                }
                // Keep the first catch of air distinct. A long steady whistle
                // recedes into the rotor wash. Brief piston puffs retain most
                // of their original accent. This is local to the instrument.
                let hold = self.sustained.follow(voice, 183., 46.);
                let voiced = voice * k.sqrt() * (1. - 0.71 * hold) * (1. + 0.169 * variation);
                voiced * reed + k * (1. - 0.37 * hold) * breath
            }
            _ => {
                let q = self.pressure.follow(jet.min(5.), 5., 19.);
                let (gain, treble) = match kind {
                    "glider" => (0.0029, 0.68),
                    "pingpong" => (0.0019, 0.42),
                    "balloon" => (0.0024, 0.21),
                    "parachute" => (0.0061, 0.37),
                    "sailcart" => (0.0094, 0.44),
                    "windsock" => (0.0105, 0.42),
                    "pinwheel" => (0.0048, 0.59),
                    _ => (0., 0.),
                };
                let cloth = (0.74 + 0.23 * variation + 0.11 * jitter).max(0.);
                let blades = if kind == "pinwheel" {
                    1. + 0.33 * self.phase.advance(4. * q / (PI * diameter)).cos()
                } else {
                    1.
                };
                gain * (q / (0.54 + q)).sqrt() * cloth * blades * (low + treble * high)
            }
        }
    }
}

pub(super) fn play(scene: &Scene, mix: &mut Mix, p: &Part, event: Option<&Event>) {
    let controls = drive(scene, p, event);
    let Some(first) = controls.iter().position(|v| *v != 0.) else {
        return;
    };
    let last = controls.iter().rposition(|v| *v != 0.).unwrap() + 1;
    let at = |i: usize| scene.frame(i as f64 / scene.fps as f64);
    let start = at(first).max(event.map_or(0, |e| e.start));
    let end = scene.len().min(at(last) + samples(0.27));
    if start >= end {
        return;
    }
    let mut mono = vec![0.; end - start];
    let mut source = Source::new(scene, p);
    let kind = p.kind.as_str();
    for (j, &v) in controls.iter().enumerate().take(last).skip(first) {
        let a = at(j).max(start).min(end);
        let b = at(j + 1).max(a).min(end);
        for x in &mut mono[a - start..b - start] {
            *x = source.tick(kind, p.length, v);
        }
    }
    for x in &mut mono[at(last).clamp(start, end) - start..] {
        *x = source.tick(kind, p.length, 0.);
    }
    let place = |k: usize| -> Point { scene.position(&p.id, k as f64 / scene.fps as f64) };
    let from = event.map_or_else(|| place(first), |e| e.h.pos);
    if matches!(
        kind,
        "fan" | "bellows" | "whistle" | "blower" | "windsock" | "pinwheel"
    ) {
        mix.follow(start, &mono, |_| from);
    } else {
        let to = place(last);
        mix.follow(start, &mono, |k| {
            crate::lerp(from, to, k as f32 / mono.len() as f32)
        });
    }
}
