//! Blender 5.2.5 scene-linear Rec.709 -> AgX Medium High Contrast -> Rec.1886.
//! Matrices and log domain from OpenColorIO's optimized display processor.
//! The two tetrahedral .cube files are pinned by the installer and CLI.
use anyhow::{Context, Result, ensure};
use glam::{Vec3, vec3};
use std::path::Path;

struct Cube {
    n: usize,
    colors: Vec<Vec3>,
}

impl Cube {
    fn load(path: &Path, n: usize) -> Result<Self> {
        let data = std::fs::read_to_string(path)
            .with_context(|| format!("Opening LUT {}", path.display()))?;
        let mut lines = data.lines();
        ensure!(
            lines.any(|l| l.trim() == format!("LUT_3D_SIZE {n}")),
            "Incorrect LUT dimension"
        );
        let mut colors = Vec::with_capacity(n * n * n);
        for line in lines.filter(|l| !l.trim().is_empty() && !l.starts_with('#')) {
            let mut values = line.split_whitespace();
            let mut f =
                || -> Result<f32> { Ok(values.next().context("missing LUT value")?.parse()?) };
            let v = vec3(f()?, f()?, f()?);
            ensure!(v.is_finite() && colors.len() < n * n * n, "Invalid LUT");
            colors.push(v);
        }
        ensure!(colors.len() == n * n * n, "Truncated LUT");
        Ok(Self { n, colors })
    }

    #[inline]
    fn sample(&self, q: Vec3) -> Vec3 {
        let p = q.clamp(Vec3::ZERO, Vec3::ONE) * (self.n - 1) as f32;
        let base = p.min(Vec3::splat((self.n - 2) as f32)).floor();
        let k = base.x as usize + self.n * (base.y as usize + self.n * base.z as usize);
        let t = p - base;
        let mut a = (t.x, 1usize);
        let mut b = (t.y, self.n);
        let mut c = (t.z, self.n * self.n);
        if a.0 < b.0 {
            std::mem::swap(&mut a, &mut b);
        }
        if a.0 < c.0 {
            std::mem::swap(&mut a, &mut c);
        }
        if b.0 < c.0 {
            std::mem::swap(&mut b, &mut c);
        }
        let v = &self.colors;
        v[k] * (1. - a.0)
            + v[k + a.1] * (a.0 - b.0)
            + v[k + a.1 + b.1] * (b.0 - c.0)
            + v[k + a.1 + b.1 + c.1] * c.0
    }
}

pub struct Display {
    compensation: Cube,
    base: Cube,
}
#[inline]
fn log(v: Vec3) -> Vec3 {
    v.max(Vec3::splat(f32::MIN_POSITIVE)).map(f32::log2) * 0.04 + Vec3::splat(0.49895723)
}
#[inline]
fn exp(v: Vec3) -> Vec3 {
    (v * 25. - Vec3::splat(12.47393)).map(f32::exp2)
}

impl Display {
    pub fn load(dir: &Path) -> Result<Self> {
        Ok(Self {
            compensation: Cube::load(&dir.join("luminance_compensation_bt2020.cube"), 37)?,
            base: Cube::load(&dir.join("AgX_Base_sRGB.cube"), 57)?,
        })
    }

    #[inline]
    pub fn encode(&self, linear: Vec3) -> Vec3 {
        let wide = vec3(
            linear.dot(vec3(0.5593711, 0.30478334, 0.13584556)),
            linear.dot(vec3(0.076220706, 0.7879718, 0.13580747)),
            linear.dot(vec3(0.06552671, 0.16454676, 0.7699265)),
        );
        let v = exp(self.compensation.sample(log(wide)));
        let agx = log(vec3(
            v.dot(vec3(0.9679715, 0.11789009, -0.08586162)),
            v.dot(vec3(0.1318101, 0.9160784, -0.04788856)),
            v.dot(vec3(0.04687865, 0.012432802, 0.9406886)),
        ));
        let g = exp(agx * 1.2 - Vec3::splat(0.08));
        self.base
            .sample(log(vec3(
                g.dot(vec3(1.0473108, -0.1359818, 0.088671036)),
                g.dot(vec3(-0.15331493, 1.1107622, 0.042552806)),
                g.dot(vec3(-0.050165787, -0.007904043, 1.0580697)),
            )))
            .clamp(Vec3::ZERO, Vec3::ONE)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reference_processor() {
        let dir = Path::new("../../.tools/native/color/luts");
        #[cfg(not(feature = "optix"))]
        if !dir.is_dir() {
            return;
        }
        let d = Display::load(dir).unwrap();
        // OpenColorIO 2.6.0 CPU processor, look followed by display view.
        for (src, want) in [
            ([0.18; 3], [0.48940304, 0.4894014, 0.48943603]),
            ([1.; 3], [0.82347935, 0.8234788, 0.8234972]),
            ([1., 0.25, 0.01], [0.88346046, 0.5428998, 0.22200283]),
            ([0.05, 0.05, 1.], [0.2891381, 0.43194997, 0.87175494]),
            ([0.44, 1., 0.005], [0.6865392, 0.8179875, 0.39020157]),
        ] {
            let got = d.encode(Vec3::from_array(src));
            assert!(
                got.abs_diff_eq(Vec3::from_array(want), 0.00005),
                "{src:?} -> {got} vs {want:?}"
            );
        }
    }
}
