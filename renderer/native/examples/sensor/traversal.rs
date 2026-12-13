use super::{
    fixture::{Card, Fixture, stats},
    pixel,
};
use anyhow::{Context, Result, ensure};
use glam::{Vec3, vec2, vec3};
use rg_native::{
    geometry::{CAMERA, Geometry, Mesh, Triangle, Vertex},
    gpu::{Device, Renderer, shader_id},
    motion::{Exposure, KEYS, Lens},
    scene::{Denoising, Experiment, Finish, Scene},
};
use serde_json::{Value, json};
use std::{
    env,
    fs::{self, OpenOptions},
    io::BufWriter,
    path::{Path, PathBuf},
};

const CAP: u32 = 16;
const WIDTH: usize = 128;
const ROWS: usize = 6;

fn cards(fixture: &Fixture) -> Geometry {
    let mut scene = Geometry::default();
    for (i, c) in fixture.cards.iter().enumerate() {
        let w = c.width / 2.;
        let h = c.height / 2.;
        let vertices = [(-w, -h), (w, -h), (w, h), (-w, h)]
            .map(|(x, y)| Vertex {
                position: vec3(x, y, 0.),
                normal: Vec3::Z,
                uv: vec2(x, y),
            })
            .to_vec();
        // Sky is a constant emitter. The blue channel is exactly 5 at
        // a hit and .19 on miss. Keep the production beauty code path.
        let triangles = [[0, 1, 2], [0, 2, 3]]
            .map(|corners| Triangle {
                corners,
                surface: Finish::Sky as u32 | (65535 << 8),
            })
            .to_vec();
        scene.meshes.push(Mesh {
            mask: CAMERA,
            binding: Some(i),
            vertices,
            triangles,
            pigments: vec![],
        });
    }
    scene.objects = scene.meshes.len();
    scene
}

fn target(exp: &Exposure, i: usize, c: &Card, experiment: Experiment) -> [f32; WIDTH * ROWS] {
    unsafe extern "C" {
        fn rg_sample_grid(
            lenses: *const Lens,
            positions: *const [f32; 3],
            filter: *const f32,
            row: u32,
            width: f32,
            height: f32,
            bits: u32,
            shift: u32,
            salt: u32,
            cap: u32,
            joint: u32,
            out: *mut f32,
        );
    }
    let table = pixel::lookup();
    let centers = exp.motion[i].map(|p| p.position);
    let mut result = [0.; WIDTH * ROWS];
    let tile = matches!(experiment, Experiment::Tiled | Experiment::JointTiled);
    let joint = matches!(experiment, Experiment::Joint | Experiment::JointTiled);
    // SAFETY: validated fixture. This call consumes nine lenses, nine
    // positions and 257 CDF knots and emits exactly six 128-pixel rows.
    unsafe {
        rg_sample_grid(
            exp.lenses.as_ptr(),
            centers.as_ptr(),
            table.as_ptr(),
            c.y,
            c.width,
            c.height,
            if tile { 3 } else { 0 },
            CAP.ilog2(),
            17,
            CAP,
            joint.into(),
            result.as_mut_ptr(),
        )
    };
    result
}

fn profile(data: &[f32]) -> Vec<f64> {
    (0..WIDTH)
        .map(|x| (0..ROWS).map(|r| data[r * WIDTH + x] as f64).sum::<f64>() / ROWS as f64)
        .collect()
}

