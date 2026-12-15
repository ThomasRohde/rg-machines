//! Distributed contact. The solver samples rolling momentum about every
//! 70 ms. Resynthesize a continuously traversed surface between observations.
//! Do not turn the observation cadence into a train of sounds.
use crate::{
    Hit, Mix, Part, Point, RATE, Scene, angle,
    body::{Bank, Body},
    dsp::{Low, Mode, Rng, lp, smooth},
    lerp, norm, rotate, sub,
};
use std::f32::consts::TAU;

mod wood;

struct Grain {
    u: f32,
    a: f32,
    b: f32,
}
impl Grain {
    fn new(r: &mut Rng) -> Self {
        Self {
            u: r.unit(),
            a: r.noise(),
            b: r.noise(),
        }
    }
    #[inline]
    fn at(&mut self, step: f32, r: &mut Rng) -> f32 {
        // Smooth value noise indexed by travelled distance. Above the useful
        // spatial Nyquist limit use a band-limited stochastic bed instead.
        self.u += step.min(0.44);
        if self.u >= 1. {
            self.u -= 1.;
            self.a = self.b;
            self.b = r.noise();
        }
        self.a + smooth(self.u) * (self.b - self.a)
    }
}
#[derive(Clone, Copy, Default)]
struct Contact {
    t: f64,
    pos: Point,
    speed: f32,
    spin: f32,
    slip: f32,
    load: f32,
}
trait Surface {
    fn section(&mut self, a: Contact, b: Contact, output: &mut [f32], speed: f32);
}

struct Texture {
    rng: Rng,
    profile: [Grain; 3],
    bed: [Mode; 5],
    local: [Mode; 7],
    contour: Grain,
    strain: Low,
    skirt: Low,
    ripple: f32,
    rims: [Mode; 2],
    macro_low: Low,
    surface: Low,
    high: Low,
    scrape: Low,
    previous: f32,
    pop: f32,
    phase: f32,
    lobes: f32,
    hardness: f32,
    rough: f32,
    gain: f32,
    wheel: f32,
    curve: f32,
    facets: f32,
    slide: bool,
    tone: f32,
    travel: f32,
    old_load: f32,
}
impl Texture {
    fn new(p: &Part, ball: Body, track: Body, kind: &str, seed: u32) -> Self {
        let mut rng = Rng::new(seed);
        let mode = |b: Body, i: usize, level: f32, loss: f32| {
            let (hz, t60) = b.mode(i);
            let sustain = (t60 * loss).clamp(0.012, 0.091);
            Mode::new(hz, sustain, level * (0.047 / sustain).sqrt())
        };
        let bed = std::array::from_fn(|i| {
            mode(
                track,
                [0, 1, 2, 4, 7][i],
                [0.027, 0.025, 0.021, 0.021, 0.019][i],
                0.28,
            )
        });
        let rims = [mode(ball, 0, 0.013, 0.12), mode(ball, 2, 0.008, 0.14)];
        // Bending near the contact patch is governed by the local span and
        // contact size, not the length of the entire track. Feed a group of
        // broad resonances that change weight as the contact traverses nodes.
        let local_scale = (0.036 / p.length).clamp(0.42, 1.9).powf(0.42)
            * track.m.pitch.powf(0.61)
            * ball.m.pitch.powf(0.16);
        let local = std::array::from_fn(|i| {
            let f = [516., 722., 926., 1090., 1294., 1648., 2115.][i] * local_scale;
            let t = [0.018, 0.015, 0.014, 0.013, 0.012, 0.011, 0.009][i];
            let weight = [0.019, 0.044, 0.083, 0.137, 0.142, 0.113, 0.068][i];
            Mode::new(f, t, weight)
        });
        let hardness = (ball.m.hardness * track.m.hardness).sqrt();
        let rough = 0.76 * track.m.grain + 0.24 * ball.m.grain;
        let curve = match kind {
            "funnel" => 1.,
            "spiral" => 0.83,
            "loop" => 0.59,
            "tube" => 0.67,
            "bank" | "halfpipe" => 0.46,
            _ => 0.,
        };
        let (lobes, facets) = match p.kind.as_str() {
            "pencil" => (6., 1.),
            "egg" => (2., 0.43),
            "coin" | "lid" => (1., 0.33),
            "spool" => (2., 0.21),
            _ => (1., 0.07),
        };
        let gain = ball.profile.drive
            * (ball.mass / 0.048).clamp(0.08, 4.).powf(0.3)
            * track.m.radiation
            * ball.m.radiation
            * (if track.profile.motion == "track" {
                track.profile.drive
            } else {
                0.87
            });
        Self {
            local,
            contour: Grain::new(&mut rng),
            strain: Low::default(),
            skirt: Low::default(),
            ripple: if p.kind == "marble" {
                if p.material == "glass" { 0.23 } else { 0.16 }
            } else {
                0.18
            },
            profile: std::array::from_fn(|_| Grain::new(&mut rng)),
            phase: rng.unit(),
            rng,
            bed,
            rims,
            macro_low: Low::default(),
            surface: Low::default(),
            high: Low::default(),
            scrape: Low::default(),
            previous: 0.,
            pop: 0.,
            lobes,
            facets,
            hardness,
            rough,
            gain,
            wheel: (0.54 + ball.m.brightness * 0.49) * hardness,
            curve,
            slide: !p.rolls,
            tone: 0.,
            travel: 0.,
            old_load: 0.,
        }
    }
}

