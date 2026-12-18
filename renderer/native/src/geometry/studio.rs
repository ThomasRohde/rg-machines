//! Morning Workshop set dressing. Surface extents come from the compiler.
//! Separate streams keep book/plant choices independent of stock placement.
use super::{ALL, BOUNCE, Builder, SHADOW};
use crate::{
    scene::{Finish::*, Job, Shot, Space},
    variation::Variation,
};
use glam::{Quat, Vec2, Vec3, vec3};
use std::f32::consts::PI;

// The four tags are resolved to the camera bit when building each
// exposure. Keep their masks distinct while assembling static meshes.
pub(super) const REAR: u32 = 8;
// The workbench is a removable set piece, separate from the wall.
pub(super) const BENCH: u32 = 128;
const LEFT: u32 = 16;
const RIGHT: u32 = 32;
const FRONT: u32 = 64;

pub(crate) fn walls(job: &Job, shot: &Shot) -> u32 {
    if !job.scenery {
        return 0;
    }
    let (back, side, front) = if let Some(g) = &job.gallery {
        (
            g.back + 0.8,
            job.surfaces.last().unwrap().size.x * 0.5 + 0.04,
            3.95,
        )
    } else if job.space == Space::Room {
        (-1.96, 4.19, 3.95)
    } else {
        (-0.81, 3.38, 1.38)
    };
    visible(shot, back as f64, side as f64, front)
}

// A wall crossing anywhere in a shot opens that side for the whole
// shot. This keeps it stable during a pan and across all shutter keys.
fn visible(shot: &Shot, back: f64, side: f64, front: f64) -> u32 {
    let mut show = REAR | LEFT | RIGHT | FRONT;
    for key in &shot.frames {
        if key.eye.z < back {
            show &= !REAR;
        }
        if key.eye.x <= -side {
            show &= !LEFT;
        }
        if key.eye.x >= side {
            show &= !RIGHT;
        }
        if key.eye.z >= front {
            show &= !FRONT;
        }
    }
    show
}

impl Builder {
    pub(super) fn studio(&mut self, job: &Job) {
        let room = job.space == Space::Room;
        let mut rng = Variation::from_seed(job.seed);
        for (i, s) in job.surfaces.iter().enumerate() {
            if room || i == job.surfaces.len() - 1 {
                self.floor(s.size, s.pos);
            } else if i == 0 {
                self.block(s.size, s.pos, Maple, 0.0052);
                for x in [-1., 1.] {
                    for z in [-1., 1.] {
                        self.screw(
                            vec3(
                                x * (s.size.x * 0.5 - 0.023),
                                -0.00094,
                                z * (s.size.z * 0.5 - 0.024),
                            ),
                            0.0053,
                            Vec3::Y,
                        );
                    }
                }
            } else if i == 1 {
                for j in -3..=3 {
                    self.block(
                        vec3(s.size.x, s.size.y, s.size.z / 7. - 0.0003),
                        vec3(0., s.pos.y, s.size.z / 7. * j as f32),
                        Oak,
                        0.0014,
                    );
                }
            } else {
                self.block(s.size, s.pos, Walnut, 0.004);
            }
        }
        if job.scenery {
            self.workshop(job, room, &mut rng);
        }
        self.windows(room, job.scenery);
        self.group(None, ALL);
    }

    fn floor(&mut self, size: Vec3, pos: Vec3) {
        let [l, h, d] = size.to_array();
        let count = (d / 0.19).round() as i32;
        let step = d / count as f32;
        self.block(vec3(l, h * 0.5, d), pos - Vec3::Y * (h * 0.25), Ebony, 0.);
        for i in 0..count {
            let mut start = 0.;
            while start < l {
                let mut len = (l - start).min(if start == 0. {
                    self.rng.range(0.4, 2.)
                } else {
                    self.rng.range(1.3, 2.3)
                });
                if l - start - len < 0.3 {
                    len = l - start
                }
                self.block(
                    vec3(len - 0.0006, h * 0.6, step - 0.0006),
                    pos + vec3(
                        start + (len - l) * 0.5,
                        h * 0.2,
                        (i as f32 - (count - 1) as f32 * 0.5) * step,
                    ),
                    Parquet,
                    0.0012,
                );
                start += len;
            }
        }
    }

