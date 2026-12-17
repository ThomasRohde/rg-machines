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
    topology: Option<Vec<[usize; 2]>>,
}
struct Records {
    offsets: Vec<u64>,
    file: BufReader<File>,
}
impl Records {
    fn open(path: &Path, stride: usize, extras: &[usize]) -> Result<Option<Self>> {
        let mut length = 0u64;
        let offsets = extras
            .iter()
            .map(|extra| {
                let at = length;
                length += (stride + extra) as u64;
                at
            })
            .collect();
        if length == 0 {
            return Ok(None);
        }
        let file = File::open(path)?;
        ensure!(
            file.metadata()?.len() == length,
            "Invalid animation stream length"
        );
        Ok(Some(Self {
            offsets,
            file: BufReader::new(file),
        }))
    }
    fn at(&mut self, ordinal: usize) -> Result<&mut BufReader<File>> {
        let start = self.offsets[ordinal];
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
        let keys = job.exposures.as_ref().unwrap_or(&job.frames);
        let mut extra = vec![0usize; keys.len()];
        let mut layers = Vec::new();
        let (mut offset, mut bytes) = (0, 0);
        for section in job
            .objects
            .iter()
            .flat_map(|o| o.sections.iter().flatten())
            .filter(|s| s.flex)
        {
            let count = section.vertices * section.instances.max(1);
            let prototype = if let Some(topology) = &section.topology {
                for (bytes, &[v, f]) in extra.iter_mut().zip(topology) {
                    *bytes += v * 32 + f * 12;
                }
                Vec::new()
            } else if section.instances == 0 {
                bytes += 32 * count;
                Vec::new()
            } else {
                bytes += 48 * section.instances;
                vertices[offset..offset + section.vertices].to_vec()
            };
            layers.push(Layer {
                count,
                prototype,
                topology: section.topology.clone(),
            });
            offset += count;
        }
        let flex = Records::open(&job.mesh_file.with_extension("flex"), bytes, &extra)?;
        extra.fill(0);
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
            flex,
            lights: Records::open(&path.with_extension("lights"), 48 * job.lights, &extra)?,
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
            if let Some(topology) = &layer.topology {
                expand(file, topology[ordinal], target)?;
            } else if layer.prototype.is_empty() {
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

/// Different vertex and triangle counts at each exposure. Inactive
/// corners collapse to a point, including after a backward or dry seek.
fn expand(file: &mut impl Read, [v, f]: [usize; 2], out: &mut [Vertex]) -> Result<()> {
    ensure!(
        f <= out.len() / 3 && v <= 3 * f,
        "Surface exceeds the allocated corners"
    );
    let mut points = vec![bytemuck::Zeroable::zeroed(); v];
    let mut indices = vec![0u32; 3 * f];
    file.read_exact(bytemuck::cast_slice_mut(&mut points))?;
    file.read_exact(bytemuck::cast_slice_mut(&mut indices))?;
    for (p, i) in out.iter_mut().zip(indices) {
        *p = *points
            .get(i as usize)
            .context("Invalid animated vertex index")?;
    }
    out[3 * f..].fill(bytemuck::Zeroable::zeroed());
    Ok(())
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
                topology: None,
            }],
            vertices: vec![Vertex::zeroed()],
            flex: Records::open(&prefix.with_extension("flex"), 32, &[0; 5])?,
            lights: Records::open(&prefix.with_extension("lights"), 48, &[0; 5])?,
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
    fn changing_topology_seeks_skips_and_clears_dry_frames() -> Result<()> {
        use std::{env, fs, io::Write};
        let path = env::temp_dir().join(format!("rg-surface-{}.flex", std::process::id()));
        let mut file = File::create_new(&path)?;
        let mut points = [Vertex::zeroed(); 4];
        for (i, p) in points.iter_mut().enumerate() {
            p.position.z = (i + 1) as f32;
            p.uv = glam::Vec2::new(0.25, 0.125) * p.position.z;
        }
        file.write_all(bytemuck::cast_slice(&points))?;
        file.write_all(bytemuck::cast_slice(&[0u32, 1, 2, 2, 3, 0]))?;
        file.write_all(bytemuck::cast_slice(&points[..3]))?;
        file.write_all(bytemuck::cast_slice(&[2u32, 1, 0]))?;
        drop(file);
        assert!(Records::open(&path, 0, &[0, 152, 0, 107]).is_err());
        let mut stream = Records::open(&path, 0, &[0, 152, 0, 108])?.unwrap();
        let mut out = [Vertex::zeroed(); 6];
        for i in [3, 0, 1, 2, 3, 1, 3] {
            let shape = [[0, 0], [4, 2], [0, 0], [3, 1]][i];
            expand(stream.at(i)?, shape, &mut out)?;
            for v in out {
                assert_eq!(v.uv, glam::Vec2::new(0.25, 0.125) * v.position.z);
            }
            assert_eq!(
                out.map(|p| p.position.z as u32),
                match i {
                    1 => [1, 2, 3, 3, 4, 1],
                    3 => [3, 2, 1, 0, 0, 0],
                    _ => [0; 6],
                }
            );
        }
        drop(stream);
        fs::remove_file(path)?;
        let mut bad = [0u8; 108];
        bad[96] = 3;
        assert!(expand(&mut &bad[..], [3, 1], &mut out).is_err());
        assert!(expand(&mut &bad[..96], [3, 1], &mut out).is_err());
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
