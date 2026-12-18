//! Camera-aware stereo with time-aligned direct arrivals. The listener is
//! anchored to the stage. An edit steers it gently without rewinding the room.
use crate::clock::Sound;
use crate::dsp::{Low, lp, smooth};
use crate::retime::{Edit, FADE};
use crate::room;
use crate::{Point, RATE, Scene, View, add, dot, lerp, mul, norm, sub};
use std::ops::Range;
use std::sync::Arc;
pub type Stereo = [f32; 2];
const BLOCK: usize = 480;
const REFLECTIONS: usize = 6;

#[derive(Clone, Copy, Default)]
struct Arrival {
    lr: Stereo,
    delay: usize,
    filter: f32,
}
#[derive(Clone, Copy, Default)]
struct Path {
    direct: Stereo,
    filter: Stereo,
    early: [Arrival; REFLECTIONS],
}
#[derive(Clone, Copy)]
struct Mic {
    eye: Point,
    right: Point,
    focus: f32,
}
struct Screen {
    pos: Point,
    axis: Point,
    half: Point,
}
impl Screen {
    // Use the nearest point to the centre on the sightline. Smooth the penumbra
    // and exclude the emitting surface and objects behind the listener.
    fn shadow(&self, p: Point, d: Point) -> f32 {
        let t = dot(sub(self.pos, p), d) / dot(d, d).max(0.0001);
        if !(0.02..0.98).contains(&t) {
            return 0.;
        }
        let delta = sub(add(p, mul(d, t)), self.pos);
        let x = dot(delta, self.axis).abs();
        let z = (delta[0] * self.axis[2] - delta[2] * self.axis[0]).abs();
        let edge = (x - self.half[0])
            .max(delta[1].abs() - self.half[1])
            .max(z - self.half[2]);
        smooth((0.027 - edge) / 0.045) * smooth((t - 0.02) * 12.) * smooth((0.98 - t) * 12.)
    }
}

pub struct Mix {
    pub direct: Vec<Stereo>,
    edit: Option<Arc<Edit>>,
    early: Vec<Stereo>,
    mics: Vec<Mic>,
    screens: Vec<Screen>,
    large: bool,
    planes: [f32; REFLECTIONS],
    room: f32,
}
fn percentile(mut values: Vec<f32>, p: f32) -> f32 {
    values.sort_by(f32::total_cmp);
    values
        .get(((values.len().saturating_sub(1)) as f32 * p).round() as usize)
        .copied()
        .unwrap_or(0.)
}
fn gains(p: Point, mic: Mic) -> (f32, f32) {
    let axis = sub(p, mic.eye);
    let distance = norm(axis);
    let pan = (dot(axis, mic.right) / (0.28 + distance * 0.68)).clamp(-0.88, 0.88);
    (pan, distance)
}
fn stereo(pan: f32, gain: f32) -> Stereo {
    [
        gain * ((1. - pan) * 0.5).sqrt(),
        gain * ((1. + pan) * 0.5).sqrt(),
    ]
}

