//! Numerical checks of the common C++ / CUDA material implementation.
//! No NVIDIA context is created by these tests.
unsafe extern "C" {
    fn rg_furnace(metal: i32, cosine: f32, stats: *mut f64);
    fn rg_dielectric(water: i32, stats: *mut f64);
    fn rg_ball(stats: *mut f64);
}

#[test]
fn material_gradients_match_the_original_height_field() {
    unsafe extern "C" {
        fn rg_grain_derivative(which: i32, out: *mut f64);
    }
    for (i, label) in ["brushed", "plaster", "ivory"].iter().enumerate() {
        let mut errors = [0.; 3];
        // Exactly three doubles written by the host-only shader check.
        unsafe { rg_grain_derivative(i as i32, errors.as_mut_ptr()) };
        let [height, max_slope, relative] = errors;
        println!(
            "{label} maximum value error {height}, maximum slope error {max_slope}, relative RMS {relative}"
        );
        assert!((0.0..=1e-6).contains(&height));
        assert!((0.0..0.004).contains(&max_slope));
        assert!((0.0..0.001).contains(&relative));
    }
}

#[test]
fn panel_selection_and_light_balance_cover_the_same_paths() {
    unsafe extern "C" {
        fn rg_light_partition(room: i32, p: *const f32, n: *const f32, out: *mut f64);
    }
    for room in [0, 1] {
        for p in [
            [-2.66, 0., 0.32],
            [-4.1, 0., 0.1],
            [1.29, 0., 1.33],
            [0.12, 0.5, -0.2],
            [0., 1., 0.],
            [-0.4, 2.76, 4.24],
            [0.79, 1.26, -0.79],
            [4., 5.3, -2.5],
            [-2.04999, 1., 0.15],
            [-4.39999, 2.4, 0.],
            [-40., 12., 55.],
        ] {
            for normal in [
                None,
                Some([0., 1., 0.]),
                Some([0.6, 0.3, -1.]),
                Some([-1., 0., 0.]),
            ] {
                let n = normal.as_ref().map_or(std::ptr::null(), |v| v.as_ptr());
                let mut out = [0.; 5];
                // SAFETY: p and any supplied normal each have three coordinates. The bridge
                // writes three frequency errors and two scalar bounds.
                unsafe { rg_light_partition(room, p.as_ptr(), n, out.as_mut_ptr()) };
                assert!(
                    out[..3].iter().all(|v| v.abs() <= 1.1 / 32768.),
                    "{p:?} {out:?}"
                );
                assert!(out[3] < 2e-6 && out[4] < 1e-3, "{p:?} {out:?}");
            }
        }
    }
}

#[test]
fn positive_receiver_cosine_integrates_both_sides_of_the_horizon() {
    unsafe extern "C" {
        fn rg_project_rectangle(z: f32, dx: f32, dy: f32) -> f32;
    }
    const N: i32 = 192;
    for x in [0., 1e-7, 0.15, 1., 1.5, 2.4] {
        for y in [0., 1e-6, 0.15, 1., 1.5, 2.4] {
            for z in [-6., -1., -0.8, 0., 0.2, 0.9, 1., 6.] {
                // SAFETY: the C++ routine accepts three scalar arguments.
                let actual = unsafe { rg_project_rectangle(z, x, y) };
                let mut integrated = 0f64;
                let unit = |i: i32| f64::from(2 * i + 1) / f64::from(N) - 1.;
                for i in 0..N {
                    for j in 0..N {
                        integrated +=
                            (f64::from(z) + unit(i) * f64::from(x) + unit(j) * f64::from(y))
                                .max(0.);
                    }
                }
                let reference = integrated / f64::from(N * N);
                assert!(
                    (f64::from(actual) - reference).abs() < 3e-5,
                    "{z} {x} {y} {actual} vs {reference}"
                );
            }
        }
    }
}