impl Surface for Texture {
    fn section(&mut self, a: Contact, b: Contact, output: &mut [f32], speed: f32) {
        let n = output.len().max(1) as f32;
        let cutoff = lp(610. + self.hardness * (1300. + (a.speed * 3800.).min(8900.)));
        let brush = lp(1150. + self.hardness * 5100.);
        let pop_decay = 0.5 + 0.36 * (1. - self.hardness);
        // Texture is fixed in distance. Lateral load transfers energy between
        // node groups on curves, without any retuning of a ringing pole.
        let size = a.speed * 0.57;
        let width = (0.54 + size).min(1.46);
        for (i, sample) in output.iter_mut().enumerate() {
            let u = i as f32 / n;
            let v = a.speed + (b.speed - a.speed) * u;
            let spin = a.spin + (b.spin - a.spin) * u;
            let slip = a.slip + (b.slip - a.slip) * u;
            let load = a.load + (b.load - a.load) * u;
            self.old_load += 0.0028 * (load - self.old_load);
            let ds = v * speed / RATE;
            self.travel += ds;
            let patch = self
                .contour
                .at(ds * (32. + self.curve * 14.), &mut self.rng);
            let coarse = self.profile[0].at(ds * 124., &mut self.rng);
            let fine = self.profile[1].at(ds * 1528., &mut self.rng);
            let micro = self.profile[2].at(ds * 6394., &mut self.rng);
            let h = (coarse * 0.67 + fine * 0.54 + micro * 0.28) * self.rough;
            let dd = h - self.previous;
            self.previous = h;
            self.phase += spin * speed * self.lobes / (RATE * TAU);
            if self.phase >= 1. {
                self.phase = self.phase.fract();
                self.pop += self.facets * (0.62 + 0.38 * self.rng.unit());
            }
            // Irregular contacts, different scales for grit, edges and scuff.
            if self.rng.unit() < ds * (580. + 520. * self.rough) {
                self.pop += (0.048 + 0.71 * self.rng.unit().powi(4)) * self.rough;
            }
            let grain = self.pop;
            self.pop *= pop_decay;
            let wobble = (TAU * self.phase).cos();
            let drift = (self.travel * 33.).sin();
            let lobe = (self.ripple * wobble + 0.08 * (TAU * 2. * self.phase + drift).sin())
                / (1. + 0.34 * v);
            let load_mod = (1.
                + lobe
                + 0.31 * patch
                + 0.18 * coarse
                + self.curve * (0.16 * drift + 0.12 * coarse))
                .clamp(0.22, 1.91);
            let white = self.rng.noise();
            let x = (0.34 * dd + 0.56 * grain + 0.011 * white) * load_mod;
            self.tone += 0.001 * (cutoff - self.tone);
            let mid = self.surface.tick(x, self.tone);
            let drive = mid - self.macro_low.tick(mid, 0.046);
            let brush = self.scrape.tick(white, brush);
            let grit = brush - self.high.tick(brush, 0.118);
            let slip_energy =
                slip * (0.4 + 0.31 * self.rough) * (0.94 + 0.37 * fine + 0.24 * coarse);
            let mut y = 0.;
            for m in &mut self.bed {
                y += m.tick(drive + slip_energy * grit * 0.29)
            }
            for m in &mut self.rims {
                y += m.tick((drive + 0.21 * dd) * self.wheel)
            }
            let flex = self.strain.tick(h * load_mod, 0.059);
            let deform = flex - self.skirt.tick(flex, 0.119);
            let local_force = drive + deform * 0.19;
            for (j, m) in self.local.iter_mut().enumerate() {
                let index = j as f32 / 6.;
                let node = (index - 0.44) * (0.94 * patch + 0.52 * wobble + 0.45 * drift);
                let coupling = (0.81 + node + index * (width - 0.74)).max(0.12);
                y += m.tick(local_force * coupling);
            }
            let dry = 0.11 * drive + 0.038 * dd * self.hardness;
            let broad = grit * (0.008 * load_mod + 0.39 * slip_energy);
            // At high speed the contact crosses several grains per
            // vibration. Reduce coherent loading instead of accumulating
            // an ever louder rumble around a curve.
            let scale =
                0.129 * self.gain * (v / (1. + 0.54 * v * v)).sqrt() * self.old_load.min(1.36);
            *sample = scale * (y + dry + broad) * (if self.slide { 0.71 } else { 1. });
        }
    }
}

