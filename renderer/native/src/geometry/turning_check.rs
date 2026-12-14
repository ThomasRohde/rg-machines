//! Independent tests of normals on smooth turned profiles.
use super::{ALL, Builder};
use crate::scene::Finish;
use glam::{Vec2, Vec3, vec3};
use serde::Deserialize;
use std::f32::consts::TAU;

// Negative control for the raw sensor study. Keep the earlier profile
// derivative reproducible without adding a compatibility mode to the CLI.
pub(super) fn meridian(prev: Vec2, p: Vec2, next: Vec2) -> Vec2 {
    let t = ((p - prev).normalize_or_zero() + (next - p).normalize_or_zero()).normalize_or_zero();
    if p.x.abs() < 1e-9 {
        Vec2::new(0., -t.x.signum())
    } else {
        Vec2::new(t.y, -t.x)
    }
}

#[cfg(feature = "optix")]
impl super::Geometry {
    pub(crate) fn meridian_control(job: &crate::scene::Job) -> anyhow::Result<Self> {
        Self::assemble(
            job,
            Builder {
                meridian_control: true,
                ..Builder::new(job.seed)
            },
        )
    }
}

fn turning(profile: &[[f32; 2]], steps: u32) -> Vec<super::Vertex> {
    let mut b = Builder::new(1);
    b.group(None, ALL);
    b.turn(profile, Finish::Brass, Vec3::ZERO, steps);
    b.scene.meshes.remove(0).vertices
}

#[test]
fn smoothing_matches_the_sum_over_the_four_adjacent_polygon_corners() {
    // Construct the edges directly in 3D without the meridian identity.
    let points = [
        [0., 0.],
        [0.86, 0.],
        [1., 0.1],
        [0.96, 1.1],
        [0.51, 1.2],
        [0., 1.3],
    ];
    for count in [8, 32, 40, 96, 256] {
        let v = turning(&points, count);
        let width = count as usize + 1;
        assert_eq!(v[0].normal, Vec3::NEG_Y);
        assert_eq!(v.last().unwrap().normal, Vec3::Y);
        for i in 1..points.len() - 1 {
            let at = i * width;
            let p = v[at].position;
            let mut sum = Vec3::ZERO;
            for k in [at - width, at + width] {
                let edge = (v[k].position - p).normalize();
                for j in [at + 1, at + width - 2] {
                    let side = (v[j].position - p).normalize();
                    let n = side.cross(edge).normalize();
                    let orientation = if (j == at + 1) == (k > at) { 1. } else { -1. };
                    sum += n * (orientation * side.dot(edge).acos());
                }
            }
            assert!(
                sum.normalize().distance(v[at].normal) < 2.0e-5,
                "{i} at {count} sides"
            );
            assert_eq!(v[at].normal, v[at + width - 1].normal);
        }
    }
}

#[derive(Deserialize)]
struct Report {
    schema: String,
    source: String,
    job: String,
    build: String,
    cases: Vec<Case>,
}
#[derive(Deserialize)]
struct Case {
    name: String,
    steps: u32,
    profile: Vec<[f32; 2]>,
    normals: Vec<Vec<[f32; 3]>>,
    quads: [u32; 2],
}

#[derive(Default)]
struct Error {
    squared: f64,
    peak: f32,
}
impl Error {
    fn push(&mut self, v: Vec3) {
        self.peak = self.peak.max(v.length());
        self.squared += v.as_dvec3().length_squared();
    }
    fn finish(&self, n: usize) -> serde_json::Value {
        serde_json::json!({"rms":(self.squared/n as f64).sqrt(),"peak":self.peak})
    }
}

#[test]
#[ignore = "Set RG_TURN_INPUT to the CPU mesh capture from blender_turning.py"]
fn compare_turning_normals() -> anyhow::Result<()> {
    let input = std::env::var("RG_TURN_INPUT")?;
    let data: Report = serde_json::from_slice(&std::fs::read(input)?)?;
    assert_eq!(data.schema, "rg-turning/1");
    assert_eq!(data.cases.len(), 10);
    let mut rows = Vec::new();
    for case in data.cases {
        let p = &case.profile;
        let steps = case.steps;
        let width = steps as usize + 1;
        assert!((3..=256).contains(&steps));
        assert_eq!(p.len(), case.normals.len());
        assert_eq!(case.quads[1], 0);
        let full = turning(p, steps);
        let mut old = Error::default();
        let mut updated = Error::default();
        let mut total = 0usize;
        for (i, row) in case.normals.iter().enumerate() {
            let a = Vec2::from(p[i.saturating_sub(1)]);
            let b = Vec2::from(p[i]);
            let c = Vec2::from(p[(i + 1).min(p.len() - 1)]);
            let t = meridian(a, b, c);
            assert_eq!(row.len(), if b.x > 1.0e-10 { steps as usize } else { 1 });
            for (j, &[r, y, az]) in row.iter().enumerate() {
                let (s, c) = (TAU * j as f32 / steps as f32).sin_cos();
                let radial = vec3(c, 0., -s);
                let reference = r * radial + y * Vec3::Y + az * vec3(-s, 0., -c);
                let original = t.x * radial + t.y * Vec3::Y;
                let vertex = &full[i * width + j];
                old.push(original - reference);
                updated.push(vertex.normal - reference);
                assert!(vertex.position.distance(b.x * radial + b.y * Vec3::Y) < 1.0e-6);
                total += 1;
            }
        }
        println!(
            "{} {total} vertices. Peak error {:.7} to {:.7}",
            case.name, old.peak, updated.peak
        );
        assert!(updated.peak < 6.0e-5 && updated.squared * 100. < old.squared);
        rows.push(
            serde_json::json!({"name":case.name, "vertices":total, "steps":steps,
            "original":old.finish(total), "weighted":updated.finish(total)}),
        );
    }
    if let Some(output) = std::env::var_os("RG_TURN_REPORT") {
        let file = std::fs::File::create_new(output)?;
        serde_json::to_writer_pretty(
            file,
            &serde_json::json!({"schema":"rg-turning-scores/1",
            "source":data.source,"job":data.job,"build":data.build,"rows":rows}),
        )?;
    }
    Ok(())
}
