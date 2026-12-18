//! Only a diaphragm, moving rotor, switch or plunger radiates here. A lit
//! lamp, active battery, lead or static magnetic field contributes no tone.
use super::exciter::{Band, Envelope, Phase, tap};
use super::{Mix, Part, RATE, Rng, Scene, samples, seed, tune, voice};
use crate::dsp::{Low, lp, ring};
use crate::{angle, sub};
use std::f32::consts::TAU;

fn switches(scene: &Scene, mix: &mut Mix, p: &Part, rows: &[f64]) {
    let reed = p.kind == "reed";
    let mut before = false;
    let mut rng = Rng::new(scene.seed ^ seed(&p.id));
    for r in rows.as_chunks::<4>().0 {
        let closed = r[3] > 0.;
        if closed == before {
            continue;
        }
        before = closed;
        let t = r[0] / scene.hz;
        let start = scene.frame(t);
        if start >= scene.len() {
            break;
        }
        let mut mono = voice(scene, start, 0.118);
        let f = if reed { 2835. } else { 1242. } * if closed { 1. } else { 1.21 };
        let level = if reed { 0.034 } else { 0.073 } * if closed { 1. } else { 0.63 };
        tap(
            &mut mono,
            &mut rng,
            f,
            if reed { 0.062 } else { 0.043 },
            0.78,
            level,
        );
        if reed {
            ring(&mut mono, 4360., 0.084, level * 0.33);
        } else {
            ring(&mut mono, 473., 0.072, level * 0.47);
        }
        mix.add(start, scene.position(&p.id, t), &mono);
    }
}

fn solenoid(scene: &Scene, mix: &mut Mix, p: &Part, rows: &[f64]) {
    let Some(&key) = scene.tracks.get(&p.id).and_then(|v| v.first()) else {
        return;
    };
    let mut rng = Rng::new(scene.seed ^ seed(&p.id));
    let mut edges = rows.as_chunks::<4>().0.iter().peekable();
    let mut energised = false;
    let mut travelling = false;
    let mut at_stop = false;
    let root = scene.pose(key, 0).0;
    let length = 0.046f32.min(p.length * 0.284);
    let mut last = 0.;
    let (s, c) = p.yaw.sin_cos();
    for i in 1..scene.ticks() {
        let t = i as f64 / scene.fps as f64;
        while let Some(row) = edges.next_if(|r| r[0] <= t * scene.hz + 1e-6) {
            energised = row[1].abs() >= 1.;
        }
        let pos = scene.pose(key, i).0;
        let d = sub(pos, root);
        let x = (c * d[0] - s * d[2]) / length;
        let speed = (x - last).abs() * length * scene.fps as f32;
        last = x;
        if x > 0.084 && energised {
            travelling = true;
        }
        if !travelling {
            continue;
        }
        // A powered but stalled piston cannot hit the end stop. The return
        // spring can bring a previously powered stroke home after switch-off.
        let hit = x > 0.934 && !at_stop;
        let back = x < 0.043;
        if x < 0.78 {
            at_stop = false;
        }
        if !hit && !back {
            continue;
        }
        at_stop = hit;
        travelling = !back;
        let start = scene.frame(t);
        let mut out = voice(scene, start, 0.182);
        let gain = 0.134 * (speed / (speed + 0.18)).sqrt();
        tap(
            &mut out,
            &mut rng,
            if back { 1148. } else { 827. },
            0.094,
            0.73,
            gain,
        );
        ring(&mut out, 2264., 0.121, gain * 0.27);
        mix.add(start, pos, &out);
    }
}

