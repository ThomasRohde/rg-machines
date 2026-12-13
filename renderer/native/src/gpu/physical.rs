//! Numerical checks of the common C++ / CUDA material implementation.
//! No NVIDIA context is created by these tests.
unsafe extern "C" {
    fn rg_furnace(metal: i32, cosine: f32, stats: *mut f64);
    fn rg_dielectric(stats: *mut f64);
    fn rg_ball(stats: *mut f64);
}

#[test]
fn glass_fresnel_snell_and_total_internal_reflection() {
    let mut x = [0.; 5];
    // SAFETY: the host helper initializes exactly five doubles.
    unsafe { rg_dielectric(x.as_mut_ptr()) };
    let [reflectance, sine, throughput, tir, exit_sine] = x;
    assert!((reflectance - ((1.49_f64 - 1.) / (1.49 + 1.)).powi(2)).abs() < 0.00002);
    assert!((sine - 0.6 / 1.49).abs() < 0.00001);
    assert!((throughput - 1.).abs() < 0.00001);
    assert_eq!(tir, 1.);
    assert!((exit_sine - 0.6).abs() < 0.00001);
}

#[test]
fn unit_furnace_and_bsdf_sampling_agree() {
    for metal in [0, 1] {
        for cosine in [0.2, 0.5, 0.9, 1.] {
            let mut x = [0.; 3];
            // SAFETY: the host helper initializes exactly three doubles.
            unsafe { rg_furnace(metal, cosine, x.as_mut_ptr()) };
            let [integral, sample, reciprocity] = x;
            println!(
                "metal={metal} cos={cosine} integral={integral:.6} sample={sample:.6} reciprocity={reciprocity:.6}"
            );
            assert!(
                integral > 0.5 && integral <= 1.01,
                "Unphysical unit furnace response {integral}"
            );
            assert!(
                (sample - integral).abs() < 0.004,
                "Importance sampling mismatch"
            );
            assert!(reciprocity < 0.00002, "Non-reciprocal reflectance");
        }
    }
}
#[test]
fn ball_lens_agrees_with_ray_transport_and_conserves_flux() {
    let mut x = [0.; 4];
    // SAFETY: the host helper initializes exactly four doubles.
    unsafe { rg_ball(x.as_mut_ptr()) };
    let [miss, angular, slope, flux] = x;
    println!("lens miss {miss:.6} angle {angular:.6} slope {slope:.6} flux {flux:.6}");
    assert!(miss < 0.0007 && angular < 0.00001);
    assert!(slope < 0.002 && (flux - 1.).abs() < 0.001);
}
