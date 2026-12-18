use super::*;
use crate::{Outlet, Stereo, Trace};
use std::collections::BTreeMap;
use std::f32::consts::{PI, TAU};

fn part(id: &str, kind: &str) -> Part {
    Part {
        id: id.into(),
        kind: kind.into(),
        material: "brass".into(),
        length: 0.126,
        width: 0.14,
        height: 0.104,
        mass: 0.05,
        ..Part::default()
    }
}

fn action(t: f64) -> Hit {
    Hit {
        t,
        a: "subject".into(),
        kind: "signal".into(),
        pos: [0., 0.104, 0.],
        impulse: 2.4,
        ..Hit::default()
    }
}

fn fixture(kind: &str, duration: f64, speed: f64) -> Scene {
    let mut scene = Scene {
        duration,
        speed,
        fps: 60,
        hz: 240.,
        seed: 1271,
        parts: vec![part("subject", kind)],
        ..Scene::default()
    };
    let mut hit = action(0.05);
    match kind {
        "bell" | "chime" => {
            scene.parts.push(part("ball", "marble"));
            let p = &mut scene.parts[0];
            hit.kind = kind.into();
            hit.b = "ball".into();
            hit.impulse = 0.078;
            if kind == "chime" {
                p.height = 0.028;
                hit.pos = [0., 0.028, 0.];
            } else {
                hit.pos = [-0.058, 0.054, 0.008];
            }
        }
        "musicbox" | "kalimba" => {
            hit.note = Some(0);
            scene.parts[0].tune.insert("pitch".into(), 330.);
        }
        "whistle" | "blower" => {
            scene.parts.push(part("wind", "fan"));
            hit.b = "wind".into();
            hit.impulse = 3.3;
        }
        "cork" => hit.impulse = 0.000031,
        _ => {}
    }
    if route(kind) == Some("water") && kind != "cork" {
        let mut rows = vec![8100., 0., 0.];
        for i in 1..=(duration * 15.) as usize {
            let wet = (1..=4).contains(&i) || (16..=20).contains(&i);
            rows.extend([8100. - i as f64 * 70., if wet { 372. } else { 0. }, 0.]);
        }
        scene.water.push(Trace {
            id: "subject".into(),
            rows,
        });
    }
    if route(kind) == Some("circuit") {
        scene.circuit.push(Trace {
            id: "subject".into(),
            rows: vec![0., 0., 0., 0., 12., 238., 5280., 10000., 34., 0., 0., 0.],
        });
    }
    scene.hits.push(hit);
    moving(&mut scene, true);
    scene
}

fn moving(scene: &mut Scene, on: bool) {
    let kind = scene.parts[0].kind.as_str();
    let mut samples = Vec::new();
    let id = if matches!(kind, "whistle" | "blower") {
        "wind"
    } else {
        "subject"
    };
    let keys = if kind == "jackbox" { 3 } else { 1 };
    scene.keys = (0..keys).map(|i| format!("{id}:{i}")).collect();
    for frame in 0..scene.ticks() {
        let t = if on {
            (frame as f32 / scene.fps as f32 - 0.05).clamp(0., 0.26)
        } else {
            0.
        };
        for key in 0..keys {
            let (x, y, angle) = match kind {
                "sign" => (0., 0., (38. * t).min(PI)),
                "bellows" => (0., 0.1 - (0.53 * t).min(0.04), 0.),
                "jackbox" if key == 2 => (0., (t - 0.127).max(0.), 0.),
                "solenoid" => (
                    0.036 * ((0.09 - (t - 0.09).abs()) * 20.).clamp(0., 1.),
                    0.,
                    0.,
                ),
                "fan" | "whistle" | "blower" => (0., 0., 113. * t),
                "parachute" => (0., 0.27 - t, 0.),
                _ => (0.49 * t, 0.73 * t, 8.7 * t),
            };
            let (s, c) = (angle * 0.5).sin_cos();
            samples.extend([x, y, 0., s, 0., 0., c]);
        }
    }
    scene.prepare(samples).unwrap();
}

