//! Force pulse and two resonant bodies. The solver already groups sustained
//! contact by body. In particular a domino row has many bodies with one id.
use crate::{
    Hit, Mix, Point, RATE, Scene,
    body::{Bank, Body},
    dsp::{Low, Rng, lp, ring, smooth},
    norm, rotate, sub,
};
use std::f32::consts::PI;

fn strike_site(scene: &Scene, id: &str, h: &Hit, second: bool) -> (Point, u32) {
    let Some(p) = scene.part(id) else {
        return (h.pos, 0);
    };
    let mut origin = p.pos;
    let mut piece = 0;
    let (a, b) = (p.yaw * 0.5).sin_cos();
    let mut rot = [0., -a, 0., b];
    if let Some(keys) = scene.tracks.get(id) {
        let t = (h.t * scene.fps as f64).round() as usize;
        let mut first = (f32::INFINITY, 0);
        let mut next = first;
        for &i in keys {
            let d = norm(sub(h.pos, scene.at(i, h.t)));
            if d < first.0 {
                next = first;
                first = (d, i);
            } else if d < next.0 {
                next = (d, i);
            }
        }
        let index = if second && keys.len() > 1 {
            next.1
        } else {
            first.1
        };
        let (o, q) = scene.pose(index, t);
        piece = index as u32;
        origin = o;
        rot = [-q[0], -q[1], -q[2], q[3]];
    }
    let local = rotate(rot, sub(h.pos, origin));
    (
        [
            local[0] / p.length,
            local[1] / p.height.max(0.005),
            local[2] / p.width,
        ],
        piece,
    )
}

// Attack roughness changes from hit to hit. Pole frequencies belong to the
// object. Contact duration determines which modes can actually be excited.
fn vibrate(
    out: &mut [f32],
    body: Body,
    site: Point,
    pulse: f32,
    gain: f32,
    held: f32,
    rng: &mut Rng,
) {
    let m = body.m;
    let mut identity = Rng::new(body.seed);
    // Small points, solid blocks and clamped boards shed energy rapidly.
    // Hollow instruments and sheet metal retain the longer coherent tails.
    let (presence, loss_scale) = match body.profile.resonator {
        "sphere" => (0.38, 0.39),
        "tile" => (0.53, 0.54),
        "solid" => (0.67, 0.62),
        "plank" | "rail" => (0.7, 0.71),
        "frame" => (0.67, 0.69),
        _ => (0.91, 0.91),
    };
    let point = 0.73 * site[0] + 0.48 * site[1] + 0.34 * site[2];
    let symmetry = matches!(body.profile.resonator, "sphere" | "solid");
    let rad = gain * presence * m.radiation * (0.39 + 0.38 * m.elasticity);
    for i in 0..body.ratios().len() {
        let (hz, t60) = body.mode(i);
        if hz > 19500. {
            continue;
        }
        let shape = (PI * (1. + i as f32 * 0.46) * point + identity.unit() * PI).sin();
        let amount = if symmetry {
            0.78 + 0.22 * shape
        } else {
            0.31 + 0.69 * shape.abs()
        };
        let drive = 1. / (1. + (pulse * hz * 0.84).powi(3));
        let taper = (1. + i as f32 * 0.61).powf(0.93 - 0.42 * m.brightness);
        let amp = rad * amount * drive * (1. + 0.109 * rng.noise()) / taper;
        if amp.abs() < 0.000002 {
            continue;
        }
        let loss = (1. - 0.52 * held) * (0.86 + 0.26 * identity.unit());
        ring(
            out,
            hz,
            t60 * loss * loss_scale,
            amp * if identity.unit() < 0.27 { -1. } else { 1. },
        );
    }
}
fn pulse(out: &mut [f32], duration: f32, gain: f32, bright: f32, grain: f32, rng: &mut Rng) {
    let mut low = Low::default();
    let mut high = Low::default();
    let cutoff = lp(1380. + 9660. * bright);
    let body = lp(370. + 740. * bright);
    let n = (duration * RATE).max(3.);
    let time = 0.0011 + duration * 1.6;
    let decay = (-1. / (time * RATE)).exp();
    let mut env = 1.;
    for (i, y) in out.iter_mut().take((time * RATE * 9.) as usize).enumerate() {
        let f = (i as f32 / n).min(1.);
        let pressure = (f * PI).sin().powi(2);
        let rough = rng.noise() * env * (0.37 + 0.32 * grain) * smooth(i as f32 / 3.);
        let v = low.tick(pressure + rough, cutoff);
        *y += gain * (v - high.tick(v, body));
        env *= decay;
    }
}