#[test]
fn one_shadow_estimates_both_contributions_even_at_extreme_contrast() {
    unsafe extern "C" {
        fn rg_select_shadow(input: *const f32, u: f32, out: *mut f32);
    }
    let draw = |pair: [f32; 6], u| {
        let mut out = [0.; 2];
        // SAFETY: six readable channel values, two writable results.
        unsafe { rg_select_shadow(pair.as_ptr(), u, out.as_mut_ptr()) };
        let [first, probability] = out;
        assert!(probability > 0. && probability <= 1.);
        (first == 1., probability)
    };
    for a in [[0.; 3], [0.01, 0.02, 0.08], [0.95, 0.8, 0.2], [1e6, 0., 0.]] {
        for b in [[0.; 3], [0.1, 0.1, 0.1], [1e-6, 0.0, 0.0], [25., 4., 1.]] {
            let pair = [a[0], a[1], a[2], b[0], b[1], b[2]];
            let (low, left) = draw(pair, 0.0000001);
            let (high, right) = draw(pair, 0.9999999);
            if low == high {
                assert_eq!(if low { b } else { a }, [0.; 3]);
                assert_eq!((left, right), (1., 1.));
                continue;
            }
            assert!(low && !high);
            assert!((left + right - 1.).abs() <= f32::EPSILON);
            assert!(draw(pair, left * 0.9999).0);
            assert!(!draw(pair, left).0);
            // Integrate over u analytically for every occlusion state.
            for va in [0., 1.] {
                for vb in [0., 1.] {
                    for k in 0..3 {
                        let expect = va * a[k] + vb * b[k];
                        let observed = left * (va * a[k] / left) + right * (vb * b[k] / right);
                        assert!((expect - observed).abs() <= 2e-6 * expect.max(1e-12));
                    }
                }
            }
        }
    }
}

#[test]
fn spatial_prefilter_respects_steps_and_reduces_variance() {
    unsafe extern "C" {
        fn rg_spatial(test: i32, output: *mut f64);
    }
    for test in 0..5 {
        let mut stats = [0.; 4];
        // SAFETY: the C++ helper writes exactly four doubles.
        unsafe {
            rg_spatial(test, stats.as_mut_ptr());
        }
        let [before, after, worst, high] = stats;
        assert!(stats.iter().all(|v| v.is_finite()));
        assert!(high <= 1.);
        if test < 3 {
            assert!(worst < 0.00002, "step or gradient changed {worst}");
        } else {
            assert!(after < before * 0.4, "too much noise {after}/{before}");
        }
    }
}

#[test]
fn masked_reflectance_and_multiple_scattering_keep_white_metals_neutral() {
    unsafe extern "C" {
        fn rg_multiple(out: *mut f64);
    }
    let mut out = [0.; 4];
    // SAFETY: the C++ routine writes four doubles synchronously.
    unsafe { rg_multiple(out.as_mut_ptr()) };
    let [metal_error, excess, deficit, escape] = out;
    assert!(metal_error < 0.000002 && excess < 0.000002, "{out:?}");
    assert!(deficit < 0.1 && escape > 0.2, "{out:?}");
}

#[test]
fn compensated_dielectric_returns_unit_radiance_in_white_light() {
    unsafe extern "C" {
        fn rg_closed_furnace(out: *mut f64);
    }
    let mut out = [0.; 4];
    // SAFETY: the CPU helper initializes exactly four f64 values.
    unsafe { rg_closed_furnace(out.as_mut_ptr()) };
    let [algebra, monte_carlo, min_pass, max_pass] = out;
    assert!(algebra < 0.000002, "{out:?}");
    assert!(monte_carlo < 0.003, "{out:?}");
    assert!(min_pass >= 0. && max_pass <= 1. && min_pass < max_pass);
}