    fn books(&mut self, mut x: f32, y: f32, z: f32, count: i32, rng: &mut Variation) {
        for i in 0..count {
            let h = rng.range(0.19, 0.28);
            let w = rng.range(0.021, 0.055);
            let tone = rng.choose(&[Wine, Paint, Ochre, Linen, Blue]);
            let offset = z + rng.range(-0.015, 0.015);
            let mx = x + w * 0.5;
            self.block(
                vec3(w, 0.98 * h, 0.14),
                vec3(mx, y + h * 0.5, offset),
                Linen,
                0.001,
            );
            self.block(
                vec3(w, h, 0.017),
                vec3(mx, y + h * 0.5, offset + 0.074),
                tone,
                0.005,
            );
            if i % 3 != 1 {
                self.block(
                    vec3(w * 0.8, h * 0.17, 0.001),
                    vec3(mx, y + 0.68 * h, offset + 0.0825),
                    if matches!(tone, Ochre | Linen) {
                        Wine
                    } else {
                        Blue
                    },
                    0.0004,
                );
            }
            for t in if i % 2 == 1 {
                [0.09, 0.12, 0.805]
            } else {
                [0.11, 0.82, 0.86]
            } {
                self.block(
                    vec3(w * 0.85, 0.0017, 0.001),
                    vec3(mx, y + h * t, offset + 0.0825),
                    Brass,
                    0.0002,
                );
            }
            x += w + 0.001;
        }
    }

    fn drawers(&mut self, p: Vec3, columns: i32, rows: i32, step: f32) {
        let w = columns as f32 * step + 0.02;
        let h = rows as f32 * 0.085 + 0.024;
        self.block(vec3(w, h, 0.29), p + Vec3::Y * (h * 0.5), Walnut, 0.004);
        self.block(vec3(w + 0.012, 0.018, 0.304), p + Vec3::Y * h, Oak, 0.003);
        for i in 0..columns {
            for j in 0..rows {
                let q = p + vec3(
                    (i as f32 - (columns - 1) as f32 * 0.5) * step,
                    0.054 + j as f32 * 0.085,
                    0.,
                );
                self.block(
                    vec3(step - 0.004, 0.08, 0.019),
                    q + vec3(0., 0., 0.151),
                    Oak,
                    0.002,
                );
                self.block(
                    vec3(0.063, 0.028, 0.004),
                    q + vec3(0., 0.01, 0.162),
                    Bronze,
                    0.001,
                );
                self.tint = 0.68 + 0.08 * ((3 * i + 7 * j) % 5) as f32;
                self.block(
                    vec3(0.052, 0.018, 0.002),
                    q + vec3(0., 0.01, 0.1634),
                    Linen,
                    0.0006,
                );
                self.tint = 1.;
                self.part(
                    q + vec3(0., -0.016, 0.160),
                    Quat::from_rotation_x(PI * 0.5),
                    |b| {
                        b.turn(
                            &[
                                [0., 0.],
                                [0.011, 0.],
                                [0.011, 0.002],
                                [0.009, 0.003],
                                [0.005, 0.005],
                                [0.004, 0.012],
                                [0.011, 0.017],
                                [0.012, 0.02],
                                [0.011, 0.023],
                                [0.007, 0.025],
                                [0., 0.026],
                            ],
                            Brass,
                            Vec3::ZERO,
                            24,
                        );
                    },
                );
            }
        }
    }

    fn planter(&mut self, p: Vec3, r: f32, rng: &mut Variation) {
        let profile = [
            [0., 0.],
            [0.62, 0.],
            [0.71, 0.09],
            [0.9, 1.3],
            [1., 1.32],
            [1., 1.55],
            [0.8, 1.55],
            [0.8, 1.39],
        ]
        .map(|[u, v]| [u * r, v * r]);
        self.turn(&profile, Terracotta, p, 96);
        self.pin(p + Vec3::Y * (1.37 * r), 0.82 * r, 0.06 * r, Soil, Vec3::Y);
        self.scene.objects += 1;
        for i in 0..42 {
            let (s, c) = (i as f32 * 2.4).sin_cos();
            let reach = rng.range(0.5, 2.1) * r;
            let rise = rng.range(1., 3.8) * r;
            let first = self.first();
            for j in 0..=12 {
                let t = j as f32 / 12.;
                let spread = reach * (0.15 + t.powf(1.3));
                for k in -1..=1 {
                    let u = k as f32 * 0.21 * r * (PI * t).sin();
                    let q = vec3(
                        spread * s + u * c,
                        r * 1.35 + rise * t - reach * t.powi(3) * 0.62 + u.abs() * 0.6,
                        spread * c - u * s,
                    );
                    let du = vec3(c, k as f32 * 0.6, -s);
                    let ds = reach * 1.3 * t.powf(0.3);
                    let dt = vec3(ds * s, rise - reach * t * t * 1.86, ds * c);
                    self.vertex(p + q, du.cross(dt).normalize_or_zero(), Vec2::ZERO);
                    if j > 0 && k != -1 {
                        let m = first + j * 3 + (k + 1) as u32;
                        self.quad(m - 4, m - 3, m, m - 1, Leaf);
                    }
                }
            }
        }
    }