fn support(scene: &Scene, pos: Point, r: f32) -> Option<&str> {
    // Only infer sliding on known static faces, and only if the stored
    // centre is within the contact tolerance. No contact through a flight.
    let tol = 0.0016 + r * 0.034;
    if (pos[1] - r).abs() <= tol {
        return Some("");
    }
    for p in &scene.parts {
        if p.beds.is_empty() {
            continue;
        }
        let delta = sub(pos, p.pos);
        if norm(delta) > p.length + p.width + p.height + p.bend.abs() + r {
            continue;
        }
        let (s, c) = (p.yaw * 0.5).sin_cos();
        let local = rotate([0., -s, 0., c], delta);
        for bed in &p.beds {
            let [x, y, z, w] = bed.rotation;
            let q = rotate([-x, -y, -z, w], sub(local, bed.local));
            if (q[1] - bed.half[1] - r).abs() <= tol
                && q[0].abs() <= bed.half[0] + tol
                && q[2].abs() <= bed.half[2] + tol
            {
                return Some(&p.id);
            }
        }
    }
    None
}

fn play(scene: &Scene, mix: &mut Mix, texture: &mut impl Surface, points: &[Contact]) {
    if points.len() < 2 {
        return;
    }
    let start = scene.frame(points[0].t);
    let end = scene.frame(points.last().unwrap().t).min(scene.len());
    if end <= start {
        return;
    }
    let mut mono = vec![0.; end - start];
    for pair in points.windows(2) {
        let lo = scene.frame(pair[0].t).min(end);
        let hi = scene.frame(pair[1].t).min(end);
        texture.section(
            pair[0],
            pair[1],
            &mut mono[lo - start..hi - start],
            scene.speed as f32,
        );
    }
    let n = mono.len();
    let fade = (n / 2).min(600);
    for i in 0..fade {
        mono[i] *= smooth(i as f32 / fade as f32);
        mono[n - 1 - i] *= smooth(i as f32 / fade as f32);
    }
    mix.follow(start, &mono, |k| {
        let t = (start + k) as f64 * scene.speed / RATE as f64;
        let i = points
            .partition_point(|p| p.t < t)
            .clamp(1, points.len() - 1);
        let a = points[i - 1];
        let b = points[i];
        lerp(a.pos, b.pos, ((t - a.t) / (b.t - a.t)).clamp(0., 1.) as f32)
    });
}

