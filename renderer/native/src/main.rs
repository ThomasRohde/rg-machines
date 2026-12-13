use anyhow::{Result, bail};
use rg_native::scene::Scene;
use serde_json::json;
use std::{env, path::Path};

fn main() -> std::process::ExitCode {
    if let Err(e) = run() {
        eprintln!("RG Native: {e:#}");
        return std::process::ExitCode::FAILURE;
    }
    std::process::ExitCode::SUCCESS
}

fn run() -> Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    #[cfg(feature = "optix")]
    if args.len() == 3 && (args[0] == "probe" || args[0] == "render") {
        rayon::ThreadPoolBuilder::new()
            .num_threads(6)
            .build_global()?;
        let source = Path::new(&args[1]);
        let luts = Path::new(&args[2]);
        return if args[0] == "probe" {
            rg_native::worker::probe(source, luts)
        } else {
            rg_native::worker::render(source, luts)
        };
    }
    if args.len() == 2 && args[0] == "check" {
        let scene = Scene::load(Path::new(&args[1]))?;
        let geometry = rg_native::geometry::Geometry::build(&scene.job)?;
        eprintln!(
            "{} objects, {} groups, {} vertices, {} triangles",
            geometry.objects,
            geometry.meshes.len(),
            geometry.vertices(),
            geometry.triangles()
        );
        for &i in &scene.job.frames {
            let frame = scene.expose(i);
            println!(
                "RG {}",
                json!({"event":"pose","index":i,"time":frame.time,"cut":frame.cut,"projection":frame.projection})
            );
        }
        Ok(())
    } else {
        bail!(
            "Use rg-render.cmd. Worker protocol: check JOB.json | probe DIR LUTS | render JOB.json LUTS"
        )
    }
}
