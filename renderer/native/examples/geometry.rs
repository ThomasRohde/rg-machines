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

// In perspective, a triangle can cross the camera plane and still cover
// the image. Clip those triangles before the divide, including side planes
// to bound the rasterizer's coordinates. The usual fully forward case
// takes the fast path without allocating any polygons.
const NEAR: f32 = 0.00015;
type Corner = (Vec3, Vec3);
fn clip(points: [Corner; 3]) -> Vec<Corner> {
    let mut polygon = Vec::from(points);
    let mut output = Vec::with_capacity(8);
    for plane in 0..5 {
        if polygon.len() < 3 {
            break;
        }
        let side = |p: Vec3| match plane {
            0 => p.z - NEAR,
            1 => p.z + p.x,
            2 => p.z - p.x,
            3 => p.z + p.y,
            _ => p.z - p.y,
        };
        let mut a = *polygon.last().unwrap();
        for &b in &polygon {
            let (f, g) = (side(a.0), side(b.0));
            if (f >= 0.) != (g >= 0.) {
                let t = f / (f - g);
                output.push((a.0.lerp(b.0, t), a.1.lerp(b.1, t)));
            }
            if g >= 0. {
                output.push(b);
            }
            a = b;
        }
        std::mem::swap(&mut polygon, &mut output);
        output.clear();
    }
    polygon
}

#[test]
fn wall_crossing_camera_is_clipped_to_frustum() {
    let v = |x, y, z| (vec3(x, y, z), Vec3::Z);
    let polygon = clip([v(-0.4, -0.5, 1.), v(0.4, -0.5, 1.), v(0., 2., -1.)]);
    assert!(polygon.len() >= 4);
    for (p, n) in polygon {
        assert!(p.z > 0. && p.x.abs() <= p.z + 0.00001 && p.y.abs() <= p.z + 0.00001);
        assert_eq!(n, Vec3::Z);
    }
    assert!(clip([v(0., 0., -1.); 3]).is_empty());
}

fn main() -> Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    ensure!(args.len() >= 3, "geometry JOB.json NEW-DIR FRAME ...");
    let diagnostic = args[2].to_str().and_then(|v| match v {
        "--early" => Some(1),
        "--visibility" | "--attributes" => Some(MID),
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
    let attributes = args[2] == "--attributes";
    let (w, h) = if attributes {
        (320i32, 180i32)
    } else {
        (960, 540)
    };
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
        let mut attributes_out = if attributes {
            vec![[0f32; 3]; pixels.len()]
        } else {
            Vec::new()
        };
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
                    let x = Vec3::from_array(lens.right).dot(p) / lens.half_width;
                    let y = Vec3::from_array(lens.up).dot(p) / lens.half_height;
                    // Interpolate UVs or normals as the second varying. The
                    // same perspective correction applies to both.
                    let varying = if attributes {
                        vertex.uv.extend(1.)
                    } else {
                        q * vertex.normal
                    };
                    (vec3(x, y, z), varying)
                })
                .collect();
            let project = |(point, n): Corner| {
                let x = 0.5 + 0.5 * point.x / point.z;
                let y = 0.5 - 0.5 * point.y / point.z;
                (vec3(x * w as f32, y * h as f32, 1. / point.z), n)
            };
            for tri in &mesh.triangles {
                let views = tri.corners.map(|i| screen[i as usize]);
                if views.iter().all(|(p, _)| p.z < NEAR) {
                    continue;
                }
                let mut draw = |vertices: [Corner; 3]| {
                    let [(a, na), (b, nb), (c, nc)] = vertices.map(project);
                    let lo = a.min(b).min(c).floor();
                    let hi = a.max(b).max(c).ceil();
                    let ab = (b - a).truncate();
                    let ac = (c - a).truncate();
                    let det = ab.perp_dot(ac);
                    if det.abs() < 1e-8 {
                        return;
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
                            if attributes {
                                let st = (r * a.z * na + u * b.z * nb + v * c.z * nc) / iz;
                                attributes_out[i] = [st.x, st.y, 1. / iz];
                            }
                            if diagnostic.is_some() {
                                let id = (instance + 1) as u16;
                                pixels[i] =
                                    [(tri.surface & 255) as u8 + 1, id as u8, (id >> 8) as u8];
                                continue;
                            }
                            let n =
                                (r * a.z * na + u * b.z * nb + v * c.z * nc).normalize_or_zero();
                            let diffuse = n.dot(light).max(0.) * 0.6 + 0.35;
                            let lit = base * diffuse
                                + Vec3::splat(18. * (1. - n.dot(front).abs()).powi(3));
                            pixels[i] = lit.to_array().map(|v| v as u8);
                        }
                    }
                };
                if views.iter().all(|(p, _)| p.z >= NEAR) {
                    draw(views);
                } else {
                    let polygon = clip(views);
                    for i in 2..polygon.len() {
                        draw([polygon[0], polygon[i - 1], polygon[i]]);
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
        if attributes {
            // x86_64 little-endian triples of u, v and camera-space depth.
            fs::write(
                dir.join(format!("{index:06}.f32")),
                bytemuck::cast_slice(&attributes_out),
            )?;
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
