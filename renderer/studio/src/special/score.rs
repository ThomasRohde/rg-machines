//! Struck and plucked voices. Every note owns a persistent set of resonators,
//! so striking a ringing body adds to its instantaneous displacement.
use super::exciter::{after, bend, burst, tap};
use super::{Event, Mix, Part, RATE, Rng, Scene, samples, seed, tune, voice};
use crate::body::Bank;
use crate::dsp::{Mode, ring};

type Partial = (f32, f32, f32); // frequency ratio, relative amplitude, T60 seconds

// The desk bell's dominant rim mode is the pitch reference. The broad cap
// and button radiate weaker, lower modes than the rim. Signs are fixed by
// the radiator, not chosen again at each strike.
const BELL: &[Partial] = &[
    (0.512, 0.029, 1.18),
    (0.824, -0.014, 0.54),
    (1., 0.106, 3.06),
    (1.509, -0.027, 1.96),
    (1.766, 0.049, 2.12),
    (1.995, 0.012, 0.78),
    (2.424, -0.019, 1.4),
    (2.571, -0.021, 1.24),
    (3.027, 0.017, 1.12),
    (3.468, 0.017, 0.86),
    (4.132, -0.013, 0.69),
    (4.49, 0.009, 0.41),
    (5.460, -0.012, 0.39),
    (6.923, 0.006, 0.29),
    (8.352, -0.004, 0.22),
    (10.181, 0.003, 0.108),
];
// Free-free bending sequence, along with two weaker torsional responses.
const BAR: &[Partial] = &[
    (1., 0.073, 1.94),
    (2.756, -0.072, 1.21),
    (5.404, 0.041, 0.61),
    (8.933, 0.021, 0.28),
    (13.34, -0.008, 0.17),
    (18.64, -0.005, 0.09),
    (3.26, 0.020, 0.36),
    (6.81, -0.011, 0.19),
];
const BOWL: &[Partial] = &[
    (1., 0.092, 4.12),
    (2.77, -0.037, 3.1),
    (5.15, 0.022, 1.75),
    (8.31, 0.015, 1.37),
    (11.94, -0.011, 0.77),
    (16.15, 0.007, 0.56),
    (20.36, 0.004, 0.42),
    (25.15, -0.003, 0.29),
];
const GONG: &[Partial] = &[
    (1., 0.074, 3.47),
    (1.375, -0.041, 2.86),
    (1.845, 0.043, 3.04),
    (2.391, 0.034, 2.76),
    (2.819, 0.025, 2.47),
    (3.153, -0.024, 1.84),
    (4.229, 0.019, 1.52),
    (4.474, -0.020, 1.84),
    (5.635, 0.018, 1.61),
    (6.462, 0.016, 1.09),
    (7.389, -0.017, 1.04),
    (8.826, 0.010, 1.36),
    (10.729, 0.009, 1.1),
    (12.938, 0.008, 0.96),
    (14.302, 0.006, 0.79),
];
const TRIANGLE: &[Partial] = &[
    (0.493, 0.014, 1.04),
    (1., 0.054, 2.28),
    (1.637, 0.048, 2.59),
    (2.215, -0.042, 2.87),
    (2.449, 0.023, 1.67),
    (3.378, 0.039, 1.98),
    (3.78, -0.024, 1.64),
    (4.221, 0.016, 1.26),
    (4.916, -0.014, 1.12),
    (5.134, 0.016, 0.91),
    (6.141, 0.018, 0.98),
    (7.218, -0.008, 0.63),
    (7.429, 0.008, 0.42),
    (8.838, 0.007, 0.44),
    (10.036, -0.005, 0.34),
];
const CYMBAL: &[Partial] = &[
    (0.71, 0.015, 1.43),
    (1., 0.037, 2.17),
    (1.24, 0.023, 1.34),
    (1.718, -0.021, 2.38),
    (1.831, 0.025, 2.12),
    (2.26, 0.018, 1.96),
    (2.47, 0.014, 1.48),
    (2.83, -0.016, 1.92),
    (2.91, -0.017, 1.65),
    (3.137, -0.014, 1.24),
    (3.627, 0.015, 1.67),
];
// A tine is clamped at one end. The lower, weaker modes are sympathetic
// bridge and board radiation rather than additional tuned notes.
const TINE: &[Partial] = &[
    (1., 0.106, 1.38),
    (2.01, 0.013, 0.42),
    (3.143, -0.006, 0.27),
    (6.206, -0.027, 0.38),
    (17.135, 0.012, 0.18),
    (32.91, 0.005, 0.076),
];
const COMB: &[Partial] = &[
    (1., 0.073, 1.76),
    (1.997, 0.012, 0.82),
    (3.19, -0.014, 0.51),
    (5.964, 0.031, 0.47),
    (11.61, -0.008, 0.25),
    (16.78, 0.014, 0.21),
    (30.34, 0.007, 0.134),
];

