use super::{ALL, Builder};
use crate::{
    scene::{
        Body,
        Finish::{self, *},
        Kind, Shape, Tag,
    },
    variation::Variation,
};
use anyhow::{Context, Result};
use glam::{Quat, Vec3, vec2, vec3};
use std::f32::consts::{FRAC_PI_2, PI};

impl Builder {
    pub(super) fn body(&mut self, body: &Body, seed: u32) -> Result<()> {
        self.rng = Variation::body(seed, &body.key);
        self.group(body.index, ALL);
        (self.origin, self.rotation) = if body.index.is_some() {
            (Vec3::ZERO, Quat::IDENTITY)
        } else {
            (body.pos, body.rot.normalize())
        };
        let coat = body.material;
        for profile in &body.profiles {
            if body.kind == Kind::Bell && profile.points.len() > 20 {
                self.turn(&dome(&profile.points), profile.finish, Vec3::ZERO, 256);
            } else {
                self.turn(&profile.points, profile.finish, Vec3::ZERO, 256);
            }
        }
        if let Some(track) = &body.track {
            self.track(track, &body.shapes, coat);
            return Ok(());
        }
        let find = |tag| {
            body.shapes
                .iter()
                .find(|s| s.tag == tag)
                .context("Missing companion shape")
        };
        for shape in &body.shapes {
            let [l, h, d] = shape.size.to_array();
            let [x, y, z] = shape.pos.to_array();
            let p = shape.pos;
            match shape.tag {
                Tag::Marble | Tag::Bob => self.ball(p, l * 0.5, coat, shape.tag == Tag::Marble),
                Tag::Stand => self.fulcrum(shape, find(Tag::Axis)?.pos.y),
                Tag::Axis => {
                    self.pin(p, l * 0.5, h, Brass, Vec3::Z);
                    for s in [-1., 1.] {
                        self.pin(
                            vec3(x, y, z + s * (h * 0.5 - l * 0.17)),
                            l * 0.66,
                            l * 0.23,
                            Bronze,
                            Vec3::Z,
                        );
                        self.pin(
                            vec3(x, y, z + s * (h * 0.5 - l * 0.1)),
                            l * 0.59,
                            l * 0.23,
                            Brass,
                            Vec3::Z,
                        );
                    }
                    self.screw(p + Vec3::Z * h * 0.5, l * 0.37, Vec3::Z);
                }
                Tag::Beam => {
                    self.block(
                        vec3(l, h, d - l * 0.82),
                        vec3(x, y, z - l * 0.41),
                        Maple,
                        l * 0.09,
                    );
                    self.pin(vec3(x, y, 0.), l * 0.24, l * 1.18, Brass, Vec3::Z);
                    self.pin(vec3(x, y, l * 0.45), l * 0.46, l * 0.17, Brass, Vec3::Z);
                    self.screw(vec3(x, y, l * 0.55), l * 0.28, Vec3::Z);
                }
                Tag::Rod => {
                    let diameter = find(Tag::Bob)?.size.x;
                    self.pin(p, l * 0.5, h, Brass, Vec3::Y);
                    self.pin(
                        Vec3::Y * (-h + diameter * 0.5),
                        l * 0.92,
                        l * 2.35,
                        Bronze,
                        Vec3::Y,
                    );
                    self.pin(
                        Vec3::Y * (-h + diameter * 0.54),
                        l * 0.99,
                        l * 0.62,
                        BrassRim,
                        Vec3::Y,
                    );
                }
                Tag::Domino => self.tile(
                    shape,
                    body.dots.as_ref().context("Missing domino faces")?,
                    coat,
                ),
                _ => self.stock_part(shape, coat),
            }
        }
        Ok(())
    }

