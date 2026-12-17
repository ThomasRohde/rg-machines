//! Persistent GAS per rigid local shape and an optional independent stream
//! for deforming workshop details such as coils, strings and cloth.
use super::{
    device::{Buffer, Device, check},
    ffi::*,
};
use crate::{
    geometry::{Geometry, Pigment, Triangle, Vertex, residency::Layout},
    motion::{Exposure, KEYS, MID, Pose},
};
use anyhow::{Context, Result};
use bytemuck::{Pod, Zeroable};
use glam::{Mat3, Quat};

#[repr(C)]
#[derive(Copy, Clone, Pod, Zeroable, PartialEq)]
struct Instance {
    transform: [f32; 12],
    id: u32,
    sbt: u32,
    mask: u32,
    flags: u32,
    child: u64,
    pad: [u32; 2],
}
#[repr(C)]
#[derive(Copy, Clone, Pod, Zeroable, PartialEq)]
struct Motion {
    gas: u64,
    num_keys: u16,
    flags: u16,
    begin: f32,
    end: f32,
    pad: [u32; 3],
    srt: [[f32; 16]; KEYS],
    // Round each record up to an OptiX transform alignment boundary.
    tail: [u32; 8],
}
#[repr(C)]
#[derive(Copy, Clone, Pod, Zeroable)]
struct Pointers {
    vertices: u64,
    triangles: u64,
    pigments: u64,
    dynamic: u32,
    pad: u32,
}
const _: () = {
    assert!(size_of::<Pointers>() == 32 && size_of::<Pigment>() == 32);
    assert!(size_of::<Vertex>() == 32 && size_of::<Triangle>() == 16);
    assert!(size_of::<Instance>() == 80 && size_of::<Motion>() == 640);
    assert!(std::mem::offset_of!(Motion, srt) == 32);
};

fn matrix(pose: Pose) -> [f32; 12] {
    let m = Mat3::from_quat(Quat::from_array(pose.rotation))
        .transpose()
        .to_cols_array();
    let [x, y, z] = pose.position;
    [
        m[0], m[1], m[2], x, m[3], m[4], m[5], y, m[6], m[7], m[8], z,
    ]
}
fn motion(gas: u64, keys: &[Pose; KEYS]) -> Motion {
    let srt = keys.map(|pose| {
        let [x, y, z, w] = pose.rotation;
        let [tx, ty, tz] = pose.position;
        [1., 0., 0., 0., 1., 0., 0., 1., 0., x, y, z, w, tx, ty, tz]
    });
    Motion {
        gas,
        num_keys: KEYS as u16,
        end: 1.,
        srt,
        ..Motion::zeroed()
    }
}

#[derive(Copy, Clone)]
struct Input {
    data: u64,
    count: u32,
    indices: u64,
    tris: u32,
}
struct Accel<'a> {
    device: &'a Device,
    input: Input,
    handle: u64,
    sizes: [usize; 3],
    persistent: Buffer<'a>,
}
impl<'a> Accel<'a> {
    fn new(device: &'a Device, input: Input) -> Result<Self> {
        let mut sizes = [0; 3];
        let mut handle = 0;
        unsafe {
            check(rg_accel(
                device.ctx,
                input.data,
                input.count,
                input.indices,
                input.tris,
                0,
                sizes.as_mut_ptr(),
                0,
                0,
                &mut handle,
            ))?;
        }
        Ok(Self {
            device,
            input,
            handle,
            sizes,
            persistent: device.alloc(sizes[0])?,
        })
    }
    fn build(&mut self, scratch: &Buffer, update: bool) -> Result<()> {
        let input = self.input;
        assert!(scratch.bytes >= self.sizes[if update { 2 } else { 1 }]);
        unsafe {
            check(rg_accel(
                self.device.ctx,
                input.data,
                input.count,
                input.indices,
                input.tris,
                update.into(),
                self.sizes.as_mut_ptr(),
                self.persistent.addr,
                scratch.addr,
                &mut self.handle,
            ))
        }
    }
}
#[derive(Clone, Copy, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Residency {
    pub structures: usize,
    pub accelerator_triangles: usize,
    pub vertex_buffers: usize,
    pub triangle_buffers: usize,
    pub attribute_bytes: usize,
    pub acceleration_bytes: usize,
}

struct Binding {
    structure: usize,
    root: Option<usize>,
    mask: u32,
    moving: u64,
}

