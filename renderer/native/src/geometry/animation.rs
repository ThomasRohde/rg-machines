//! Exposures are staged in render order, independent of the order in the
//! original film. Particle copies share one set of local vertices per tint.
use super::{Geometry, Vertex};
use crate::scene::Job;
use anyhow::{Context, Result, ensure};
use glam::Vec3;
use std::{
    fs::File,
    io::{BufReader, Read},
    path::Path,
};

struct Layer {
    count: usize,
    prototype: Vec<Vertex>,
}
pub struct Animation {
    layers: Vec<Layer>,
    vertices: Vec<Vertex>,
    file: BufReader<File>,
}

impl Animation {
    pub fn open(path: &Path, job: &Job, geometry: &Geometry) -> Result<Option<Self>> {
        let total = job.flex_count();
        if total == 0 {
            return Ok(None);
        }
        let vertices = &geometry
            .meshes
            .last()
            .context("Missing deforming mesh")?
            .vertices;
        ensure!(vertices.len() == total, "Invalid deforming geometry");
        let mut layers = Vec::new();
        let (mut offset, mut bytes) = (0, 0);
        for section in job
            .objects
            .iter()
            .flat_map(|o| o.sections.iter().flatten())
            .filter(|s| s.flex)
        {
            let count = section.vertices * section.instances.max(1);
            let prototype = if section.instances == 0 {
                bytes += 32 * count;
                Vec::new()
            } else {
                bytes += 48 * section.instances;
                vertices[offset..offset + section.vertices].to_vec()
            };
            layers.push(Layer { count, prototype });
            offset += count;
        }
        let file = File::open(path.with_extension("flex"))?;
        ensure!(
            file.metadata()?.len() == (bytes * job.frames.len()) as u64,
            "Invalid flex stream length"
        );
        Ok(Some(Self {
            layers,
            vertices: vec![bytemuck::Zeroable::zeroed(); total],
            file: BufReader::new(file),
        }))
    }
    pub fn next_frame(&mut self) -> Result<&[Vertex]> {
        let mut offset = 0;
        for layer in &self.layers {
            let target = &mut self.vertices[offset..offset + layer.count];
            if layer.prototype.is_empty() {
                self.file.read_exact(bytemuck::cast_slice_mut(target))?;
            } else {
                for copy in target.chunks_exact_mut(layer.prototype.len()) {
                    let mut matrix = [0_f32; 12];
                    self.file.read_exact(bytemuck::bytes_of_mut(&mut matrix))?;
                    transform(&layer.prototype, copy, matrix)?;
                }
            }
            offset += layer.count;
        }
        ensure!(
            self.vertices
                .iter()
                .all(|v| v.position.is_finite() && v.normal.is_finite() && v.uv.is_finite()),
            "Invalid deforming vertices"
        );
        Ok(&self.vertices)
    }
}

fn transform(prototype: &[Vertex], out: &mut [Vertex], m: [f32; 12]) -> Result<()> {
    if m == [0.; 12] {
        out.fill(bytemuck::Zeroable::zeroed());
        return Ok(());
    }
    ensure!(
        m.iter().all(|n| n.is_finite()),
        "Invalid particle transform"
    );
    let col = |i: usize| Vec3::new(m[i], m[i + 1], m[i + 2]);
    let (a, b, c, t) = (col(0), col(3), col(6), col(9));
    // The cofactor matrix is inverse transpose times determinant. Workshop
    // particles use a positive scale or the all-zero invisible sentinel.
    let (x, y, z) = (b.cross(c), c.cross(a), a.cross(b));
    ensure!(a.dot(x) > 0., "Degenerate or reflected particle");
    for (v, w) in prototype.iter().zip(out) {
        let (p, n) = (v.position, v.normal);
        w.position = a * p.x + b * p.y + c * p.z + t;
        w.normal = (x * n.x + y * n.y + z * n.z).normalize_or_zero();
        w.uv = v.uv;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn affine_particles_retain_tangency_and_can_disappear() {
        let prototype = [Vertex {
            position: Vec3::new(1., 2., 3.),
            normal: Vec3::new(1., 1., 0.).normalize(),
            uv: glam::Vec2::Y,
        }];
        let mut out = prototype;
        let mut matrix = [0., 2., 0., -3., 0., 0., 0., 0., 4., 5., 6., 7.];
        transform(&prototype, &mut out, matrix).unwrap();
        assert_eq!(out[0].position, Vec3::new(-1., 8., 19.));
        assert!(out[0].normal.dot(Vec3::new(3., 2., 0.)).abs() < 1e-6);
        assert_eq!(out[0].uv, prototype[0].uv);
        transform(&prototype, &mut out, [0.; 12]).unwrap();
        assert_eq!(out[0].position, Vec3::ZERO);
        matrix[1] = -2.;
        assert!(transform(&prototype, &mut out, matrix).is_err());
    }
}
