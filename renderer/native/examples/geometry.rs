//! CPU-only pinhole geometry inspection. A z-buffer with a false-colour
//! material key and projected root crosses. Never creates delivery receipts.
use anyhow::{Context, Result, ensure};
use glam::{Quat, Vec3, vec3};
use rg_native::{
    geometry::{CAMERA, Geometry},
    motion::MID,
    scene::Scene,
};
use std::{
    env,
    fs::{self, File},
    io::BufWriter,
    path::Path,
};

const COLORS: [u32; 28] = [
    0xf2bd80, 0x854c34, 0xa9704b, 0x795438, 0x291e1a, 0xd78b47, 0xffbd36, 0xffe59b, 0xc16221,
    0xc0ccd6, 0x25a3ff, 0xfff2d9, 0xec4337, 0x423e41, 0x191320, 0x3458e8, 0x4fe9ff, 0xd1e9fe,
    0xd4cab3, 0x23665c, 0xe5d5a5, 0x459545, 0x433226, 0x31648b, 0xcf791e, 0x912729, 0xbd4625,
    0xdce9fe,
];
fn rgb(code: u32) -> Vec3 {
    vec3(
        (code >> 16) as f32,
        ((code >> 8) & 255) as f32,
        (code & 255) as f32,
    )
}

fn main() -> Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    ensure!(args.len() >= 3, "geometry JOB.json NEW-DIR FRAME ...");
    let diagnostic = args[2].to_str().and_then(|v| match v {
        "--early" => Some(1),
        "--visibility" => Some(MID),
        "--late" => Some(7),
        _ => None,
    });
    let key = diagnostic.unwrap_or(MID);
    let offset = if diagnostic.is_some() { 3 } else { 2 };
    ensure!(args.len() > offset, "At least one frame is required");
    let scene = Scene::load(Path::new(&args[0]))?;
    let dir = Path::new(&args[1]);
    fs::create_dir(dir)?;
    let geo = Geometry::build(&scene.job)?;
    let (w, h) = (960i32, 540i32);
    for arg in &args[offset..] {
        let index = arg.to_str().context("frame")?.parse::<u32>()?;
        ensure!(scene.job.frames.contains(&index), "Frame outside schedule");
        let f = scene.expose(index);
        let lens = f.lenses[key];
        let front = Vec3::from_array(lens.forward);
        let light = vec3(-0.8, 1., 1.).normalize();
        let mut pixels = vec![
            if diagnostic.is_none() {
                [29, 50, 62]
            } else {
                [0; 3]
            };
            (w * h) as usize
        ];
        let mut zbuffer = vec![0f32; pixels.len()];
        for (instance, mesh) in geo.meshes.iter().enumerate() {
            if mesh.mask & CAMERA == 0 {
                continue;
            }
            let (q, t) = mesh.binding.map_or((Quat::IDENTITY, Vec3::ZERO), |i| {
                let p = f.motion[i][key];
                (Quat::from_array(p.rotation), Vec3::from_array(p.position))
            });
            let screen: Vec<_> = mesh
                .vertices
                .iter()
                .map(|vertex| {
                    let p = q * vertex.position + t - Vec3::from_array(lens.eye);
                    let z = front.dot(p);
                    let x = 0.5 + 0.5 * Vec3::from_array(lens.right).dot(p) / (z * lens.half_width);
                    let y = 0.5 - 0.5 * Vec3::from_array(lens.up).dot(p) / (z * lens.half_height);
                    (vec3(x * w as f32, y * h as f32, 1. / z), q * vertex.normal)
                })
                .collect();
            for tri in &mesh.triangles {
                let [(a, na), (b, nb), (c, nc)] = tri.corners.map(|i| screen[i as usize]);
                if a.z <= 0. || b.z <= 0. || c.z <= 0. {
                    continue;
                }
                let lo = a.min(b).min(c).floor();
                let hi = a.max(b).max(c).ceil();
                let ab = (b - a).truncate();
                let ac = (c - a).truncate();
                let det = ab.perp_dot(ac);
                if det.abs() < 1e-8 {
                    continue;
                }
                let base = rgb(COLORS[(tri.surface & 255) as usize]);
                for y in (lo.y as i32).max(0)..(hi.y as i32).min(h) {
                    for x in (lo.x as i32).max(0)..(hi.x as i32).min(w) {
                        let ap = glam::vec2(x as f32 + 0.5, y as f32 + 0.5) - a.truncate();
                        let u = ap.perp_dot(ac) / det;
                        let v = ab.perp_dot(ap) / det;
                        let r = 1. - u - v;
                        if u.min(v).min(r) < 0. {
                            continue;
                        }
                        let i = (y * w + x) as usize;
                        let iz = r * a.z + u * b.z + v * c.z;
                        if iz <= zbuffer[i] {
                            continue;
                        }
                        zbuffer[i] = iz;
                        if diagnostic.is_some() {
                            let id = (instance + 1) as u16;
                            pixels[i] = [(tri.surface & 255) as u8 + 1, id as u8, (id >> 8) as u8];
                            continue;
                        }
                        let n = (r * a.z * na + u * b.z * nb + v * c.z * nc).normalize_or_zero();
                        let diffuse = n.dot(light).max(0.) * 0.6 + 0.35;
                        let lit =
                            base * diffuse + Vec3::splat(18. * (1. - n.dot(front).abs()).powi(3));
                        pixels[i] = lit.to_array().map(|v| v as u8);
                    }
                }
            }
        }
        // Centres need not lie on the silhouette. Use contrasting black and
        // cyan marks so even a heavily occluded root can be identified.
        for point in f.projection.values().filter(|_| diagnostic.is_none()) {
            if point[5] <= 0. {
                continue;
            }
            let x = (point[3] * f64::from(w)) as i32;
            let y = (point[4] * f64::from(h)) as i32;
            if x < 6 || x >= w - 6 || y < 6 || y >= h - 6 {
                continue;
            }
            for dy in -5i32..=5 {
                for dx in -5i32..=5 {
                    if dx.abs().min(dy.abs()) > 1 {
                        continue;
                    }
                    let i = ((y + dy) * w + x + dx) as usize;
                    pixels[i] = if dx * dy == 0 {
                        [67, 255, 242]
                    } else {
                        [0, 16, 24]
                    };
                }
            }
        }
        let file = BufWriter::new(File::create_new(dir.join(format!("{index:06}.png")))?);
        let mut encoder = png::Encoder::new(file, w as u32, h as u32);
        encoder.set_color(png::ColorType::Rgb);
        let mut writer = encoder.write_header()?;
        writer.write_image_data(bytemuck::cast_slice(&pixels))?;
        writer.finish()?;
    }
    Ok(())
}