fn train<'a>(s: &'a Scene, p: &'a Part, hits: &[&'a Hit], bank: &Bank, mix: &mut Mix) {
    let Some(&key) = s.tracks.get(&p.id).and_then(|v| v.first()) else {
        return;
    };
    let body = bank.get(&p.id);
    let r = if p.rolls || p.kind == "ice" {
        p.length * 0.5
    } else {
        p.height * 0.5
    };
    let fps = s.fps as f32;
    let mut points = Vec::new();
    let mut current: Option<&str> = None;
    let mut next = 0;
    for tick in 0..s.ticks() {
        let t = tick as f64 / s.fps as f64;
        while next < hits.len() && hits[next].t < t {
            next += 1
        }
        let first = tick.saturating_sub(1);
        let last = (tick + 1).min(s.ticks() - 1);
        let (pos, _) = s.pose(key, tick);
        let (x, q) = s.pose(key, first);
        let (y, u) = s.pose(key, last);
        let v = norm(sub(y, x)) * fps / (last - first).max(1) as f32;
        let spin = angle(q, u) * fps / (last - first).max(1) as f32;
        let accel = if first < tick && last > tick {
            let mut a = sub(sub(y, pos), sub(pos, x));
            a[1] += 9.81 / (fps * fps);
            norm(a) * fps * fps
        } else {
            9.81
        };
        let mut floor = None;
        let mut speed = v;
        if v > 0.009 && accel > 1.3 && tick + 1 < s.ticks() {
            let prev = next.checked_sub(1).map(|i| hits[i]);
            let after = hits.get(next).copied();
            let closest = match (prev, after) {
                (Some(a), Some(b)) => {
                    if t - a.t < b.t - t {
                        Some(a)
                    } else {
                        Some(b)
                    }
                }
                (a, b) => a.or(b),
            };
            let other = |h: &'a Hit| {
                if h.a == p.id {
                    h.b.as_str()
                } else {
                    h.a.as_str()
                }
            };
            if let Some(h) = closest
                && (h.t - t).abs() <= 0.044
            {
                floor = Some(other(h));
                let measured = if let (Some(a), Some(b)) = (prev, after)
                    && b.t - a.t <= 0.106
                    && other(a) == other(b)
                    && a.t < b.t
                {
                    a.impulse + (b.impulse - a.impulse) * ((t - a.t) / (b.t - a.t)) as f32
                } else {
                    h.impulse
                };
                speed = 0.58 * v + 0.42 * (measured / p.mass).min(v * 1.6);
            } else if !p.rolls || v - r * spin > 0.021 || v < 0.064 {
                floor = support(s, pos, r);
            }
        }
        let slip = if p.rolls {
            ((v - r * spin).max(0.) / v.max(0.02)).clamp(0., 1.)
        } else {
            1.
        };
        let contact = Contact {
            t,
            pos,
            speed: speed.min(7.),
            spin: spin.min(670.),
            slip,
            load: (accel / 9.81).clamp(0.2, 3.).powf(0.36),
        };
        if floor != current {
            if let Some(id) = current {
                points.push(contact);
                let track = bank.get(id);
                let surface = s.part(id);
                if p.kind == "marble"
                    && let Some(ramp) = surface.filter(|b| {
                        b.kind == "ramp"
                            && matches!(b.material.as_str(), "maple" | "walnut" | "red")
                    })
                {
                    let mut run = wood::Wood::new(body, track, p.length, ramp.width, s.seed);
                    play(s, mix, &mut run, &points);
                } else {
                    let kind = surface.map_or("floor", |b| &b.kind);
                    let seed = body.seed ^ s.seed ^ tick as u32;
                    let mut tex = Texture::new(p, body, track, kind, seed);
                    play(s, mix, &mut tex, &points);
                }
                points.clear();
            }
            current = floor;
        }
        if current.is_some() {
            points.push(contact)
        }
    }
}

pub fn render(s: &Scene, bank: &Bank, mix: &mut Mix) {
    for p in &s.parts {
        if p.rolls || (bank.get(&p.id).profile.motion == "slide" && p.motion == "dynamic") {
            let hits: Vec<_> = s
                .hits
                .iter()
                .filter(|h| h.kind == "roll" && (h.a == p.id || h.b == p.id))
                .collect();
            train(s, p, &hits, bank, mix);
        }
    }
}