fn dry(scene: &Scene) -> Vec<Stereo> {
    let mut mix = Mix::new(scene);
    render(scene, &crate::body::Bank::new(scene), &mut mix);
    assert_eq!(mix.direct.len(), scene.output_len());
    assert!(mix.direct.iter().flatten().all(|x| x.is_finite()));
    mix.direct
}

fn peak(dry: &[Stereo]) -> f32 {
    dry.iter().flatten().map(|x| x.abs()).fold(0., f32::max)
}

fn rms(dry: &[Stereo]) -> f32 {
    (dry.iter().map(|s| s[0].powi(2) + s[1].powi(2)).sum::<f32>() / dry.len() as f32).sqrt()
}

fn energy_at(dry: &[Stereo], hz: f32) -> f32 {
    let mut a = 0.;
    let mut b = 0.;
    for (i, x) in dry.iter().enumerate() {
        let (s, c) = (TAU * hz * i as f32 / RATE).sin_cos();
        a += s * x[0];
        b += c * x[0];
    }
    a.hypot(b) / dry.len() as f32
}

#[test]
fn every_signal_has_an_intentional_response_or_silence() {
    let mut sounds = BTreeMap::new();
    let mut kinds = BTreeMap::new();
    for line in SIGNALS.lines() {
        let mut fields = line.split('\t');
        let kind = fields.next().unwrap();
        let decision = fields.next().unwrap();
        let note = fields.next().unwrap();
        assert!(note.len() > 14 && fields.next().is_none());
        assert_eq!(route(kind), Some(decision));
        assert!(kinds.insert(kind, decision).is_none());
        let scene = fixture(kind, 0.34, 1.);
        let wave = dry(&scene);
        let max = peak(&wave);
        if matches!(decision, "passive" | "contact" | "motion") {
            assert_eq!(max, 0., "{kind} must not double an activation");
        } else {
            assert!(max > 0.0001 && max < 0.8, "{kind} peak {max}");
            let key = (max.to_bits(), rms(&wave).to_bits());
            let previous = sounds.insert(key, kind);
            assert!(previous.is_none(), "Repeated voice {kind} and {previous:?}");
            println!("{kind}  peak={max:.5}  rms={:.5}", rms(&wave));
        }
    }
    assert_eq!(kinds.len(), 105);
    assert_eq!(sounds.len(), 67);
}

#[test]
fn inactive_mechanisms_and_static_poses_do_not_operate() {
    for line in SIGNALS.lines() {
        let kind = line.split('\t').next().unwrap();
        let mut s = fixture(kind, 0.23, 1.);
        s.hits.clear();
        s.circuit.clear();
        for tr in &mut s.water {
            tr.rows.fill(0.);
        }
        moving(&mut s, false);
        assert_eq!(peak(&dry(&s)), 0., "Idle {kind}");
    }
}

#[test]
fn bell_clock_and_pitch_are_independent_of_speed_and_striker_order() {
    for speed in [0.25, 0.5, 0.75, 1., 1.5, 2.] {
        let mut s = fixture("bell", 0.47, speed);
        s.hits[0].t = 53. / 240.;
        let start = (53. / 240. * 48000. / speed).round() as usize;
        let wave = dry(&s);
        assert_eq!(peak(&wave[..start]), 0.);
        assert!(peak(&wave[start..start + 2]) > 1e-5);
        let strike = &wave[start..start + 4800];
        let root = energy_at(strike, 1141.);
        assert!(root > 8. * energy_at(strike, 1221.));
        assert!(root > 0.009);
        let h = &mut s.hits[0];
        std::mem::swap(&mut h.a, &mut h.b);
        assert_eq!(wave, dry(&s));
    }
}

#[test]
fn bar_keeps_the_authored_pitch_as_the_upper_bending_mode_decays() {
    for (hz, speed) in [(880., 1.), (990., 0.25), (700., 2.)] {
        let mut scene = fixture("chime", 1.56, speed);
        scene.parts[0].pitch = Some(hz);
        scene.hits[0].pos[2] = 0.019;
        let start = scene.frame(scene.hits[0].t);
        let wave = dry(&scene);
        assert_eq!(peak(&wave[..start]), 0.);
        assert!(peak(&wave[start..start + 2]) > 1e-5);
        let line = &wave[start..];
        let early = &line[samples(0.035)..samples(0.175)];
        let late = &line[samples(0.50)..samples(0.64)];
        let overtone_ratio = |x: &[Stereo]| energy_at(x, hz * 2.756) / energy_at(x, hz);
        assert!(energy_at(early, hz) > 5. * energy_at(early, hz + 35.));
        assert!(overtone_ratio(early) > 0.22);
        assert!(overtone_ratio(late) < overtone_ratio(early) * 0.72);
    }
}

