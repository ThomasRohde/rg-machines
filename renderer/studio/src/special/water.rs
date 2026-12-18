//! The water trace stores level, outlet mL/s and overflow mL/s at 15 Hz.
//! The latter two integrate the *preceding* interval. A travelling stream
//! sounds at the lip and again, after its recorded geometric fall, below.
use super::exciter::{Band, Envelope, Phase, burst};
use super::{Event, Mix, Part, RATE, Rng, Scene, samples, seed, tune, voice};
use crate::dsp::{Low, lp};
use crate::{Point, Trace, angle};
use std::f32::consts::PI;

const HZ: f64 = 15.;

#[derive(Clone, Copy, PartialEq)]
enum Stream {
    Lip,
    Arrival,
    Spill,
}

/// Approximate bubble radius in mm, production rate at reference flow,
/// turbulence and relative droplet level. Larger bubbles gurgle at drains.
/// Small bubbles and a greater air fraction brighten a watering can's rose.
struct WaterSound {
    radius: f32,
    lambda: f32,
    rush: f32,
    drops: f32,
}

fn profile(p: &Part, stream: Stream, receiver: Option<&Part>, fall: f32) -> WaterSound {
    let (radius, lambda, rush, drops) = match stream {
        Stream::Spill => (1.47, 134., 0.0058, 0.008),
        Stream::Arrival => {
            let impact = (0.34 + fall.sqrt() * 1.41).min(1.38);
            let (r, l, w, d) = match receiver.map(|q| q.kind.as_str()) {
                Some("sponge") => (0.88, 52., 0.0038, 0.0033),
                Some("tank") => (1.94, 319., 0.0091, 0.013),
                Some("gutter") => (1.25, 182., 0.0084, 0.0071),
                Some("waterwheel") => (1.52, 237., 0.0105, 0.0094),
                Some("drain") => (1.34, 178., 0.0087, 0.0082),
                Some("stopcock") => (1.67, 254., 0.0074, 0.0091),
                _ => (0.94, 154., 0.0086, 0.0059),
            };
            (r, l, w * impact, d * impact)
        }
        Stream::Lip => match p.kind.as_str() {
            "tank" => (1.84, 83., 0.0048, 0.0061),
            "stopcock" => (0.91, 61., 0.0073, 0.0042),
            "gutter" => (1.32, 127., 0.0067, 0.005),
            "waterwheel" => (1.73, 185., 0.0076, 0.0088),
            "siphon" => (1.39, 67., 0.0053, 0.0063),
            "sponge" => (0.78, 34., 0.0031, 0.0034),
            "wateringcan" => (0.96, 263., 0.0071, 0.0058),
            "screw" => (1.67, 142., 0.0062, 0.0076),
            "drain" => (2.78, 108., 0.0063, 0.0087),
            _ => (1.5, 0., 0., 0.),
        },
    };
    WaterSound {
        radius,
        lambda,
        rush,
        drops,
    }
}

/// Minnaert frequency and van den Doel's damping law. Sweeping upward as a
/// bubble approaches the free surface is a key cue missing from static sines.
fn bubble(out: &mut [f32], radius_mm: f32, rise: f32, gain: f32) {
    let hz = 3000. / radius_mm.clamp(0.31, 7.);
    let d = 0.043 * hz + 0.0014 * hz * hz.sqrt();
    let loss = (-d / RATE).exp();
    let step = hz * rise * d / RATE;
    let mut phase = Phase::default();
    let mut a = gain;
    for (i, sample) in out.iter_mut().take(samples(7.5 / d)).enumerate() {
        let f = (hz + step * i as f32).min(18400.);
        *sample += a * phase.advance(f).sin();
        a *= loss;
    }
}

/// A changing air space colours turbulent noise. Keep filter state as the
/// level changes, to avoid a new band of hiss at every 15 Hz measurement.
#[derive(Default)]
struct Cavity {
    x: f32,
    y: f32,
    g: f32,
    r: f32,
}
impl Cavity {
    fn set(&mut self, p: &Part, level: f32) {
        let hz = match p.kind.as_str() {
            "tank" | "wateringcan" => 343. / (4. * (p.height * (1. - level) + 0.056)),
            "siphon" => {
                343. / (4. * (p.length + 1.6 * p.height)) * (11. / tune(p, "bore", 11.)).sqrt()
            }
            "stopcock" => 343. / (4. * p.height),
            "drain" => 305. + 200. * level,
            "screw" => 420. + 214. * level,
            "gutter" => 860. + 140. * level,
            "waterwheel" => 604. + 185. * level,
            _ => 718.,
        };
        // Topology-preserving state-variable bandpass, Q about 3.
        self.g = (PI * hz.clamp(146., 2260.) / RATE).tan();
        self.r = 1. / (1. + self.g * (self.g + 0.34));
    }
    #[inline]
    fn filter(&mut self, noise: f32) -> f32 {
        let v = (self.x + self.g * (noise - self.y)) * self.r;
        let y = self.y + self.g * v;
        self.x = 2. * v - self.x;
        self.y = 2. * y - self.y;
        v
    }
}