    fn workshop(&mut self, job: &Job, room: bool, rng: &mut Variation) {
        let (bottom, z, top, front) = if let Some(g) = &job.gallery {
            (-g.step, g.back, 5.4, 4.05)
        } else if room {
            (0., -2.62, 5.4, 4.05)
        } else {
            (-0.845, -1.47, 3.1, 1.48)
        };
        let ledge = bottom + 1.12;
        let floor = job.surfaces.last().unwrap();
        let size = floor.size;
        let span = size.x - 0.12;
        let edge = job.gallery.as_ref().map_or(size.x * 0.5, |g| g.side);
        let width = (2. * edge).max(11.);
        self.group(None, BOUNCE | SHADOW | REAR);
        self.block(
            vec3(width, top - bottom, 0.07),
            vec3(0., (top + bottom) * 0.5, z - 0.035),
            Plaster,
            0.,
        );
        self.block(
            vec3(width, 1.12, 0.04),
            vec3(0., bottom + 0.56, z),
            Paint,
            0.002,
        );
        for j in -13..=13 {
            self.block(
                vec3(0.047, 1.08, 0.034),
                vec3(j as f32 * 0.374, bottom + 0.54, z + 0.032),
                Paint,
                0.002,
            );
        }
        for (height, w, d) in [
            (bottom + 0.074, 0.148, 0.096),
            (ledge - 0.023, 0.088, 0.072),
            (ledge + 0.025, 0.024, 0.114),
        ] {
            self.block(
                vec3(width, w, d),
                vec3(0., height, z + d * 0.5),
                Paint,
                0.003,
            );
        }
        self.group(None, BENCH);
        let bench = bottom + 0.86;
        self.block(
            vec3(span, 0.075, 0.53),
            vec3(0., bench - 0.0375, z + 0.33),
            Oak,
            0.005,
        );
        let outer = span * 0.5 - 0.35;
        for x in [-outer, -2.3, -1.3, 0., 1.3, 2.3, outer] {
            self.block(
                vec3(0.09, 0.80, 0.43),
                vec3(x, bottom + 0.40, z + 0.3),
                Walnut,
                0.004,
            );
        }
        self.drawers(vec3(-0.54, bench, z + 0.306), 4, 4, 0.162);
        self.drawers(vec3(1.06, bench, z + 0.286), 3, 5, 0.203);
        self.books(0.26, bench, z + 0.24, 10, rng);
        self.books(-1.64, bench, z + 0.22, 14, rng);
        self.planter(vec3(-0.035, bench, z + 0.34), 0.108, rng);
        self.planter(vec3(-1.04, bench, z + 0.37), 0.086, rng);
        self.planter(vec3(0.954, bench + 0.455, z + 0.30), 0.093, rng);
        for sign in [-1., 1.] {
            self.drawers(vec3(2.39 * sign, bench, z + 0.3), 5, 3, 0.214);
            for i in 0..3 {
                let y = bench + 1.14 + i as f32 * 0.51;
                if sign < 0. {
                    self.block(
                        vec3(span, 0.046, 0.29),
                        vec3(0., y, z + 0.17),
                        Walnut,
                        0.006,
                    );
                }
                self.books(sign * 1.96, y + 0.023, z + 0.145, 9, rng);
                self.books(sign * 0.71, y + 0.023, z + 0.126, 7, rng);
                if room {
                    self.books(sign * 3.23, y + 0.023, z + 0.133, 8, rng);
                }
                if i == 0 {
                    self.planter(vec3(sign * 1.46, y + 0.023, z + 0.16), 0.094, rng);
                }
                for x in [0.47, 1.59, 2.82, 3.82] {
                    if room || x < 3. {
                        self.block(
                            vec3(0.042, 0.225, 0.082),
                            vec3(x * sign, y - 0.126, z + 0.074),
                            Walnut,
                            0.004,
                        );
                    }
                }
            }
        }
        let depth = front - z;
        let middle = (front + z) * 0.5;
        for sign in [-1., 1.] {
            self.group(None, BOUNCE | if sign < 0. { LEFT } else { RIGHT | SHADOW });
            self.block(
                vec3(0.07, top - bottom, depth),
                vec3(sign * (edge + 0.035), (top + bottom) * 0.5, middle),
                Plaster,
                0.,
            );
            self.block(
                vec3(0.023, 1.12, depth),
                vec3(sign * (edge - 0.011), bottom + 0.56, middle),
                Paint,
                0.003,
            );
            for i in 0..(depth / 0.374).floor() as i32 {
                self.block(
                    vec3(0.032, 1.08, 0.047),
                    vec3(
                        sign * (edge - 0.036),
                        bottom + 0.54,
                        z + 0.19 + i as f32 * 0.374,
                    ),
                    Paint,
                    0.003,
                );
            }
            for (y, h, w) in [
                (0.074, 0.148, 0.096),
                (1.097, 0.088, 0.072),
                (1.145, 0.024, 0.114),
            ] {
                self.block(
                    vec3(w, h, depth),
                    vec3(sign * (edge - w * 0.5), bottom + y, middle),
                    Paint,
                    0.003,
                );
            }
        }
        self.group(None, ALL);
        if let Some(g) = &job.gallery {
            // The parquet deck ends at the recorded edge. Seat the bench
            // and skirting on the lower floor outside it.
            let step = g.step - size.y;
            let gap = floor.pos.z - size.z * 0.5 - z;
            let wing = edge - size.x * 0.5;
            self.block(
                vec3(size.x, step, size.z),
                vec3(0., bottom + step * 0.5, floor.pos.z),
                Ebony,
                0.,
            );
            self.block(
                vec3(width, size.y, gap),
                vec3(0., bottom - size.y * 0.5, z + gap * 0.5),
                Parquet,
                0.001,
            );
            for sign in [-1., 1.] {
                self.block(
                    vec3(wing, size.y, front - z - gap),
                    vec3(
                        sign * (edge - wing * 0.5),
                        bottom - size.y * 0.5,
                        (front + z + gap) * 0.5,
                    ),
                    Parquet,
                    0.001,
                );
            }
        }
        if room {
            let end = floor.pos.z + size.z * 0.5;
            let gap = 4.05 - end;
            if gap > 0.1 {
                self.floor(
                    vec3(size.x, size.y, gap),
                    vec3(floor.pos.x, floor.pos.y, end + gap * 0.5),
                );
            }
        }
        self.group(None, BOUNCE | SHADOW);
        self.block(
            vec3(
                width,
                0.07,
                if job.gallery.is_some() {
                    depth + 0.1
                } else if room {
                    6.8
                } else {
                    3.1
                },
            ),
            vec3(
                0.,
                top,
                if job.gallery.is_some() {
                    middle
                } else if room {
                    0.68
                } else {
                    -0.08
                },
            ),
            Linen,
            0.,
        );
    }