#[test]
fn microglass_split_weight_and_transmission() {
    unsafe extern "C" {
        fn rg_microglass(cosine: f32, alpha: f32, reverse: i32, out: *mut f64);
    }
    for reverse in [0, 1] {
        for c in [0.2f32, 0.6, 0.8, 0.98, 1.] {
            for alpha in [0., 0.05, 0.22, 0.5] {
                let mut r = [0.; 5];
                // SAFETY: the C++ routine writes five doubles synchronously.
                unsafe { rg_microglass(c, alpha, reverse, r.as_mut_ptr()) };
                let [energy, direct, sampled, transmission, minimum] = r;
                assert!((0.4..=1.00001).contains(&energy), "{r:?}");
                assert!((direct - sampled).abs() < 0.004, "{r:?}");
                assert!((minimum - 0.5 * (1. - c as f64).sqrt()).abs() < 1e-6);
                if alpha == 0. {
                    assert!(energy > 0.999, "{r:?}");
                    if reverse == 1 && c < 0.7 {
                        assert!(transmission < 1e-4, "{r:?}");
                    }
                    if c == 1. {
                        assert!((direct - (0.49f64 / 2.49).powi(2)).abs() < 1e-4, "{r:?}");
                    }
                }
            }
        }
    }
}

#[test]
fn glass_light_pdf_agrees_with_branch_frequencies_and_throughput() {
    unsafe extern "C" {
        fn rg_glass_density(cosine: f32, alpha: f32, reverse: i32, out: *mut f64);
    }
    for reverse in [0, 1] {
        for cosine in [0.2, 0.6, 0.74, 0.8, 1.] {
            for alpha in [0.22, 0.48] {
                let mut out = [0.; 9];
                // SAFETY: the C++ routine writes nine doubles synchronously.
                unsafe { rg_glass_density(cosine, alpha, reverse, out.as_mut_ptr()) };
                for [draw, integral] in out[..8].as_chunks::<2>().0 {
                    assert!(
                        (draw - integral).abs() < 0.003,
                        "direction {reverse}, cosine {cosine}, alpha {alpha}, {out:?}"
                    );
                }
                assert!(out[8] < 0.00005, "weight / pdf mismatch {out:?}");
            }
        }
    }
}

