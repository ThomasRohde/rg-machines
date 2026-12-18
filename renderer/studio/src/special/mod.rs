//! Recorded excitations with more information than a contact impulse.
//! Schedule excitation from the original recording. Natural notes ring in
//! acoustic seconds. Physical playback follows the mapped source waveform.

use crate::dsp::{Rng, seed};
use crate::{Hit, Mix, Part, RATE, Scene};

mod actions;
mod air;
mod circuit;
mod exciter;
mod score;
#[cfg(test)]
mod tests;
mod water;

const SIGNALS: &str = include_str!("signals.tsv");

fn route(kind: &str) -> Option<&'static str> {
    SIGNALS.lines().find_map(|line| {
        let (key, rest) = line.split_once('\t')?;
        (key == kind).then(|| rest.split_once('\t').unwrap().0)
    })
}

fn tune(p: &Part, key: &str, fallback: f32) -> f32 {
    p.tune.get(key).copied().unwrap_or(fallback)
}

fn samples(seconds: f32) -> usize {
    (RATE * seconds).round() as usize
}

/// Seed the body independently from individual gestures. Adding an unrelated
/// impact to a take cannot retune an instrument or change a latch's character.
#[derive(Clone, Copy)]
struct Event<'a> {
    h: &'a Hit,
    start: usize,
    until: usize,
    seed: u32,
}

impl Event<'_> {
    fn rng(self) -> Rng {
        Rng::new(self.seed)
    }
}

/// A short edit can end during an attack. Limit working memory to the part
/// of each sound that can be heard, with the whole-take fade left to mastering.
fn voice(scene: &Scene, start: usize, seconds: f32) -> Vec<f32> {
    vec![0.; samples(seconds).min(scene.len().saturating_sub(start))]
}

pub(crate) fn render(scene: &Scene, bank: &crate::body::Bank, mix: &mut Mix) {
    // Group by physical emitter. A bell or tone bar may be on either side of
    // the recorded contact. Protocol signals always name the emitter first.
    let mut groups = vec![Vec::new(); scene.parts.len()];
    for h in &scene.hits {
        let id = match h.kind.as_str() {
            "signal" => &h.a,
            "bell" | "chime" => {
                if scene.part(&h.a).is_some_and(|p| p.kind == h.kind) {
                    &h.a
                } else {
                    &h.b
                }
            }
            _ => continue,
        };
        let start = scene.frame(h.t);
        if start >= scene.len() {
            continue;
        }
        let Some(&i) = scene.indexes.get(id) else {
            continue;
        };
        let stamp = h.t.to_bits();
        groups[i].push(Event {
            h,
            start,
            until: scene.len(),
            seed: scene.seed
                ^ seed(id)
                ^ stamp as u32
                ^ (stamp >> 32) as u32
                ^ h.note.unwrap_or(0).wrapping_mul(0x9e3779b9),
        });
    }

    for (p, events) in scene.parts.iter().zip(groups) {
        let kind = p.kind.as_str();
        let mode = if matches!(kind, "bell" | "chime") {
            Some("instrument")
        } else {
            route(kind)
        };
        match mode {
            Some("instrument") => score::play(scene, bank, mix, p, &events),
            Some("pulse") => actions::trigger(scene, mix, p, &events),
            Some("pose") => match kind {
                "jackbox" => actions::jack(scene, mix, p, events.first()),
                "sign" => actions::sign(scene, mix, p),
                _ => air::play(scene, mix, p, events.first()),
            },
            Some("air") => air::play(scene, mix, p, events.first()),
            Some("circuit") => circuit::play(scene, mix, p),
            Some("water") => water::play(scene, mix, p, events.first()),
            // Sensor indications and routing milestones add no acoustic
            // energy. Contacts and ordinary dry motion have their own buses.
            Some("passive" | "motion" | "contact") | None => {}
            _ => unreachable!("checked signal route"),
        }
    }
}