fn hit(scene: &Scene, bank: &Bank, h: &Hit, rng: &mut Rng, short: bool) -> Vec<f32> {
    let a = bank.get(&h.a);
    let b = bank.get(&h.b);
    let reduced = if a.fixed {
        b.mass
    } else if b.fixed {
        a.mass
    } else {
        a.mass * b.mass / (a.mass + b.mass)
    };
    let speed = h.impulse / reduced;
    let hard = 2. * a.m.hardness * b.m.hardness / (a.m.hardness + b.m.hardness);
    let bright = (a.m.brightness * b.m.brightness).sqrt();
    let grain = (a.m.grain + b.m.grain) * 0.5;
    let energy = h.impulse / reduced.sqrt();
    let mut gain = (1. - (-5.3 * energy.powf(0.81)).exp()) * 0.207;
    let pa = scene.part(&h.a);
    let pb = scene.part(&h.b);
    let parts = [pa, pb];
    let mut held = [0.; 2];
    let grounded = h.b.is_empty() || h.pos[1] < 0.004;
    for (i, p) in parts.iter().enumerate() {
        let Some(p) = p else { continue };
        if p.kind == "spring" && !grounded {
            // A load strikes the platform, not the free steel winding. Its
            // mass arrests high coil modes. The slower helical recoil is
            // excited separately at the recorded release, if any.
            let load = parts[1 - i].map_or(0., |o| o.mass / (o.mass + p.mass));
            held[i] = 0.62 + 0.38 * load;
            gain *= 0.79 - 0.28 * load;
        }
        if p.kind == "domino" {
            if grounded {
                gain *= 0.71;
                held[i] = 0.68
            } else {
                gain *= 1.08
            }
        }
        if matches!(
            p.kind.as_str(),
            "ramp" | "funnel" | "loop" | "spiral" | "halfpipe" | "bank" | "tube" | "railway"
        ) {
            gain *= 0.09 + 0.91 * smooth(speed / 0.57);
        }
        if matches!(
            p.kind.as_str(),
            "gong"
                | "snare"
                | "triangle"
                | "castanets"
                | "tambourine"
                | "cymbal"
                | "kalimba"
                | "musicbox"
                | "singingbowl"
        ) {
            // A recorded signal carries the sustained voice; leave the contact
            // and striker audible without playing the instrument twice.
            held[i] = 1.;
            gain *= 0.47;
        }
    }
    let strength = a.m.radiation.min(b.m.radiation);
    let bounce = parts.iter().flatten().map(|p| p.bounce).sum::<f32>();
    gain *= strength.powf(0.57) * (0.89 + 0.17 * bounce.min(1.));
    if gain < 0.000006 {
        return vec![];
    }
    let duration = (0.000086 + 0.00155 * (1. - hard).powf(2.6))
        * (reduced / 0.045).clamp(0.2, 16.).powf(0.18)
        * (1. / (0.37 + speed)).clamp(0.15, 3.).powf(0.17);
    let len = (RATE
        * (1.39 * a.decay.max(b.decay).max(0.097)).min(if short { 0.125 } else { 1.88 }))
        as usize;
    let mut mono = vec![0.; len.min(scene.len().saturating_sub(scene.frame(h.t)))];
    pulse(
        &mut mono,
        duration,
        gain * (0.73 + 0.28 * hard),
        bright,
        grain,
        rng,
    );
    for (i, (body, id)) in [(a, &h.a), (b, &h.b)].iter().enumerate() {
        let drive = if held[i] > 0. && parts[i].is_some_and(|p| p.kind == "spring") {
            0.36
        } else if body.fixed {
            0.64
        } else {
            0.71
        };
        let (site, piece) = strike_site(scene, id, h, h.a == h.b && i == 1);
        let mut object = *body;
        // A row ID represents several separate physical tiles. Retain the
        // local resonator identity of the nearest one rather than cloning
        // the same phases across a row of otherwise identical blocks.
        if object.profile.resonator == "tile" {
            object.seed ^= piece.wrapping_mul(41327);
            object.hz *= 1. + 0.023 * Rng::new(object.seed).noise();
        }
        vibrate(
            &mut mono,
            object,
            site,
            duration,
            gain * drive,
            held[i],
            rng,
        );
    }
    // A clamped object also excites the work surface. Suspended bodies
    // transfer very little energy until one of them touches the ground.
    let coupled = if grounded {
        0.32
    } else {
        0.22 * (a.mounted + b.mounted).min(1.) / (1. + h.pos[1].abs() * 1.8)
    };
    if coupled > 0. {
        let pitch = bank.bench.hz;
        ring(&mut mono, pitch * 0.61, 0.102, gain * coupled);
        ring(&mut mono, pitch * 1.81, 0.077, gain * coupled * 0.66);
    }
    let n = mono.len();
    let onset = (duration * RATE * 0.43).max(2.);
    for (i, x) in mono.iter_mut().enumerate().take(onset.ceil() as usize) {
        *x *= 0.16 + 0.84 * smooth(i as f32 / onset)
    }
    if n > 192 {
        for (i, y) in mono[n - 192..].iter_mut().enumerate() {
            *y *= smooth((191 - i) as f32 / 192.)
        }
    }
    mono
}

