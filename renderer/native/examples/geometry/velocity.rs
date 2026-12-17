//! Offline reference vectors from pinhole depth and recorded rigid poses.
//! Each frame is independent. Keep only the preceding raster so both temporal
//! directions share the same visibility test. Never interpolate across edits.
use anyhow::{Result, ensure};
use bytemuck::{Pod, Zeroable};
use glam::{Affine3A, Quat, Vec3, Vec3A, vec3};
use rg_native::{
    geometry::Geometry,
    motion::{Exposure, Lens, MID},
    scene::Finish,
};
use serde::Serialize;
use std::{
    fs::File,
    io::{BufWriter, Write},
    path::Path,
    time::Instant,
};

const BOUND: u32 = 1 << 8;
const GLOSSY: u32 = 1 << 9;
const VISIBLE: u32 = 1 << 10;
const FAST: u32 = 1 << 11;
const OUTSIDE: u32 = 1 << 12;
const DIFFERENT: u32 = 1 << 13;
const DEPTH: u32 = 1 << 14;

#[derive(Clone, Copy, Pod, Zeroable)]
#[repr(C)]
struct Vector {
    x: f32,
    y: f32,
    flags: u32,
}

pub(super) struct Capture {
    pub index: u32,
    pub exposure: Exposure,
    pub material: Vec<[u8; 3]>,
    pub inverse_depth: Vec<f32>,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Profile {
    pub raster: f64,
    vectors: f64,
    output: f64,
    frames: Vec<(u32, f64)>,
    pairs: Vec<[u32; 2]>,
    #[serde(skip)]
    previous: Option<Capture>,
}

fn frame_pose(frame: &Exposure, slot: usize) -> Affine3A {
    let pose = frame.motion[slot][MID];
    Affine3A::from_rotation_translation(
        Quat::from_array(pose.rotation),
        Vec3::from_array(pose.position),
    )
}

#[derive(Clone, Copy)]
struct Camera {
    eye: Vec3A,
    fwd: Vec3A,
    dx: Vec3A,
    dy: Vec3A,
    half_x: f32,
    half_y: f32,
}
impl Camera {
    fn new(l: &Lens, w: usize, h: usize) -> Self {
        Self {
            eye: l.eye.into(),
            fwd: l.forward.into(),
            dx: l.right.into(),
            dy: l.up.into(),
            half_x: l.half_width,
            half_y: l.half_height,
        }
        .per_pixel(w, h)
    }
    fn per_pixel(mut self, w: usize, h: usize) -> Self {
        self.half_x *= 2. / w as f32;
        self.half_y *= 2. / h as f32;
        self
    }
    fn at(&self, x: f32, y: f32, inv: f32) -> Vec3A {
        self.eye + (self.fwd + self.dx * (x * self.half_x) - self.dy * (y * self.half_y)) / inv
    }
    fn project(&self, point: Vec3A) -> Vec3 {
        let d = point - self.eye;
        let z = self.fwd.dot(d);
        vec3(
            self.dx.dot(d) / (z * self.half_x),
            -self.dy.dot(d) / (z * self.half_y),
            z,
        )
    }
}

fn reflection(finish: u32) -> bool {
    (Finish::Brass as u32..=Finish::Glass as u32).contains(&finish)
        || (Finish::Cobalt as u32..=Finish::Milk as u32).contains(&finish)
}

fn visibility(target: &Capture, w: usize, h: usize, p: Vec3, material: [u8; 3]) -> u32 {
    if !p.is_finite()
        || p.z <= super::NEAR
        || p.x < 0.
        || p.x >= (w - 1) as f32
        || p.y < 0.
        || p.y >= (h - 1) as f32
    {
        return OUTSIDE;
    }
    let i = p.y as usize * w + p.x as usize;
    let corners = [i, i + 1, i + w, i + w + 1];
    if corners.iter().any(|&j| target.material[j] != material) {
        return DIFFERENT;
    }
    // Inverse depth, not depth, is affine within a projected triangle.
    // Test the footprint too. This rejects the mixed lookup at a near/far
    // discontinuity of two faces with the same material and instance.
    let [a, b, c, d] = corners.map(|k| target.inverse_depth[k]);
    let u = p.x.fract();
    let v = p.y.fract();
    let sample = (1. - v) * (a + u * (b - a)) + v * (c + u * (d - c));
    if (sample * p.z - 1.).abs() > 0.0025
        || (a.max(b).max(c).max(d) - a.min(b).min(c).min(d)) * p.z > 0.04
    {
        return DEPTH;
    }
    VISIBLE
}

fn reprojection(geo: &Geometry, src: &Capture, dst: &Capture, w: usize, h: usize) -> Vec<Vector> {
    let a = Camera::new(&src.exposure.lenses[MID], w, h);
    let b = Camera::new(&dst.exposure.lenses[MID], w, h);
    let center = vec3((w - 1) as f32 * 0.5, (h - 1) as f32 * 0.5, 0.);
    let transforms: Vec<_> = geo
        .meshes
        .iter()
        .map(|mesh| {
            mesh.binding.map(|slot| {
                frame_pose(&dst.exposure, slot) * frame_pose(&src.exposure, slot).inverse()
            })
        })
        .collect();
    let mut out = vec![Vector::zeroed(); w * h];
    for (i, sample) in out.iter_mut().enumerate() {
        let id = src.material[i];
        if id[0] == 0 {
            continue;
        }
        let mut flags = u32::from(id[0]);
        if reflection(flags - 1) {
            flags |= GLOSSY;
        }
        let instance = u16::from_le_bytes([id[1], id[2]]) as usize - 1;
        let x = (i % w) as f32;
        let y = (i / w) as f32;
        let mut p = a.at(x - center.x, y - center.y, src.inverse_depth[i]);
        if let Some(transform) = transforms[instance] {
            p = transform.transform_point3a(p);
            flags |= BOUND;
        }
        let target = b.project(p) + center;
        flags |= visibility(dst, w, h, target, id);
        if flags & OUTSIDE == 0 {
            sample.x = target.x - x;
            sample.y = target.y - y;
            if sample.x * sample.x + sample.y * sample.y > (w as f32 / 80.).powi(2) {
                flags |= FAST;
            }
        }
        sample.flags = flags;
    }
    out
}

impl Profile {
    pub fn push(
        &mut self,
        dir: &Path,
        geo: &Geometry,
        w: usize,
        h: usize,
        frame: Capture,
    ) -> Result<()> {
        self.frames.push((frame.index, frame.exposure.cut));
        if let Some(prev) = self.previous.take() {
            ensure!(frame.index > prev.index, "Supply sorted frames");
            if prev.index + 1 == frame.index && frame.exposure.cut == prev.exposure.cut {
                for (a, b) in [(&prev, &frame), (&frame, &prev)] {
                    let before = Instant::now();
                    let data = reprojection(geo, a, b, w, h);
                    self.vectors += before.elapsed().as_secs_f64();
                    let before = Instant::now();
                    let path = dir.join(format!("{:06}-{:06}.rgv", a.index, b.index));
                    File::create_new(path)?.write_all(bytemuck::cast_slice(&data))?;
                    self.output += before.elapsed().as_secs_f64();
                    self.pairs.push([a.index, b.index]);
                }
            }
        }
        self.previous = Some(frame);
        Ok(())
    }
    pub fn finish(self, dir: &Path) -> Result<()> {
        ensure!(
            !self.pairs.is_empty(),
            "No consecutive frames in the same shot"
        );
        let mut out = BufWriter::new(File::create_new(dir.join("motion.json"))?);
        serde_json::to_writer_pretty(&mut out, &self)?;
        out.flush()?;
        Ok(())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use rg_native::motion::{KEYS, Pose};
    fn fixture() -> Capture {
        let lens = Lens {
            eye: [0., 0., 1.],
            forward: [0., 0., -1.],
            right: [1., 0., 0.],
            up: [0., 1., 0.],
            focus: 1.,
            aperture: 0.,
            half_width: 1.,
            half_height: 0.5,
        };
        Capture {
            index: 0,
            material: vec![[1, 1, 0]; 32],
            inverse_depth: vec![0.5; 32],
            exposure: Exposure {
                lenses: [lens; KEYS],
                motion: vec![[Pose::identity(); KEYS]],
                time: 0.,
                cut: 0.,
                walls: 0,
                projection: Default::default(),
            },
        }
    }
    #[test]
    fn holes_and_hidden_planes() {
        let mut frame = fixture();
        let p = vec3(3.1, 1.3, 2.);
        let key = [1, 1, 0];
        assert_eq!(visibility(&frame, 8, 4, p, key), VISIBLE);
        assert_eq!(visibility(&frame, 8, 4, p - Vec3::X * 4., key), OUTSIDE);
        assert_eq!(visibility(&frame, 8, 4, p, [2, 1, 0]), DIFFERENT);
        frame.inverse_depth[12] = 1.;
        assert_eq!(visibility(&frame, 8, 4, p, key), DEPTH);
    }
    #[test]
    fn moving_part_and_camera() {
        let mut geo = Geometry::default();
        geo.meshes.push(rg_native::geometry::Mesh {
            binding: Some(0),
            ..Default::default()
        });
        let a = fixture();
        let mut b = fixture();
        b.exposure.motion[0][MID].position = [1., 0.25, 0.];
        b.exposure.lenses[MID].eye = [0.5, 0., 1.];
        let f = reprojection(&geo, &a, &b, 8, 4)[11];
        let g = reprojection(&geo, &b, &a, 8, 4)[11];
        assert!((f.x - 1.).abs() + (f.y + 0.5).abs() < 0.00001);
        assert!((g.x + 1.).abs() + (g.y - 0.5).abs() < 0.00001);
        assert_eq!(f.flags, BOUND | VISIBLE | FAST | 1);
    }
}
