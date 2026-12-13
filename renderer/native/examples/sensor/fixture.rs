use serde::Deserialize;

#[derive(Deserialize)]
pub(super) struct Card {
    pub(super) name: String,
    pub(super) y: u32,
    pub(super) width: f32,
    pub(super) height: f32,
    pub(super) profile: Vec<f64>,
}
#[derive(Deserialize)]
pub(super) struct Fixture {
    pub(super) blender: String,
    pub(super) cards: Vec<Card>,
}

pub(super) fn stats(profile: &[f64]) -> (f64, f64, f64) {
    let mass = profile.iter().sum::<f64>();
    let moment = |n, offset: f64| {
        profile
            .iter()
            .enumerate()
            .map(|(i, f)| f * (i as f64 - 63.5 - offset).powi(n))
            .sum::<f64>()
            / mass
    };
    let center = moment(1, 0.);
    (mass, center, moment(2, center).sqrt())
}
