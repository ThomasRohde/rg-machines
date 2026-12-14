use super::Builder;
use crate::scene::Finish::{self, *};
use glam::{Quat, Vec2, Vec3, vec2, vec3};
use std::f32::consts::{PI, TAU};

// Match angle-weighted smooth vertex normals on a polygonal turning.
// Each profile interval contributes two symmetric faces. Projecting their
// sum onto the meridian leaves a common cos(half_step) factor. A face's
// corner angle is acos(c), where c is the dot product of the edge going
// around the ring and the edge along the profile. The cross product used
// to form its unit normal contributes the reciprocal sine of that angle.
fn ring_normal(prev: Vec2, p: Vec2, next: Vec2, half_step_sine: f32) -> Vec2 {
    let incoming = (p - prev).normalize_or_zero();
    let outgoing = (next - p).normalize_or_zero();
    let weight = |c: f32| c.acos() / (1. - c * c).sqrt();
    let tangent = (incoming * weight(incoming.x * half_step_sine)
        + outgoing * weight(-outgoing.x * half_step_sine))
    .normalize_or_zero();
    if p.x.abs() < 1e-9 {
        // All the wedges meet at a single pole, cancelling the radial term.
        vec2(0., -tangent.x.signum())
    } else {
        vec2(tangent.y, -tangent.x)
    }
}

impl Builder {
    /// Six planar patches with circular edge fillets and spherical octants.
    /// UV axes use the stock's original X, -Z, Y coordinates, including ends.
    pub(super) fn block(&mut self, size: Vec3, pos: Vec3, coat: Finish, bevel: f32) {
        self.scene.objects += 1;
        let first = self.scene.meshes[self.mesh].triangles.len();
        let half = vec3(size.x, size.z, size.y) * 0.5;
        let radius = bevel.min(half.min_element() * 0.88).max(0.);
        // The reference modifier spans each right angle with four arcs.
        // Generate half from each face. Projecting tan(theta) onto the
        // fillet gives uniform 22.5-degree steps and a shared 45-degree seam.
        let steps = if radius > 0. { 2 } else { 0 };
        let arc = [0., std::f32::consts::SQRT_2 - 1., 1.];
        let core = half - Vec3::splat(radius);
        let along = if half.x >= half.y && half.x >= half.z {
            0
        } else if half.y >= half.z {
            1
        } else {
            2
        };
        let stock = self.stock(coat);
        let coord = |axis: usize, i: usize| {
            let side = if i <= steps { -1. } else { 1. };
            let t = if i <= steps { steps - i } else { i - steps - 1 };
            side * (core[axis] + radius * arc[t])
        };
        let convert = |p: Vec3| vec3(p.x, p.z, -p.y);
        let width = (steps * 2 + 2) as u32;
        for axis in 0..3 {
            let end = axis == along;
            let (mut u, mut v) = match axis {
                0 => (1, 2),
                1 => (0, 2),
                _ => (0, 1),
            };
            if v == along {
                std::mem::swap(&mut u, &mut v)
            }
            for side in [-1., 1.] {
                let base = self.first();
                for j in 0..width {
                    for i in 0..width {
                        let mut p = Vec3::ZERO;
                        p[axis] = side * half[axis];
                        p[u] = coord(u, i as usize);
                        p[v] = coord(v, j as usize);
                        let mut n = Vec3::ZERO;
                        if radius > 0. {
                            let center = p.clamp(-core, core);
                            n = (p - center).normalize_or_zero();
                            p = center + n * radius;
                        } else {
                            n[axis] = side;
                        }
                        // The stock UV at the centre of a bevel stays on
                        // the original board edge. Other samples project to
                        // the local face after rounding.
                        let edge = |idx: u32, dim: usize| {
                            if idx == 0 || idx + 1 == width {
                                half[dim].copysign(p[dim])
                            } else {
                                p[dim]
                            }
                        };
                        let (s, t) = (edge(i, u), edge(j, v));
                        let uv = if end {
                            stock.uv(s * 2., t * 3.)
                        } else {
                            stock.uv(s, t)
                        };
                        self.vertex(pos + convert(p), convert(n), uv);
                        if i > 0 && j > 0 {
                            let k = base + j * width + i;
                            self.quad(
                                k - width - 1,
                                k - width,
                                k,
                                k - 1,
                                if end && coat == Maple { End } else { coat },
                            );
                        }
                    }
                }
            }
        }
        self.paint_space(first, pos, coat);
    }

