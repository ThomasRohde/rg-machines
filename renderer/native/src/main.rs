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
    if args.len() == 1 && args[0] == "programs" {
        println!("{}", rg_native::gpu::program_manifest());
        return Ok(());
    }
    #[cfg(feature = "optix")]
    if (args.len() == 3 && args[0] == "render")
        || ((3..=4).contains(&args.len()) && args[0] == "probe")
    {
        rayon::ThreadPoolBuilder::new()
            .num_threads(6)
            .build_global()?;
        let source = Path::new(&args[1]);
        let luts = Path::new(&args[2]);
        return if args[0] == "probe" {
            let filter = args.get(3).and_then(|s| s.to_str()).unwrap_or("optix");
            rg_native::worker::probe(source, luts, filter)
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
            "Use rg-render.cmd. Worker protocol: check JOB.json | programs | probe DIR LUTS | render JOB.json LUTS"
        )
    }
}