fn depth(trace: &Trace, t: f64) -> f32 {
    let at = (t * HZ).max(0.);
    let i = (at as usize).min(trace.rows.len() / 3 - 1) * 3;
    let a = trace.rows[i];
    let b = trace.rows.get(i + 3).copied().unwrap_or(a);
    ((a + (b - a) * at.fract()) / 10000.).clamp(0., 1.) as f32
}

fn travel(scene: &Scene, p: &Part) -> Vec<f32> {
    let vanes = match p.kind.as_str() {
        "waterwheel" => 12.,
        "screw" => 3.,
        _ => return Vec::new(),
    };
    let Some(&key) = scene.tracks.get(&p.id).and_then(|v| v.first()) else {
        return Vec::new();
    };
    let mut sum = vec![0.; scene.ticks()];
    for j in 1..sum.len() {
        sum[j] = sum[j - 1] + vanes * angle(scene.pose(key, j - 1).1, scene.pose(key, j).1);
    }
    sum
}

fn paddle(scene: &Scene, rotation: &[f32], now: usize) -> f32 {
    if rotation.is_empty() {
        return 1.;
    }
    let at = (now as f64 * scene.speed * scene.fps as f64) / RATE as f64;
    let i = (at as usize).min(rotation.len() - 1);
    let next = rotation.get(i + 1).copied().unwrap_or(rotation[i]);
    let a = rotation[i] + (next - rotation[i]) * at.fract() as f32;
    1. + 0.31 * a.cos()
}

struct Jet<'a> {
    emitter: &'a Part,
    receiver: Option<&'a Part>,
    trace: &'a Trace,
    first: Option<&'a Event<'a>>,
    outlet: Point,
    fall: f32,
}