#[test]
fn soft_pendulum_returns_are_quieter_and_the_bob_has_its_own_resonance() {
    let mut scene = fixture("bell", 0.32, 1.);
    let mut bob = part("ball", "pendulum");
    bob.material = "maple".into();
    bob.width = 0.032;
    bob.length = 0.145;
    bob.mass = 0.026;
    scene.parts[1] = bob;
    scene.hits[0].impulse = 0.029;
    let hard = dry(&scene);
    let at = scene.frame(0.05);
    let mode = crate::body::Bank::new(&scene).get("ball").mode(0).0;
    scene.hits[0].impulse = 0.004;
    let soft = dry(&scene);
    let energy_ratio = rms(&hard[at..at + 4800]) / rms(&soft[at..at + 4800]);
    assert!((2.5..7.5).contains(&energy_ratio));
    scene.hits[0].impulse = 0.029;
    scene.parts[1].material = "rubber".into();
    let rubber = dry(&scene);
    assert!(energy_at(&hard[at..at + 1200], mode) > 2. * energy_at(&rubber[at..at + 1200], mode));
}

#[test]
fn a_second_strike_adds_to_the_existing_resonance() {
    let mut s = fixture("bell", 3.2, 1.);
    let first = dry(&s);
    let at = s.frame(0.31);
    s.hits[0].t = 0.31;
    let second = dry(&s);
    let mut a = s.hits[0].clone();
    a.t = 0.05;
    s.hits.insert(0, a);
    let both = dry(&s);
    assert_eq!(first[..at], both[..at]);
    let begin = s.frame(0.05);
    let early = rms(&first[begin..begin + 4800]);
    let late = rms(&first[begin + 48000..begin + 52800]);
    println!(
        "bell peak={:.5} first100={early:.5} at1s={late:.5}",
        peak(&first)
    );
    assert!(early > 0.025 && early < 0.17 && late > 0.0006 && late < early * 0.25);
    for j in at..at + 24000 {
        assert!((first[j][0] + second[j][0] - both[j][0]).abs() < 0.00002);
    }
    assert_ne!(&first[begin..begin + 500], &second[at..at + 500]);
}

#[test]
fn comb_and_tongue_order_are_authored_in_semitones() {
    for (kind, offsets) in [
        ("musicbox", [0, 2, 4, 5, 7, 9, 12].as_slice()),
        ("kalimba", [5, 2, 0, 4, 7].as_slice()),
    ] {
        let mut scene = fixture(kind, 0.61, 1.);
        for (i, &semi) in offsets.iter().enumerate() {
            scene.hits[0].note = Some(i as u32);
            let tone = dry(&scene);
            let line = &tone[scene.frame(0.06)..scene.frame(0.48)];
            let f = 330. * 2f32.powf(semi as f32 / 12.);
            assert!(
                energy_at(line, f) > 5. * energy_at(line, f + 22.),
                "{kind} note {i}"
            );
        }
        let mut root = action(0.05);
        root.note = Some(0);
        scene.hits.push(root);
        let chord = dry(&scene);
        let line = &chord[scene.frame(0.06)..scene.frame(0.48)];
        for semi in [offsets[0], offsets[offsets.len() - 1]] {
            let f = 330. * 2f32.powf(semi as f32 / 12.);
            assert!(energy_at(line, f) > 0.002, "Missing chord member");
        }
    }
}

