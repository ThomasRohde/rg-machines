//! Independent raster-space prediction of the five-ray footprint budget.
//! Red is the assigned tier, green the centre's finish code and blue the
//! union of differences in material, instance and ray distance.
use super::{Raster, RasterSettings, raster};
use glam::{Vec2, Vec3, vec2};
use rg_native::{
    geometry::Geometry,
    motion::{Exposure, Lens, MID},
};

#[derive(Clone, Copy)]
pub(super) struct Probe {
    key: usize,
    pixel: Vec2,
    aperture: Vec2,
}

const QUADRANTS: [Probe; 4] = [
    Probe {
        key: 1,
        pixel: Vec2::new(-0.35, -0.35),
        aperture: Vec2::new(-0.56, -0.56),
    },
    Probe {
        key: 3,
        pixel: Vec2::new(0.35, 0.35),
        aperture: Vec2::new(0.56, -0.56),
    },
    Probe {
        key: 5,
        pixel: Vec2::new(0.35, -0.35),
        aperture: Vec2::new(-0.56, 0.56),
    },
    Probe {
        key: 7,
        pixel: Vec2::new(-0.35, 0.35),
        aperture: Vec2::new(0.56, 0.56),
    },
];

impl Probe {
    /// Shift the *projection*, inverting a lens ray that passes through
    /// the specified point on the focus plane. Apply before clipping.
    pub(super) fn project(self, point: Vec3, lens: &Lens, w: i32, h: i32) -> Vec3 {
        let scale = vec2(lens.half_width, lens.half_height);
        let jitter = vec2(-2. / w as f32, 2. / h as f32) * self.pixel;
        let origin = lens.aperture * self.aperture;
        let shift = origin * (point.z / lens.focus - 1.) / scale + jitter * point.z;
        point + shift.extend(0.)
    }
    fn length(self, lens: &Lens, size: Vec2, pixel: Vec2, inverse_z: f32) -> f32 {
        if inverse_z == 0. {
            return 200.;
        }
        let xy = 2. * (pixel + self.pixel) / size - Vec2::ONE;
        let direction = xy * vec2(lens.half_width, -lens.half_height)
            - self.aperture * (lens.aperture / lens.focus);
        direction.extend(1.).length() / inverse_z
    }
}

fn rating(finish: u8) -> u8 {
    // IDs in the raster are one greater than the Finish discriminant.
    match finish {
        11 | 16 | 17 => 4,
        7..=10 => 2,
        _ => 1,
    }
}

fn differences(a: [u8; 3], b: [u8; 3], distance: f32, other: f32) -> u8 {
    u8::from(a[0] != b[0])
        | (u8::from(a[1..] != b[1..]) << 1)
        | (u8::from((distance - other).abs() > distance * 0.02) << 2)
}

pub(super) fn classify(
    geo: &Geometry,
    frame: &Exposure,
    cfg: RasterSettings,
    center: &Raster,
    moving: bool,
) -> Vec<[u8; 3]> {
    let mut result: Vec<_> = center
        .pixels
        .iter()
        .map(|p| [rating(p[0]), p[0], 0])
        .collect();
    let w = cfg.w as usize;
    let size = vec2(cfg.w as f32, cfg.h as f32);
    let at = |i: usize| vec2((i % w) as f32 + 0.5, (i / w) as f32 + 0.5);
    let origin = Probe {
        key: MID,
        pixel: Vec2::ZERO,
        aperture: Vec2::ZERO,
    };
    let depth: Vec<_> = center
        .zbuffer
        .iter()
        .enumerate()
        .map(|(i, &iz)| origin.length(&frame.lenses[MID], size, at(i), iz))
        .collect();
    for probe in QUADRANTS {
        let key = if moving { probe.key } else { MID };
        let aux = raster(
            geo,
            frame,
            RasterSettings {
                probe: Some(probe),
                key,
                ..cfg
            },
        );
        for (i, p) in result.iter_mut().enumerate() {
            let q = aux.pixels[i];
            p[0] = p[0].max(rating(q[0]));
            let t = probe.length(&frame.lenses[key], size, at(i), aux.zbuffer[i]);
            p[2] |= differences(center.pixels[i], q, depth[i], t);
        }
    }
    for p in &mut result {
        p[0] = (p[0] + u8::from(p[2] != 0)).min(4);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lens_ray_projects_to_the_same_pixel_at_every_distance() {
        let lens = Lens {
            eye: [0.; 3],
            aperture: 0.012,
            forward: [0., 0., 1.],
            focus: 1.75,
            up: [0., 1., 0.],
            right: [1., 0., 0.],
            half_width: 0.8,
            half_height: 0.45,
        };
        let size = vec2(1920., 1080.);
        let fields = vec2(lens.half_width, lens.half_height);
        let pixel = vec2(1012.5, 233.5);
        for p in QUADRANTS {
            for z in [0.008, lens.focus, 3., 100.] {
                let origin = p.aperture * lens.aperture;
                let uv = (2. * (pixel + p.pixel) / size - Vec2::ONE) * vec2(1., -1.);
                let ray = (uv * fields - origin / lens.focus).extend(1.);
                let scene = origin.extend(0.) + z * ray;
                let q = p.project((scene.truncate() / fields).extend(z), &lens, 1920, 1080);
                let actual = (q.truncate() / z * vec2(1., -1.) + Vec2::ONE) * size * 0.5;
                assert!((actual - pixel).length() < 0.001);
                assert!((p.length(&lens, size, pixel, 1. / z) - ray.length() * z).abs() < 2e-5);
            }
        }
    }
    #[test]
    fn same_finish_on_two_different_objects_is_an_edge() {
        assert_eq!(differences([1, 1, 1], [1, 1, 2], 1., 1.), 2);
        assert_eq!(differences([2, 4, 0], [1, 4, 0], 5., 4.7), 5);
        assert_eq!(differences([0; 3], [0; 3], 200., 200.), 0);
    }
}