impl Jet<'_> {
    fn stream(&self, scene: &Scene, mix: &mut Mix, stream: Stream) {
        let p = self.emitter;
        let arrival = stream == Stream::Arrival;
        let spill = stream == Stream::Spill;
        let receiver = self.receiver;
        let control = if arrival { receiver.unwrap_or(p) } else { p };
        let level_trace = if arrival {
            receiver.and_then(|to| scene.water.iter().find(|tr| tr.id == to.id))
        } else {
            Some(self.trace)
        };
        let delay = if arrival {
            let ticks = ((2. * self.fall as f64 / 9.81).sqrt() * scene.hz).round();
            ticks.max(1.) / scene.hz
        } else {
            0.
        };
        let recorded_outlet = !matches!(p.kind.as_str(), "sponge" | "waterwheel");
        let gate = if !spill && recorded_outlet {
            self.first.map_or(0., |e| e.h.t)
        } else {
            0.
        };
        let column = if spill { 2 } else { 1 };
        let mut rates: Vec<_> = self
            .trace
            .rows
            .as_chunks::<3>()
            .0
            .iter()
            .skip(1)
            .map(|r| (r[column] as f32).clamp(0., 6000.))
            .collect();
        // An outlet may open inside the final partial measurement. The
        // signal carries instantaneous m^3/s for that case, unlike wheel
        // rotation and sponge saturation markers.
        if !spill
            && recorded_outlet
            && let Some(e) = self.first
            && e.h.t >= rates.len() as f64 / HZ
            && rates.iter().all(|q| *q == 0.)
        {
            rates.push((1e6 * e.h.impulse).min(6000.));
        }
        let Some(first) = rates.iter().position(|q| *q > 0.) else {
            return;
        };
        let last = rates.iter().rposition(|q| *q > 0.).unwrap() + 1;
        let frame = |i: usize| {
            scene
                .frame((i as f64 / HZ).max(gate) + delay)
                .min(scene.len())
        };
        let start = frame(first);
        let end = scene.len().min(frame(last) + samples(0.275));
        if start >= end {
            return;
        }
        let mut channel = vec![0.; end - start];
        let mut rng =
            Rng::new(scene.seed ^ seed(&p.id) ^ (stream as u32 + 1).wrapping_mul(0x7f4a7c15));
        let mut lows = Band::new(167., 1130.);
        let mut spray = Band::new(1300., 5480.);
        let mut cavity = Cavity::default();
        let mut turbulence = Low::default();
        let mut envelope = Envelope::default();
        let rotation = travel(scene, control);
        let profile = profile(p, stream, receiver, self.fall);
        let profile_level = if p.material == "steel" { 1.09 } else { 1. };
        let narrow = if p.kind == "stopcock" {
            1. - tune(p, "open", 70.) * 0.01
        } else {
            0.
        };
        for j in first..=last {
            let a = frame(j).max(start).min(end);
            let b = if j == last {
                end
            } else {
                frame(j + 1).min(end)
            };
            if b <= a {
                continue;
            }
            let t = (j as f64 + 0.5) / HZ + delay;
            let depth = level_trace.map_or(0., |tr| depth(tr, t));
            let amount = rates.get(j).copied().unwrap_or(0.);
            let flow = (amount / 368.).min(4.0);
            let target = flow.sqrt();
            if amount == 0. && envelope.0 <= 0. {
                continue;
            }
            let rate = profile.lambda * flow.powf(0.72) / RATE;
            let air = if control.kind == "sponge" {
                0.37 + 0.63 * depth
            } else {
                1.
            };
            // A coherent jet sounds quiet at the lip. Most air is entrained
            // where the stream breaks up on the receiver or spills over.
            let splash = arrival || spill;
            let colour = profile_level * (0.25 + 0.18 * narrow + 0.05 * depth);
            let rush = profile.rush * if splash { 1. } else { 0.70 };
            let drops = profile.drops * if splash { 1.60 } else { 1.09 };
            cavity.set(control, depth);
            for now in a..b {
                let i = now - start;
                let gain = envelope.follow(target, 4.7, 9.2);
                if gain == 0. && amount == 0. {
                    break;
                }
                let modulation = paddle(scene, &rotation, now);
                let random = rng.noise();
                let noise = lows.tick(random) * 0.51 + spray.tick(random) * colour;
                let formant = cavity.filter(random);
                let uneven = (1. + 11. * turbulence.tick(rng.noise(), lp(11.))).max(0.);
                channel[i] += (noise + 1.92 * formant) * gain * modulation * rush * uneven * air;
                // Sample a rate-controlled cloud of entrained bubbles. Flow
                // governs density as well as loudness. No noise loop and no
                // periodic resetting of phases at the 15 Hz trace boundaries.
                if rng.unit() < rate * modulation * uneven {
                    let r = profile.radius * (1.72 * rng.noise()).exp2();
                    let rise = 0.004 + rng.unit().powi(2) * 0.118;
                    let level = drops
                        * (0.34 + 1.29 * rng.unit().powi(2))
                        * air
                        * (r / profile.radius).powf(0.31)
                        * gain.sqrt();
                    bubble(&mut channel[i..], r, rise, level);
                    // A breaking splash can trap a second, smaller bubble
                    // a few milliseconds later, near the larger air pocket.
                    if splash && r > profile.radius * 1.7 && rng.unit() < 0.38 {
                        let at = i + samples(0.002 + 0.006 * rng.unit());
                        if let Some(tail) = channel.get_mut(at..) {
                            bubble(tail, r * 0.61, rise * 0.57, level * 0.51);
                        }
                    }
                }
            }
        }
        if p.kind == "siphon" && !spill && !arrival && last < rates.len() {
            let stop = frame(last) - start;
            burst(&mut channel[stop..], &mut rng, (628., 3700.), 0.097, 0.006);
            bubble(&mut channel[stop..], 4.53, 0.13, 0.019);
        }
        let mut position = self.outlet;
        if arrival {
            position[1] -= self.fall;
        }
        if spill {
            position = p.pos;
            position[1] += p.height;
        }
        mix.follow(start, &channel, |_| position);
    }
}

pub(super) fn play(scene: &Scene, mix: &mut Mix, p: &Part, first: Option<&Event>) {
    if p.kind == "cork" {
        if let Some(e) = first
            && e.h.impulse > 0.
        {
            let mut mono = voice(scene, e.start, 0.207);
            let mut rng = e.rng();
            let gain = (e.h.impulse * 16000.).sqrt().min(1.);
            bubble(&mut mono, 3.6, 0.084, 0.017 * gain);
            burst(&mut mono, &mut rng, (671., 4070.), 0.092, 0.007 * gain);
            mix.add(e.start, e.h.pos, &mono);
        }
        return;
    }
    let Some(trace) = scene.water.iter().find(|tr| tr.id == p.id) else {
        return;
    };
    let outlet = p.outlet.as_ref();
    let jet = Jet {
        emitter: p,
        receiver: outlet
            .and_then(|v| v.to.as_deref())
            .and_then(|id| scene.part(id)),
        trace,
        first,
        outlet: outlet.map_or(p.pos, |v| v.pos),
        fall: outlet.map_or(0., |v| v.fall.max(0.)),
    };
    jet.stream(scene, mix, Stream::Lip);
    if p.kind != "drain" && jet.fall > 0. {
        jet.stream(scene, mix, Stream::Arrival);
    }
    jet.stream(scene, mix, Stream::Spill);
}
