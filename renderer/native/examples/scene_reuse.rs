//! Inventory the actual lens and motion keys used at delivery times.
//! This is an analysis of source reuse, without touching an accelerator.
use anyhow::{Context, Result, ensure};
use rg_native::{geometry::Geometry, motion::MID, scene::Scene};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::Path;

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct Inventory {
    frames: usize,
    shots: usize,
    roots: usize,
    instances: usize,
    unique_meshes: usize,
    unique_shapes: usize,
    triangles_geometric: usize,
    triangles: usize,
    triangles_unbound: usize,
    triangles_resident: usize,
    vertex_streams: usize,
    triangle_streams: usize,
    attribute_bytes: usize,
    original_bytes: usize,
    stationary_throughout: usize,
    moving_root_exposures: usize,
    changed_root_transitions: usize,
    distinct_lenses: usize,
    distinct_poses: usize,
    distinct_exposures: usize,
    stationary_shutters: usize,
    transitions: usize,
    unchanged_camera: usize,
    unchanged_machine: usize,
}

fn fingerprint<T: bytemuck::Pod>(items: &[T]) -> [u8; 32] {
    Sha256::digest(bytemuck::cast_slice::<_, u8>(items)).into()
}

fn inventory(scene: &Scene) -> Result<Inventory> {
    let j = &scene.job;
    let geometry = Geometry::build(j)?;
    ensure!(
        j.frames.iter().copied().eq(0..j.frames.len() as u32),
        "Use chronological frames starting at 0"
    );
    let mut data = Inventory {
        shots: j.shots.len(),
        roots: j.keys.len(),
        frames: j.frames.len(),
        instances: geometry.meshes.len(),
        ..Inventory::default()
    };
    let mut keys = HashSet::new();
    let mut vertices = HashSet::new();
    let mut triangles = HashSet::new();
    let mut shapes = HashSet::new();
    for m in &geometry.meshes {
        let n = m.triangles.len();
        data.triangles += n;
        if m.binding.is_none() {
            data.triangles_unbound += n;
        }
        // A GAS can match across different tints and UVs. Keep primitive
        // order and winding, exactly as the OptiX triangle builder sees it.
        let mut shape = Sha256::new();
        shape.update((m.vertices.len() as u64).to_le_bytes());
        for v in &m.vertices {
            shape.update(bytemuck::bytes_of(&v.position));
        }
        for t in &m.triangles {
            shape.update(bytemuck::bytes_of(&t.corners));
        }
        if shapes.insert(shape.finalize()) {
            data.triangles_geometric += n;
        }
        let vertex = fingerprint(&m.vertices);
        let face = fingerprint(&m.triangles);
        let vb = std::mem::size_of_val(m.vertices.as_slice());
        let tb = std::mem::size_of_val(m.triangles.as_slice());
        data.original_bytes += vb + tb;
        if vertices.insert(vertex) {
            data.attribute_bytes += vb;
        }
        if triangles.insert(face) {
            data.attribute_bytes += tb;
        }
        if keys.insert((vertex, face)) {
            data.triangles_resident += n;
        }
    }
    data.unique_meshes = keys.len();
    data.unique_shapes = shapes.len();
    data.vertex_streams = vertices.len();
    data.triangle_streams = triangles.len();
    // Independent SHA-256 inventory vs. the actual upload plan.
    let plan = rg_native::geometry::residency::Layout::plan(&geometry.meshes, true);
    let extent = |key: fn(&rg_native::geometry::residency::Slots) -> usize| {
        plan.instances.iter().map(key).max().map_or(0, |n| n + 1)
    };
    ensure!(
        extent(|s| s.vertices) == data.vertex_streams
            && extent(|s| s.triangles) == data.triangle_streams
            && extent(|s| s.shape) == data.unique_shapes
            && plan.meshes == data.unique_meshes,
        "Upload plan differs from independent inventory"
    );
    let mut lenses = HashSet::new();
    let mut poses = HashSet::new();
    let mut distinct = HashSet::new();
    let mut moving = vec![false; j.keys.len()];
    let mut previous: Option<rg_native::motion::Exposure> = None;
    for &index in &j.frames {
        let now = scene.expose(index);
        let a = fingerprint(&now.lenses);
        let b = fingerprint(&now.motion);
        lenses.insert(a);
        poses.insert(b);
        distinct.insert((a, b));
        let mut in_motion = 0;
        for (root, p) in now.motion.iter().enumerate() {
            if p.iter().any(|q| *q != p[MID]) {
                moving[root] = true;
                in_motion += 1;
            }
        }
        data.stationary_shutters += usize::from(in_motion == 0);
        data.moving_root_exposures += in_motion;
        if let Some(prev) = previous {
            let mut changed = 0;
            for (root, (p, q)) in now.motion.iter().zip(&prev.motion).enumerate() {
                if p != q {
                    moving[root] = true;
                    changed += 1;
                }
            }
            if prev.cut == now.cut {
                data.transitions += 1;
                data.unchanged_camera += usize::from(a == fingerprint(&prev.lenses));
                data.unchanged_machine += usize::from(changed == 0);
                data.changed_root_transitions += changed;
            }
        }
        previous = Some(now);
    }
    data.stationary_throughout = moving.iter().filter(|v| !**v).count();
    data.distinct_lenses = lenses.len();
    data.distinct_poses = poses.len();
    data.distinct_exposures = distinct.len();
    Ok(data)
}

fn main() -> Result<()> {
    let path = std::env::args_os()
        .nth(1)
        .context("scene_reuse path/to/job.json")?;
    let scene = Scene::load(Path::new(&path))?;
    println!("{}", serde_json::to_string(&inventory(&scene)?)?);
    Ok(())
}
