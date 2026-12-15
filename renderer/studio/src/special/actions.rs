//! Spring, release and indexed-motion sounds. These are local reactions to
//! recorded events. Gear mesh and ongoing dry motion live elsewhere.
use super::exciter::{after, bend, burst, tap};
use super::{Event, Mix, Part, RATE, Rng, Scene, seed, tune, voice};
use crate::dsp::ring;
use std::f32::consts::TAU;

fn pressure(value: f32, knee: f32) -> f32 {
    (value / (knee + value)).sqrt()
}

fn material(p: &Part) -> f32 {
    match p.material.as_str() {
        "walnut" => 0.86,
        "steel" => 1.14,
        "brass" => 1.05,
        "ivory" => 1.09,
        _ => 1.,
    }
}

/// Dominant body mode, release strength knee in the emitter's own units,
/// peak excitation, contact hardness, T60, secondary catch delay in ms.
type Catch = (f32, f32, f32, f32, f32, f32);

fn catch(kind: &str, alternate: bool) -> Option<Catch> {
    Some(match kind {
        "clapper" => (652., 1.4, 0.237, 0.71, 0.116, 1.6),
        "clockmotor" => (1120., 0.87, 0.049, 0.69, 0.17, 7.5),
        "clothespin" => (791., 1.3, 0.048, 0.41, 0.076, 2.4),
        "cup" => (409., 2.8, 0.047, 0.34, 0.105, 6.4),
        "escapement" if alternate => (1744., 0.18, 0.111, 0.82, 0.092, 2.7),
        "escapement" => (1321., 0.18, 0.108, 0.76, 0.108, 3.4),
        "flag" => (1540., 0.001, 0.058, 0.60, 0.078, 8.3),
        "flap" => (877., 2.1, 0.036, 0.47, 0.068, 4.1),
        "geneva" => (903., 0.084, 0.102, 0.81, 0.122, 7.7),
        "ladder" => (736., 5.9, 0.12, 0.51, 0.107, 3.7),
        "locomotive" => (673., 4.9, 0.038, 0.48, 0.083, 5.4),
        "measure" => (1484., 0.31, 0.114, 0.82, 0.14, 8.1),
        "pen" => (1934., 0.16, 0.094, 0.85, 0.049, 5.6),
        "pencilcase" => (363., 1.1, 0.151, 0.53, 0.136, 4.9),
        "ratchet" => (1935., 2.4, 0.078, 0.88, 0.106, 2.1),
        "shutter" => (1035., 1.9, 0.034, 0.59, 0.089, 6.9),
        "stapler" => (1090., 1.7, 0.149, 0.89, 0.113, 9.7),
        "switchtrack" => (722., 2.2, 0.079, 0.59, 0.104, 7.3),
        "toaster" => (604., 0.45, 0.143, 0.74, 0.137, 13.4),
        "trapdoor" => (574., 2.7, 0.06, 0.62, 0.118, 5.2),
        "yoyo" => (886., 0.25, 0.059, 0.34, 0.073, 3.9),
        _ => return None,
    })
}

fn mechanism(out: &mut [f32], rng: &mut Rng, p: &Part, e: Event, c: Catch) {
    let (body, knee, peak, hard, decay, interval) = c;
    let v = pressure(e.h.impulse, knee);
    let scale = (0.117 / p.length).powf(0.39).clamp(0.56, 1.63) * material(p);
    let hz = body * scale;
    let gain = peak * v;
    tap(out, rng, hz, decay, hard, gain);
    // Small distinct latch or opposing face, not a delayed copy of the hit.
    let gap = interval * 0.001 * (1.13 - 0.21 * v + 0.11 * rng.noise());
    tap(
        after(out, gap),
        rng,
        hz * 1.47,
        decay * 0.63,
        hard * 0.86,
        gain * 0.41,
    );
    match p.kind.as_str() {
        "escapement" | "ratchet" | "geneva" | "clockmotor" => {
            // Fixed wheel modes bind the alternating pallet faces together.
            let wheel = 815. * scale * (tune(p, "teeth", 16.) / 16.).sqrt();
            ring(out, wheel, 0.143, 0.25 * gain);
            ring(out, wheel * 2.83, 0.092, -0.21 * gain);
        }
        "ladder" | "flag" => {
            let fabric = p.kind == "flag";
            burst(
                out,
                rng,
                (430., 4320.),
                if fabric { 0.268 } else { 0.084 },
                gain * 0.083,
            );
            if !fabric {
                ring(out, 492. * (0.41 / p.height).powf(0.45), 0.127, 0.29 * gain);
            }
        }
        "measure" | "toaster" | "stapler" | "clothespin" | "pen" => {
            bend(after(out, gap), hz * 1.68, 0.067, 0.172, gain * 0.12);
            ring(out, hz * 0.411, 0.107, gain * 0.29);
            burst(out, rng, (1630., 6110.), 0.079, gain * 0.084);
        }
        "clapper" | "pencilcase" | "cup" | "trapdoor" => {
            ring(out, hz * 0.61, 0.142, gain * 0.42);
            burst(out, rng, (354., 5110.), 0.042, gain * 0.14);
        }
        "shutter" => {
            for j in 1..4 {
                tap(
                    after(out, gap * (1.4 * j as f32 + 0.31 * rng.noise())),
                    rng,
                    hz,
                    decay,
                    hard,
                    gain * 0.68,
                );
            }
        }
        "yoyo" | "switchtrack" | "locomotive" | "flap" => {
            burst(out, rng, (618., 3230.), 0.09, gain * 0.078);
        }
        _ => {}
    }
}

