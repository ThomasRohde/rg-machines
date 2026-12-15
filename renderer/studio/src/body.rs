//! The two checked tables are used by both the release inventory and DSP.
//! Values are design priors at nominal span. They are not measured IRs.
use crate::{
    Part, Scene,
    dsp::{Rng, seed},
};
use std::{collections::BTreeMap, sync::LazyLock};

#[derive(Debug, Clone, Copy)]
pub struct Material {
    pub hardness: f32,
    pub elasticity: f32,
    pub pitch: f32,
    pub sustain: f32,
    pub grain: f32,
    pub brightness: f32,
    pub radiation: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct Profile {
    pub construction: &'static str,
    pub resonator: &'static str,
    pub span: f32,
    pub hz: f32,
    pub t60: f32,
    pub motion: &'static str,
    pub drive: f32,
}

static MATERIALS: LazyLock<BTreeMap<&str, Material>> = LazyLock::new(|| {
    include_str!("../materials.tsv")
        .lines()
        .skip(1)
        .map(|row| {
            let mut cols = row.split('\t');
            let name = cols.next().unwrap();
            let mut field = || cols.next().unwrap().parse().unwrap();
            (
                name,
                Material {
                    hardness: field(),
                    elasticity: field(),
                    pitch: field(),
                    sustain: field(),
                    grain: field(),
                    brightness: field(),
                    radiation: field(),
                },
            )
        })
        .collect()
});
pub static PROFILES: LazyLock<BTreeMap<&str, Profile>> = LazyLock::new(|| {
    include_str!("../bodies.tsv")
        .lines()
        .skip(1)
        .map(|row| {
            let cols: Vec<_> = row.split('\t').collect();
            let number = |i: usize| cols[i].parse::<f32>().unwrap();
            (
                cols[0],
                Profile {
                    construction: cols[1],
                    resonator: cols[2],
                    span: number(3) / 1000.,
                    hz: number(4),
                    t60: number(5),
                    motion: cols[6],
                    drive: number(7),
                },
            )
        })
        .collect()
});

fn material(p: &Part, profile: Profile) -> Material {
    let finish = p.material.as_str();
    let core = match profile.construction {
        "finish" => finish,
        "wood" if matches!(finish, "red" | "ivory") => "maple",
        "wood" => finish,
        "metal" if matches!(finish, "steel" | "brass") => finish,
        "metal" => "steel",
        "shell" if finish == "maple" => "maple",
        "card" if p.kind == "confetti" && finish == "brass" => "brass",
        other => other,
    };
    let mut m = MATERIALS[core];
    // Paint and a support made from a different material affect the onset
    // and boundary loss more than the pitch of the substrate.
    if finish != core {
        let coat = MATERIALS[finish];
        let f = if matches!(core, "glass" | "fibre" | "rubber" | "foam") {
            0.055
        } else {
            0.19
        };
        m.hardness += f * (coat.hardness - m.hardness);
        m.grain += f * (coat.grain - m.grain);
        m.brightness += f * (coat.brightness - m.brightness);
        m.sustain *= if finish == "red" { 0.88 } else { 0.96 };
    }
    m
}

#[derive(Clone, Copy)]
pub struct Body {
    pub m: Material,
    pub profile: Profile,
    pub hz: f32,
    pub decay: f32,
    pub mass: f32,
    pub fixed: bool,
    pub mounted: f32,
    pub seed: u32,
}
impl Body {
    fn new(p: &Part, attached: bool) -> Self {
        let profile = PROFILES[p.kind.as_str()];
        let m = material(p, profile);
        let seed = seed(&p.id);
        let mut rng = Rng::new(seed);
        let span = match p.kind.as_str() {
            "domino" => p.height,
            "pendulum" | "pulley" | "tackle" | "drum" | "chime" => p.width,
            _ => p.length,
        };
        let size = (profile.span / span.max(0.001)).clamp(0.11, 6.);
        // Flexural bars are sensitive to length and section. Compact pieces
        // follow an inverse-size trend. Never pitch-shift on successive taps.
        let scale = match profile.resonator {
            "beam" | "plank" | "rail" => size.powf(1.37),
            "tile" if p.kind == "domino" => size.powf(1.49) * (p.length / 0.012).powf(0.56),
            "plate" | "vessel" | "hollow" => size.powf(0.87),
            "sphere" => size.powf(0.82),
            _ => size.powf(0.7),
        };
        let fixed = p.motion == "fixed";
        let mounted = if fixed {
            0.81
        } else if attached {
            0.68
        } else if p.motion != "dynamic" {
            0.48
        } else {
            0.
        };
        let hz = p
            .pitch
            .unwrap_or(profile.hz * m.pitch * scale * (1. + 0.011 * rng.noise()))
            .clamp(82., 9800.);
        let decay =
            (profile.t60 * m.sustain / size.powf(0.39) * (1. - mounted * 0.21)).clamp(0.012, 1.3);
        Self {
            m,
            profile,
            hz,
            decay,
            mass: p.mass,
            fixed,
            mounted,
            seed,
        }
    }
    pub fn bench(large: bool) -> Self {
        let m = MATERIALS[if large { "floor" } else { "spruce" }];
        let profile = Profile {
            construction: "bench",
            resonator: if large { "solid" } else { "plank" },
            span: 1.4,
            hz: if large { 154. } else { 221. },
            t60: if large { 0.09 } else { 0.173 },
            motion: "track",
            drive: 0.87,
        };
        Self {
            m,
            profile,
            hz: profile.hz,
            decay: profile.t60,
            mass: 10.,
            fixed: true,
            mounted: 1.,
            seed: 4825,
        }
    }
    pub fn ratios(&self) -> &'static [f32] {
        match self.profile.resonator {
            "sphere" => &[
                1., 1.053, 1.464, 1.755, 1.991, 2.053, 2.314, 2.62, 3.04, 3.417, 3.55, 3.95,
            ],
            "tile" => &[
                1., 1.372, 1.873, 2.316, 2.707, 3.08, 3.512, 4.14, 4.983, 5.208, 6.519, 7.127,
            ],
            "beam" => &[
                1., 2.734, 3.409, 5.312, 6.78, 8.48, 9.034, 10.96, 12.41, 13.07, 15.46, 18.05,
            ],
            "plank" => &[
                1., 1.781, 2.378, 2.864, 3.352, 4.776, 5.867, 6.044, 7.024, 8.687, 10.712, 13.842,
            ],
            "vessel" => &[
                1., 1.011, 1.589, 2.406, 2.434, 2.945, 3.523, 4.28, 4.332, 5.751, 7.15, 8.923,
            ],
            "frame" => &[
                1., 1.268, 1.572, 1.623, 1.823, 2.576, 3.522, 3.628, 4.873, 5.739, 6.25, 8.341,
            ],
            "sheet" => &[
                1., 1.593, 2.134, 2.298, 2.647, 2.916, 3.069, 3.637, 4.251, 4.813, 5.063, 6.37,
            ],
            "wire" => &[
                1., 2.032, 3.136, 4.161, 4.372, 5.689, 6.392, 7.682, 9.02, 10.541, 12.06, 14.55,
            ],
            "hollow" => &[
                0.579, 1., 1.462, 1.523, 2.347, 2.622, 3.691, 3.753, 4.822, 5.541, 6.871, 7.715,
            ],
            "rail" => &[
                1., 1.114, 1.986, 2.715, 3.796, 4.546, 5.816, 6.341, 7.399, 8.75, 10.972, 12.339,
            ],
            "plate" => &[
                1., 1.51, 1.934, 2.362, 2.657, 3.777, 3.818, 4.216, 5.512, 6.45, 7.973, 8.653,
            ],
            "solid" => &[
                1., 1.343, 1.932, 2.507, 2.733, 3.389, 3.693, 4.128, 4.481, 5.267, 6.748, 7.691,
            ],
            _ => unreachable!("unregistered body"),
        }
    }

