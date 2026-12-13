//! Invert the continuous, symmetric four-term Blackman–Harris filter for
//! importance sampling at the lens. One unit of x is one output pixel.
//! Cycles uses a radius of 1.5 for the workshop film. Every path sampled
//! under this distribution still has unit reconstruction weight.
use std::f64::consts::TAU;

const RADIUS: f64 = 1.5;
const WINDOW: [f64; 4] = [0.35875, 0.48829, 0.14128, 0.01168];
const STEPS: usize = 256;

// Exact integral of the normalized harmonics. Only the left half is
// tabulated. Equal steps in sqrt(probability) resolve both tails.
fn integral(x: f64) -> f64 {
    let q = x / (2. * RADIUS);
    let mut sum = 0.5 + q;
    for (i, c) in WINDOW.iter().enumerate().skip(1) {
        let w = TAU * i as f64;
        sum += c * (q * w).sin() / (w * WINDOW[0]);
    }
    sum
}

pub(super) fn lookup() -> [f32; STEPS + 1] {
    std::array::from_fn(|i| {
        if i == 0 {
            return -RADIUS as f32;
        }
        if i == STEPS {
            return 0.;
        }
        let target = 0.5 * (i as f64 / STEPS as f64).powi(2);
        let (mut a, mut b) = (-RADIUS, 0.);
        for _ in 0..40 {
            let x = (a + b) * 0.5;
            if integral(x) < target { a = x } else { b = x }
        }
        ((a + b) * 0.5) as f32
    })
}

#[test]
fn reconstructs_blackman_harris_distribution() {
    // Call the actual CUDA sampling function through its host translation.
    unsafe extern "C" {
        fn rg_pixel(u: f32, table: *const f32) -> f32;
    }
    let cdf = lookup();
    let mut second = 0.;
    let mut last = -2.;
    let mut worst = 0f64;
    let n = 65536;
    for i in 0..n {
        let u = (i as f32 + 0.5) / n as f32;
        // SAFETY: sample lies inside the open unit interval, the table is
        // live and contains all 257 floats expected by the shader.
        let x = unsafe { rg_pixel(u, cdf.as_ptr()) } as f64 - 0.5;
        let linear = unsafe { rg_pixel(u, std::ptr::null()) };
        assert_eq!(u, linear);
        assert!(x > last && x.abs() <= RADIUS);
        last = x;
        worst = worst.max((integral(x) - f64::from(u)).abs());
        second += x * x;
    }
    let sigma = (second / f64::from(n)).sqrt();
    println!("RMS width {sigma:.7} px, maximum CDF error {worst:.9}");
    assert!(worst < 0.0000022);
    assert!((sigma - 0.415522).abs() < 0.00002);
}

#[test]
fn the_nine_blades_bound_a_uniform_aperture() {
    unsafe extern "C" {
        fn rg_aperture(seed: u32, index: u32, point: *mut f32);
    }
    let blades: [(f64, f64); 9] = std::array::from_fn(|i| (TAU * i as f64 / 9.).sin_cos());
    let mut m = [0.; 4];
    let seeds = 64;
    let n = 1024;
    let (sin, cos) = (TAU / 18.).sin_cos();
    for seed in 0..seeds {
        for index in 0..n {
            let mut point = [0.; 2];
            // SAFETY: the aperture control writes two floats.
            unsafe { rg_aperture(seed, index, point.as_mut_ptr()) };
            let [x, y] = point.map(f64::from);
            for (s, c) in blades {
                assert!(x * c + y * s <= cos + 0.000002);
            }
            m[0] += x;
            m[1] += y;
            m[2] += x * x;
            m[3] += y * y;
        }
    }
    let [x, y, xx, yy] = m.map(|v| v / f64::from(seeds * n));
    let moment = (cos * cos + sin * sin / 3.) / 2.;
    println!(
        "aperture centroid {x:.7} {y:.7} radial moment {:.7} vs {moment:.7}",
        xx + yy
    );
    assert!(x.abs() + y.abs() < 0.0004);
    assert!((xx - yy).abs() < 0.0004 && (xx + yy - moment).abs() < 0.0004);
}
