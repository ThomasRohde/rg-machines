//! Friction, small clearances, loaded shafts and mesh. Discrete recorded
//! stops and releases live in special. This layer only runs when something
//! demonstrably moves. Rate is read from body travel, not the motor setting.
use crate::{
    Eyelet, Mix, Part, Point, RATE, Scene, add, angle,
    body::{Bank, Body},
    dsp::{Low, Mode, Rng, lp, smooth},
    mul, norm, rotate, sub,
};
use std::f32::consts::TAU;

#[derive(Default, Copy, Clone)]
struct Drive {
    speed: f32,  // tangential travel in m/s
    travel: f32, // angular advance or distance through a contact feature
    load: f32,
    joint: f32,
}

fn bearing(s: &Scene, index: usize, tick: usize) -> (f32, f32) {
    let (a, q) = s.pose(index, tick);
    let (b, u) = s.pose(index, tick + 1);
    (norm(sub(b, a)), angle(q, u))
}
fn eye(scene: &Scene, e: &Eyelet, t: usize) -> Point {
    if let Some(p) = e.fixed {
        return p;
    }
    let Some(i) = scene
        .tracks
        .get(&e.part)
        .and_then(|v| e.body.parse::<usize>().ok().and_then(|k| v.get(k)))
    else {
        return scene.position(&e.part, t as f64 / scene.fps as f64);
    };
    let (pos, rot) = scene.pose(*i, t);
    add(pos, rotate(rot, e.local))
}
fn cable(scene: &Scene, p: &Part) -> Vec<Drive> {
    let Some([Some(a), Some(b)]) = &p.ends else {
        return Vec::new();
    };
    let r = p.width * 0.43;
    let tackle = p.kind == "tackle";
    let c = p.yaw.cos();
    let s = p.yaw.sin();
    let left = add(p.pos, [-r * c, p.height, r * s]);
    let right = add(
        p.pos,
        mul([r * c, 0., -r * s], if tackle { 2. } else { 1. }),
    );
    let right = add(right, [0., p.height, 0.]);
    let line = |i| {
        let x = eye(scene, a, i);
        let y = eye(scene, b, i);
        if matches!(p.kind.as_str(), "band" | "cord") {
            let d = norm(sub(x, y));
            (d, d)
        } else {
            let u = norm(sub(x, left));
            let v = norm(sub(
                add(y, [0., if tackle { 1.35 * r } else { 0. }, 0.]),
                right,
            ));
            (u, u + (v + r * TAU * 0.5) * if tackle { 2. } else { 1. })
        }
    };
    let mut previous = line(0);
    (1..scene.ticks())
        .map(|i| {
            let now = line(i);
            let path = (now.0 - previous.0).abs();
            let delta = now.1 - p.length;
            let strain = if p.kind == "band" {
                smooth(delta / p.length * 7.)
            } else {
                smooth((delta + 0.002) * 500.)
            };
            let load = if p.kind == "band" {
                (p.tune["stiffness"] * delta).clamp(0., 2.).sqrt()
            } else {
                1.
            };
            previous = now;
            Drive {
                speed: path * scene.fps as f32 * strain,
                travel: path / (TAU * r),
                load,
                joint: 0.,
            }
        })
        .collect()
}

// Back-project a recorded axle into the arc of a mounted toy rail. A seam
// belongs to actual track ends; a sleeper is a much weaker disturbance.
fn track(s: &Scene, point: Point) -> Option<(&str, f32)> {
    s.parts
        .iter()
        .filter(|p| p.kind == "railway")
        .find_map(|p| {
            let [x, y, z] = sub(point, p.pos);
            if (y - p.height - 0.018).abs() > 0.006 {
                return None;
            }
            let (sin, cos) = p.yaw.sin_cos();
            let u = x * cos - z * sin;
            let v = x * sin + z * cos;
            let k = p.tune["curve"].to_radians() / p.length;
            let d = if k.abs() > 0.001 {
                (k * u).atan2(1. + k * v) / k
            } else {
                u
            };
            let offset = if k.abs() > 0.001 {
                ((1. + k * v).hypot(k * u) - 1.) / k
            } else {
                v
            };
            if d.abs() > p.length * 0.5 + 0.002 || offset.abs() > 0.012 {
                return None;
            }
            Some((p.id.as_str(), k.abs().min(10.) * 0.1))
        })
}