fn frequency(p: &Part, note: u32) -> f32 {
    let n = note as usize;
    let interval = match p.kind.as_str() {
        // The indices and pitch reference are part of the workshop comb.
        "musicbox" => [0, 2, 4, 5, 7, 9, 12].get(n).copied().unwrap_or(0),
        "kalimba" => [5, 2, 0, 4, 7].get(n).copied().unwrap_or(0),
        "bell" => {
            return p
                .pitch
                .unwrap_or_else(|| 1141. * (0.126 / p.length).powf(0.84).clamp(0.48, 1.65));
        }
        "chime" => {
            return p.pitch.unwrap_or_else(|| {
                (880. * (0.14 / p.width).powi(2) * (p.height / 0.028)).clamp(70., 3500.)
            });
        }
        _ => 0,
    };
    tune(p, "pitch", 440.) * 2f32.powf(interval as f32 / 12.)
}

struct Stroke {
    at: usize,
    touch: f32,
    bright: f32,
    location: f32,
    salt: u32,
}

fn stroke(bank: &Bank, p: &Part, e: Event, first: usize) -> Stroke {
    let h = e.h;
    let other = if h.a == p.id { &h.b } else { &h.a };
    let contact = matches!(p.kind.as_str(), "bell" | "chime");
    let striker = (!other.is_empty()).then(|| bank.get(other));
    let touch = match p.kind.as_str() {
        "bell" | "chime" => {
            // J / sqrt(m) is already proportional to the square root of
            // kinetic energy. Keep pendulum after-taps much softer.
            let drive = h.impulse / striker.map_or(0.05, |x| x.mass).sqrt();
            1. - (-5.3 * drive.powf(0.81)).exp()
        }
        // Mechanism signals encode velocity, not N s.
        "musicbox" => 1. - (-0.94 * h.impulse).exp(),
        "kalimba" => 1. - (-6.5 * h.impulse).exp(),
        _ => 1. - (-3.75 * h.impulse).exp(),
    };
    let hard = striker.map_or(1., |x| x.m.hardness);
    let dx = h.pos[0] - p.pos[0];
    let dz = h.pos[2] - p.pos[2];
    let location = if p.kind == "chime" {
        ((dx * p.yaw.sin() + dz * p.yaw.cos()) / p.width).clamp(-0.5, 0.5)
    } else {
        dz.atan2(dx) + p.yaw
    };
    Stroke {
        at: e.start - first,
        touch: if contact { touch } else { touch.sqrt() },
        bright: hard * (0.33 + 0.67 * touch),
        location,
        salt: e.seed,
    }
}

struct Body<'a> {
    strokes: &'a [Stroke],
    out: &'a mut [f32],
    bar: bool,
}

impl Body<'_> {
    fn excite(&mut self, hz: f32, amp: f32, t60: f32, index: usize, bloom: f32) {
        if !(24.0..19500.).contains(&hz) {
            return;
        }
        // Add overlapping attacks directly to one resonator. Work per mode
        // is bounded by the timeline length, even on densely repeated notes.
        let mut mode = Mode::new(hz, t60, amp);
        let mut choke = Mode::new(hz, bloom, -amp);
        let root = index == 0;
        let mut simultaneous = 0.;
        for (i, s) in self.strokes.iter().enumerate() {
            let mut rng = Rng::new(s.salt ^ index as u32);
            let shape = if self.bar {
                let x = s.location * (index + 1) as f32 * std::f32::consts::PI;
                if index.is_multiple_of(2) {
                    x.cos().abs()
                } else {
                    x.sin().abs()
                }
            } else {
                (s.location * (index + 2) as f32 + 0.83 * index as f32)
                    .cos()
                    .abs()
            };
            let strength = s.touch * (0.69 + 0.31 * shape) * (1. + 0.075 * rng.noise());
            let colour = if root {
                1.
            } else if self.bar {
                // A soft contact still loads the narrow edge of the metal
                // bar. Keep its first bending overtone audible briefly.
                1. / (1. + (hz / (1320. + 2850. * s.bright)).powi(2) * 0.43)
            } else {
                1. / (1. + (hz / (3600. * s.bright + 580.)).powi(2) * 0.43)
            };
            let end = self.strokes.get(i + 1).map_or(self.out.len(), |e| e.at);
            simultaneous += strength * colour;
            if end == s.at {
                continue;
            }
            let buf = &mut self.out[s.at..end];
            let mut x = std::mem::take(&mut simultaneous);
            let n = buf.len().min(samples(t60 * 1.3));
            let growth = n.min(samples(bloom * 1.28));
            for v in &mut buf[..growth] {
                *v += mode.tick(x) + choke.tick(x);
                x = 0.;
            }
            for v in &mut buf[growth..n] {
                *v += mode.tick(x);
                x = 0.;
            }
            if n < buf.len() {
                mode = Mode::new(hz, t60, amp);
            }
            if growth < buf.len() {
                choke = Mode::new(hz, bloom, -amp);
            }
        }
    }
}

