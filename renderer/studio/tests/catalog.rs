//! The workshop test constructs these exact samples, including the authored
//! material, dimensions and tuning overrides for each available combination.
use rg_studio::{Hit, Mix, Part, Scene, body::Bank, impact};
use serde_json::{Value, json};
use std::collections::BTreeSet;

#[test]
fn every_concrete_workshop_choice_has_a_finite_timed_contact() {
    let report: Value = serde_json::from_str(include_str!("../coverage.json")).unwrap();
    let mut probes = BTreeSet::new();
    let mut families = BTreeSet::new();
    for family in report["entries"].as_array().unwrap() {
        let kind = family["kind"].as_str().unwrap();
        assert!(families.insert(kind));
        for v in family["presets"].as_array().unwrap() {
            let mut signatures = BTreeSet::new();
            for finish in v["finishes"].as_array().unwrap() {
                let key = format!("{kind}/{}/{}", v["id"], finish);
                assert!(probes.insert(key.clone()));
                let mut data = v["geometry"].clone();
                data["id"] = json!("probe");
                data["pos"] = json!([0., 0., 0.]);
                data["yaw"] = json!(0.);
                data["motion"] = family["motion"].clone();
                data["rolls"] = family["rolls"].clone();
                data["kind"] = family["kind"].clone();
                data["material"] = finish.clone();
                data["pitch"] = v["pitch"].clone();
                let part: Part =
                    serde_json::from_value(data).unwrap_or_else(|e| panic!("{key} {e}"));
                let mut s = Scene {
                    duration: 0.14,
                    fps: 60,
                    hz: 240.,
                    speed: 1.,
                    parts: vec![part],
                    ..Scene::default()
                };
                s.hits.push(Hit {
                    a: "probe".into(),
                    kind: "impact".into(),
                    impulse: 0.024,
                    t: 0.0125,
                    pos: [0.002, 0.01, 0.003],
                    ..Hit::default()
                });
                s.prepare(Vec::new()).unwrap();
                let bank = Bank::new(&s);
                let body = bank.get("probe");
                assert!(
                    body.hz > 0. && body.decay > 0. && body.ratios().len() >= 10,
                    "{key}"
                );
                assert_eq!(
                    body.profile.resonator,
                    family["resonator"].as_str().unwrap()
                );
                assert_eq!(
                    body.profile.motion,
                    family["continuous"]["model"].as_str().unwrap()
                );
                let mut mix = Mix::new(&s);
                impact::render(&s, &bank, &mut mix);
                let x = mix.finish();
                assert!(x.iter().flatten().all(|v| v.is_finite()), "{key}");
                assert!(x[..600].iter().flatten().all(|&v| v == 0.), "{key}");
                assert!(
                    x[600..630].iter().flatten().any(|v| v.abs() > 1e-6),
                    "{key}"
                );
                let signature = x[600..1100]
                    .iter()
                    .map(|p| p[0].to_bits())
                    .collect::<Vec<_>>();
                assert!(
                    signatures.insert(signature),
                    "Identical finish response for {key}"
                );
            }
        }
    }
    assert_eq!(families.len(), 130);
    assert_eq!(probes.len(), 411);
}