fn motion(s: &Scene, p: &Part, kind: &str, index: usize, other: Option<usize>) -> Vec<Drive> {
    let fps = s.fps as f32;
    let r = (p.length * 0.5).clamp(0.005, 0.16);
    let connected = p.tune.get("engaged").is_none_or(|x| *x > 0.);
    let mut last_rail = None;
    let mut previous = 0.;
    let mut data = Vec::with_capacity(s.ticks());
    for i in 0..s.ticks() - 1 {
        let (d, theta) = bearing(s, index, i);
        let (run, aux) = other.map_or((0., 0.), |j| bearing(s, j, i));
        let turning = theta * r;
        let mut drive = Drive {
            speed: turning * fps,
            travel: theta / TAU,
            load: 1.,
            joint: 0.,
        };
        match kind {
            "gear" => {
                let teeth = p.tune["input"];
                drive.travel *= teeth;
                if !connected || aux < 0.000002 {
                    // A turning, out-of-mesh shaft still has its own bearing.
                    drive.speed = (theta + aux) * r * fps;
                    drive.travel = 0.;
                    drive.load = 0.16;
                } else {
                    drive.load = 0.58
                        + 0.42 * (aux * p.tune["output"] / (theta * teeth).max(0.0001)).min(1.);
                }
            }
            "rack" => {
                drive.speed = run * fps;
                drive.travel = theta * 16. / TAU;
            }
            "cam" | "crank" => {
                drive.speed = (turning * 0.42 + run) * fps;
                drive.load = 0.42 + 0.64 * (run * fps * 6.).min(1.);
                drive.travel *= 2.;
            }
            "index" => {
                drive.load = if connected {
                    0.23 + 0.81 * (aux * fps * 0.31).min(1.)
                } else {
                    0.14
                };
                drive.speed = (turning + aux * r) * fps;
                drive.travel = 0.;
            }
            "hinge" | "fall" => {
                drive.speed = theta * fps * r.min(0.042);
                drive.travel = 0.;
                if kind == "fall" {
                    let (pos, _) = s.pose(index, i);
                    if pos[1] > p.height * 0.56 + p.pos[1] {
                        drive.speed = 0.;
                    }
                }
            }
            "spring" | "slide" | "sling" | "fabric" => {
                drive.speed = (d + turning) * fps;
                drive.travel = if kind == "fabric" { d / 0.038 } else { 0. };
                if kind == "sling"
                    && !s
                        .parts
                        .iter()
                        .any(|q| q.ends.iter().flatten().flatten().any(|e| e.part == p.id))
                {
                    drive.speed = 0.;
                }
            }
            "wheels" => {
                let toy = matches!(p.kind.as_str(), "locomotive" | "duck");
                drive.speed = if toy {
                    (run.min(aux * 0.023) + d) * 0.5 * fps
                } else {
                    d * fps
                };
                drive.travel = if toy { aux / TAU } else { d / 0.072 };
                if p.kind == "locomotive" {
                    let axle = s.pose(other.unwrap_or(index), i).0;
                    let here = track(s, axle);
                    if let Some((id, bend)) = here {
                        if last_rail.is_some() && last_rail != Some(id) {
                            drive.joint = 1.;
                        }
                        drive.load = 1. + bend * 0.41;
                    } else {
                        drive.load = 0.46;
                    }
                    last_rail = here.map(|a| a.0);
                }
            }
            "rock" => {
                drive.speed = (turning * 0.46 + d * 0.54) * fps;
                drive.travel = 0.;
                drive.load = (0.44 + drive.speed * 1.1).min(1.);
            }
            "spin" => {
                drive.speed = theta * r.min(0.021) * fps;
                if p.kind == "yoyo" {
                    drive.speed = theta * p.tune.get("axle").copied().unwrap_or(4.) * 0.001 * fps;
                }
            }
            "spindle" => {
                if p.kind == "ratchet" {
                    drive.travel = 0.
                }
            }
            _ => unreachable!("unknown movement route"),
        }
        let change = (drive.speed - previous).abs();
        drive.load *= 1. + 0.26 * (change * 4.).min(1.);
        previous = drive.speed;
        drive.speed = drive.speed.clamp(0., 5.);
        if drive.speed < 0.0035 {
            drive.speed = 0.;
            drive.travel = 0.;
        }
        data.push(drive);
    }
    data
}

