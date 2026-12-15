//! Isolate moving sound from impact events, room tails and ambience.
use rg_studio::{Hit, Mix, Part, Scene, Stereo, View, body::Bank, rolling};
use std::f32::consts::TAU;

fn motion(rolls: bool, ballistic: bool, finish: &str, seed: u32) -> Vec<Stereo> {
    path(rolls, ballistic, finish, seed, None, 0.75)
}

fn path(
    rolls: bool,
    ballistic: bool,
    finish: &str,
    seed: u32,
    ramp: Option<&str>,
    speed: f32,
) -> Vec<Stereo> {
    let part = Part {
        kind: if rolls { "marble" } else { "weight" }.into(),
        id: "probe".into(),
        mass: 0.06,
        length: 0.036,
        width: 0.036,
        height: 0.036,
        material: finish.into(),
        motion: "dynamic".into(),
        rolls,
        ..Part::default()
    };
    let mut scene = Scene {
        duration: 1.,
        fps: 120,
        speed: 1.,
        hz: 240.,
        seed,
        parts: vec![part],
        keys: vec!["probe:0".into()],
        ..Scene::default()
    };
    if let Some(material) = ramp {
        scene.parts.push(Part {
            kind: "ramp".into(),
            id: "track".into(),
            material: material.into(),
            mass: 0.05,
            length: 1.75,
            width: 0.071,
            height: 0.107,
            motion: "fixed".into(),
            ..Part::default()
        });
    }
    if rolls {
        // Even a stale observation must not maintain a rolling bed when
        // motion is completely stationary or ballistic between bounces.
        for k in 0..15 {
            let t = k as f64 / 15.;
            scene.hits.push(Hit {
                a: "probe".into(),
                kind: "roll".into(),
                t,
                b: if ramp.is_some() {
                    "track".into()
                } else {
                    String::new()
                },
                impulse: 0.06 * speed,
                ..Hit::default()
            });
        }
    }
    let mut samples = Vec::new();
    for i in 0..scene.ticks() {
        let t = i as f32 / 120.;
        let x = speed * t.min(0.65);
        let y = if ballistic {
            6.5 - 4.905 * t * t
        } else if ramp.is_some() {
            0.125
        } else {
            0.018
        };
        let (s, c) = if rolls {
            (-x / 0.036).sin_cos()
        } else {
            (0., 1.)
        };
        samples.extend_from_slice(&[x, y, 0., 0., 0., s, c]);
    }
    scene.prepare(samples).unwrap();
    let mut mix = Mix::new(&scene);
    rolling::render(&scene, &Bank::new(&scene), &mut mix);
    mix.finish()
}

#[test]
fn continuous_rolling_and_sliding_require_support_and_stop_at_rest() {
    for (roll, finish) in [(true, "glass"), (true, "steel"), (false, "brass")] {
        let path = motion(roll, false, finish, 701);
        assert!(path[35000..].iter().all(|v| *v == [0., 0.]));
        for section in path[2200..29000].chunks(480) {
            assert!(section.iter().flatten().any(|v| v.abs() > 0.00001));
        }
        let air = motion(roll, true, finish, 701);
        // Exclude the end observations and the artificial sharp change in X.
        assert!(air[1500..27000].iter().all(|v| *v == [0., 0.]));
        assert_eq!(path, motion(roll, false, finish, 701));
        assert_ne!(path, motion(roll, false, finish, 702));
    }
    assert_ne!(
        motion(true, false, "steel", 701),
        motion(true, false, "glass", 701)
    );
}

#[test]
fn marble_on_wood_preserves_motion_without_wind_like_bass() {
    use rg_studio::dsp::{Low, lp};

    // Measure the contact in isolation. Keep a little board weight while
    // rejecting the continuous bass wash of the old displacement response.
    let measure = |path: &[Stereo]| {
        let (mut first, mut second) = (Low::default(), Low::default());
        let k = lp(450.);
        let (mut total, mut rumble) = (0., 0.);
        for [left, right] in &path[2400..28800] {
            let mono = (left + right) * 0.5;
            let filtered = second.tick(first.tick(mono, k), k);
            rumble += filtered * filtered;
            total += mono * mono;
        }
        assert!(total > 1e-5);
        assert!(rumble < 0.14 * total, "excess low end: {}", rumble / total);
        total
    };
    for (ball, board) in [("glass", "maple"), ("steel", "walnut"), ("maple", "red")] {
        let run = |v, seed| path(true, false, ball, seed, Some(board), v);
        let slow = run(0.13, 41);
        let fast = run(1.05, 41);
        assert!(measure(&fast) > 3. * measure(&slow));
        assert_eq!(fast, run(1.05, 41));
        assert_ne!(fast, run(1.05, 42));
        assert!(fast[35000..].iter().all(|v| *v == [0.; 2]));
        let air = path(true, true, ball, 41, Some(board), 0.75);
        assert!(air[1500..27000].iter().all(|v| *v == [0.; 2]));
    }
    let glass = path(true, false, "glass", 41, Some("maple"), 0.75);
    assert_ne!(glass, path(true, false, "steel", 41, Some("maple"), 0.75));
    assert_ne!(glass, path(true, false, "glass", 41, Some("walnut"), 0.75));
}

#[test]
fn a_reverse_camera_cut_must_preserve_pitch_the_attack_and_the_room_tail() {
    let left = View {
        eye: [-2., 1., 0.],
        target: [0.; 3],
        fov: 60.,
    };
    let right = View {
        eye: [2., 0.2, 0.],
        target: [0.; 3],
        fov: 24.,
    };
    let mut scene = Scene {
        duration: 1.,
        fps: 60,
        hz: 240.,
        speed: 1.,
        camera: (0..31).map(|i| if i < 8 { left } else { right }).collect(),
        ..Scene::default()
    };
    let wave = (0..24000)
        .map(|i| (TAU * 440. * i as f32 / 48000. + 0.5).sin() * 0.1)
        .collect::<Vec<_>>();
    let record = |s: &Scene| {
        let mut mix = Mix::new(s);
        mix.add(960, [0., 0.06, 0.3], &wave);
        mix.finish()
    };
    let cut = record(&scene);
    assert_eq!(cut.iter().position(|v| *v != [0.; 2]), Some(960));
    for channel in 0..2 {
        let active = &cut[960..24960];
        let count = active
            .windows(2)
            .filter(|x| x[0][channel] <= 0. && x[1][channel] > 0.)
            .count();
        assert_eq!(count, 220);
        assert!(
            active
                .windows(2)
                .all(|x| (x[1][channel] - x[0][channel]).abs() < 0.009)
        );
    }
    scene.camera.fill(left);
    assert_ne!(cut, record(&scene));
    scene.room = 1.;
    let table = record(&scene);
    scene.environment = "room".into();
    let room = record(&scene);
    let tail = |x: &[Stereo]| x[31000..38000].iter().flatten().map(|v| v * v).sum::<f32>();
    assert_eq!(tail(&cut), 0.);
    assert!(tail(&table) > 0.);
    assert!(tail(&room) > tail(&table));
}
