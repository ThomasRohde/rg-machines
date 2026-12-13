//! Offline directional hemispherical reflectance for IOR 1.5. Generated
//! from the model, with no measured or learned film data. The same 64 KiB
//! is used on the GPU and in the host-side shader tests.
use std::{
    f64::consts::TAU,
    fs,
    io::{BufWriter, Write},
    path::Path,
};
const RES: usize = 64;
const RAYS: u32 = 8192;

fn reflectance(alpha: f64, mu: f64, samples: &[(f64, f64, f64)]) -> f64 {
    // Visible GGX normals for a view in the XZ plane. G2/G1 below
    // incorporates visibility and cancels the visible-normal density.
    let z = mu.max(1e-8);
    let x = (1. - z * z).max(0.).sqrt();
    let dv = (z * z + alpha * alpha * x * x).sqrt();
    let (vs, vc) = (x * alpha / dv, z / dv);
    let mut sum = 0.;
    for &(a, y, t) in samples {
        let b = 0.5 * ((1. + vc) * y + (1. - vc) * t);
        let c = (1. - a * a - b * b).max(0.).sqrt();
        let hx = alpha * (c * vs - b * vc);
        let hy = alpha * a;
        let hz = (c * vc + b * vs).max(0.);
        let inv = 1. / (hx * hx + hy * hy + hz * hz).sqrt();
        let dot = (x * hx + z * hz) * inv;
        let lz = 2. * dot * hz * inv - z;
        if lz <= 0. {
            continue;
        }
        let g = (1.25 + dot * dot).sqrt();
        let fs = (dot - g) / (dot + g);
        let fp = (2.25 * dot - g) / (2.25 * dot + g);
        let dl = (alpha * alpha + (1. - alpha * alpha) * lz * lz).sqrt();
        sum += 0.5 * (fs * fs + fp * fp) * lz * (dv + z) / (lz * dv + z * dl);
    }
    sum / samples.len() as f64
}

pub fn generate(out: &Path) {
    // Hammersley disk. Precompute all terms independent of roughness and view.
    let samples = (0..RAYS)
        .map(|k| {
            let rad = ((k as f64 + 0.5) / f64::from(RAYS)).sqrt();
            let (sy, cx) = (TAU * f64::from(k.reverse_bits()) / 4294967296.).sin_cos();
            let x = rad * cx;
            (x, rad * sy, (1. - x * x).sqrt())
        })
        .collect::<Vec<_>>();
    let mu: [f64; RES] = std::array::from_fn(|i| (i as f64 / (RES - 1) as f64).powi(2));
    let row = |r: f64| {
        let v = mu.map(|z| reflectance((r * r).max(0.001), z, &samples));
        // Cosine-weighted mean over the hemisphere.
        let avg = (1..RES)
            .map(|i| (mu[i] - mu[i - 1]) * (mu[i] * v[i] + mu[i - 1] * v[i - 1]))
            .sum::<f64>();
        (v, avg)
    };
    let (wood, wood_mean) = row(0.30);
    let (paint, paint_mean) = row(0.23);
    let mut data = Vec::with_capacity(RES * RES * 16);
    let mut header = BufWriter::new(fs::File::create(out.join("ggx_energy.inl")).unwrap());
    writeln!(header, "static const float energyTable[64*64][4]={{").unwrap();
    // Avoid the practically singular perfect-mirror range. The workshop's
    // nonmetallic library starts at 0.17 and uses no values below 0.15.
    for y in 0..RES {
        let (surface, mean) = row(0.15 + 0.85 * y as f64 / (RES - 1) as f64);
        for i in 0..RES {
            let rgba = [surface[i], mean, wood[i], paint[i]].map(|v| v as f32);
            write!(header, "{{").unwrap();
            for v in rgba {
                assert!((0.0..=1.0).contains(&v));
                data.extend_from_slice(&v.to_le_bytes());
                write!(header, "{v:.9e}f,").unwrap();
            }
            writeln!(header, "}},").unwrap();
        }
    }
    writeln!(header, "}};").unwrap();
    header.flush().unwrap();
    assert!((wood_mean - 0.07955).abs() < 0.00015 && (paint_mean - 0.08540).abs() < 0.00015);
    fs::write(out.join("ggx_energy.f32"), data).unwrap();
}