    /// Spin a radius/height profile about local +Y. Duplicate the seam for
    /// azimuthal UVs but use the same positions and normals on both sides.
    pub(super) fn turn(&mut self, points: &[[f32; 2]], coat: Finish, pos: Vec3, steps: u32) {
        self.scene.objects += 1;
        let first = self.scene.meshes[self.mesh].triangles.len();
        let stock = coat.wood().then(|| self.stock(coat));
        let base = self.first();
        let width = steps + 1;
        let mut v = 0.;
        let profile: Vec<_> = points.iter().copied().map(glam::Vec2::from_array).collect();
        let half_step_sine = (PI / steps as f32).sin();
        let circle: Vec<_> = (0..=steps)
            .map(|j| (TAU * (j % steps) as f32 / steps as f32).sin_cos())
            .collect();
        for (i, &p) in profile.iter().enumerate() {
            let prev = profile[i.saturating_sub(1)];
            let next = profile[(i + 1).min(profile.len() - 1)];
            v += (p - prev).length();
            let n = ring_normal(prev, p, next, half_step_sine);
            #[cfg(test)]
            let n = if self.meridian_control {
                super::turning_check::meridian(prev, p, next)
            } else {
                n
            };
            for j in 0..=steps {
                let (s, c) = circle[j as usize];
                let radial = vec3(c, 0., -s);
                let here = p.x.max(0.) * radial + Vec3::Y * p.y;
                let uv = stock.map_or(vec2(j as f32 / steps as f32, v), |uv| {
                    uv.uv(here.x - here.z * 0.32, here.y - here.z * 0.43)
                });
                self.vertex(pos + here, radial * n.x + Vec3::Y * n.y, uv);
                if i > 0 && j > 0 {
                    let k = base + i as u32 * width + j;
                    // The pointed end uses the first azimuth of the current
                    // wedge. An arbitrary pole UV twists the brushing on a pin.
                    if p.x <= 1e-10 {
                        self.tri(k - width - 1, k - width, k - 1, coat);
                    } else {
                        self.quad(k - width - 1, k - width, k, k - 1, coat);
                    }
                }
            }
        }
        self.paint_space(first, pos, coat);
    }

    pub(super) fn pin(&mut self, pos: Vec3, r: f32, length: f32, coat: Finish, axis: Vec3) {
        let h = length * 0.5;
        let e = (r * 0.11).min(h * 0.29);
        self.part(
            pos,
            Quat::from_rotation_arc(Vec3::Y, axis.normalize()),
            |b| {
                b.turn(
                    &[
                        [0., -h],
                        [r - e, -h],
                        [r, -h + e],
                        [r, h - e],
                        [r - e, h],
                        [0., h],
                    ],
                    coat,
                    Vec3::ZERO,
                    40,
                );
            },
        );
    }

    pub(super) fn screw(&mut self, pos: Vec3, r: f32, axis: Vec3) {
        let q = Quat::from_rotation_arc(Vec3::Y, axis.normalize())
            * Quat::from_rotation_y(self.rng.range(-PI, PI));
        self.part(pos, q, |b| {
            b.pin(Vec3::ZERO, r, r * 0.14, Bronze, Vec3::Y);
            b.turn(
                &[
                    [r * 0.897, 0.],
                    [r * 0.89, r * 0.15],
                    [r * 0.73, r * 0.292],
                    [r * 0.55, r * 0.34],
                    [0., r * 0.34],
                ],
                BrassRim,
                Vec3::ZERO,
                40,
            );
            b.block(
                vec3(r * 1.35, r * 0.026, r * 0.142),
                Vec3::Y * (r * 0.344),
                Pip,
                r * 0.012,
            );
        });
    }
}