pub(super) struct World<'a> {
    device: &'a Device,
    structures: Vec<Accel<'a>>,
    // The hit shader addresses these through the per-instance pointer table.
    vertices: Vec<Buffer<'a>>,
    triangles: Vec<Buffer<'a>>,
    meshes: usize,
    bindings: Vec<Binding>,
    pub pointers: Buffer<'a>,
    _pigments: Option<Buffer<'a>>,
    pub poses: Buffer<'a>,
    ias: Accel<'a>,
    instances: Buffer<'a>,
    motions: Buffer<'a>,
    scratch: Buffer<'a>,
    last: Vec<Instance>,
    last_motion: Vec<Motion>,
    motion_blur: bool,
}
impl<'a> World<'a> {
    pub fn new(
        device: &'a Device,
        geometry: &Geometry,
        motion_blur: bool,
        share: bool,
    ) -> Result<Self> {
        let count = geometry.meshes.len();
        let motions = device.alloc(count * size_of::<Motion>())?;
        let instances = device.alloc(count * size_of::<Instance>())?;
        let poses = device.alloc(count * size_of::<[Pose; KEYS]>())?;
        let layout = Layout::plan(&geometry.meshes, share);
        let mut structures = Vec::new();
        let mut vertices = Vec::new();
        let mut triangles = Vec::new();
        let mut bindings = Vec::new();
        let mut ptrs = Vec::new();
        // Keep pigment placement per instance, independent of BLAS reuse.
        let entries: Vec<_> = geometry
            .meshes
            .iter()
            .flat_map(|m| m.pigments.iter().copied())
            .collect();
        let pigments = (!entries.is_empty())
            .then(|| device.upload(&entries))
            .transpose()?;
        let mut offset = 0u64;
        for (i, m) in geometry.meshes.iter().enumerate() {
            let slot = layout.instances[i];
            if slot.vertices == vertices.len() {
                vertices.push(
                    device
                        .upload(&m.vertices)
                        .context("Uploading mesh vertices")?,
                );
            }
            if slot.triangles == triangles.len() {
                triangles.push(
                    device
                        .upload(&m.triangles)
                        .context("Uploading mesh triangles")?,
                );
            }
            let data = vertices[slot.vertices].addr;
            let indices = triangles[slot.triangles].addr;
            if slot.shape == structures.len() {
                structures.push(
                    Accel::new(
                        device,
                        Input {
                            data,
                            count: m.vertices.len() as u32,
                            indices,
                            tris: m.triangles.len() as u32,
                        },
                    )
                    .context("Preparing mesh acceleration structure")?,
                );
            }
            let mut moving = 0;
            if motion_blur && m.binding.is_some() {
                let ptr = motions.addr + (i * size_of::<Motion>()) as u64;
                unsafe {
                    check(rg_motion(device.ctx, ptr, &mut moving))?;
                }
            }
            bindings.push(Binding {
                structure: slot.shape,
                root: m.binding,
                mask: m.mask,
                moving,
            });
            ptrs.push(Pointers {
                vertices: data,
                triangles: indices,
                pigments: if m.pigments.is_empty() {
                    0
                } else {
                    pigments.as_ref().unwrap().addr + offset
                },
                dynamic: m.binding.is_some().into(),
                pad: 0,
            });
            offset += (m.pigments.len() * size_of::<Pigment>()) as u64;
        }
        let pointers = device.upload(&ptrs)?;
        let ias = Accel::new(
            device,
            Input {
                data: instances.addr,
                count: count as u32,
                indices: 0,
                tris: 0,
            },
        )?;
        let scratch = device.alloc(ias.sizes[1].max(ias.sizes[2]))?;
        // GAS builds are ordered on the same stream and share a single scratch block.
        let temp = device.alloc(structures.iter().map(|m| m.sizes[1]).max().unwrap_or(1))?;
        for accel in &mut structures {
            accel
                .build(&temp, false)
                .context("Building mesh acceleration structure")?;
        }
        device.sync()?;
        Ok(Self {
            device,
            meshes: layout.meshes,
            structures,
            vertices,
            triangles,
            bindings,
            ias,
            instances,
            motions,
            poses,
            pointers,
            _pigments: pigments,
            scratch,
            last: vec![],
            last_motion: vec![],
            motion_blur,
        })
    }

