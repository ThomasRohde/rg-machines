use crate::{
    color::Display,
    geometry::{ALL, Geometry, Mesh, Triangle, Vertex},
    gpu::{Device, Image, Renderer, shader_id},
    motion::Exposure,
    output,
    scene::{Diagnostic, Experiment, Finish, Scene},
};
use anyhow::{Context, Result, bail, ensure};
use glam::{Vec3, vec2, vec3};
use serde_json::json;
use std::{path::Path, thread, time::Instant};

fn probe_card(dir: &Path, filter: &str) -> Result<(Scene, Geometry)> {
    // A real, moving test card. An empty trace or invalid camera must fail
    // before output directories are claimed, even on a headless installation.
    let job = serde_json::from_value(json!({
        "width":160,"height":90,"samples":16,"denoiser":filter,"threshold":0.0,"seed":41,
        "mode":"cinematic","space":"table","scenery":false,"keys":["test"],
        "objects":[],"surfaces":[],"shots":[{"t":0.,"end":1.,"fov":32.,
        "frames":[{"eye":[0,0,1],"target":[0,0,0],"focus":1.}]}],
        "fps":2.,"duration":1.,"speed":1.,"rate":24,"shutter":90.,
        "at":0.5,"frames":[0],"exposure":0.,"contract":"rg-scene/1","device":"OPTIX","materials":dir
    }))?;
    let scene = Scene {
        job,
        poses: vec![
            [-1.4, 0., 0., 0., 0., 0., 1.],
            [0., 0., 0., 0., 0., 0., 1.],
            [1.4, 0., 0., 0., 0., 0., 1.],
        ],
    };
    let vertices = [(-0.2, -0.16), (0.2, -0.16), (0., 0.22)]
        .map(|(x, y)| Vertex {
            position: vec3(x, y, 0.),
            normal: Vec3::Z,
            uv: vec2(x, y),
        })
        .to_vec();
    let triangles = vec![Triangle {
        corners: [0, 1, 2],
        surface: Finish::Red as u32 | (65535 << 8),
    }];
    let geometry = Geometry {
        meshes: vec![Mesh {
            binding: Some(0),
            mask: ALL,
            vertices,
            triangles,
            pigments: vec![],
        }],
        objects: 1,
    };
    Ok((scene, geometry))
}

fn check_probe_samples(center: [f32; 3], background: [f32; 3]) -> Result<()> {
    // The test card is red. A miss sees the neutral 0.05 background.
    // Allow small changes from a neural filter, including exact equality
    // of all three channels when the filter is off.
    ensure!(
        center.into_iter().all(f32::is_finite)
            && center[0] > center[2] * 2.
            && center[0] > 0.05
            && background.into_iter().all(|c| (c - 0.05).abs() < 0.02),
        "OptiX test card did not render. Centre: {center:?}, corner: {background:?}"
    );
    Ok(())
}

#[test]
fn fixed_workshop_roots_have_projections_without_motion_tracks() -> Result<()> {
    let (mut scene, _) = probe_card(Path::new("."), "off")?;
    let j = &mut scene.job;
    j.keys.clear();
    scene.poses.clear();
    j.objects.push(serde_json::from_value(json!({
        "key":"source:base","kind":"tank","material":"brass",
        "pos":[0,0,0],"rot":[0,0,0,1],"shapes":[],"profiles":[],
        "sections":[{"finish":"liquid","vertices":3,"triangles":1,
            "roughness":0.026,"color":1234,"flex":true}]
    }))?);
    j.surfaces.push(serde_json::from_value(
        json!({"pos":[0,0,0],"size":[1,1,1]}),
    )?);
    assert!(j.validate().is_err());
    j.contract = "rg-scene/3".into();
    j.validate()?;
    let exposure = scene.expose(0);
    assert!(exposure.motion.is_empty());
    assert_eq!(exposure.projection["source:base"][3..5], [0.5, 0.5]);
    let j = &mut scene.job;
    j.objects[0].sections.as_mut().unwrap()[0].topology = Some(vec![[3, 1]]);
    assert!(j.validate().is_err());
    j.contract = "rg-scene/4".into();
    j.validate()?;
    for malformed in [
        vec![],
        vec![[4, 1]],
        vec![[0, 1]],
        vec![[2, 2]],
        vec![[3, 1], [0, 0]],
    ] {
        j.objects[0].sections.as_mut().unwrap()[0].topology = Some(malformed);
        assert!(j.validate().is_err());
    }
    j.objects[0].sections.as_mut().unwrap()[0].topology = Some(vec![[0, 0]]);
    j.validate()?;
    j.contract = "rg-scene/5".into();
    j.validate()?;
    let section = &mut j.objects[0].sections.as_mut().unwrap()[0];
    section.topology = None;
    section.flex = false;
    section.finish = "filament".into();
    assert!(j.validate().is_err());
    j.lights = 1;
    for binding in [[1, 1], [0, 0], [0, 32768]] {
        j.objects[0].sections.as_mut().unwrap()[0].emitter = Some(binding);
        assert!(j.validate().is_err());
    }
    j.objects[0].sections.as_mut().unwrap()[0].emitter = Some([0, 16]);
    j.validate()?;
    j.contract = "rg-scene/4".into();
    assert!(j.validate().is_err());
    j.contract = "rg-scene/5".into();
    j.objects[0].sections.as_mut().unwrap()[0].finish = "reflector".into();
    assert!(j.validate().is_err());
    j.contract = "rg-scene/6".into();
    j.validate()?;
    j.objects[0].sections.as_mut().unwrap()[0].emitter = None;
    assert!(j.validate().is_err());
    j.objects[0].sections.as_mut().unwrap()[0].emitter = Some([0, 256]);
    j.objects[0].sections.as_mut().unwrap()[0].finish = "filament".into();
    j.validate()?;
    scene.job.objects[0].index = Some(0);
    assert!(scene.job.validate().is_err());
    Ok(())
}