    fn windows(&mut self, room: bool, show: bool) {
        let (z, step, base, height, offset) = if room {
            (4.05, 1.13, 0.12, 5.2, 0.07)
        } else {
            (1.48, 0.58, -0.26, 2.88, 0.22)
        };
        self.group(None, BOUNCE | SHADOW | if show { FRONT } else { 0 });
        for i in -8..=8 {
            let w = match (room, i % 4 == 0) {
                (true, true) => 0.1,
                (true, false) => 0.04,
                (false, true) => 0.069,
                _ => 0.029,
            };
            self.block(
                vec3(w, height, 0.07),
                vec3(i as f32 * step + offset, base + height * 0.5, z),
                Paint,
                0.003,
            );
        }
        for i in 0..5 {
            self.block(
                vec3(18. * step, if i % 2 == 0 { 0.098 } else { 0.036 }, 0.073),
                vec3(0., base + height * i as f32 / 4., z),
                Paint,
                0.003,
            );
        }
        self.block(
            vec3(18. * step, 1.4, 0.14),
            vec3(0., base - 0.7, z),
            Paint,
            0.003,
        );
        if show {
            self.group(None, FRONT);
            self.block(
                vec3(18. * step, height + 0.12, 0.01),
                vec3(0., base + height * 0.5, z + 0.11),
                Sky,
                0.003,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        geometry::{CAMERA, visible_mask},
        scene::View,
    };
    use glam::DVec3;
    #[test]
    fn pan_only_opens_near_walls_in_its_own_shot() {
        let key = |x, z| View {
            eye: DVec3::new(x, 0.2, z),
            target: DVec3::ZERO,
            focus: 1.,
            fov: None,
        };
        let front = key(0., 1.5);
        let mut shot = Shot {
            t: 0.,
            end: 1.,
            fov: 36.,
            frames: vec![front],
        };
        let inside = visible(&shot, -2.72, 4.35, 3.95);
        shot.frames.extend([key(-4.4, -2.8), front]);
        let pan = visible(&shot, -2.72, 4.35, 3.95);
        assert_eq!(inside, LEFT | RIGHT | FRONT | REAR);
        assert_eq!(pan, RIGHT | FRONT);
        let back = REAR | SHADOW | BOUNCE;
        assert_eq!(visible_mask(back, pan), BOUNCE | SHADOW);
        assert_eq!(visible_mask(BENCH, pan), 0);
        assert_eq!(visible_mask(BENCH, inside), ALL);
        assert_eq!(visible_mask(back, inside), ALL);
        assert_eq!(visible_mask(ALL, pan), ALL);
        assert_eq!(visible_mask(FRONT, pan), CAMERA);
        assert_eq!(visible_mask(LEFT | BOUNCE, pan), BOUNCE);
        shot.frames = vec![key(4.5, 4.1)];
        assert_eq!(visible(&shot, -2.72, 4.35, 3.95), LEFT | REAR);
    }
}