#[test]
fn glass_fresnel_snell_and_total_internal_reflection() {
    for (water, ior) in [(0, 1.49_f64), (1, 1.333)] {
        let mut x = [0.; 5];
        // SAFETY: the host helper initializes exactly five doubles.
        unsafe { rg_dielectric(water, x.as_mut_ptr()) };
        let [reflectance, sine, throughput, tir, exit_sine] = x;
        assert!((reflectance - ((ior - 1.) / (ior + 1.)).powi(2)).abs() < 0.00002);
        assert!((sine - 0.6 / ior).abs() < 0.00001);
        assert!((throughput - 1.).abs() < 0.00001);
        assert_eq!(tir, 1.);
        assert!((exit_sine - 0.6).abs() < 0.00001);
    }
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
fn coloured_glass_tint_is_for_the_pair_of_interfaces() {
    unsafe extern "C" {
        fn rg_pane(angle: f64, mm: f64, out: *mut f64);
    }
    for angle in [0., 15., 30., 45., 60., 72.] {
        let mut dry = [0.; 6];
        let mut wet = [0.; 6];
        // SAFETY: both slices have six writable doubles.
        unsafe {
            rg_pane(angle, 0., dry.as_mut_ptr());
            rg_pane(angle, 16., wet.as_mut_ptr());
        }
        assert!((dry[0] / dry[2] - 0.94).abs() < 1e-6);
        assert!((dry[1] / dry[2] - 0.986).abs() < 1e-6);
        assert!((dry[3] - dry[4]).abs() < 2e-6);
        assert!(wet[0] < wet[1] && wet[1] < wet[2] && wet[2] < dry[2]);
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

#[test]
fn coupled_coating_furnace_and_reciprocity() {
    unsafe extern "C" {
        fn rg_response(input: *const f32, metal: i32, world: i32, out: *mut f64);
    }
    let mut peak = 0f64;
    let mut reciprocal = 0f64;
    let mut count = 0;
    for coating in [0., 0.085, 0.16] {
        for rough in [0.17, 0.25, 0.32, 0.49, 0.68, 0.82, 0.94] {
            for z in [0.012, 0.04, 0.1, 0.2, 0.4, 0.63, 0.85, 1.] {
                let read = |a: f32, b: f32, world: bool| {
                    let x = (1. - a * a).sqrt();
                    let y = (1. - b * b).sqrt();
                    let input = [1., 1., 1., rough, coating, x, 0., a, -y, 0., b];
                    let mut rgb = [0.; 3];
                    // SAFETY: the chart ABI reads 11 floats and writes three doubles.
                    unsafe { rg_response(input.as_ptr(), 0, world.into(), rgb.as_mut_ptr()) };
                    assert!(rgb.iter().all(|v| v.is_finite() && *v >= 0.));
                    rgb[0]
                };
                let power = read(z, 0.5, true);
                peak = peak.max((power - 1.).abs());
                count += 1;
                for o in [0.08, 0.31, 0.55, 0.84] {
                    let a = read(z, o, false) / o as f64;
                    let b = read(o, z, false) / z as f64;
                    reciprocal = reciprocal.max((a - b).abs() / (1. + a + b));
                }
            }
        }
    }
    println!(
        "{count} white-furnace tests. Peak flux error {peak:.6}, relative reciprocity error {reciprocal:.8}"
    );
    assert!(peak < 0.006);
    assert!(reciprocal < 0.00002);
}

#[test]
fn fused_bands_use_their_own_microfacet_ior() {
    unsafe extern "C" {
        fn rg_inclusion(cosine: f32, rough: f32, out: *mut f64);
    }
    for c in [0.6_f32, 0.8, 1.] {
        for rough in [0., 0.18, 0.21] {
            let mut x = [0.; 8];
            // SAFETY: the host inclusion fixture fills exactly eight doubles.
            unsafe { rg_inclusion(c, rough, x.as_mut_ptr()) };
            let [reflect, transmit, diffuse, energy, flux, miss, pair, tir] = x;
            println!(
                "c={c} rough={rough} R={reflect:.7} T={transmit:.7} D={diffuse:.7} flux={flux:.7}"
            );
            assert_eq!(reflect + transmit + diffuse, 1.);
            assert!((transmit / (1. - reflect) - 0.21).abs() < 0.002);
            assert!((0.94..=1.0).contains(&energy));
            assert!((0.98..=1.00001).contains(&flux));
            assert_eq!(tir, 1.);
            if rough == 0. {
                let v = f64::from(c);
                let d = (1. - (1. - v * v) / 1.08_f64.powi(2)).sqrt();
                let expected = 0.5
                    * (((v - 1.08 * d) / (v + 1.08 * d)).powi(2)
                        + ((1.08 * v - d) / (1.08 * v + d)).powi(2));
                assert!((reflect - expected).abs() < 0.00015);
                assert!(miss < 0.00002 && (pair - 1.).abs() < 0.0001);
            }
        }
    }
}

#[test]
fn reflected_emission_split_preserves_expectation_and_limit_preserves_hue() {
    unsafe extern "C" {
        fn rg_light_control(cosine: f32, stats: *mut f64);
    }
    for cosine in [0.07, 0.2, 0.55, 0.8, 1.] {
        let mut stats = [0.; 5];
        // SAFETY: the CPU helper initializes exactly five doubles.
        unsafe { rg_light_control(cosine, stats.as_mut_ptr()) };
        let [sum, ratio, unclipped, random, split] = stats;
        assert!((sum - 12.).abs() < 1e-5 && (ratio - 4.).abs() < 1e-6);
        assert!((unclipped - 3.9).abs() < 2e-6);
        assert!((random - split).abs() < 0.000005);
    }
}
#[test]
fn lens_probes_are_balanced_and_remain_inside_the_aperture() {
    unsafe extern "C" {
        fn rg_probe_sample(index: u32, out: *mut f32);
    }
    let mut total = [0f32; 5];
    for (i, key) in [4, 1, 3, 5, 7].into_iter().enumerate() {
        let mut p = [0f32; 5];
        // SAFETY: the C++ camera fixture writes five floats.
        unsafe {
            rg_probe_sample(i as u32, p.as_mut_ptr());
        }
        assert_eq!(p[0], key as f32);
        assert!(p[1].abs() < 0.5 && p[2].abs() < 0.5);
        assert!(p[3].hypot(p[4]) < (std::f32::consts::PI / 9.).cos());
        for j in 0..5 {
            total[j] += p[j];
        }
    }
    assert_eq!(total[0], 20.);
    assert!(total[1..].iter().all(|v| v.abs() < 1e-6));
}

#[test]
fn changing_finish_object_or_depth_can_only_raise_the_limit() {
    unsafe extern "C" {
        fn rg_span_budget(
            first: u32,
            other: u32,
            span: u32,
            travel: f32,
            cap: u32,
            sparse: u32,
        ) -> u32;
    }
    for cap in 1u32..=4096 {
        let measure = |a, b, span, t, sparse| {
            // SAFETY: arguments are scalars and all material IDs are in range.
            let n = unsafe { rg_span_budget(a, b, span, t, cap, sparse) };
            assert!((1..=cap).contains(&n));
            n
        };
        let constant = measure(0, 0, 0, 0.01, 0);
        let edge = measure(0, 0, 0, -0.021, 0);
        let skim = measure(0, 0, 0, 0., 1);
        assert_eq!(constant, cap.div_ceil(4));
        assert_eq!(skim, (3 * cap).div_ceil(16));
        assert!(skim <= constant && constant <= edge);
        assert_eq!(edge, cap.div_ceil(2));
        for sparse in [0, 1] {
            assert_eq!(measure(0, 0, 1, 0., sparse), edge);
            assert_eq!(measure(0, 2, 0, 0., sparse), edge);
            assert_eq!(measure(6, 6, 0, 0., sparse), edge);
            assert_eq!(measure(0, 6, 1, 0., sparse), (3 * cap).div_ceil(4));
            for id in [10, 15, 16] {
                assert_eq!(measure(0, id, 1, 0., sparse), cap);
            }
        }
    }
}

#[test]
fn budgets_are_bounded_and_follow_the_finish() {
    unsafe extern "C" {
        fn rg_budget(id: u32, cap: u32) -> u32;
    }
    for cap in 1u32..=4096 {
        for id in 0..28 {
            let n = unsafe { rg_budget(id, cap) };
            let divisor = match id {
                6..=9 => 2,
                10 | 15 | 16 => 1,
                _ => 4,
            };
            assert_eq!(n, cap.div_ceil(divisor));
            assert!((1..=cap).contains(&n));
        }
    }
}
#[test]
fn pigment_absorption_matches_repeated_diffuse_encounters() {
    unsafe extern "C" {
        fn rg_pigment(cosine: f32, rough: f32, coat: f32, out: *mut f64);
    }
    for cosine in [0.01, 0.07, 0.2, 0.5, 0.8, 1.] {
        for rough in [0.17, 0.33, 0.46, 0.82, 1.] {
            for coat in [0., 0.085, 0.16] {
                let mut results = [0.; 6];
                // SAFETY: the CPU shader fixture writes six doubles.
                unsafe { rg_pigment(cosine, rough, coat, results.as_mut_ptr()) };
                let [black, middle, white, series, power, linear] = results;
                assert_eq!(black, 0.);
                assert!(middle > 0. && middle <= linear && middle < white);
                assert!((middle - series).abs() < 2e-6);
                assert!((power - 1.).abs() < 2e-6);
            }
        }
    }
}
#[test]
fn temporal_rejection_operates_in_scene_space() {
    unsafe extern "C" {
        fn rg_confidence(values: *mut f64);
    }
    let mut results = [0.; 12];
    // SAFETY: the CPU fixture fills exactly twelve doubles.
    unsafe { rg_confidence(results.as_mut_ptr()) };
    let [
        wood,
        glossy,
        same,
        wrong_mesh,
        occluded,
        still,
        impact,
        similar,
        shadow,
        glint,
        high,
        low,
    ] = results;
    assert_eq!(
        [wood, glossy, same, wrong_mesh, occluded, still, impact],
        [1., 0., 1., 0., 0., 1., 0.]
    );
    assert!(similar > 0.63 && similar <= 0.65);
    assert_eq!([shadow, glint], [0., 0.]);
    assert!((high - 0.21288).abs() < 0.00001 && (low - 0.09712).abs() < 0.00001);
}