fn tension(out: &mut [f32], rng: &mut Rng, p: &Part, force: f32) {
    let rope = p.kind == "cord";
    let paths = match p.kind.as_str() {
        "tackle" => 4.,
        "pulley" => 2.,
        _ => 1.,
    };
    let span = p.length / paths;
    let diameter = if rope { p.width } else { 0.0038 };
    // String wave speed from measured initial tension and estimated woven
    // mass per length. Linked hardware receives a separate short knock.
    let linear_mass = 246. * diameter.powi(2);
    let f = (0.5 * (force / linear_mass).sqrt() / span).clamp(46., 1110.);
    let k = pressure(force, 1.29);
    burst(out, rng, (480., 4480.), 0.074, 0.015 * k);
    for (i, ratio) in [1., 2.06, 314. / 100., 4.28].into_iter().enumerate() {
        bend(
            out,
            f * ratio,
            0.085,
            0.208 / ratio.sqrt(),
            0.029 * k / (1 + i) as f32,
        );
    }
    if !rope {
        let hz = 1280. * (0.072 / p.width).powf(0.42) * material(p);
        tap(out, rng, hz, 0.136, 0.72, 0.068 * k);
        if p.kind == "tackle" {
            tap(after(out, 0.007), rng, hz * 0.76, 0.114, 0.57, 0.041 * k);
        }
    }
}

fn recoil(out: &mut [f32], rng: &mut Rng, p: &Part, strength: f32) {
    let k = pressure(strength, if p.kind == "doorstop" { 2.8 } else { 0.43 });
    if p.kind == "trampoline" {
        let f = (127. * (tune(p, "rate", 277.) / 277. * 0.014 / p.mass).sqrt()).clamp(76., 451.);
        bend(out, f, 0.236 * k, 0.351, 0.087 * k);
        ring(out, f * 1.594, 0.194, -0.032 * k);
        burst(out, rng, (219., 1670.), 0.127, 0.022 * k);
        return;
    }
    let scale = p.kind == "springscale";
    let stop = p.kind == "doorstop";
    let rate = if stop {
        tune(p, "spring", 0.38) / p.height.max(0.004).powi(2)
    } else {
        tune(p, "rate", 68.)
    };
    let wobble = ((rate / p.mass).sqrt() / TAU).clamp(2.4, 42.);
    let f = (if scale { 316. } else { 138. }) * (wobble / 8.).powf(0.56) * material(p);
    let tail = if stop {
        1.31
    } else if scale {
        0.215
    } else {
        0.59
    };
    let amp = k * if stop {
        0.071
    } else if scale {
        0.019
    } else {
        0.043
    };
    // Slow structural flexure modulates the much faster helical modes.
    for (ratio, gain) in [
        (1.0f32, 1.),
        (1.78, -0.63),
        (2.91, 0.48),
        (4.72, 0.38),
        (7.61, -0.24),
    ] {
        let decay = tail / ratio.sqrt();
        let mut phase = 0.;
        let mut env = amp * gain;
        let loss = (-6.907755 / (RATE * decay)).exp();
        for (i, x) in out.iter_mut().take(super::samples(1.3 * decay)).enumerate() {
            let w = (TAU * wobble * i as f32 / RATE).sin();
            phase += (TAU / RATE) * f * ratio * (1. + 2.6 * env * w);
            if phase > TAU {
                phase -= TAU;
            }
            *x += env * phase.sin() * (0.78 + 0.22 * w);
            env *= loss;
        }
    }
    tap(out, rng, 754. * material(p), 0.093, 0.62, 0.047 * k);
}

fn scatter(out: &mut [f32], rng: &mut Rng, strength: f32) {
    let k = pressure(strength, 0.00029);
    burst(out, rng, (187., 4746.), 0.071, 0.045 * k);
    bend(out, 470., 0.66, 0.138, 0.063 * k);
    for _ in 0..68 {
        let delay = 0.021 + 0.59 * rng.unit().powi(2);
        let gain = 0.0058 * k * (0.17 + rng.unit()) * (1. - delay);
        burst(after(out, delay), rng, (2270., 7140.), 0.044, gain);
    }
}