    /// The same structural frequencies feed the impact and rubbing engines.
    pub fn mode(&self, i: usize) -> (f32, f32) {
        let ratio = self.ratios()[i];
        let colour = 1. + 0.009 * Rng::new(self.seed ^ (i as u32 * 329)).noise();
        let hz = self.hz * ratio * colour;
        let damping = 1. + (ratio - 1.).max(0.) * (0.46 - 0.27 * self.m.brightness);
        (hz, self.decay / damping)
    }
}
pub struct Bank<'a> {
    map: BTreeMap<&'a str, Body>,
    pub bench: Body,
}
impl<'a> Bank<'a> {
    pub fn new(s: &'a Scene) -> Self {
        let attached: std::collections::BTreeSet<_> = s
            .parts
            .iter()
            .flat_map(|p| p.ends.iter().flatten().flatten())
            .map(|e| e.part.as_str())
            .collect();
        let map = s
            .parts
            .iter()
            .map(|p| {
                (
                    p.id.as_str(),
                    Body::new(p, attached.contains(p.id.as_str())),
                )
            })
            .collect();
        Self {
            map,
            bench: Body::bench(s.space == "room"),
        }
    }
    pub fn get(&self, id: &str) -> Body {
        if id.is_empty() {
            self.bench
        } else {
            self.map[id]
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalog() {
        assert_eq!(PROFILES.len(), 130);
        for (k, p) in PROFILES.iter() {
            assert!(p.hz > 0. && p.t60 > 0. && p.span > 0.);
            for finish in [
                "ivory", "maple", "walnut", "red", "steel", "glass", "rubber", "brass",
            ] {
                let b = Body::new(
                    &Part {
                        kind: k.to_string(),
                        material: finish.to_owned(),
                        length: p.span,
                        height: p.span,
                        width: p.span,
                        ..Default::default()
                    },
                    false,
                );
                assert!(b.mode(0).0 < 20_000. && b.decay > 0.);
            }
        }
    }
}
