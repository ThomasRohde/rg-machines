//! The scene owns the file names. No paths or raw meshes come from the film.
use super::{ALL, Builder, Geometry, Mesh, Triangle};
use crate::scene::{Finish, Job, Section};
use anyhow::{Context, Result, ensure};
use std::fs::File;
use std::io::{BufReader, Read};

fn coating(s: &Section) -> u32 {
    use Finish::*;
    let finish = match s.finish.as_str() {
        "maple" | "birch" => Maple,
        "walnut" | "bureau" => Walnut,
        "oak" => Oak,
        "ebony" => Ebony,
        "brass" => Brass,
        "brassRim" | "spunGold" => BrassRim,
        "steel" | "satin" => Steel,
        "bronze" => Bronze,
        "rubber" => Rubber,
        "ivory" => Ivory,
        "red" => Red,
        "glass" => Glass,
        _ => return (s.color << 8) | (32 + (s.roughness * 100.).round() as u32),
    };
    (65535 << 8) | finish as u32
}

pub(super) struct Reader {
    input: Option<BufReader<File>>,
    // The last GAS is rebuilt independently of the rigid roots at each exposure.
    flex: Mesh,
}
impl Reader {
    pub fn new(job: &Job) -> Result<Self> {
        let input = if job.objects.iter().any(|o| o.sections.is_some()) {
            Some(BufReader::new(
                File::open(&job.mesh_file).context("Opening workshop geometry")?,
            ))
        } else {
            None
        };
        Ok(Self {
            input,
            flex: Mesh {
                mask: ALL,
                ..Mesh::default()
            },
        })
    }
    pub fn append(&mut self, b: &mut Builder, sections: &[Section]) -> Result<()> {
        let file = self.input.as_mut().context("Missing workshop file")?;
        for s in sections {
            let mesh = if s.flex {
                &mut self.flex
            } else {
                &mut b.scene.meshes[b.mesh]
            };
            let start = mesh.vertices.len();
            mesh.vertices
                .resize(start + s.vertices, bytemuck::Zeroable::zeroed());
            let vertices = &mut mesh.vertices[start..];
            file.read_exact(bytemuck::cast_slice_mut(vertices))?;
            if !s.flex && mesh.binding.is_none() {
                for v in vertices {
                    v.position = b.origin + b.rotation * v.position;
                    v.normal = b.rotation * v.normal;
                }
            }
            let mut faces = vec![[0u32; 3]; s.triangles];
            file.read_exact(bytemuck::cast_slice_mut(&mut faces))?;
            let surface = coating(s);
            for f in faces {
                ensure!(
                    f.iter().all(|i| (*i as usize) < s.vertices),
                    "Invalid workshop vertex index"
                );
                mesh.triangles.push(Triangle {
                    corners: f.map(|i| i + start as u32),
                    surface,
                });
            }
            b.scene.objects += 1;
        }
        Ok(())
    }
    pub fn finish(self, g: &mut Geometry) -> Result<()> {
        if let Some(mut f) = self.input {
            ensure!(f.read(&mut [0])? == 0, "Trailing workshop mesh data");
        }
        if !self.flex.vertices.is_empty() {
            g.meshes.push(self.flex);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn enamel_and_wood_are_distinct() {
        let mut section = Section {
            finish: "teal".into(),
            color: 0x088479,
            roughness: 0.36,
            vertices: 3,
            triangles: 1,
            flex: false,
        };
        assert_eq!(coating(&section), 0x08847944);
        section.finish = "maple".into();
        assert_eq!(coating(&section), 65535 << 8);
    }
}