fn measure(device: &Device, path: &Path, variant: &str) -> Result<(Value, bool)> {
    let experiment: Experiment = serde_json::from_value(json!(variant))?;
    let mut trials = vec![];
    let mut errors = 0u32;
    let mut worst = [0f64; 3];
    for run in ["locked", "cut", "pan"] {
        let mut scene = Scene::load(&path.join(format!("{run}.json")))?;
        let fixture: Fixture =
            serde_json::from_slice(&fs::read(path.join(format!("{run}.ref.json")))?)?;
        let exp = scene.expose(12);
        ensure!(
            KEYS == 9
                && exp.motion.len() == 8
                && fixture.cards.len() == 8
                && scene.job.seed == 17
                && (scene.job.width, scene.job.height) == (512, 288),
            "Unexpected sensor fixture"
        );
        scene.job.experiment = experiment;
        scene.job.denoiser = Denoising::Off;
        // The centre class of either background or card is Sky, a
        // quarter-budget finish in material-priority treatments.
        scene.job.samples = if matches!(experiment, Experiment::Priority | Experiment::Lean) {
            4 * CAP
        } else {
            CAP
        };
        let (mut renderer, _) = Renderer::new(device, cards(&fixture), &scene.job, true, path)?;
        let image = renderer.render(&scene, 12, &exp)?;
        ensure!(
            image.timings.samples_per_pixel == CAP as f64,
            "Unexpected test budget"
        );
        for (i, c) in fixture.cards.iter().enumerate() {
            ensure!(
                c.y == 18 + 36 * i as u32
                    && c.profile.len() == WIDTH
                    && c.name == scene.job.keys[i]
                    && c.width > 0.
                    && c.height > 0.,
                "Malformed sensor reference"
            );
            let expected = target(&exp, i, c, experiment);
            let mut observed = [0f32; WIDTH * ROWS];
            let mut changed = 0;
            for k in 0..WIDTH * ROWS {
                let x = k % WIDTH + 192;
                let y = c.y as usize - 3 + k / WIDTH;
                let a = (image.pixels[512 * y + x][2] - 0.19) / (5. - 0.19);
                let rounded = (a * CAP as f32).round() / CAP as f32;
                ensure!(
                    (a - rounded).abs() < 0.00001 && (0.0..=1.0).contains(&rounded),
                    "Non-binary hit"
                );
                observed[k] = rounded;
                changed += ((rounded - expected[k]).abs() * CAP as f32).round() as u32;
            }
            errors += changed;
            let cpu = profile(&expected);
            let gpu = profile(&observed);
            let (_, pos, width) = stats(&gpu);
            let (_, truth, span) = stats(&cpu);
            let (_, cycles_pos, cycles_width) = stats(&c.profile);
            for (p, v) in worst
                .iter_mut()
                .zip([pos - truth, width - span, width - cycles_width])
            {
                *p = p.max(v.abs());
            }
            trials.push(json!({"run":run,"name":c.name,"blender":fixture.blender,
                "reference":c.profile,"cpu":cpu,"gpu":gpu,"changed":changed,
                "centroid":[cycles_pos,truth,pos],"width":[cycles_width,span,width]}));
        }
    }
    // Small tolerance for float ray-plane intersection and the mesh seam.
    let ok = errors <= 20 && worst[0] < 0.04 && worst[1] < 0.04;
    println!(
        "{variant:>14} mismatch {errors:6}  peak centre / width vs CPU {0:.4} {1:.4}  width vs Cycles {2:.4}  {ok}",
        worst[0], worst[1], worst[2]
    );
    Ok((
        json!({"variant":variant,"worst":worst,"passed":ok,"mismatch":errors,"trials":trials}),
        ok,
    ))
}

pub fn run() -> Result<()> {
    let path = PathBuf::from(env::args_os().nth(1).context("Fixture folder")?);
    let dest = env::args_os().nth(2).context("New results file")?;
    let variants: Vec<_> = env::args().skip(3).collect();
    ensure!(!variants.is_empty(), "Supply one or more experiment IDs");
    let device = Device::open()?;
    let mut results = vec![];
    let mut passed = true;
    for variant in variants {
        let (data, ok) = measure(&device, &path, &variant)?;
        results.push(data);
        passed &= ok;
    }
    let out = OpenOptions::new().create_new(true).write(true).open(dest)?;
    serde_json::to_writer(
        BufWriter::new(out),
        &json!({"schema":"rg-shutter-gpu/1",
        "gpu":device.info,"build":shader_id(),"passed":passed,"samples":CAP,
        "raysPerVariant":24*WIDTH*ROWS*CAP as usize,"results":results}),
    )?;
    ensure!(
        passed,
        "GPU traversal deviates from analytic camera control"
    );
    Ok(())
}