struct Mechanism {
    rng: Rng,
    modes: [Mode; 4],
    rough: f32,
    clack: f32,
    colour: f32,
    drive: f32,
    low: Low,
    mid: Low,
    structure: Low,
    drift: Low,
    pulse: f32,
    envelope: f32,
    phase: f32,
    dent: f32,
    wheel: bool,
    tie: f32,
    noise_level: f32,
}
impl Mechanism {
    fn new(p: &Part, b: Body, instance: u32) -> Self {
        // Spectral centre, dry friction, transient strength and shell damping.
        let (colour, rough, clack, loss) = match b.profile.motion {
            "gear" => (5260., 0.46, 0.82, 0.34),
            "rack" => (4700., 0.74, 0.87, 0.39),
            "index" => (3600., 0.62, 0., 0.53),
            "cam" => (1780., 0.86, 0.52, 0.21),
            "crank" => (3120., 0.83, 0.76, 0.24),
            "cable" | "sling" => (2830., 0.81, 0.21, 0.17),
            "spring" => (1850., 0.45, 0., 0.55),
            "hinge" => (2640., 0.58, 0., 0.28),
            "fall" => (1560., 0.39, 0., 0.17),
            "wheels" => (2370., 1.02, 0.58, 0.36),
            "rock" => (1570., 0.91, 0., 0.25),
            "spin" => (4700., 0.52, 0.13, 0.21),
            "slide" => (3760., 1., 0.38, 0.23),
            "spindle" => (3180., 0.54, 0.27, 0.3),
            "fabric" => (2260., 1.23, 0.34, 0.19),
            _ => unreachable!(),
        };
        let mut rng = Rng::new(b.seed ^ instance);
        let modes = std::array::from_fn(|i| {
            // A second damped structure below the object modes represents
            // the bearing, mounting or runner, rather than a synthetic drone.
            let (hz, t60) = b.mode(i);
            let f = if i == 0 {
                (b.hz * 0.38).clamp(159., 761.)
            } else {
                hz
            };
            Mode::new(
                f,
                (t60 * loss * 0.65).clamp(0.009, 0.057),
                [0.112, 0.078, 0.053, 0.031][i],
            )
        });
        let drive = b.profile.drive
            * (p.mass / 0.06).clamp(0.26, 3.).powf(0.19)
            * (p.friction * 0.32 + 0.82)
            * (0.65 + 0.53 * b.m.radiation);
        Self {
            phase: 0.,
            wheel: p.kind == "locomotive",
            tie: 0.,
            noise_level: match b.profile.motion {
                "wheels" => 0.29,
                "rock" => 0.39,
                "gear" | "spindle" | "index" => 0.58,
                "hinge" | "fall" => 0.6,
                _ => 0.81,
            },
            dent: rng.unit(),
            rng,
            modes,
            colour,
            rough,
            clack,
            drive,
            low: Low::default(),
            mid: Low::default(),
            structure: Low::default(),
            drift: Low::default(),
            pulse: 0.,
            envelope: 0.,
        }
    }

    fn emit(&mut self, a: Drive, b: Drive, out: &mut [f32]) {
        let n = out.len().max(1) as f32;
        let freq = lp(self.colour * (0.53 + a.speed.sqrt() * 0.8));
        let energy = |d: Drive| d.load * (d.speed * 3.4).min(2.).sqrt();
        let start = energy(a);
        let end = energy(b);
        self.pulse += a.joint * 0.87;
        for (i, sample) in out.iter_mut().enumerate() {
            let level = start + (end - start) * (i as f32 / n);
            self.envelope += 0.008 * (level - self.envelope);
            self.phase += (a.travel / n).min(0.31);
            if self.wheel && a.load >= 1. {
                self.tie += a.travel * 3.53 / n;
                if self.tie >= 1. {
                    self.tie = self.tie.fract();
                    self.pulse += 0.19 + 0.16 * self.rng.unit();
                }
            }
            if self.phase >= 1. {
                self.phase = self.phase.fract();
                self.pulse += self.clack * (0.39 + self.dent * 0.38 + self.rng.noise() * 0.19);
                self.dent = self.rng.unit();
            }
            let v = self.rng.noise();
            let load = (1. + self.drift.tick(v, 0.0016) * 8.).clamp(0.3, 1.77);
            let fine = self.low.tick(v, freq);
            let body = (TAU * self.phase).cos();
            let scrape =
                self.noise_level * (1. + 0.27 * body) * (fine - self.mid.tick(fine, 0.075));
            if self.rng.unit() < a.speed * 0.006 {
                self.pulse += self.rng.unit().powi(3) * self.rough * 0.41;
            }
            let excite = self.pulse + self.rough * load * 0.215 * scrape;
            self.pulse *= 0.69;
            let filtered = excite - self.structure.tick(excite, 0.011);
            let mut y = 0.;
            for m in &mut self.modes {
                y += m.tick(filtered * self.envelope)
            }
            *sample = self.drive
                * 0.047
                * (y + self.envelope * (0.29 * filtered + 0.12 * scrape * self.rough));
        }
    }
}