impl Mix {
    pub fn new(s: &Scene) -> Self {
        let large = s.environment == "room";
        let centre =
            std::array::from_fn(|i| percentile(s.parts.iter().map(|p| p.pos[i]).collect(), 0.5));
        let extent = percentile(
            s.parts
                .iter()
                .map(|p| norm(sub(p.pos, centre)) + p.length.min(1.) * 0.5)
                .collect(),
            0.9,
        )
        .clamp(0.18, 8.);
        let pull = 0.36 + extent * 0.85;
        let home = add(centre, [0.08 * pull, 0.48 * pull, 0.8 * pull]);
        let eye = home;
        let mut v = View {
            eye,
            target: centre,
            fov: 40.,
        };
        let mut mics = Vec::new();
        // The camera is sampled at 30 Hz of edit time (v1 take time). Filter
        // motion at output rate so the transition also feels stable in slow-mo.
        for i in 0..=s.output_len().div_ceil(BLOCK) {
            let at = i as f64 * BLOCK as f64 / RATE as f64 * s.speed * 30.;
            let a = s
                .camera
                .get(at as usize)
                .or_else(|| s.camera.last())
                .copied()
                .unwrap_or(v);
            let b = s.camera.get(at as usize + 1).copied().unwrap_or(a);
            let f = at.fract() as f32;
            let follow = if i == 0 { 1. } else { 0.066 };
            v.eye = lerp(v.eye, lerp(a.eye, b.eye, f), follow);
            v.target = lerp(v.target, lerp(a.target, b.target, f), follow);
            v.fov += follow * (a.fov - v.fov);
            let view = sub(v.eye, v.target);
            let lateral = [view[2], 0., -view[0]];
            let right = lerp(
                [1., 0., 0.],
                mul(lateral, 1. / norm(lateral).max(0.001)),
                0.34,
            );
            let right = mul(right, 1. / norm(right).max(0.01));
            let offset = sub(v.eye, home);
            let eye = add(
                home,
                mul(offset, 0.51 * (pull * 1.6 / norm(offset).max(0.01)).min(1.)),
            );
            let focus = (0.6 * pull / (norm(view) * (v.fov / 40.).clamp(0.35, 2.4)).max(0.05))
                .clamp(0.42, 1.8);
            mics.push(Mic { eye, right, focus });
        }
        let screens = s
            .parts
            .iter()
            .filter(|p| {
                matches!(
                    p.kind.as_str(),
                    "support" | "book" | "tank" | "sign" | "pegboard" | "battery"
                ) && p.height > 0.045
            })
            .map(|p| Screen {
                pos: add(p.pos, [0., p.height * 0.5, 0.]),
                axis: [p.yaw.cos(), 0., -p.yaw.sin()],
                half: mul([p.length, p.height, p.width], 0.5),
            })
            .collect();
        let w = extent + if large { 2.25 } else { 1.34 };
        let h: f32 = if large { 3.4 } else { 2.09 };
        let planes = [
            0.,
            h.max(centre[1] + 1.2),
            centre[0] - w * 1.08,
            centre[0] + w * 0.94,
            centre[2] - w * 0.77,
            centre[2] + w * 1.4,
        ];
        Self {
            edit: s.timing.clone().map(|map| Arc::new(Edit::new(map))),
            direct: vec![[0.; 2]; s.output_len()],
            early: if s.room > 0. {
                vec![[0.; 2]; s.output_len()]
            } else {
                Vec::new()
            },
            mics,
            screens,
            large,
            planes,
            room: s.room,
        }
    }

    fn path(&self, p: Point, i: usize) -> Path {
        let mic = self.mics[i / BLOCK];
        let (pan, d) = gains(p, mic);
        let mut shadow = 0_f32;
        for screen in &self.screens {
            shadow = shadow.max(screen.shadow(p, sub(mic.eye, p)));
        }
        let near = (1.34 / (0.7 + 0.9 * d)).powf(0.61).clamp(0.18, 1.32);
        let direct = stereo(pan, near * (0.91 + 0.09 * mic.focus) * (1. - shadow * 0.28));
        let cutoff = 18200. * (0.82 + mic.focus * 0.16) / (1. + 0.045 * d + 2.7 * shadow);
        let filter = [
            lp(cutoff / (1. + pan.max(0.) * 0.84)),
            lp(cutoff / (1. + (-pan).max(0.) * 0.84)),
        ];
        let mut path = Path {
            direct,
            filter,
            ..Default::default()
        };
        if self.room == 0. {
            return path;
        }
        for (j, a) in path.early.iter_mut().enumerate() {
            let axis = [1, 1, 0, 0, 2, 2][j];
            let mut image = p;
            image[axis] = 2. * self.planes[j] - image[axis];
            let (side, travel) = gains(image, mic);
            let extra = (travel - d).max(0.);
            let mut weight = [0.185, 0.21, 0.31, 0.27, 0.32, 0.21][j];
            if j == 0 {
                // Very short paths blend with the support itself. Keep this
                // reflection modest to avoid combing the direct transient.
                weight *= 0.42 + 0.58 * smooth(p[1] / 0.12);
            }
            if self.large {
                weight *= 1.24
            }
            let gain = self.room * weight / (1. + 0.32 * travel);
            let colour = if j == 0 {
                if self.large { 3800. } else { 6600. }
            } else {
                5300.
            };
            *a = Arrival {
                lr: stereo(side * 0.86, gain),
                delay: (extra.min(40.) * RATE / 343.).round() as usize + 1,
                filter: lp(colour / (1. + extra * 0.11)),
            };
        }
        path
    }

    pub fn add(&mut self, start: usize, pos: Point, mono: &[f32]) {
        self.moving(start, pos, pos, mono);
    }