// A direct bell or chime contact replaces the regular impact event in the
// take. Radiate the striker's own short modes as well as the tuned body.
fn striker(out: &mut [f32], bank: &Bank, p: &Part, e: Event, s: &Stroke) {
    let other = if e.h.a == p.id { &e.h.b } else { &e.h.a };
    if other.is_empty() {
        return;
    }
    let body = bank.get(other);
    let level = s.touch * body.m.radiation * (0.50 + 0.56 * body.m.elasticity);
    let cutoff = 870. + 6540. * s.bright;
    for (i, weight) in [0.048, -0.027, 0.017].into_iter().enumerate() {
        let (hz, t60) = body.mode(i);
        let gain = level * weight / (1. + (hz / cutoff).powi(2));
        ring(out, hz, (t60 * 0.71).min(0.169), gain);
    }
}

fn tuned(scene: &Scene, bank: &Bank, mix: &mut Mix, p: &Part, note: u32, hits: &[Event]) {
    let kind = p.kind.as_str();
    let (partials, split, bloom, tail) = match kind {
        "bell" => (BELL, 0.53, 0.003, 4.7),
        "chime" => (BAR, 0., 0.002, 3.9),
        "singingbowl" => (BOWL, 0.62, 0.015, 6.2),
        "gong" => (GONG, 0.52, 0.069, 5.3),
        "triangle" => (TRIANGLE, 0.41, 0.002, 4.4),
        "cymbal" => (CYMBAL, 0.51, 0.019, 3.6),
        "kalimba" => (TINE, 0., 0.003, 1.94),
        "musicbox" => (COMB, 0., 0.0015, 2.45),
        _ => return,
    };
    let first = hits[0].start;
    let last = hits[hits.len() - 1].start;
    let limit = hits[0].until;
    let mut mono = vec![0.; (last + samples(tail)).min(limit) - first];
    let strokes: Vec<_> = hits.iter().map(|&e| stroke(bank, p, e, first)).collect();
    let mut body = Body {
        strokes: &strokes,
        out: &mut mono,
        bar: kind == "chime",
    };
    let f0 = frequency(p, note);
    let mut metal = Rng::new(seed(&p.id));
    let alloy = if p.material == "steel" { 1.12 } else { 1. };
    let decay = if kind == "cymbal" {
        alloy * (1. - 0.16 * (tune(p, "tilt", 43.) / 171.).min(1.))
    } else {
        alloy
    };
    for (i, &(ratio, a, t)) in partials.iter().enumerate() {
        let f = f0 * ratio;
        let t60 = t * decay;
        body.excite(f, a, t60, i, bloom);
        if body.bar && i == 0 {
            // A weak coupled response of the bar and its supports shares
            // the first mode's spatial shape. Its pitch split is fixed for
            // the instrument, even when a second strike interrupts the tail.
            let beat = (1.45 + f * (0.0018 + 0.0014 * metal.unit())).min(7.);
            body.excite(f + beat, a * 0.23, t60 * 0.74, i, bloom * 1.95);
        }
        if split > 0. {
            // Fixed asymmetry of the body creates slow beating. Keep the
            // authored pitch exactly on the dominant member of each pair.
            let beat = (f * (0.0013 + metal.unit() * 0.0023) + 0.54).min(18.5);
            body.excite(
                f + beat,
                a * split,
                t60 * (0.78 + 0.14 * metal.unit()),
                i + 73,
                bloom * 1.31,
            );
        }
    }
    if matches!(kind, "cymbal" | "gong") {
        // A diffuse cluster of high, weak plate modes blooms after the
        // mallet transient. Pitch comes from the low measured tuning.
        let cymbal = kind == "cymbal";
        for i in 0..if cymbal { 68 } else { 27 } {
            let f = f0 * (2.53 + 18.4 * metal.unit().powi(2));
            let gain = (if cymbal { 0.013 } else { 0.006 }) * metal.noise();
            let decay = (0.78 + metal.unit() * 0.65) / (0.41 + f * 0.00015);
            body.excite(f, gain, decay, 113 + i, 0.024 + metal.unit() * 0.19);
        }
    }
    for (e, s) in hits.iter().zip(&strokes) {
        let out = &mut mono[s.at..];
        let mut rng = e.rng();
        let k = s.touch;
        let board = if p.material == "walnut" { 0.83 } else { 1. };
        match kind {
            "bell" => {
                striker(out, bank, p, *e, s);
                tap(out, &mut rng, 0.48 * f0, 0.057, s.bright, 0.104 * k);
                burst(out, &mut rng, (1650., 7900.), 0.023, 0.017 * k * s.bright);
            }
            "chime" => {
                striker(out, bank, p, *e, s);
                // chimeShapes places two felt pads at ±0.276 of the span.
                // A strike over a pad sends more energy into the soundbox.
                let pad = (1. - (s.location.abs() - 0.276).abs() / 0.224).max(0.);
                let base = 340. * 0.14 / p.width;
                let foot = k * (0.89 + 0.43 * pad);
                tap(out, &mut rng, base, 0.106, s.bright, 0.101 * foot);
                ring(out, base * 1.91, 0.137, 0.033 * foot);
                burst(out, &mut rng, (930., 6390.), 0.031, 0.023 * s.bright * k);
            }
            "triangle" => tap(out, &mut rng, 2310., 0.028, 0.87, 0.067 * k),
            "musicbox" | "kalimba" => {
                let b = kind == "musicbox";
                let span = board * (0.14 / p.length).powf(0.55);
                tap(
                    out,
                    &mut rng,
                    482. * span,
                    0.134,
                    if b { 0.83 } else { 0.48 },
                    0.062 * k,
                );
                ring(out, 192. * span, 0.096, 0.021 * k);
                burst(
                    out,
                    &mut rng,
                    (1150., 5700.),
                    if b { 0.012 } else { 0.031 },
                    0.012 * k,
                );
            }
            "gong" => {
                tap(out, &mut rng, f0 * 0.75, 0.177, 0.4, 0.096 * k);
                bend(out, f0 * 2.391, -0.037 * k, 0.83, 0.021 * k);
                burst(out, &mut rng, (420., 2160.), 0.254, 0.012 * k);
            }
            "cymbal" => {
                tap(out, &mut rng, 1624., 0.081, 0.78, 0.081 * k);
                burst(out, &mut rng, (1130., 7720.), 0.645, 0.022 * k);
                burst(
                    after(out, 0.007),
                    &mut rng,
                    (2490., 6900.),
                    1.38,
                    0.012 * k * k,
                );
            }
            "singingbowl" => tap(out, &mut rng, 382., 0.108, 0.48, 0.081 * k),
            _ => {}
        }
    }
    // Tuned bodies are fixed or attached at a pivot. Use the actual first
    // contact in this overlapping group, never pan a tail to the next striker.
    if scene.natural() {
        mix.natural_voice(first..hits[0].until, &mono, |_| hits[0].h.pos);
    } else {
        mix.add(first, hits[0].h.pos, &mono);
    }
}

