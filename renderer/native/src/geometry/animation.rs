//! Deformations and lights are addressed by traced exposure, not output order.
//! Particle copies share one set of local vertices per tint.
use super::{Geometry, Vertex};
use crate::scene::Job;
use anyhow::{Context, Result, ensure};
use glam::Vec3;
use std::{
    collections::HashMap,
    fs::File,
    io::{BufReader, Read, Seek, SeekFrom},
    path::Path,
};

struct Layer {
    count: usize,
    prototype: Vec<Vertex>,
}
struct Records {
    stride: u64,
    file: BufReader<File>,
}
impl Records {
    fn open(path: &Path, size: usize, n: usize) -> Result<Option<Self>> {
        if size == 0 {
            return Ok(None);
        }
        let file = File::open(path)?;
        ensure!(
            file.metadata()?.len() == (size * n) as u64,
            "Invalid animation stream length"
        );
        Ok(Some(Self {
            stride: size as u64,
            file: BufReader::new(file),
        }))
    }
    fn at(&mut self, ordinal: usize) -> Result<&mut BufReader<File>> {
        let start = ordinal as u64 * self.stride;
        if self.file.stream_position()? != start {
            self.file.seek(SeekFrom::Start(start))?;
        }
        Ok(&mut self.file)
    }
}

type Lamp = [f32; 12];
pub struct Animation {
    layers: Vec<Layer>,
    vertices: Vec<Vertex>,
    flex: Option<Records>,
    lights: Option<Records>,
    lamps: Vec<Lamp>,
    ordinals: HashMap<u32, usize>,
}

impl Animation {
    pub fn open(job: &Job, geometry: &Geometry) -> Result<Option<Self>> {
        let total = job.flex_count();
        if total == 0 && job.lights == 0 {
            return Ok(None);
        }
        let vertices = if total == 0 {
            &[][..]
        } else {
            &geometry
                .meshes
                .last()
                .context("Missing deforming mesh")?
                .vertices[..]
        };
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
        let keys = job.exposures.as_ref().unwrap_or(&job.frames);
        let ordinals = keys
            .iter()
            .copied()
            .enumerate()
            .map(|(i, k)| (k, i))
            .collect::<HashMap<_, _>>();
        ensure!(ordinals.len() == keys.len(), "Duplicate exposure");
        let path = &job.mesh_file;
        Ok(Some(Self {
            layers,
            vertices: vec![bytemuck::Zeroable::zeroed(); total],
            flex: Records::open(&path.with_extension("flex"), bytes, keys.len())?,
            lights: Records::open(&path.with_extension("lights"), 48 * job.lights, keys.len())?,
            lamps: vec![[0.; 12]; job.lights],
            ordinals,
        }))
    }
    pub fn frame(&mut self, index: u32) -> Result<(&[Vertex], &[Lamp])> {
        let ordinal = *self
            .ordinals
            .get(&index)
            .context("Missing animated exposure")?;
        if let Some(lights) = &mut self.lights {
            lights
                .at(ordinal)?
                .read_exact(bytemuck::cast_slice_mut(&mut self.lamps))?;
            ensure!(
                self.lamps.iter().all(|l| l.iter().all(|x| x.is_finite())
                    && l[3..8].iter().all(|x| *x >= 0.)
                    && l[7] <= std::f32::consts::FRAC_PI_2
                    && (0.0..=1.0).contains(&l[11])),
                "Invalid workshop lights"
            );
        }
        let Some(flex) = &mut self.flex else {
            return Ok((&[], &self.lamps));
        };
        let file = flex.at(ordinal)?;
        let mut offset = 0;
        for layer in &self.layers {
            let target = &mut self.vertices[offset..offset + layer.count];
            if layer.prototype.is_empty() {
                file.read_exact(bytemuck::cast_slice_mut(target))?;
            } else {
                for copy in target.chunks_exact_mut(layer.prototype.len()) {
                    let mut matrix = [0_f32; 12];
                    file.read_exact(bytemuck::bytes_of_mut(&mut matrix))?;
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
        Ok((&self.vertices, &self.lamps))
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
    use bytemuck::Zeroable;
    #[test]
    fn neighbouring_and_sparse_traces_seek_both_streams() -> Result<()> {
        use std::{env, fs, io::Write};
        let prefix = env::temp_dir().join(format!("rg-exposures-{}", std::process::id()));
        let mut flex = File::create_new(prefix.with_extension("flex"))?;
        let mut lamps = File::create_new(prefix.with_extension("lights"))?;
        let keys = [4, 5, 6, 27, 28];
        for i in keys {
            let mut v = Vertex::zeroed();
            v.position.y = i as f32;
            flex.write_all(bytemuck::bytes_of(&v))?;
            let mut light = [0f32; 12];
            light[4] = (i + 10) as f32;
            lamps.write_all(bytemuck::bytes_of(&light))?;
        }
        drop((flex, lamps));
        let mut stream = Animation {
            layers: vec![Layer {
                count: 1,
                prototype: vec![],
            }],
            vertices: vec![Vertex::zeroed()],
            flex: Records::open(&prefix.with_extension("flex"), 32, keys.len())?,
            lights: Records::open(&prefix.with_extension("lights"), 48, keys.len())?,
            lamps: vec![[0.; 12]],
            ordinals: keys.into_iter().enumerate().map(|(i, k)| (k, i)).collect(),
        };
        for key in [5, 4, 6, 28, 27, 6, 6, 5] {
            let (v, l) = stream.frame(key)?;
            assert_eq!(v[0].position.y, key as f32);
            assert_eq!(l[0][4], (key + 10) as f32);
        }
        assert!(stream.frame(7).is_err());
        drop(stream);
        for ext in ["flex", "lights"] {
            fs::remove_file(prefix.with_extension(ext))?;
        }
        Ok(())
    }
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