pub fn render(s: &Scene, bank: &Bank, mix: &mut Mix) {
    let mut prev: Option<&Hit> = None;
    let mut local = vec![0u32; (s.duration * 10.).ceil() as usize + 1];
    for h in &s.hits {
        if h.kind == "impact" {
            local[(h.t * 10.) as usize] += 1;
        }
    }
    for (i, h) in s.hits.iter().enumerate() {
        if h.kind != "impact" || h.impulse <= 0. || h.t >= s.duration {
            continue;
        }
        if let Some(p) = prev
            && h.t - p.t < 0.001
            && p.a == h.a
            && p.b == h.b
            && norm(sub(h.pos, p.pos)) < 0.00045
            && h.impulse <= p.impulse * 0.17
        {
            continue;
        }
        prev = Some(h);
        let mut rng = Rng::new(s.seed ^ bank.get(&h.a).seed ^ (i as u32).wrapping_mul(1234577));
        let short = local[(h.t * 10.) as usize] > 130 && h.impulse < 0.015;
        let mono = hit(s, bank, h, &mut rng, short);
        mix.cue(s.frame(h.t), h.t, h.pos, h.pos, &mono);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Part;
    fn drop(finish: &str) -> Vec<[f32; 2]> {
        let mut s = Scene {
            duration: 0.65,
            speed: 1.5,
            hz: 240.,
            fps: 60,
            ..Default::default()
        };
        s.parts.push(Part {
            id: "ball".into(),
            kind: "marble".into(),
            length: 0.036,
            width: 0.04,
            mass: 0.06,
            material: finish.into(),
            ..Default::default()
        });
        s.hits.push(Hit {
            a: "ball".into(),
            t: 0.12,
            impulse: 0.072,
            kind: "impact".into(),
            ..Default::default()
        });
        s.prepare(vec![]).unwrap();
        let mut mix = Mix::new(&s);
        render(&s, &Bank::new(&s), &mut mix);
        mix.finish()
    }
    #[test]
    fn on_time_and_distinct() {
        let glass = drop("glass");
        assert_eq!(glass.iter().position(|v| v[0] != 0.).unwrap(), 3840);
        assert_eq!(glass, drop("glass"));
        let rubber = drop("rubber");
        let delta = |x: &[[f32; 2]]| {
            x.windows(2)
                .map(|p| (p[1][0] - p[0][0]).powi(2))
                .sum::<f32>()
        };
        assert!(delta(&glass) > 4. * delta(&rubber));
        assert_ne!(glass, drop("steel"));
    }
}