fn diaphragm(scene: &Scene, mix: &mut Mix, p: &Part, rows: &[f64]) {
    let buzzer = p.kind == "buzzer";
    let key = scene.tracks.get(&p.id).and_then(|v| v.first()).copied();
    if !buzzer && key.is_none() {
        return;
    }
    let level = |r: &[f64]| -> f32 {
        if r[1].abs() < 1. {
            return 0.;
        }
        if buzzer {
            (r[3] as f32 / 10000.).clamp(0., 1.)
        } else {
            (r[1].abs() as f32 / 237.).min(1.7)
        }
    };
    let at = |r: &[f64; 4]| scene.frame(r[0] / scene.hz).min(scene.len());
    let changes = rows.as_chunks::<4>().0;
    let Some(first) = changes.iter().position(|r| level(r) > 0.) else {
        return;
    };
    let start = at(&changes[first]);
    let last = changes.iter().rposition(|r| level(r) > 0.).unwrap();
    let end = changes
        .get(last + 1)
        .map_or(scene.len(), |r| (at(r) + samples(0.126)).min(scene.len()));
    if start >= end {
        return;
    }
    let mut mono = vec![0.; end - start];
    let mut amp = Envelope::default();
    let mut rotor = Low::default();
    let mut drift = Low::default();
    let mut noise = Band::new(723., 5130.);
    let mut rng = Rng::new(scene.seed ^ seed(&p.id));
    let mut phase = Phase::default();
    let pitch = tune(p, "pitch", 422.).clamp(120., 1280.);
    let ratio = tune(p, "ratio", 52.);
    let mut edges = changes[first..].iter().peekable();
    let mut power = 0.;
    let mut next = start;
    let mut motion = start;
    let mut hz = 0.;
    let mut moved = false;
    for (i, sample) in mono.iter_mut().enumerate() {
        let now = start + i;
        if now >= next {
            while let Some(row) = edges.next_if(|r| at(r) <= now) {
                power = level(row);
            }
            next = edges.peek().map_or(end, |r| at(r));
        }
        if !buzzer && now >= motion {
            let frame =
                (((now as f64 + 0.5) * scene.speed * scene.fps as f64) / RATE as f64) as usize;
            motion = scene.frame((frame + 1) as f64 / scene.fps as f64);
            let rotor_key = key.unwrap();
            let a = scene.pose(rotor_key, frame).1;
            let b = scene.pose(rotor_key, frame + 1).1;
            let omega = angle(a, b) * scene.fps as f32;
            hz = if omega > 0.21 {
                (omega * ratio / TAU).min(1860.)
            } else {
                0.
            };
        }
        let target = if buzzer || hz > 0. { power } else { 0. };
        let k = amp.follow(target, 2.7, if buzzer { 4.2 } else { 7.6 });
        if k <= 0. {
            continue;
        }
        moved = true;
        let hiss = noise.tick(rng.noise());
        if buzzer {
            // Fixed authored pitch, with weak mechanical sidebands from
            // irregular reed contacts. All partials stay below Nyquist.
            let a = phase.advance(pitch);
            let reed = a.sin() + 0.29 * (2. * a + 0.4).sin() + 0.42 * (3. * a).sin()
                - 0.15 * (5. * a).sin()
                + 0.081 * (7. * a).sin();
            let chatter = 1. + 2.7 * drift.tick(rng.noise(), lp(24.));
            *sample = k.sqrt() * (0.046 * reed * chatter + 0.0032 * hiss);
        } else {
            let shaft = rotor.tick(hz, lp(38.));
            let jitter = drift.tick(rng.noise(), lp(57.));
            let a = phase.advance(shaft * (1. + 0.082 * jitter));
            let speed = (shaft / (shaft + 26.)).sqrt();
            let motor = 0.007 * a.sin() + 0.005 * (3. * a).sin() + 0.0021 * (8. * a).sin();
            *sample = k.sqrt() * speed * (motor + (0.007 + 0.0014 * (3. * a).sin()) * hiss);
        }
    }
    if moved {
        let pos = scene.position(&p.id, 0.);
        mix.follow(start, &mono, |_| pos);
    }
}

pub(super) fn play(scene: &Scene, mix: &mut Mix, p: &Part) {
    let Some(tr) = scene.circuit.iter().find(|c| c.id == p.id) else {
        return;
    };
    match p.kind.as_str() {
        "pad" | "reed" => switches(scene, mix, p, &tr.rows),
        "solenoid" => solenoid(scene, mix, p, &tr.rows),
        "buzzer" | "motor" => diaphragm(scene, mix, p, &tr.rows),
        _ => {}
    }
}