#[test]
fn directed_shutter_tracks_camera_while_held_and_cannot_cross_a_replay_cut() -> Result<()> {
    let (mut scene, _) = probe_card(Path::new("."), "off")?;
    let j = &mut scene.job;
    j.timing = Some(serde_json::from_value(json!({
        "duration":2.5,"sound":"Natural","spans":[
            {"start":0.,"end":1.,"from":0.,"to":0.5},
            {"start":1.,"end":1.5,"from":0.5,"to":0.5},
            {"start":1.5,"end":2.5,"from":0.,"to":1.}
        ]
    }))?);
    let open = json!({"eye":[0,0,1],"target":[0,0,0],"focus":1.,"fov":30.});
    let close = json!({"eye":[0,0,2],"target":[0,0,0],"focus":2.,"fov":60.});
    j.shots = serde_json::from_value(json!([
        {"t":0.,"end":1.5,"fov":30.,"frames":[open,close]},
        {"t":1.5,"end":2.5,"fov":60.,"frames":[close]}
    ]))?;
    j.at = None;
    j.shutter = 360.;
    let held = scene.expose(30);
    assert!(held.motion[0].iter().all(|v| v.position == [0.; 3]));
    let (a, b) = (held.lenses[0], held.lenses[8]);
    assert!(b.eye[2] > a.eye[2] && b.half_height > a.half_height && b.focus > a.focus);
    scene.job.at = Some(1.4999);
    assert_eq!(scene.expose(0).motion[0][8].position[0], 0.);
    scene.job.at = Some(1.5);
    let incoming = scene.expose(0);
    assert_eq!(incoming.cut, 1.5);
    assert_eq!(incoming.motion[0][0].position[0], -1.4);
    assert_eq!(incoming.motion[0][4].position[0], -1.4);
    let rolled = {
        scene.job.at = Some(0.5);
        scene.expose(0)
    };
    assert!((rolled.motion[0][4].position[0] + 0.7).abs() < 1e-6);
    Ok(())
}

#[test]
fn card_accepts_the_unfiltered_environment_and_rejects_bad_readback() {
    let red = [0.2, 0.02, 0.01];
    assert!(check_probe_samples(red, [0.05; 3]).is_ok());
    assert!(check_probe_samples(red, [0.048, 0.051, 0.05]).is_ok());
    assert!(check_probe_samples(red, [0.; 3]).is_err());
    assert!(check_probe_samples([0.05; 3], [0.05; 3]).is_err());
    assert!(check_probe_samples(red, [0.085, 0.12, 0.19]).is_err());
    assert!(check_probe_samples(red, [f32::NAN; 3]).is_err());
}

pub fn probe(dir: &Path, luts: &Path, filter: &str) -> Result<()> {
    let device = Device::open()?;
    let (scene, geometry) = probe_card(dir, filter)?;
    let (mut renderer, startup) = Renderer::new(&device, geometry, &scene.job, true, luts)?;
    let frame = scene.expose(0);
    let divergent = renderer.check_card(&frame)?;
    ensure!(
        divergent == 0,
        "Inconsistent motion traversal on the optical test card ({divergent} guide differences)"
    );
    let image = renderer.render(&scene, 0, &frame)?;
    check_probe_samples(image.pixels[45 * 160 + 80], image.pixels[0])?;
    let display = Display::load(luts)?;
    output::write(
        &dir.join("probe"),
        160,
        90,
        &image.pixels,
        Some(&display),
        0.,
    )?;
    println!(
        "RG {}",
        json!({"event":"probe","version":env!("CARGO_PKG_VERSION"),"build":shader_id(),
        "device":"OPTIX","name":device.info.name,"gpu":device.info,"filter":filter,"api":"OptiX 9.0 / CUDA 12.9",
        "primaryDifferences":divergent,"startup":startup,"timings":image.timings,"peakAllocatedMiB":device.peak_mib()})
    );
    Ok(())
}