fn percussion(scene: &Scene, mix: &mut Mix, p: &Part, e: Event) {
    let kind = p.kind.as_str();
    let mut rng = e.rng();
    let speed = e.h.impulse;
    let k = (1. - (-3.6 * speed).exp()).sqrt();
    let mut mono = voice(scene, e.start, 0.55);
    match kind {
        "snare" => {
            let f =
                (246. * (tune(p, "rate", 780.) / 780. * 0.024 / p.mass).sqrt()).clamp(84., 830.);
            let shell = (0.133 / p.length).powf(0.52);
            bend(&mut mono, f, 0.12 * k, 0.265, 0.119 * k);
            for (r, a, t) in [
                (1.594, 0.063, 0.197),
                (2.133, -0.047, 0.178),
                (2.298, 0.042, 0.193),
                (2.653, 0.032, 0.121),
            ] {
                ring(&mut mono, f * r, t, a * k);
            }
            tap(&mut mono, &mut rng, 514. * shell, 0.095, 0.45, 0.105 * k);
            burst(&mut mono, &mut rng, (1180., 7820.), 0.246, 0.052 * k);
            // The wires lose and regain contact as the head decays.
            for j in 1..16 {
                let t = (j as f32 + 0.22 * rng.noise()) / f;
                let gain = 0.022 * k * k * (-t * 26.).exp();
                burst(after(&mut mono, t), &mut rng, (2250., 9370.), 0.029, gain);
            }
        }
        "castanets" => {
            let f = 1180.
                * (0.088 / p.length).powf(0.6)
                * if p.material == "walnut" { 0.84 } else { 1. };
            let gap = (0.012 * (96. / tune(p, "spring", 96.)).sqrt()).clamp(0.004, 0.027);
            for (i, gain) in [0.19, 0.069, 0.019].into_iter().enumerate() {
                let out = after(
                    &mut mono,
                    gap * (i as f32).sqrt() * (1. + 0.14 * rng.noise()),
                );
                tap(out, &mut rng, f, 0.065, 0.78, gain * k);
                ring(out, f * 1.19, 0.052, gain * k * 0.48);
            }
        }
        "tambourine" | "maraca" => {
            // PhISEM-style stochastic collisions, gated by the *recorded*
            // loose-piece excursion, never by speed in free fall.
            let metal = kind == "tambourine";
            let gap = if metal {
                tune(p, "gap", 4.2)
            } else {
                tune(p, "grain", 28.)
            };
            let spread = (gap * 0.001 / speed.max(0.11)).clamp(0.004, 0.088);
            let f = (0.139 / p.length).powf(0.48);
            tap(
                &mut mono,
                &mut rng,
                f * if metal { 436. } else { 861. },
                0.12,
                0.52,
                k * 0.054,
            );
            let n = if metal { 14 } else { 57 };
            for i in 0..n {
                let offset = spread * (i as f32 / n as f32) * (1. + 0.36 * rng.noise());
                let out = after(&mut mono, offset);
                let a = k * (0.25 + 0.75 * rng.unit()) * (-offset / spread).exp();
                if metal {
                    let hz = f * [2860., 3412., 3670., 4360., 4830.][i % 5];
                    ring(out, hz, 0.21, 0.018 * a);
                    ring(out, hz + 67., 0.17, -0.014 * a);
                    burst(out, &mut rng, (2720., 9030.), 0.034, 0.016 * a);
                } else {
                    ring(out, f * 2214., 0.019, a * rng.noise() * 0.013);
                    burst(out, &mut rng, (2130., 7910.), 0.007, 0.017 * a);
                }
            }
        }
        _ => return,
    }
    if matches!(kind, "maraca" | "tambourine") {
        let end = e.h.t + mono.len() as f64 * scene.speed / RATE as f64;
        mix.moving(e.start, e.h.pos, scene.position(&p.id, end), &mono);
    } else {
        mix.add(e.start, e.h.pos, &mono);
    }
}