    fn tile(&mut self, shape: &Shape, dots: &[Vec<usize>; 2], coat: Finish) {
        let [l, h, d] = shape.size.to_array();
        // Blender consumes a pair for the UV origin before varying ivory.
        let first = self.scene.meshes[self.mesh].triangles.len();
        self.block(shape.size, shape.pos, coat, shape.size.min_element() * 0.17);
        let tint = (self.rng.range(0.917, 1.) * 65535.).round() as u32;
        let mesh = &mut self.scene.meshes[self.mesh];
        for tri in &mut mesh.triangles[first..] {
            if tri.surface & super::LOCAL != 0 {
                let key = ((tri.surface & !super::LOCAL) >> 8) as usize;
                mesh.pigments[key].tone = tint as f32 / 65535.;
            } else {
                tri.surface = (tri.surface & 255) | (tint << 8);
            }
        }
        let r = (d * 0.084).min(h * 0.042).min(l * 0.36);
        let ink = if matches!(coat, Walnut | Rubber) {
            Linen
        } else {
            Pip
        };
        let profile = [
            [0., -0.02 * r],
            [r, -0.02 * r],
            [r, 0.02 * r],
            [0.959 * r, 0.058 * r],
            [0.9 * r, 0.067 * r],
            [0.8 * r, 0.044 * r],
            [0.58 * r, 0.022 * r],
            [0., 0.009 * r],
        ];
        for s in [-1., 1.] {
            self.block(
                vec3(r * 0.019, (r * 0.22).min(h * 0.008), d * 0.84),
                Vec3::X * (s * l * 0.5),
                ink,
                0.0008,
            );
            for (row, line) in dots.iter().enumerate() {
                for &k in line {
                    let y = h * ((row as f32 - 0.5) * 0.5 + ((k / 3) as f32 - 1.) * 0.13);
                    let z = d * ((k % 3) as f32 - 1.) * 0.26;
                    self.part(
                        vec3(l * s * 0.5, y, z),
                        Quat::from_rotation_z(-s * FRAC_PI_2),
                        |b| {
                            b.turn(&profile, ink, Vec3::ZERO, 32);
                        },
                    );
                }
            }
        }
    }

    fn stock_part(&mut self, shape: &Shape, coat: Finish) {
        let [l, h, d] = shape.size.to_array();
        let [x, y, z] = shape.pos.to_array();
        let tag = shape.tag;
        if tag == Tag::Support && d > l * 2.7 && h > d * 1.45 {
            let shoe = (l * 0.77).min(h * 0.062);
            let r = 0.009f32.min(l * 0.137);
            self.block(vec3(l, h - shoe * 2., d), shape.pos, coat, l * 0.112);
            for s in [-1., 1.] {
                let t = y + s * (h - shoe) * 0.5;
                self.block(
                    vec3(l * 0.985, shoe, d * 0.989),
                    vec3(x, t, z),
                    Brass,
                    l * 0.074,
                );
                self.block(
                    vec3(l, shoe * 0.13, d * 0.99),
                    vec3(x, t - s * shoe * 0.385, z),
                    Bronze,
                    shoe * 0.031,
                );
                for side in [-1., 1.] {
                    self.screw(
                        vec3(x, t, z + side * (d * 0.495 - r * 0.17)),
                        r,
                        Vec3::Z * side,
                    );
                    for end in [-1., 1.] {
                        self.screw(
                            vec3(
                                x + side * (l * 0.49 - r * 0.19),
                                t,
                                z + end * (d * 0.5 - l * 0.61),
                            ),
                            r,
                            Vec3::X * side,
                        );
                    }
                }
            }
            return;
        }
        let finish = if matches!(tag, Tag::Plank | Tag::Support) {
            coat
        } else {
            Maple
        };
        self.block(
            shape.size,
            shape.pos,
            finish,
            (shape.size.min_element() * 0.11).min(0.007),
        );
        match tag {
            Tag::Plank => {
                for a in [-1., 1.] {
                    self.screw(
                        vec3(x + a * (l * 0.5 - h * 0.86), y, z + d * 0.50),
                        (h * 0.25).min(l * 0.04),
                        Vec3::Z,
                    );
                }
            }
            Tag::Base => {
                for a in [-1., 1.] {
                    self.screw(
                        vec3(x + a * l * 0.33, y + h * 0.5, z),
                        shape.size.min_element() * 0.21,
                        Vec3::Y,
                    );
                }
            }
            Tag::Support if h < l * 0.6 && h < d * 0.6 => {
                let corner = (h * 0.53).min(l * 0.12).min(d * 0.12);
                for a in [-1., 1.] {
                    for v in [-1., 1.] {
                        let edge = z + v * d * 0.5;
                        let mx = x + a * (l * 0.5 - corner * 0.5);
                        self.block(
                            vec3(corner, h * 0.28, h * 0.024),
                            vec3(mx, y, edge),
                            if coat == Maple { Walnut } else { Ebony },
                            h * 0.009,
                        );
                        self.screw(
                            vec3(mx, y + h * 0.50, edge - v * corner * 0.57),
                            corner * 0.16,
                            Vec3::Y,
                        );
                    }
                }
            }
            Tag::Post => {
                self.block(
                    vec3(l * 1.10, l * 0.63, d * 1.10),
                    vec3(x, y - h * 0.5 + l * 0.88, z),
                    Brass,
                    shape.size.min_element() * 0.06,
                );
                self.block(
                    vec3(l * 1.04, l * 0.44, d * 1.04),
                    vec3(x, y + h * 0.5 - l * 0.88, z),
                    Brass,
                    shape.size.min_element() * 0.06,
                );
            }
            _ => {}
        }
    }

