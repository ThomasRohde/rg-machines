use super::Builder;
use crate::scene::{
    Finish::{self, *},
    Shape, Track,
};
use glam::{Vec2, Vec3, vec2, vec3};
use std::f32::consts::{FRAC_PI_2, PI};

impl Builder {
    pub(super) fn ball(&mut self, pos: Vec3, r: f32, coat: Finish, marble: bool) {
        let points: Vec<_> = (-64..=64)
            .map(|a| {
                let (s, c) = (a as f32 * PI / 128.).sin_cos();
                [r * c.max(0.), r * s]
            })
            .collect();
        self.turn(&points, coat, pos, 192);
        if !marble || coat != Glass {
            return;
        }
        self.scene.objects += 1;
        // A single closed, twisted ribbon. Bands meet at shared edges so
        // transmission rays cannot pass through coincident shells.
        let lines = [
            -0.324, -0.297, -0.244, -0.221, -0.165, -0.09, 0., 0.09, 0.16, 0.201, 0.248, 0.291,
            0.323,
        ];
        let bands = [
            Aqua, Milk, Aqua, Cobalt, Cobalt, Cobalt, Cobalt, Cobalt, Aqua, Aqua, Milk, Aqua,
        ];
        let width = lines.len();
        let mut face = Vec::with_capacity(width * 129);
        for i in 0..=128 {
            let t = (i as f32 / 64. - 1.) * 0.953;
            let (s, c) = (t * 2.39 + 0.44).sin_cos();
            for u in lines {
                let v = u * (1. - t * t).sqrt() * (1. + 0.065 * (8. * t).sin());
                let y = 0.095 * (t * 4.8).sin() - 0.25 * v * v + 0.036 * (t * 5. + u * 5.).sin();
                face.push(vec3(t, c * v - s * y, s * v + c * y) * r);
            }
        }
        let first = self.first();
        let count = face.len() as u32;
        for layer in 0..2 {
            for (i, p) in face.iter().enumerate() {
                let col = i % width;
                let row = i / width;
                let du = face[row * width + (col + 1).min(width - 1)]
                    - face[row * width + col.saturating_sub(1)];
                let dv = face[(row + 1).min(128) * width + col]
                    - face[row.saturating_sub(1) * width + col];
                let n = du.cross(dv).normalize();
                self.vertex(
                    pos + *p - n * (r * 0.014 * layer as f32),
                    if layer == 0 { n } else { -n },
                    Vec2::ZERO,
                );
                let j = first + i as u32;
                let k = j + count * layer;
                let w = width as u32;
                if col > 0 && row > 0 {
                    self.quad(k - w - 1, k - w, k, k - 1, bands[col - 1]);
                }
                if layer == 1 {
                    if (col == 0 || col == width - 1) && row > 0 {
                        self.quad(j - w, j, k, k - w, Aqua);
                    }
                    if (row == 0 || row == 128) && col > 0 {
                        self.quad(j - 1, j, k, k - 1, bands[col - 1]);
                    }
                }
            }
        }
    }

    pub(super) fn track(&mut self, t: &Track, pillars: &[Shape], finish: Finish) {
        let (w, thick, rail, wall) = (t.width, t.thickness, t.rail, t.wall);
        let mut frames = Vec::new();
        let mut along = 0.;
        for (i, &p) in t.path.iter().enumerate() {
            let a = t.path[i.saturating_sub(1)];
            let b = t.path[(i + 1).min(t.path.len() - 1)];
            let tangent = (b - a).normalize();
            let side = vec3(-tangent.z, 0., tangent.x).normalize();
            along += p.distance(a);
            frames.push((p, side.cross(tangent), side, along));
        }
        for (oy, oz, height, depth) in [
            (-thick * 0.5, 0., thick, w - 1.72 * rail),
            ((wall - thick) * 0.5, -(w - rail) * 0.5, wall + thick, rail),
            ((wall - thick) * 0.5, (w - rail) * 0.5, wall + thick, rail),
        ] {
            self.scene.objects += 1;
            let r = 0.22 * height.min(depth);
            let stock = self.stock(finish);
            let mut ring: Vec<(Vec2, Vec2, f32)> = Vec::new();
            let mut across = 0.;
            for k in 0..4 {
                for j in 0..=6 {
                    let (s, c) = ((k as f32 + j as f32 / 6.) * FRAC_PI_2).sin_cos();
                    let n = vec2(c, s);
                    let p = vec2(
                        (height * 0.5 - r) * if k == 0 || k == 3 { 1. } else { -1. },
                        (depth * 0.5 - r) * if k < 2 { 1. } else { -1. },
                    ) + n * r;
                    if let Some((prev, _, _)) = ring.last() {
                        across += p.distance(*prev)
                    }
                    ring.push((p, n, across));
                }
            }
            ring.push((ring[0].0, ring[0].1, across + depth - 2. * r));
            let stride = ring.len() as u32;
            let base = self.first();
            for (i, &(p, up, side, s)) in frames.iter().enumerate() {
                for (j, &(a, b, v)) in ring.iter().enumerate() {
                    self.vertex(
                        p + up * (a.x + oy) + side * (a.y + oz),
                        up * b.x + side * b.y,
                        stock.uv(s, v),
                    );
                    if i > 0 && j > 0 {
                        let k = base + i as u32 * stride + j as u32;
                        self.quad(k - stride - 1, k - stride, k, k - 1, finish);
                    }
                }
            }
            for (index, sign) in [(0, -1.), (frames.len() - 1, 1.)] {
                let (p, up, side, _) = frames[index];
                let cap = self.first();
                let n = up.cross(side) * sign;
                self.vertex(p + up * oy + side * oz, n, stock.uv(0., 0.));
                for (j, &(v, _, _)) in ring.iter().enumerate() {
                    self.vertex(
                        p + up * (v.x + oy) + side * (v.y + oz),
                        n,
                        stock.uv(v.x * 2., v.y * 3.),
                    );
                    if j > 0 {
                        self.tri(
                            cap,
                            cap + j as u32,
                            cap + j as u32 + 1,
                            if finish == Maple { End } else { finish },
                        );
                    }
                }
            }
        }
        for pillar in pillars {
            let [x, y, z] = pillar.pos.to_array();
            let [a, b, d] = pillar.size.to_array();
            self.block(
                vec3(a, b + thick * 0.37, d),
                vec3(x, y + thick * 0.185, z),
                finish,
                w * 0.032,
            );
            if b < w * 0.43 {
                continue;
            }
            let h = (w * 0.12).min(b * 0.13);
            self.block(
                vec3(a * 1.15, h, d * 1.1),
                vec3(x, h * 0.5, z),
                Maple,
                h * 0.17,
            );
            self.block(
                vec3(a * 1.03, h * 0.35, d * 1.03),
                vec3(x, h, z),
                Brass,
                h * 0.08,
            );
            self.screw(vec3(x, b - w * 0.18, z + d * 0.5), w * 0.061, Vec3::Z);
            let &(p, up, side, _) = frames
                .iter()
                .min_by(|a, b| {
                    let dist = |q: Vec3| (q.x - x).powi(2) + (q.z - z).powi(2);
                    dist(a.0).total_cmp(&dist(b.0))
                })
                .unwrap();
            for sign in [-1., 1.] {
                self.screw(
                    p + up * (wall * 0.42) + side * (sign * w * 0.5),
                    w * 0.057,
                    side * sign,
                );
            }
        }
    }
}