#[test]
fn dry_water_intervals_and_independent_geometry_delay() {
    let mut scene = fixture("tank", 1.8, 1.5);
    let wave = dry(&scene);
    assert_eq!(wave, dry(&scene));
    assert_eq!(peak(&wave[..scene.frame(0.05)]), 0.);
    assert_eq!(peak(&wave[scene.frame(0.81)..scene.frame(1.)]), 0.);
    scene.parts[0].outlet = Some(Outlet {
        fall: 0.1962,
        ..Outlet::default()
    });
    let splash = dry(&scene);
    let arrival = scene.frame(0.05 + 48. / 240.);
    assert_eq!(&wave[..arrival], &splash[..arrival]);
    assert_ne!(
        &wave[arrival..arrival + 1024],
        &splash[arrival..arrival + 1024]
    );
    assert_eq!(peak(&splash[scene.frame(0.91)..scene.frame(1.)]), 0.);
    scene.parts[0].outlet = None;
    for row in scene.water[0].rows.as_chunks_mut::<3>().0 {
        row[0] = 1700.;
    }
    let empty = dry(&scene);
    assert!(
        wave.iter()
            .zip(&empty)
            .any(|(x, y)| (x[0] - y[0]).abs() > 0.001)
    );
    for row in scene.water[0].rows.as_chunks_mut::<3>().0 {
        row[1] = 0.;
    }
    assert_eq!(peak(&dry(&scene)), 0.);
    scene.water[0].rows[5] = 75.;
    assert!(peak(&dry(&scene)) > 0.0001);
}

#[test]
fn current_alone_cannot_spin_a_motor_or_move_a_piston() {
    for kind in ["motor", "solenoid"] {
        let mut s = fixture(kind, 0.58, 1.);
        assert!(peak(&dry(&s)) > 0.001);
        moving(&mut s, false);
        assert_eq!(peak(&dry(&s)), 0.);
        moving(&mut s, true);
        s.circuit[0].rows.truncate(4);
        assert_eq!(peak(&dry(&s)), 0.);
    }
}

#[test]
fn electrical_edges_use_the_sparse_solver_clock_even_between_pose_samples() {
    let mut s = fixture("buzzer", 1., 0.75);
    s.hz = 360.;
    s.parts[0].tune.insert("pitch".into(), 562.);
    s.circuit[0].rows = vec![
        0., 0., 0., 0., 25., 49., 5765., 10000., 111., 0., 0., 0., 241., 39., 4368., 8100., 318.,
        0., 0., 0.,
    ];
    let i = s.frame(25. / 360.);
    let j = s.frame(241. / 360.);
    let wave = dry(&s);
    assert_eq!(peak(&wave[..i]), 0.);
    assert!(peak(&wave[i..i + 2]) > 1e-6);
    assert!(energy_at(&wave[i..i + 12000], 562.) > 0.008);
    assert_eq!(peak(&wave[s.frame(0.48)..j]), 0.);
    assert!(peak(&wave[j..j + 2]) > 1e-6);
}

#[test]
fn a_replay_restarts_the_bell_without_leaking_the_previous_direct_voice() {
    use crate::clock::{Sound, Span, Timing};
    let mut scene = fixture("bell", 1., 1.);
    scene.timing = Some(Timing {
        sound: Sound::Natural,
        duration: 1.4,
        spans: vec![
            Span {
                start: 0.,
                end: 0.4,
                from: 0.,
                to: 0.4,
            },
            Span {
                start: 0.4,
                end: 1.4,
                from: 0.,
                to: 1.,
            },
        ],
    });
    let wave = dry(&scene);
    assert!(peak(&wave[samples(0.2)..samples(0.39)]) > 1e-5);
    assert_eq!(peak(&wave[samples(0.4)..samples(0.45)]), 0.);
    assert!(peak(&wave[samples(0.45)..samples(0.45) + 2]) > 1e-5);
}