    pub fn moving(&mut self, start: usize, from: Point, to: Point, mono: &[f32]) {
        self.cue(start, start as f64 / RATE as f64, from, to, mono);
    }
    pub(crate) fn natural_arrivals(&self, t: f64) -> Vec<Range<usize>> {
        self.edit.as_ref().unwrap().arrivals(t).collect()
    }
    /// Stop the direct voice at a source jump. Reflections already in the
    /// room continue to diffuse. Ordinary camera cuts leave both untouched.
    pub(crate) fn natural_voice(
        &mut self,
        pass: Range<usize>,
        mono: &[f32],
        locate: impl Fn(usize) -> Point,
    ) {
        if pass.end < self.direct.len() && pass.len() <= mono.len() {
            let mut short = mono[..pass.len()].to_vec();
            let n = FADE.min(short.len() / 2);
            for (i, sample) in short.iter_mut().rev().take(n).enumerate() {
                *sample *= smooth(i as f32 / n as f32);
            }
            self.bus(pass.start, &short, locate);
        } else {
            self.bus(pass.start, mono, locate);
        }
    }
    /// Per-event transients keep their own natural resonance even if the
    /// next impact occurs in a slower part of the same edit.
    pub(crate) fn cue(&mut self, start: usize, take: f64, from: Point, to: Point, mono: &[f32]) {
        let locate = |k| lerp(from, to, k as f32 / mono.len().max(1) as f32);
        if let Some(edit) = self.edit.clone() {
            if edit.timing.sound == Sound::Natural {
                for pass in edit.arrivals(take) {
                    self.natural_voice(pass, mono, locate);
                }
            } else {
                edit.stream(take, mono, |i, wave, at| {
                    self.bus(i, wave, |k| locate(at(k)))
                });
            }
        } else {
            self.bus(start, mono, locate);
        }
    }
    /// Sustained motion, water, air and electrical beds track source time
    /// continuously. Their position curves remain sampled in take time.
    pub fn follow(&mut self, start: usize, mono: &[f32], locate: impl Fn(usize) -> Point) {
        if let Some(edit) = self.edit.clone() {
            edit.stream(start as f64 / RATE as f64, mono, |i, wave, at| {
                self.bus(i, wave, |k| locate(at(k)))
            });
        } else {
            self.bus(start, mono, locate);
        }
    }
    fn bus(&mut self, start: usize, mono: &[f32], locate: impl Fn(usize) -> Point) {
        let n = mono.len().min(self.direct.len().saturating_sub(start));
        if n == 0 {
            return;
        }
        let mut early = [Low::default(); REFLECTIONS];
        let mut direct = [Low::default(); 2];
        let mut a = self.path(locate(0), start);
        let mut base = 0;
        while base < n {
            let end = (base + BLOCK).min(n);
            let b = self.path(locate(end), start + end);
            let step = 1. / (end - base) as f32;
            for k in base..end {
                let f = (k - base) as f32 * step;
                let x = mono[k];
                let out = &mut self.direct[start + k];
                for c in 0..2 {
                    let lp = a.filter[c] + f * (b.filter[c] - a.filter[c]);
                    let gain = a.direct[c] + f * (b.direct[c] - a.direct[c]);
                    out[c] += direct[c].tick(x, lp) * gain;
                }
            }
            // Crossfade fixed delays. A swept delay would Doppler-shift sounds
            // when the edit jumps or the camera dollies.
            if self.room > 0. {
                for (j, low) in early.iter_mut().enumerate() {
                    let u = a.early[j];
                    let v = b.early[j];
                    for (k, &x) in mono[base..end].iter().enumerate() {
                        let f = k as f32 * step;
                        let t = start + base + k;
                        let y = low.tick(x, u.filter + f * (v.filter - u.filter));
                        if let Some(pair) = self.early.get_mut(t + u.delay) {
                            pair[0] += y * u.lr[0] * (1. - f);
                            pair[1] += y * u.lr[1] * (1. - f);
                        }
                        if let Some(pair) = self.early.get_mut(t + v.delay) {
                            pair[0] += y * v.lr[0] * f;
                            pair[1] += y * v.lr[1] * f;
                        }
                    }
                }
            }
            a = b;
            base = end;
        }
    }

    pub fn finish(mut self) -> Vec<Stereo> {
        if self.room > 0. {
            room::diffuse(&mut self.direct, &self.early, self.large, self.room);
        }
        self.direct
    }
}
