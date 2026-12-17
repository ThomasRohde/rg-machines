//! The scene owns the file names. No paths or raw meshes come from the film.
use super::{ALL, Builder, Geometry, Mesh, Triangle};
use crate::scene::{Finish, Job, Section};
use anyhow::{Context, Result, ensure};
use std::fs::File;
use std::io::{BufReader, Read};

fn coating(s: &Section) -> u32 {
    use Finish::*;
    if let Some([slot, gain]) = s.emitter {
        // Nine light index bits, fifteen gain bits. Validated by Job.
        let finish = if s.finish == "reflector" { 254 } else { 253 };
        return (gain << 17) | (slot << 8) | finish;
    }
    if s.porous {
        return (s.color << 8) | if s.roughness > 0.915 { 134 } else { 133 };
    }
    let finish = match s.finish.as_str() {
        "maple" | "birch" => Maple,
        "walnut" | "bureau" => Walnut,
        "oak" => Oak,
        "ebony" => Ebony,
        "brass" => Brass,
        "brassRim" => BrassRim,
        "steel" => Steel,
        "bronze" => Bronze,
        "rubber" => Rubber,
        "ivory" => Ivory,
        "red" => Red,
        "glass" => Glass,
        "cobalt" => Cobalt,
        "milk" => Milk,
        "aqua" => Aqua,
        "flame" => return (s.color << 8) | 245,
        "core" => return (s.color << 8) | 246,
        "ember" => return (s.color << 8) | 247,
        "smoke" => return (s.color << 8) | 248,
        "glow" => return (s.color << 8) | 249,
        "clear" => return (s.color << 8) | 250,
        "iceBlue" => return (s.color << 8) | 251,
        "iceAir" => return 0xfffffffb,
        "liquid" => return (s.color << 8) | 252,
        _ => {
            // Reserve 32..132 for lacquer and 144..244 for conductors.
            // Retain all 24 tint bits, including the stock pigment flag.
            let base = if s.metalness >= 0.5 { 144 } else { 32 };
            return (s.color << 8) | (base + (s.roughness * 100.).round() as u32);
        }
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
            // The analytic sun/shadow connection passes directly through
            // clear stock, while camera and indirect paths refract at each interface.
            let opaque = b.mesh;
            if !s.flex
                && matches!(
                    s.finish.as_str(),
                    "clear" | "iceBlue" | "iceAir" | "liquid" | "filament" | "reflector"
                )
            {
                b.group(
                    b.scene.meshes[opaque].binding,
                    super::CAMERA | super::BOUNCE,
                );
            }
            let mesh = if s.flex {
                &mut self.flex
            } else {
                &mut b.scene.meshes[b.mesh]
            };
            let start = mesh.vertices.len();
            mesh.vertices
                .resize(start + s.vertices, bytemuck::Zeroable::zeroed());
            if s.topology.is_some() {
                // Keep one GAS layout for the whole run. The animation
                // stream expands the live indexed points into these corners.
                let surface = coating(s);
                mesh.triangles
                    .extend((start..start + s.vertices).step_by(3).map(|i| {
                        let a = i as u32;
                        Triangle {
                            corners: [a, a + 1, a + 2],
                            surface,
                        }
                    }));
                b.scene.objects += 1;
                continue;
            }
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
            for f in &faces {
                ensure!(
                    f.iter().all(|i| (*i as usize) < s.vertices),
                    "Invalid workshop vertex index"
                );
            }
            for i in 0..s.instances.max(1) {
                if i > 0 {
                    mesh.vertices.extend_from_within(start..start + s.vertices);
                }
                let base = (start + i * s.vertices) as u32;
                mesh.triangles.extend(faces.iter().map(|f| Triangle {
                    corners: f.map(|corner| corner + base),
                    surface,
                }));
            }
            b.mesh = opaque;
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
            metalness: 0.0,
            vertices: 3,
            triangles: 1,
            flex: false,
            instances: 0,
            porous: false,
            topology: None,
            emitter: None,
        };
        assert_eq!(coating(&section), 0x08847944);
        section.finish = "satin".into();
        section.metalness = 0.857;
        section.color = 0xb6b8bf;
        section.roughness = 0.375;
        assert_eq!(coating(&section), 0xb6b8bfb6);
        section.finish = "flame".into();
        assert_eq!(coating(&section), 0xb6b8bff5);
        section.finish = "clear".into();
        assert_eq!(coating(&section), 0xb6b8bffa);
        section.finish = "iceBlue".into();
        assert_eq!(coating(&section), 0xb6b8bffb);
        section.finish = "iceAir".into();
        assert_eq!(coating(&section), 0xfffffffb);
        section.finish = "liquid".into();
        assert_eq!(coating(&section), 0xb6b8bffc);
        section.finish = "filament".into();
        section.emitter = Some([511, 32767]);
        assert_eq!(coating(&section), 0xfffffffd);
        section.emitter = Some([1, 16]);
        assert_eq!(coating(&section), 0x002001fd);
        section.finish = "reflector".into();
        assert_eq!(coating(&section), 0x002001fe);
        section.emitter = Some([511, 32767]);
        assert_eq!(coating(&section), 0xfffffffe);
        section.emitter = None;
        section.finish = "maple".into();
        assert_eq!(coating(&section), 65535 << 8);
        section.finish = "crumb".into();
        section.porous = true;
        section.roughness = 0.91;
        assert_eq!(coating(&section), 0xb6b8bf85);
        section.roughness = 0.92;
        assert_eq!(coating(&section), 0xb6b8bf86);
    }
}