fn play(s: &Scene, p: &Part, bank: &Bank, mix: &mut Mix, track: Option<usize>, data: Vec<Drive>) {
    let Some(mut first) = data.iter().position(|v| v.speed > 0.) else {
        return;
    };
    let mut synth = Mechanism::new(p, bank.get(&p.id), track.unwrap_or(0) as u32 ^ s.seed);
    let at = |i: usize| s.frame(i as f64 / s.fps as f64).min(s.len());
    let tail = (0.098 * s.speed * s.fps as f64).ceil() as usize + 1;
    while first < data.len() {
        let mut last = first;
        let mut i = first;
        while i < data.len() && i - last <= tail {
            if data[i].speed > 0. {
                last = i;
            }
            i += 1;
        }
        let left = at(first);
        let mut mono = vec![0.; at(i) - left];
        for j in first..i {
            synth.emit(
                data[j],
                data.get(j + 1).copied().unwrap_or_default(),
                &mut mono[at(j) - left..at(j + 1) - left],
            );
        }
        let n = mono.len();
        for j in 0..n.min(120) {
            mono[j] *= smooth(j as f32 / 120.);
            mono[n - 1 - j] *= smooth(j as f32 / 120.);
        }
        let anchor = add(p.pos, [0., p.height, 0.]);
        mix.follow(left, &mono, |k| {
            track.map_or(anchor, |idx| {
                s.at(idx, (left + k) as f64 * s.speed / RATE as f64)
            })
        });
        first = i;
        while first < data.len() && data[first].speed == 0. {
            first += 1
        }
    }
}
pub fn render(s: &Scene, bank: &Bank, mix: &mut Mix) {
    for p in &s.parts {
        let kind = bank.get(&p.id).profile.motion;
        if matches!(kind, "none" | "roll" | "track") || (kind == "slide" && p.motion == "dynamic") {
            continue;
        }
        if kind == "cable" {
            play(s, p, bank, mix, None, cable(s, p));
            continue;
        }
        let Some(keys) = s.tracks.get(&p.id) else {
            continue;
        };
        let count = if matches!(kind, "fall" | "hinge" | "fabric") {
            keys.len()
        } else {
            1
        };
        for &idx in keys.iter().take(count) {
            play(
                s,
                p,
                bank,
                mix,
                Some(idx),
                motion(s, p, kind, idx, keys.get(1).copied()),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn gear(engaged: bool, moving: bool) -> f32 {
        let mut scene = Scene {
            duration: 0.6,
            speed: 1.,
            fps: 60,
            hz: 240.,
            ..Default::default()
        };
        scene.parts.push(Part {
            id: "a".into(),
            kind: "spur".into(),
            motion: "hinge".into(),
            mass: 0.06,
            length: 0.085,
            width: 0.03,
            tune: [
                ("input".into(), 16.),
                ("engaged".into(), if engaged { 1. } else { 0. }),
                ("output".into(), 24.),
            ]
            .into(),
            material: "brass".into(),
            ..Default::default()
        });
        scene.keys = vec!["a:0".into(), "a:1".into()];
        let mut data = vec![];
        for i in 0..scene.ticks() {
            for ratio in [1., -0.6667] {
                let (s, c) = (if moving { i as f32 * 0.081 * ratio } else { 0. }).sin_cos();
                data.extend([0., 0., 0., 0., 0., s, c]);
            }
        }
        scene.prepare(data).unwrap();
        let mut mix = Mix::new(&scene);
        render(&scene, &Bank::new(&scene), &mut mix);
        mix.direct.iter().flatten().map(|x| x * x).sum()
    }
    #[test]
    fn mesh_needs_motion_and_engagement() {
        assert_eq!(gear(true, false), 0.);
        assert!(gear(true, true) > gear(false, true) * 4.);
    }
}
