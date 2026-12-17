//! Rigid meshes in the app's Y-up, metre convention. Static geometry is
//! merged by visibility mask. Dynamic bodies stay local to their recorded root.
mod animation;
pub use animation::Animation;
mod machine;
mod primitives;
pub mod residency;
mod studio;
mod sweep;
mod workshop;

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
pub(crate) use studio::walls;

/// Both the independent CPU rasterizer and the OptiX hierarchy see the
/// same cutaway. Walls still contribute shadows and indirect light.
pub fn visible_mask(mask: u32, walls: u32) -> u32 {
    // An outside lens can see the floor under the bench. Strike the
    // furniture for that shot so it leaves no black footprints behind.
    if mask == studio::BENCH {
        return if walls & studio::REAR != 0 { ALL } else { 0 };
    }
    (mask & ALL) | if mask & walls != 0 { CAMERA } else { 0 }
}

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
// Low eight bits always identify the finish. Most surfaces carry a
// 16-bit tint above it. For object-space pores the upper bits instead
// reference a local transform and tint within the instance.
const LOCAL: u32 = 1 << 31;
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Pigment {
    pub inverse: [f32; 4],
    pub center: [f32; 3],
    pub tone: f32,
}

#[derive(Default)]
pub struct Mesh {
    pub binding: Option<usize>,
    pub mask: u32,
    pub vertices: Vec<Vertex>,
    pub triangles: Vec<Triangle>,
    pub pigments: Vec<Pigment>,
}
#[derive(Default)]
pub struct Geometry {
    pub meshes: Vec<Mesh>,
    pub objects: usize,
}
impl Geometry {
    pub fn build(job: &Job) -> Result<Self> {
        Self::assemble(job, Builder::new(job.seed))
    }

    fn assemble(job: &Job, mut b: Builder) -> Result<Self> {
        b.group(None, ALL);
        b.studio(job);
        let mut workshop = workshop::Reader::new(job)?;
        for body in &job.objects {
            b.body(body, job.seed)?;
            if let Some(sections) = &body.sections {
                workshop.append(&mut b, sections)?;
            }
            // Reject pathological creations before holding several copies
            // of them during acceleration structure construction.
            ensure!(
                b.scene.triangles() <= 6_000_000,
                "Scene exceeds the six million triangle memory budget"
            );
        }
        workshop.finish(&mut b.scene)?;
        b.scene.meshes.retain(|m| !m.triangles.is_empty());
        ensure!(
            b.scene.triangles() <= 6_000_000,
            "Scene exceeds the six million triangle memory budget"
        );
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
    #[cfg(test)]
    meridian_control: bool,
    scene: Geometry,
    mesh: usize,
    rng: Variation,
    origin: Vec3,
    rotation: Quat,
    tint: f32,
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
    fn new(seed: u32) -> Self {
        Self {
            #[cfg(test)]
            meridian_control: false,
            scene: Geometry::default(),
            mesh: 0,
            rng: Variation::from_seed(seed),
            origin: Vec3::ZERO,
            rotation: Quat::IDENTITY,
            tint: 1.,
        }
    }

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
    fn paint_space(&mut self, first: usize, pos: Vec3, coat: Finish) {
        if !matches!(
            coat,
            Finish::Plaster | Finish::Paint | Finish::Terracotta | Finish::Ivory | Finish::Red
        ) {
            return;
        }
        let mesh = &mut self.scene.meshes[self.mesh];
        let index = mesh.pigments.len() as u32;
        // A nonempty patch needs at least one of the bounded triangles.
        if mesh.triangles.len() == first {
            return;
        }
        mesh.pigments.push(Pigment {
            inverse: self.rotation.normalize().conjugate().to_array(),
            center: (self.origin + self.rotation * pos).to_array(),
            tone: self.tint,
        });
        for tri in &mut mesh.triangles[first..] {
            tri.surface = LOCAL | (index << 8) | (tri.surface & 255);
        }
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

#[cfg(test)]
mod turning_check;

#[cfg(test)]
mod tests {
    use super::*;
    use glam::vec3;

    #[test]
    fn pigment_axes_follow_the_underlying_block_across_placement() {
        let mut b = Builder {
            origin: vec3(3., 1., -0.8),
            rotation: Quat::from_rotation_z(1.2),
            tint: 0.73,
            ..Builder::new(1)
        };
        b.group(None, ALL);
        b.block(Vec3::splat(0.5), vec3(0., 2., -3.), Finish::Plaster, 0.);
        b.block(Vec3::splat(0.25), vec3(1., 1., -2.), Finish::Ivory, 0.);
        b.block(Vec3::splat(0.25), Vec3::ZERO, Finish::Maple, 0.);
        let m = &b.scene.meshes[0];
        assert_eq!(m.pigments.len(), 2);
        for tri in &m.triangles {
            let code = tri.surface & 255;
            if code == Finish::Maple as u32 || code == Finish::End as u32 {
                assert_eq!(tri.surface & LOCAL, 0);
                continue;
            }
            assert_ne!(tri.surface & LOCAL, 0);
            let stock = m.pigments[((tri.surface & !LOCAL) >> 8) as usize];
            let half = if code == Finish::Plaster as u32 {
                0.25
            } else {
                0.125
            };
            assert_eq!(stock.tone, 0.73);
            for k in tri.corners {
                let p = m.vertices[k as usize].position;
                let local = Quat::from_array(stock.inverse) * (p - Vec3::from_array(stock.center));
                assert!((local.abs() - Vec3::splat(half)).abs().max_element() < 2e-6);
            }
        }
    }
}