#[test]
#[ignore = "Requires an idle OptiX GPU"]
fn moving_card_control() -> Result<()> {
    use crate::scene::Mode;
    let device = Device::open()?;
    let check = |mode: Mode, experiment: Experiment| -> Result<()> {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"));
        let (mut scene, geometry) = probe_card(dir, "off")?;
        scene.job.mode = mode;
        scene.job.experiment = experiment;
        let (mut renderer, _) = Renderer::new(&device, geometry, &scene.job, true, dir)?;
        let d = renderer.check_card(&scene.expose(0))?;
        println!("{mode:?} {experiment:?}: {d} differences");
        ensure!(d == 0, "Invalid motion control");
        Ok(())
    };
    for mode in [Mode::Cinematic, Mode::Production] {
        check(mode, Experiment::Default)?;
    }
    for experiment in [Experiment::Ser, Experiment::Priority] {
        check(Mode::Cinematic, experiment)?;
    }
    #[cfg(feature = "research")]
    for experiment in [
        Experiment::Shadow,
        Experiment::Layered,
        Experiment::Fine,
        Experiment::Pigment,
        Experiment::PigmentFine,
        Experiment::PigmentPriority,
        Experiment::PigmentQueue,
        Experiment::PigmentImpact,
        Experiment::PigmentEarly,
        Experiment::PigmentCache,
    ] {
        check(Mode::Cinematic, experiment)?;
    }
    Ok(())
}

struct Work {
    index: u32,
    frame: Exposure,
    image: Image,
    start: Instant,
    motion: f64,
    peak: f64,
}

impl Work {
    fn save(
        self,
        dir: &Path,
        job: &crate::scene::Job,
        view: Option<&Display>,
        previous: Instant,
    ) -> Result<Instant> {
        let file = dir.join(format!("{:06}", self.index));
        let times = output::write(
            &file,
            job.width,
            job.height,
            &self.image.pixels,
            view,
            job.exposure,
        )?;
        let finish = Instant::now();
        println!(
            "RG {}",
            json!({
                "event":"frame","index":self.index,"cut":self.frame.cut,"time":self.frame.time,
                "projection":self.frame.projection,
                "seconds":finish.duration_since(previous).as_secs_f64(),
                "latencySeconds":finish.duration_since(self.start).as_secs_f64(),
                "motionSeconds":self.motion,"gpu":self.image.timings,"io":times,"peakAllocatedMiB":self.peak,
            })
        );
        Ok(finish)
    }
}

pub fn render(source: &Path, luts: &Path) -> Result<()> {
    let t0 = Instant::now();
    let scene = Scene::load(source)?;
    let dir = source.parent().context("Missing staging directory")?;
    let job = &scene.job;
    crate::gpu::require_program(job)?;
    let load = t0.elapsed().as_secs_f64();
    let start = Instant::now();
    let geometry = Geometry::build(job)?;
    let (objects, vertices, triangles) =
        (geometry.objects, geometry.vertices(), geometry.triangles());
    let geometry_time = start.elapsed().as_secs_f64();
    let start = Instant::now();
    let display = Display::load(luts)?;
    let color_setup = start.elapsed().as_secs_f64();
    let view = (job.diagnostic == Diagnostic::Beauty).then_some(&display);
    let start = Instant::now();
    let device = Device::open()?;
    let context = start.elapsed().as_secs_f64();
    let (mut renderer, startup) = Renderer::new(&device, geometry, job, false, luts)?;
    println!(
        "RG {}",
        json!({"event":"ready","name":device.info.name,"device":"OPTIX","gpu":device.info,
        "build":shader_id(),"timingVersion":2,"fStop":job.f_stop,"objects":objects,"triangles":triangles,"vertices":vertices,
        "load":load,"geometry":geometry_time,"colorSetup":color_setup,"context":context,"startup":startup,
        "peakAllocatedMiB":device.peak_mib(),"seconds":t0.elapsed().as_secs_f64()})
    );

    // At most one prior frame is being encoded. The encoder owns only CPU
    // pixels and cannot touch the OptiX context. Report in schedule order.
    thread::scope(|scope| -> Result<()> {
        let mut pending: Option<thread::ScopedJoinHandle<'_, Result<Instant>>> = None;
        let mut previous = Instant::now();
        for &index in &job.frames {
            let start = Instant::now();
            let frame = scene.expose(index);
            let motion = start.elapsed().as_secs_f64();
            let image = renderer
                .render(&scene, index, &frame)
                .with_context(|| format!("Rendering frame {index}"))?;
            let work = Work {
                index,
                frame,
                image,
                start,
                motion,
                peak: device.peak_mib(),
            };
            if let Some(thread) = pending.take() {
                let Ok(result) = thread.join() else {
                    bail!("Output thread failed")
                };
                previous = result?;
            }
            if job.experiment == Experiment::Serial {
                previous = work.save(dir, job, view, previous)?;
            } else {
                pending = Some(scope.spawn(move || work.save(dir, job, view, previous)));
            }
        }
        if let Some(thread) = pending {
            let Ok(result) = thread.join() else {
                bail!("Output thread failed")
            };
            result?;
        }
        Ok(())
    })
}
