//! Evaluate the authored take independently at each shutter key. Never sample
//! the adjacent shot, even when the centre falls exactly on a cut.
use crate::scene::{Job, Scene, Shot, View};
use bytemuck::{Pod, Zeroable};
use glam::{DQuat, DVec3, Quat, Vec3};
use std::collections::BTreeMap;

pub const KEYS: usize = 9;
pub const MID: usize = KEYS / 2;
pub type Projection = BTreeMap<String, [f64; 10]>;

#[derive(Clone, Copy, Debug, Pod, Zeroable, PartialEq)]
#[repr(C)]
pub struct Pose {
    pub rotation: [f32; 4],
    pub position: [f32; 3],
    pub pad: f32,
}
impl Pose {
    pub fn new(position: Vec3, rotation: Quat) -> Self {
        Self {
            rotation: rotation.normalize().to_array(),
            position: position.to_array(),
            pad: 0.,
        }
    }
    pub fn identity() -> Self {
        Self::new(Vec3::ZERO, Quat::IDENTITY)
    }
}

#[derive(Clone, Copy, Debug, Pod, Zeroable)]
#[repr(C)]
pub struct Lens {
    pub eye: [f32; 3],
    pub aperture: f32,
    pub forward: [f32; 3],
    pub focus: f32,
    pub right: [f32; 3],
    pub half_width: f32,
    pub up: [f32; 3],
    pub half_height: f32,
}

pub struct Exposure {
    pub time: f64,
    pub cut: f64,
    pub walls: u32,
    pub projection: Projection,
    pub lenses: [Lens; KEYS],
    pub motion: Vec<[Pose; KEYS]>,
}

fn normalized_keys(t: f64, len: usize) -> (usize, usize, f64) {
    let u = t.clamp(0., 1.) * (len - 1) as f64;
    let a = u as usize;
    (a, (a + 1).min(len - 1), u - a as f64)
}

fn view(s: &Shot, t: f64) -> View {
    let (a, b, u) = normalized_keys((t - s.t) / (s.end - s.t), s.frames.len());
    let a = s.frames[a];
    let b = s.frames[b];
    View {
        eye: a.eye.lerp(b.eye, u),
        target: a.target.lerp(b.target, u),
        focus: a.focus + (b.focus - a.focus) * u,
        fov: Some(a.fov.unwrap_or(s.fov) + (b.fov.unwrap_or(s.fov) - a.fov.unwrap_or(s.fov)) * u),
    }
}

fn basis(v: &View) -> (DVec3, DVec3, DVec3) {
    let mut f = (v.target - v.eye).normalize();
    if f.cross(DVec3::Y).length_squared() == 0. {
        f = (f - DVec3::Z * 0.0001).normalize();
    }
    let right = f.cross(DVec3::Y).normalize();
    (f, right, right.cross(f))
}

fn lens(v: &View, fov: f64, focus: f64, f_stop: f64) -> Lens {
    let h = (fov.to_radians() * 0.5).tan();
    let (forward, right, up) = basis(v);
    // Vertical sensor 20.25 mm, nine-sided aperture in the device code.
    let radius = 0.02025 / (2. * h) / (2. * f_stop);
    Lens {
        eye: v.eye.as_vec3().to_array(),
        aperture: radius as f32,
        forward: forward.as_vec3().to_array(),
        focus: focus as f32,
        right: right.as_vec3().to_array(),
        half_width: (h * 16. / 9.) as f32,
        up: up.as_vec3().to_array(),
        half_height: h as f32,
    }
}

fn project(v: &View, fov: f64, p: DVec3, q: DQuat) -> [f64; 10] {
    let (f, rx, ry) = basis(v);
    let rel = p - v.eye;
    let z = rel.dot(f);
    let d = 2. * (fov.to_radians() * 0.5).tan() * if z.abs() < 1e-14 { 1e-14 } else { z };
    [
        p.x,
        p.y,
        p.z,
        0.5 + rel.dot(rx) * 9. / (d * 16.),
        0.5 - rel.dot(ry) / d,
        z,
        q.x,
        q.y,
        q.z,
        q.w,
    ]
}

fn uncompressed(a: &[f32; 7]) -> (DVec3, DQuat) {
    (
        Vec3::from_slice(a).as_dvec3(),
        Quat::from_slice(&a[3..]).as_dquat().normalize(),
    )
}

fn interpolate(poses: &[[f32; 7]], stride: usize, i: usize, tick: f64) -> (DVec3, DQuat) {
    let j = (tick.floor() as usize).min(poses.len() / stride - 1);
    let (p, q) = uncompressed(&poses[j * stride + i]);
    let u = tick - j as f64;
    if u == 0. || (j + 1) * stride >= poses.len() {
        return (p, q);
    }
    let (next, r) = uncompressed(&poses[(j + 1) * stride + i]);
    (p.lerp(next, u), q.slerp(r, u).normalize())
}