    fn fulcrum(&mut self, s: &Shape, rise: f32) {
        let [l, h, d] = s.size.to_array();
        let [x, _, z] = s.pos.to_array();
        let base = h * 0.2;
        let half = l * 0.45;
        self.block(
            vec3(l, base, d),
            vec3(x, base * 0.5, z),
            Maple,
            base * 0.092,
        );
        self.block(
            vec3(l * 0.95, base * 0.15, d * 0.974),
            vec3(x, base * 0.959, z),
            Brass,
            base * 0.04,
        );
        let mut outline = vec![vec2(-half, base), vec2(half, base)];
        for i in 0..=20 {
            let (sin, cos) = (PI * i as f32 / 20.).sin_cos();
            outline.push(vec2(l * 0.16 * cos, rise + l * 0.135 * sin));
        }
        let r = (l * 0.04).min(d * 0.012).min(h * 0.04);
        let depth = d * 0.0405;
        let n = outline.len();
        for sign in [-1., 1.] {
            self.scene.objects += 1;
            let stock = self.stock(Maple);
            let p = vec3(x, 0., z + sign * d * 0.46);
            let first = self.first();
            for side in [-1., 1.] {
                for (i, &v) in outline.iter().enumerate() {
                    let a = (v - outline[(i + n - 1) % n]).normalize();
                    let b = (outline[(i + 1) % n] - v).normalize();
                    let out = -(a + b).normalize().perp();
                    for j in 0..=3 {
                        let (s, c) = (FRAC_PI_2 * j as f32 / 3.).sin_cos();
                        let xy = v - out * r * (1. - s) / out.dot(-b.perp()).max(0.25);
                        let q = xy.extend(side * (depth - r * (1. - c)));
                        self.vertex(p + q, (out * s).extend(side * c), stock.uv(q.y, q.x - q.z));
                    }
                }
            }
            let back = first + n as u32 * 4;
            for i in 0..n as u32 {
                let a = 4 * i;
                let b = 4 * ((i + 1) % n as u32);
                for face in [first, back] {
                    if i > 0 && b != 0 {
                        self.tri(face, face + a, face + b, Maple)
                    }
                    for k in 0..3 {
                        self.quad(
                            face + a + k,
                            face + b + k,
                            face + b + k + 1,
                            face + a + k + 1,
                            Maple,
                        );
                    }
                }
                self.quad(
                    first + a + 3,
                    first + b + 3,
                    back + b + 3,
                    back + a + 3,
                    Maple,
                );
            }
        }
    }
}

/// Monotone cubic interpolation through the measured bell silhouette.
fn dome(p: &[[f32; 2]]) -> Vec<[f32; 2]> {
    let curve = &p[7..p.len() - 1];
    let mut slopes = vec![0.];
    for abc in curve.windows(3) {
        let (a, b, c) = (abc[0], abc[1], abc[2]);
        let m = (b[0] - a[0]) / (b[1] - a[1]);
        let n = (c[0] - b[0]) / (c[1] - b[1]);
        slopes.push(if m * n > 0. { 2. * m * n / (m + n) } else { 0. });
    }
    slopes.push(0.);
    let mut result = p[..8].to_vec();
    for (i, ab) in curve.windows(2).enumerate() {
        let (a, b) = (ab[0], ab[1]);
        let dy = b[1] - a[1];
        for j in 1..=6 {
            let t = j as f32 / 6.;
            let r = a[0]
                + (b[0] - a[0]) * (3. - 2. * t) * t * t
                + t * (1. - t) * dy * ((1. - t) * slopes[i] - t * slopes[i + 1]);
            result.push([r, a[1] + dy * t]);
        }
    }
    result.push(p[p.len() - 1]);
    result
}