pub(super) fn play(scene: &Scene, bank: &Bank, mix: &mut Mix, p: &Part, hits: &[Event]) {
    if hits.is_empty() {
        return;
    }
    let kind = p.kind.as_str();
    let voices = match kind {
        "musicbox" => 7,
        "kalimba" => 5,
        _ => 1,
    };
    for note in 0..voices {
        let mut strikes: Vec<Event> = Vec::new();
        let mut last_by_source = std::collections::BTreeMap::<&str, usize>::new();
        for &e in hits
            .iter()
            .filter(|e| e.h.note.unwrap_or(0) == note && e.h.impulse > 0.)
        {
            // Reject only physically inseparable duplicate signals on the
            // same exciter. A second striker can still excite a ringing bell.
            let contact = matches!(kind, "bell" | "chime");
            let source = if !contact {
                ""
            } else if e.h.a == p.id {
                &e.h.b
            } else {
                &e.h.a
            };
            if let Some(&j) = last_by_source.get(source) {
                let last = &mut strikes[j];
                if e.h.t - last.h.t < if contact { 0.0005 } else { 0.010 } {
                    if e.start == last.start && e.h.impulse > last.h.impulse {
                        *last = e;
                    }
                    continue;
                }
            }
            last_by_source.insert(source, strikes.len());
            strikes.push(e);
        }
        if matches!(kind, "snare" | "castanets" | "tambourine" | "maraca") {
            for event in strikes {
                percussion(scene, mix, p, event);
            }
        } else {
            // Keep the modal body ringing across rate changes. Remap its
            // individual strokes before exciting the shared resonators.
            if scene.natural() {
                strikes = strikes
                    .iter()
                    .flat_map(|&e| {
                        mix.natural_arrivals(e.h.t)
                            .into_iter()
                            .map(move |pass| Event {
                                start: pass.start,
                                until: pass.end,
                                ..e
                            })
                    })
                    .collect();
                strikes.sort_by_key(|e| e.start);
            }
            for group in
                strikes.chunk_by(|a, b| a.until == b.until && b.start - a.start < samples(2.5))
            {
                tuned(scene, bank, mix, p, note, group);
            }
        }
    }
}