fn shutter(shot: &Shot, center: f64, span: f64) -> [f64; KEYS] {
    std::array::from_fn(|i| {
        (center + (i as f64 / (KEYS - 1) as f64 - 0.5) * span).clamp(shot.t, shot.end)
    })
}

impl Job {
    pub fn time(&self, i: u32) -> f64 {
        self.at
            .unwrap_or(f64::from(i) * self.speed / f64::from(self.rate))
    }
    pub fn source_time(&self, shot: &Shot, t: f64) -> f64 {
        self.timing
            .as_ref()
            .map_or(t, |map| map.take_at(t, shot.end))
    }
    pub fn shot(&self, t: f64) -> &Shot {
        &self.shots[self.shots.partition_point(|s| s.t <= t).saturating_sub(1)]
    }
}

impl Scene {
    pub fn expose(&self, index: u32) -> Exposure {
        let j = &self.job;
        let time = j.time(index);
        let shot = j.shot(time);
        let times = shutter(shot, time, j.shutter / 360. * j.speed / f64::from(j.rate));
        let center = view(shot, time);
        let lenses = times.map(|t| {
            let frame = view(shot, t);
            // Preserve v1's centre-locked focus. In a directed film each
            // shutter sample has independent camera, lens and focus keys.
            let focus = if j.timing.is_some() {
                frame.focus
            } else {
                center.focus
            };
            lens(&frame, frame.fov.unwrap_or(shot.fov), focus, j.f_stop)
        });
        let fov = center.fov.unwrap_or(shot.fov);
        let ticks = times.map(|t| j.source_time(shot, t) * j.fps);
        let mut projection = Projection::new();
        // A wet bench or a wired circuit may have no moving bodies.
        // Project its real mounting points without inventing motion keys.
        if j.keys.is_empty() {
            for body in j.objects.iter().take(32) {
                projection.insert(
                    body.key.clone(),
                    project(
                        &center,
                        fov,
                        body.pos.as_dvec3(),
                        body.rot.as_dquat().normalize(),
                    ),
                );
            }
        }
        let motion = j
            .keys
            .iter()
            .enumerate()
            .map(|(i, name)| {
                let mut last = None;
                std::array::from_fn(|k| {
                    let (p, mut q) = interpolate(&self.poses, j.keys.len(), i, ticks[k]);
                    if k == MID && i < 32 {
                        projection.insert(name.clone(), project(&center, fov, p, q));
                    }
                    if last.is_some_and(|prev| q.dot(prev) < 0.) {
                        q = -q;
                    }
                    last = Some(q);
                    Pose::new(p.as_vec3(), q.as_quat())
                })
            })
            .collect();
        Exposure {
            time,
            cut: shot.t,
            walls: crate::geometry::walls(j, shot),
            projection,
            lenses,
            motion,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shorter_arc_and_last_tick() {
        let poses = [
            [0., 0., 0., 0., 0., 0., 1.],
            [2., 0., 0., 0., -0.5, 0., -0.8660254],
        ];
        let (p, q) = interpolate(&poses, 1, 0, 0.5);
        assert_eq!(p, DVec3::X);
        assert!(q.angle_between(DQuat::from_rotation_y(30f64.to_radians())) < 1e-6);
        assert_eq!(interpolate(&poses, 1, 0, 1.00000000001).0.x, 2.);
    }
    #[test]
    fn cut_and_still() {
        let s = Shot {
            t: 1.,
            end: 2.,
            fov: 32.,
            frames: vec![],
        };
        let keys = shutter(&s, 1., 1. / 96.);
        assert_eq!(keys[..=MID], [1.; 5]);
        assert_eq!(keys[KEYS - 1], 1. + 1. / 192.);
        assert_eq!(shutter(&s, 1.999, 1. / 96.)[KEYS - 1], 2.);
        assert_eq!(shutter(&s, 2., 0.), [2.; KEYS]);
    }
    #[test]
    fn view_keys_and_projection() {
        let a = View {
            eye: DVec3::Z,
            target: DVec3::ZERO,
            focus: 1.,
            fov: Some(60.),
        };
        let b = View {
            eye: 3. * DVec3::Z,
            target: DVec3::ZERO,
            focus: 3.,
            fov: Some(100.),
        };
        let s = Shot {
            t: 1.,
            end: 2.,
            frames: vec![a, b],
            fov: 90.,
        };
        let v = view(&s, 1.5);
        assert_eq!(v.focus, 2.);
        assert_eq!(v.fov, Some(80.));
        let p = project(&v, 90., DVec3::new(32. / 9., 2., 0.), DQuat::IDENTITY);
        assert!((p[3] - 1.).abs() < 1e-10 && p[4].abs() < 1e-10);
        let l = lens(&v, 90., 2., 5.6);
        assert!((l.aperture - 0.010125 / 11.2).abs() < 1e-8);
        let stopped = lens(&v, 90., 2., 22.4);
        assert_eq!(l.aperture, 4.0 * stopped.aperture);
        assert_eq!(l.focus, stopped.focus);
        assert_eq!(l.forward, stopped.forward);
        assert_eq!(l.half_height, stopped.half_height);
    }
}