#[test]
fn a_sustained_whistle_has_a_clear_onset_and_a_quieter_steady_tone() {
    let mut scene = fixture("whistle", 0.4, 0.25);
    // Isolate the whistle while retaining its calibrated source poses.
    let mut mix = Mix::new(&scene);
    let first = &scene.hits[0];
    let event = Event {
        h: first,
        start: scene.frame(first.t),
        until: scene.len(),
        seed: 1,
    };
    air::play(&scene, &mut mix, &scene.parts[0], Some(&event));
    let a = rms(&mix.direct[scene.frame(0.06)..scene.frame(0.082)]);
    let b = rms(&mix.direct[scene.frame(0.22)..scene.frame(0.28)]);
    assert!(a > b * 1.6 && b > 0.001);
    scene.hits.clear();
    let mut mix = Mix::new(&scene);
    air::play(&scene, &mut mix, &scene.parts[0], None);
    assert_eq!(peak(&mix.direct), 0.);
}

#[test]
fn no_air_from_an_immobile_rotor_even_with_a_stale_signal() {
    for kind in ["fan", "whistle", "blower", "bellows"] {
        let mut s = fixture(kind, 0.85, 1.);
        let wave = dry(&s);
        assert_eq!(peak(&wave[..s.frame(0.05)]), 0.);
        assert!(peak(&wave) > 0.001);
        assert_eq!(peak(&wave[s.frame(0.66)..]), 0.);
        moving(&mut s, false);
        assert_eq!(peak(&dry(&s)), 0.);
    }
}

#[test]
fn obstructed_cards_are_silent_until_seated() {
    let mut scene = fixture("sign", 0.47, 1.);
    let yaw: f32 = -1.43;
    scene.parts[0].yaw = yaw;
    let (a, b) = (yaw * 0.5).sin_cos();
    for seated in [false, true] {
        let mut samples = Vec::new();
        for j in 0..scene.ticks() {
            let radians = if seated && j >= 15 { PI } else { PI - 0.09 };
            let (s, c) = (radians * 0.5).sin_cos();
            samples.extend([0., 0.2, 0., s * b, c * a, -s * a, c * b]);
        }
        scene.prepare(samples).unwrap();
        let wave = dry(&scene);
        assert_eq!(peak(&wave[..scene.frame(0.25)]), 0.);
        assert_eq!(peak(&wave[scene.frame(0.25)..]) > 0.01, seated);
    }
}

#[test]
fn pose_triggers_follow_the_physical_action_independently_of_the_marker() {
    let mut s = fixture("sign", 0.47, 1.);
    s.hits.clear();
    let wave = dry(&s);
    assert_eq!(peak(&wave[..s.frame(0.12)]), 0.);
    assert!(peak(&wave[s.frame(0.12)..s.frame(0.19)]) > 0.01);
    let mut jack = fixture("jackbox", 0.72, 1.);
    let opening = dry(&jack);
    let before = jack.frame(0.174);
    jack.parts[0].tune.insert("spring".into(), 0.);
    let latch = dry(&jack);
    assert_eq!(opening[..before], latch[..before]);
    assert_eq!(peak(&latch[jack.frame(0.29)..]), 0.);
    assert!(peak(&opening[jack.frame(0.29)..]) > 0.001);
}

#[test]
fn eighty_thousand_coincident_records_keep_both_real_strikers_once() {
    let mut scene = fixture("bell", 0.4, 1.);
    scene.parts.push(part("another-ball", "marble"));
    moving(&mut scene, false);
    let one = dry(&scene);
    let mut b = scene.hits[0].clone();
    b.b = "another-ball".to_owned();
    scene.hits.push(b);
    let two = dry(&scene);
    let tail = scene.frame(0.21);
    assert!(rms(&two[tail..]) > 1.8 * rms(&one[tail..]));
    scene.hits = scene.hits.iter().cycle().take(80_000).cloned().collect();
    assert_eq!(dry(&scene), two);
}

#[test]
fn dense_releases_are_repeatable_and_short_final_attacks_stay_in_bounds() {
    let mut s = fixture("escapement", 0.81, 1.);
    s.hits = (0..96).map(|i| action((i as f64 + 1.) / 120.)).collect();
    let wave = dry(&s);
    assert_eq!(wave, dry(&s));
    assert!(peak(&wave) > 0.02);
    for line in SIGNALS.lines() {
        let kind = line.split('\t').next().unwrap();
        let mut scene = fixture(kind, 0.085, 2.);
        scene.hits[0].t = 0.085 - 2. / 48000.;
        assert!(peak(&dry(&scene)) < 1.);
    }
}