pub(super) fn trigger(scene: &Scene, mix: &mut Mix, p: &Part, hits: &[Event]) {
    let kind = p.kind.as_str();
    let mut previous = -1.;
    let mut alternate = false;
    for &e in hits {
        if e.h.impulse <= 0. || e.h.t - previous < 0.001 {
            continue;
        }
        let duration = match kind {
            "doorstop" => 1.75,
            "confetti" | "spring" => 0.82,
            "trampoline" => 0.51,
            "flag" => 0.39,
            _ => 0.28,
        };
        let mut out = voice(scene, e.start, duration);
        let mut rng = e.rng();
        let k = e.h.impulse;
        match kind {
            "candle" => burst(
                &mut out,
                &mut rng,
                (1440., 6340.),
                0.147,
                0.008 * pressure(k, 2.),
            ),
            "confetti" => scatter(&mut out, &mut rng, k),
            "cord" | "pulley" | "tackle" => tension(&mut out, &mut rng, p, k),
            "spring" | "springscale" | "trampoline" | "doorstop" => {
                recoil(&mut out, &mut rng, p, k)
            }
            _ => {
                let profile = catch(kind, alternate).expect("tested mechanism profile");
                mechanism(&mut out, &mut rng, p, e, profile);
            }
        }
        mix.add(e.start, e.h.pos, &out);
        previous = e.h.t;
        alternate = !alternate;
    }
}

pub(super) fn sign(scene: &Scene, mix: &mut Mix, p: &Part) {
    let Some(keys) = scene.tracks.get(&p.id) else {
        return;
    };
    let (s, c) = (p.yaw * 0.5).sin_cos();
    for (i, &key) in keys.iter().take(7).enumerate() {
        let mut before = 0.;
        for j in 0..scene.ticks() {
            let (pos, q) = scene.pose(key, j);
            let here = (q[0] * c - q[2] * s).abs();
            if here >= 0.994 {
                // A power cut can leave the word incomplete. Each card
                // sounds on its own first crossing of the workshop stop.
                let f = (0.994 - before) / (here - before).max(1e-6);
                let t = (j as f64 - 1. + f as f64).max(0.) / scene.fps as f64;
                let start = scene.frame(t);
                let mut out = voice(scene, start, 0.118);
                let mut rng = Rng::new(scene.seed ^ seed(&p.id) ^ i as u32);
                let hz = (1110. + 97. * i as f32) * (0.14 / p.height).powf(0.35);
                tap(&mut out, &mut rng, hz, 0.061, 0.75, 0.093);
                tap(
                    after(&mut out, 0.0043),
                    &mut rng,
                    hz * 1.83,
                    0.039,
                    0.69,
                    0.035,
                );
                mix.add(start, pos, &out);
                break;
            }
            before = here;
        }
    }
}

pub(super) fn jack(scene: &Scene, mix: &mut Mix, p: &Part, event: Option<&Event>) {
    let Some(e) = event else { return };
    let mut rng = e.rng();
    let mut latch = voice(scene, e.start, 0.181);
    let scale = (0.112 / p.length).powf(0.46);
    tap(&mut latch, &mut rng, 868. * scale, 0.105, 0.76, 0.113);
    tap(
        after(&mut latch, 0.007),
        &mut rng,
        1871. * scale,
        0.11,
        0.88,
        0.047,
    );
    mix.add(e.start, e.h.pos, &latch);

    // Release and extension can be separated by an arbitrarily blocked lid.
    // Excite the spring only after the actual slider has left its seat.
    let Some(&key) = scene.tracks.get(&p.id).and_then(|v| v.get(2)) else {
        return;
    };
    let spring = tune(p, "spring", 18.);
    if spring <= 0. {
        return;
    }
    let base = scene.pose(key, 0).0[1];
    let mut last = base;
    for j in 1..scene.ticks() {
        let pos = scene.pose(key, j).0;
        let t = j as f64 / scene.fps as f64;
        if t >= e.h.t && pos[1] > base + p.length * 0.021 {
            let amp = pressure((pos[1] - last).max(0.) * scene.fps as f32, 0.31);
            let hz = (213. * (spring / 18. * 0.061 / p.mass).powf(0.37) * scale).clamp(99., 534.);
            let start = scene.frame(t);
            let mut out = voice(scene, start, 0.87);
            bend(&mut out, hz, 0.28, 0.63, 0.048 * amp);
            bend(&mut out, hz * 1.84, 0.17, 0.33, -0.035 * amp);
            bend(&mut out, hz * 3.74, 0.34, 0.19, 0.024 * amp);
            burst(&mut out, &mut rng, (396., 2710.), 0.23, 0.012 * amp);
            let end = scene.at(key, t + 0.28);
            mix.moving(start, pos, end, &out);
            break;
        }
        last = pos[1];
    }
}