    // The filter uses the same root indices as the acceleration structure.
    // Stationary parts get an exact identity, including static bound bodies.
    pub(super) fn steps(&self, frame: &Exposure, adjacent: &Exposure) -> Vec<[f32; 8]> {
        self.bindings
            .iter()
            .map(|b| {
                if let Some(i) = b.root {
                    let (a, c) = (frame.motion[i][MID], adjacent.motion[i][MID]);
                    if a != c {
                        let rotation = (Quat::from_array(c.rotation)
                            * Quat::from_array(a.rotation).conjugate())
                        .normalize();
                        let delta = glam::Vec3::from_array(c.position)
                            - rotation * glam::Vec3::from_array(a.position);
                        let [x, y, z, w] = rotation.to_array();
                        return [x, y, z, w, delta.x, delta.y, delta.z, 0.];
                    }
                }
                [0., 0., 0., 1., 0., 0., 0., 0.]
            })
            .collect()
    }

    pub fn counts(&self) -> (usize, usize) {
        (self.meshes, self.bindings.len())
    }

    pub fn residency(&self) -> Residency {
        Residency {
            structures: self.structures.len(),
            accelerator_triangles: self.structures.iter().map(|a| a.input.tris as usize).sum(),
            vertex_buffers: self.vertices.len(),
            triangle_buffers: self.triangles.len(),
            attribute_bytes: self
                .vertices
                .iter()
                .chain(&self.triangles)
                .map(|b| b.bytes)
                .sum(),
            acceleration_bytes: self.structures.iter().map(|a| a.persistent.bytes).sum(),
        }
    }
    pub fn handle(&self) -> u64 {
        self.ias.handle
    }

    // Flex scenes reserve the last unshared vertex buffer and GAS. The
    // world-space vertices have changed even if every rigid pose is at rest.
    pub fn deform(&mut self, data: &[Vertex]) -> Result<()> {
        let vertices = self.vertices.last().context("Missing flex vertices")?;
        anyhow::ensure!(
            vertices.bytes == size_of_val(data),
            "Unexpected flex vertex count"
        );
        vertices.write(data)?;
        let gas = self
            .structures
            .last_mut()
            .context("Missing flex structure")?;
        if self.scratch.bytes < gas.sizes[1] {
            self.scratch = self.device.alloc(gas.sizes[1])?;
        }
        gas.build(&self.scratch, false)?;
        self.last.clear();
        Ok(())
    }

    pub fn update(&mut self, frame: &Exposure, force_build: bool) -> Result<&'static str> {
        let mut inst = Vec::with_capacity(self.bindings.len());
        let mut transforms = Vec::with_capacity(inst.capacity());
        let mut poses = Vec::with_capacity(inst.capacity());
        for (i, b) in self.bindings.iter().enumerate() {
            let gas = self.structures[b.structure].handle;
            let keys = b.root.map_or([Pose::identity(); KEYS], |k| frame.motion[k]);
            // Compare all keys, including a possible reversal during an impact.
            let moving = self.motion_blur && keys.iter().any(|k| *k != keys[MID]);
            transforms.push(if moving {
                motion(gas, &keys)
            } else {
                Motion::zeroed()
            });
            poses.push(keys);
            let child = if moving { b.moving } else { gas };
            let transform = matrix(if moving { Pose::identity() } else { keys[MID] });
            inst.push(Instance {
                transform,
                id: i as u32,
                mask: crate::geometry::visible_mask(b.mask, frame.walls),
                child,
                ..Instance::zeroed()
            });
        }
        if !force_build && self.last == inst && self.last_motion == transforms {
            return Ok("reuse");
        }
        // OptiX refits must preserve traversable handles. Entering or leaving
        // motion blur switches a GAS child to an SRT child, requiring a build.
        let refit = !force_build
            && self.last.len() == inst.len()
            && self.last.iter().zip(&inst).all(|(a, b)| a.child == b.child);
        self.poses.write(&poses)?;
        if self.motion_blur {
            self.motions.write(&transforms)?;
        }
        self.instances.write(&inst)?;
        self.ias
            .build(&self.scratch, refit)
            .context("Building top-level instance acceleration structure")?;
        self.device.sync()?;
        self.last = inst;
        self.last_motion = transforms;
        Ok(if refit { "refit" } else { "build" })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Vec3;
    #[test]
    fn row_major_and_srt_layout() {
        let p = Pose::new(
            Vec3::new(1., 2., 3.),
            Quat::from_rotation_z(std::f32::consts::FRAC_PI_2),
        );
        let m = matrix(p);
        assert!(m[0].abs() < 1e-6 && (m[1] + 1.).abs() < 1e-6 && (m[4] - 1.).abs() < 1e-6);
        assert_eq!([m[3], m[7], m[11]], [1., 2., 3.]);
        let s = motion(42, &[p; KEYS]);
        assert_eq!(s.srt[8][9..13], p.rotation);
        assert_eq!(s.srt[8][13..16], p.position);
    }
}
