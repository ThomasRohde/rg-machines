//! Rigid meshes in the app's Y-up, metre convention. Static geometry is
//! merged by visibility mask. Dynamic bodies stay local to their recorded root.
mod machine;
mod primitives;
mod studio;
mod sweep;

use crate::{
    scene::{Finish, Job},
    variation::Variation,
};
use anyhow::{Result, ensure};
use bytemuck::{Pod, Zeroable};
use glam::{Quat, Vec2, Vec3};

pub const CAMERA: u32 = 1;
pub const BOUNCE: u32 = 2;
pub const SHADOW: u32 = 4;
pub const ALL: u32 = CAMERA | BOUNCE | SHADOW;

#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Vertex {
    pub position: Vec3,
    pub normal: Vec3,
    pub uv: Vec2,
}
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Triangle {
    pub corners: [u32; 3],
    pub surface: u32,
}
#[derive(Default)]
pub struct Mesh {
    pub binding: Option<usize>,
    pub mask: u32,
    pub vertices: Vec<Vertex>,
    pub triangles: Vec<Triangle>,
}
#[derive(Default)]
pub struct Geometry {
    pub meshes: Vec<Mesh>,
    pub objects: usize,
}
impl Geometry {
    pub fn build(job: &Job) -> Result<Self> {
        let mut b = Builder {
            scene: Self::default(),
            mesh: 0,
            rng: Variation::from_seed(job.seed),
            origin: Vec3::ZERO,
            rotation: Quat::IDENTITY,
            tint: 1.,
            detail: 2,
        };
        b.group(None, ALL);
        b.studio(job);
        b.detail = 3;
        for body in &job.objects {
            b.body(body, job.seed)?;
            // Reject pathological creations before holding several copies
            // of them during acceleration structure construction.
            ensure!(
                b.scene.triangles() <= 6_000_000,
                "Scene exceeds the six million triangle memory budget"
            );
        }
        b.scene.meshes.retain(|m| !m.triangles.is_empty());
        for m in &b.scene.meshes {
            ensure!(
                m.vertices
                    .iter()
                    .all(|v| v.position.is_finite() && v.normal.is_finite() && v.uv.is_finite()),
                "Nonfinite mesh data"
            );
            ensure!(
                m.triangles
                    .iter()
                    .all(|t| t.corners.iter().all(|&i| (i as usize) < m.vertices.len())),
                "Invalid triangle indices"
            );
        }
        Ok(b.scene)
    }
    pub fn triangles(&self) -> usize {
        self.meshes.iter().map(|m| m.triangles.len()).sum()
    }
    pub fn vertices(&self) -> usize {
        self.meshes.iter().map(|m| m.vertices.len()).sum()
    }
}

struct Builder {
    scene: Geometry,
    mesh: usize,
    rng: Variation,
    origin: Vec3,
    rotation: Quat,
    tint: f32,
    detail: usize,
}

#[derive(Clone, Copy)]
struct Stock {
    base: Vec2,
    scale: f32,
    rotate: bool,
}
impl Stock {
    fn uv(self, u: f32, v: f32) -> Vec2 {
        self.base
            + if self.rotate {
                Vec2::new(-v, u)
            } else {
                Vec2::new(u, v) * self.scale
            }
    }
}
impl Builder {
    fn group(&mut self, binding: Option<usize>, mask: u32) {
        self.mesh = self
            .scene
            .meshes
            .iter()
            .position(|m| m.binding == binding && m.mask == mask)
            .unwrap_or_else(|| {
                let i = self.scene.meshes.len();
                self.scene.meshes.push(Mesh {
                    binding,
                    mask,
                    ..Mesh::default()
                });
                i
            });
    }
    fn stock(&mut self, f: Finish) -> Stock {
        use Finish::*;
        Stock {
            base: Vec2::new(self.rng.uniform() as f32, self.rng.uniform() as f32),
            scale: if matches!(f, Maple | Walnut) {
                1.86
            } else {
                1.
            },
            rotate: matches!(f, Oak | Parquet),
        }
    }
    fn part(&mut self, p: Vec3, q: Quat, f: impl FnOnce(&mut Self)) {
        let (origin, rot) = (self.origin, self.rotation);
        self.origin += rot * p;
        self.rotation = rot * q;
        f(self);
        self.origin = origin;
        self.rotation = rot;
    }
    fn first(&self) -> u32 {
        self.scene.meshes[self.mesh].vertices.len() as u32
    }
    fn vertex(&mut self, p: Vec3, n: Vec3, uv: Vec2) {
        self.scene.meshes[self.mesh].vertices.push(Vertex {
            position: self.origin + self.rotation * p,
            normal: self.rotation * n,
            uv,
        });
    }
    fn tri(&mut self, a: u32, b: u32, c: u32, coat: Finish) {
        let mesh = &mut self.scene.meshes[self.mesh];
        let va = &mesh.vertices[a as usize];
        let vb = &mesh.vertices[b as usize];
        let vc = &mesh.vertices[c as usize];
        let normal = (vb.position - va.position).cross(vc.position - va.position);
        if normal.length_squared() < 1e-27 {
            return;
        }
        let corners = if normal.dot(va.normal + vb.normal + vc.normal) < 0. {
            [a, c, b]
        } else {
            [a, b, c]
        };
        let surface = coat as u32 | (((self.tint * 65535.).round() as u32) << 8);
        mesh.triangles.push(Triangle { corners, surface });
    }
    fn quad(&mut self, a: u32, b: u32, c: u32, d: u32, coat: Finish) {
        self.tri(a, b, c, coat);
        self.tri(a, c, d, coat);
    }
}
