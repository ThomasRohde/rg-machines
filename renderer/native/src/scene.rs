//! Private adapter contract. The TypeScript side has already checked the film
//! container, take, shot coverage and audio. Never open a path from a movie.
use std::{
    fs,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, ensure};
use glam::{DVec3, Quat, Vec3};
use serde::Deserialize;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Cinematic,
    Production,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Space {
    Table,
    Room,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Marble,
    Ramp,
    Domino,
    Lever,
    Weight,
    Pendulum,
    Bell,
    Support,
    #[serde(other)]
    Workshop,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Tag {
    Pillar,
    Marble,
    Bob,
    Stand,
    Axis,
    Beam,
    Rod,
    Domino,
    Plank,
    Base,
    Support,
    Post,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[repr(u32)]
pub enum Finish {
    Maple,
    Walnut,
    Oak,
    Parquet,
    Ebony,
    End,
    Brass,
    BrassRim,
    Bronze,
    Steel,
    Glass,
    Ivory,
    Red,
    Rubber,
    Pip,
    Cobalt,
    Aqua,
    Milk,
    Plaster,
    Paint,
    Linen,
    Leaf,
    Soil,
    Blue,
    Ochre,
    Wine,
    Terracotta,
    Sky,
}
impl Finish {
    pub fn wood(self) -> bool {
        (self as u32) <= Self::End as u32
    }
}

#[derive(Debug, Deserialize)]
pub struct Gallery {
    pub back: f32,
    pub side: f32,
    pub step: f32,
}

#[derive(Debug, Deserialize)]
pub struct Surface {
    pub size: Vec3,
    pub pos: Vec3,
}

#[derive(Debug, Deserialize)]
pub struct Shape {
    pub tag: Tag,
    pub size: Vec3,
    pub pos: Vec3,
}
#[derive(Debug, Deserialize)]
pub struct Profile {
    pub points: Vec<[f32; 2]>,
    pub finish: Finish,
}
#[derive(Debug, Deserialize)]
pub struct Track {
    pub path: Vec<Vec3>,
    pub width: f32,
    pub thickness: f32,
    pub rail: f32,
    pub wall: f32,
}
#[derive(Debug, Deserialize)]
pub struct Body {
    pub key: String,
    pub index: Option<usize>,
    pub kind: Kind,
    pub material: Finish,
    pub pos: Vec3,
    pub rot: Quat,
    pub shapes: Vec<Shape>,
    pub profiles: Vec<Profile>,
    pub track: Option<Track>,
    pub dots: Option<[Vec<usize>; 2]>,
    pub sections: Option<Vec<Section>>,
}

#[derive(Debug, Deserialize)]
pub struct Section {
    pub finish: String,
    pub color: u32,
    pub roughness: f32,
    #[serde(default)]
    pub metalness: f32,
    pub vertices: usize,
    pub triangles: usize,
    pub flex: bool,
    #[serde(default)]
    pub instances: usize,
    #[serde(default)]
    pub porous: bool,
    pub topology: Option<Vec<[usize; 2]>>,
    pub emitter: Option<[u32; 2]>,
}
#[derive(Clone, Copy, Debug, Deserialize)]
pub struct View {
    pub eye: DVec3,
    pub target: DVec3,
    pub focus: f64,
    pub fov: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct Shot {
    pub t: f64,
    pub end: f64,
    pub fov: f64,
    pub frames: Vec<View>,
}

#[derive(Debug, Deserialize)]
pub struct Job {
    #[serde(skip)]
    pub mesh_file: PathBuf,
    pub contract: String,
    pub device: String,
    pub materials: PathBuf,
    pub mode: Mode,
    pub space: Space,
    pub scenery: bool,
    pub seed: u32,
    pub keys: Vec<String>,
    pub objects: Vec<Body>,
    #[serde(default)]
    pub lights: usize,
    pub surfaces: Vec<Surface>,
    pub gallery: Option<Gallery>,
    pub shots: Vec<Shot>,
    pub fps: f64,
    /// Source seconds and sample count stay independent of the edit.
    pub duration: f64,
    pub timing: Option<crate::clock::Timing>,
    pub speed: f64,
    pub width: u32,
    pub height: u32,
    pub rate: u32,
    pub shutter: f64,
    #[serde(default = "default_f_stop", rename = "fStop")]
    pub f_stop: f64,
    pub at: Option<f64>,
    #[serde(default = "default_threshold")]
    pub threshold: f32,
    pub exposure: f32,
    pub samples: u32,
    pub frames: Vec<u32>,
    #[serde(default)]
    pub exposures: Option<Vec<u32>>,
    #[serde(default)]
    pub diagnostic: Diagnostic,
    #[serde(default)]
    pub experiment: Experiment,
    #[serde(default)]
    pub denoiser: Denoising,
    #[serde(default, rename = "pixelFilter")]
    pub pixel_filter: PixelFilter,
}

#[derive(Clone, Copy, Debug, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[repr(u32)]
pub enum Diagnostic {
    #[default]
    Beauty,
    Material,
    Normal,
    Depth,
    Albedo,
    Variance,
    Visibility,
    Early,
    Late,
}

#[derive(Clone, Copy, Debug, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Experiment {
    #[default]
    Default,
    NoDenoise,
    Independent,
    Uniform,
    Fixed,
    Rebuild,
    Serial,
    Irradiance,
    Guides,
    Inlay,
    Optics,
    Limits,
    Reflection,
    Roulette,
    Single,
    Hold,
    Layered,
    Priority,
    Fine,
    Lean,
    EarlySer,
    Shadow,
    PigmentFine,
    PigmentPriority,
    PigmentQueue,
    PigmentHold,
    PigmentImpact,
    PigmentEarly,
    PigmentTemporal,
    PigmentCache,
    Microglass,
    GlassFilter,
    Regularized,
    Closed,
    ClosedGlass,
    ClosedSoft,
    ClosedAll,
    ClosedQueue,
    ClosedTemporal,
    ClosedFineQueue,
    ClosedFineTemporal,
    ClosedSoftQueue,
    ClosedSoftTemporal,
    ClosedSoftFineQueue,
    ClosedSoftFineTemporal,
    ClosedGlassQueue,
    ClosedGlassTemporal,
    ClosedGlassFineQueue,
    ClosedGlassFineTemporal,
    ClosedAllQueue,
    ClosedAllTemporal,
    ClosedAllFineQueue,
    ClosedAllFineTemporal,
    HoldBudgetQueue,
    SeparateQueue,
    ScrambleQueue,
    ScrambleTemporal,
    ScrambleSoftQueue,
    ScrambleSoftTemporal,
    ScrambleGlassQueue,
    ScrambleGlassTemporal,
    ScrambleAllQueue,
    ScrambleAllTemporal,
    Connect,
    ConnectAll,
    Unsplit,
    Balance,
    BalanceAll,
    Mixed,
    BalanceGlass,
    ViewGlass,
    ViewAll,
    ReciprocalGlass,
    ReciprocalAll,
    QuickQueue,
    QuickTemporal,
    FinishQueue,
    StudioQueue,
    StudioTemporal,
    Pigment,
    View,
    Spread,
    Temporal,
    Caustic,
    Grain,
    Panels,
    Packed,
    Compact,
    Ser,
    Regroup,
    Tiled,
    Joint,
    JointTiled,
    #[serde(rename = "regs-64")]
    Regs64,
    #[serde(rename = "regs-96")]
    Regs96,
    #[serde(rename = "regs-128")]
    Regs128,
    Wide,
    Narrow,
    #[serde(untagged)]
    Research(QueueProgram),
}

#[path = "../kernels/variants.rs"]
pub(crate) mod variants;

/// Schedule only. Changing the work split must leave the integral intact.
/// Joint and tiled instead change the samples and need a new quality check.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Schedule {
    #[default]
    Standard,
    Aligned,
    Sparse,
    Joint,
    Tiled,
    JointTiled,
    /// Separate direct solar estimator with a preselected sample count.
    Solar(u32),
}

impl Experiment {
    /// Mirrors the ray-generation ABI. Uniform and fixed both bypass
    /// material allocation. Only fixed disables variance-based stopping.
    #[cfg(feature = "optix")]
    pub(crate) fn adaptive(self) -> u32 {
        match self {
            Self::Fixed => 0,
            Self::Uniform => 2,
            _ => 1,
        }
    }

    #[cfg(any(test, feature = "optix"))]
    pub(crate) fn schedule(self) -> Schedule {
        match self {
            Self::Joint => Schedule::Joint,
            Self::Tiled => Schedule::Tiled,
            Self::JointTiled => Schedule::JointTiled,
            Self::Research(program) => program.schedule,
            _ => Schedule::Standard,
        }
    }
}

/// Assign zero to unmatchable samples at pack time. Values agree with
/// Window.pack in flow.h. A launch with value zero instead reads the slots.
#[repr(u32)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum HistoryMask {
    #[default]
    Pinhole = 1,
    Glass = 2,
    Optical = 3,
}

/// A reference to a compiled-in strategy, never a path or source from a job.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(try_from = "String")]
pub struct QueueProgram {
    slot: usize,
    schedule: Schedule,
    pub(crate) temporal: bool,
    pub(crate) mask: HistoryMask,
}

impl QueueProgram {
    pub fn name(self) -> &'static str {
        variants::QUEUES[self.slot].0
    }
}

impl TryFrom<String> for QueueProgram {
    type Error = &'static str;
    fn try_from(value: String) -> Result<Self, Self::Error> {
        let (prefix, mode) = value.rsplit_once('-').ok_or("Missing queue mode")?;
        let temporal = match mode {
            "queue" => false,
            "temporal" => true,
            _ => return Err("Invalid queue mode"),
        };
        let (prefix, mask) = match prefix.rsplit_once('-') {
            Some((stem, "guard")) => (stem, HistoryMask::Glass),
            Some((stem, "shield")) => (stem, HistoryMask::Optical),
            _ => (prefix, HistoryMask::Pinhole),
        };
        let (stem, schedule) = [
            ("-solar128", Schedule::Solar(128)),
            ("-solar512", Schedule::Solar(512)),
            ("-solar2048", Schedule::Solar(2048)),
            ("-solar4096", Schedule::Solar(4096)),
            ("-solar16384", Schedule::Solar(16384)),
            ("-solar65536", Schedule::Solar(65536)),
            ("-joint-tiled", Schedule::JointTiled),
            ("-tiled", Schedule::Tiled),
            ("-joint", Schedule::Joint),
            ("-aligned", Schedule::Aligned),
        ]
        .into_iter()
        .find_map(|(suffix, schedule)| {
            let stem = prefix.strip_suffix(suffix)?;
            match (stem, schedule) {
                (stem, Schedule::Solar(_))
                    if stem.starts_with("footprint-")
                        && variants::QUEUES.iter().any(|&(name, options)| {
                            name == stem && options.split(',').any(|flag| flag == "FOOTPRINT")
                        }) =>
                {
                    Some((stem, schedule))
                }
                (_, Schedule::Solar(_)) => None,
                ("footprint-film-sparse", Schedule::Aligned) => Some((stem, Schedule::Sparse)),
                ("film-mid" | "footprint-film" | "footprint-film-sparse", _) => {
                    Some((stem, schedule))
                }
                _ => None,
            }
        })
        .unwrap_or((prefix, Schedule::Standard));
        let slot = variants::QUEUES
            .iter()
            .position(|r| r.0 == stem)
            .ok_or("Unknown queue")?;
        if mask != HistoryMask::Pinhole {
            let flags = variants::QUEUES[slot].1;
            if !temporal
                || !matches!(schedule, Schedule::Solar(_))
                || !["METAL_EDGE", "OPTICAL_FLOOR"]
                    .iter()
                    .all(|required| flags.split(',').any(|f| f == *required))
            {
                return Err(
                    "History protection requires a solar temporal pass with full edge allocation",
                );
            }
        }
        Ok(Self {
            slot,
            mask,
            temporal,
            schedule,
        })
    }
}

#[cfg(test)]
mod queue_tests {
    use super::*;
    #[test]
    fn schedules_reuse_only_the_requested_program() {
        for stem in ["film-mid", "footprint-film", "footprint-film-sparse"] {
            for (choice, expected) in [
                (
                    "aligned",
                    if stem.ends_with("sparse") {
                        Schedule::Sparse
                    } else {
                        Schedule::Aligned
                    },
                ),
                ("joint", Schedule::Joint),
                ("tiled", Schedule::Tiled),
                ("joint-tiled", Schedule::JointTiled),
            ] {
                for mode in ["queue", "temporal"] {
                    let text = format!(r#""{stem}-{choice}-{mode}""#);
                    let value: Experiment = serde_json::from_str(&text).unwrap();
                    let Experiment::Research(p) = value else {
                        panic!("missing program")
                    };
                    assert_eq!(p.name(), stem);
                    assert_eq!(p.temporal, mode == "temporal");
                    assert_eq!(value.schedule(), expected);
                }
            }
        }
        for count in [128, 512, 2048, 4096, 16384, 65536] {
            for mode in ["queue", "temporal"] {
                let p = QueueProgram::try_from(format!("footprint-facing-solar{count}-{mode}"))
                    .unwrap();
                assert_eq!(p.name(), "footprint-facing");
                assert_eq!(p.schedule, Schedule::Solar(count));
                assert_eq!(p.temporal, mode == "temporal");
            }
        }
        for (suffix, mask) in [
            ("", HistoryMask::Pinhole),
            ("-guard", HistoryMask::Glass),
            ("-shield", HistoryMask::Optical),
        ] {
            let p =
                QueueProgram::try_from(format!("footprint-depth-hard-solar512{suffix}-temporal"))
                    .unwrap();
            assert!(p.temporal);
            assert_eq!(p.mask, mask);
            assert_eq!(p.schedule, Schedule::Solar(512));
            assert_eq!(p.name(), "footprint-depth-hard");
        }
        assert_eq!(Experiment::Joint.schedule(), Schedule::Joint);
        assert_eq!(Experiment::JointTiled.schedule(), Schedule::JointTiled);
    }

    #[test]
    fn only_listed_programs_are_selectable() {
        let mut keys = std::collections::BTreeSet::new();
        for (slot, &(name, _)) in variants::QUEUES.iter().enumerate() {
            assert!(keys.insert(name));
            for (mode, temporal) in [("queue", false), ("temporal", true)] {
                let text = format!(r#""{name}-{mode}""#);
                assert_eq!(
                    serde_json::from_str::<Experiment>(&text).unwrap(),
                    Experiment::Research(QueueProgram {
                        slot,
                        temporal,
                        mask: HistoryMask::Pinhole,
                        schedule: Schedule::Standard
                    })
                );
            }
        }
        for item in [
            "../weighted-queue",
            "weighted",
            "half-unknown",
            "angular-queue.bak",
            "near_angle-queue",
            "anything-temporal",
            "film-angular-aligned-queue",
            "film-mid-aligned-aligned-queue",
            "footprint-film-sparse-joint-aligned-queue",
            "half-joint-queue",
            "film-mid-solar128-queue",
            "footprint-facing-solar128-solar512-queue",
            "footprint-facing-solar256-queue",
            "footprint-facing-solar2048-joint-queue",
            "footprint-depth-hard-solar512-guard-queue",
            "footprint-depth-hard-shield-temporal",
            "footprint-depth-hard-solar512-guard-shield-temporal",
            "footprint-facing-solar512-shield-temporal",
            "film-mid-solar128-guard-temporal",
            "",
        ] {
            let text = serde_json::to_string(item).unwrap();
            assert!(serde_json::from_str::<Experiment>(&text).is_err());
        }
        assert_eq!(
            serde_json::from_str::<Experiment>(r#""closed-queue""#).unwrap(),
            Experiment::ClosedQueue
        );
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Denoising {
    #[default]
    Optix,
    Oidn,
    OidnFast,
    OidnBalanced,
    OidnQuick,
    OidnSpatial,
    Off,
}

#[derive(Clone, Copy, Debug, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum PixelFilter {
    #[default]
    BlackmanHarris,
    Box,
}

fn read_limited(path: &Path, limit: u64) -> Result<Vec<u8>> {
    let meta = fs::symlink_metadata(path).with_context(|| format!("reading {}", path.display()))?;
    ensure!(
        meta.is_file() && meta.len() <= limit,
        "Expected bounded regular file at {}",
        path.display()
    );
    Ok(fs::read(path)?)
}

pub struct Scene {
    pub job: Job,
    pub poses: Vec<[f32; 7]>,
}

impl Scene {
    pub fn load(path: &Path) -> Result<Self> {
        let mut job: Job = serde_json::from_slice(&read_limited(path, 32 << 20)?)
            .context("Invalid compiled scene JSON")?;
        job.mesh_file = path.with_extension("mesh");
        job.validate()?;
        let data = read_limited(&path.with_extension("f32"), 96 << 20)?;
        let ticks = (job.fps * job.duration).round() as usize;
        ensure!(
            data.len() == 28 * job.keys.len() * (ticks + 1),
            "Incorrect byte length for recorded poses"
        );
        let poses = data
            .as_chunks::<28>()
            .0
            .iter()
            .map(|p| {
                let item: [f32; 7] = std::array::from_fn(|i| {
                    f32::from_le_bytes(p[4 * i..4 * i + 4].try_into().unwrap())
                });
                ensure!(
                    item.iter().all(|v| v.is_finite())
                        && (0.95..1.05).contains(&item[3..].iter().map(|q| q * q).sum::<f32>()),
                    "Nonfinite or invalid recorded pose"
                );
                Ok(item)
            })
            .collect::<Result<_>>()?;
        Ok(Self { job, poses })
    }
}

impl Job {
    pub fn flex_count(&self) -> usize {
        self.objects
            .iter()
            .filter_map(|o| o.sections.as_ref())
            .flatten()
            .filter(|s| s.flex)
            .map(|s| s.vertices * s.instances.max(1))
            .sum()
    }

    pub fn validate(&self) -> Result<()> {
        // Each private staging revision includes all earlier streams.
        let reflector = self.contract == "rg-scene/6";
        let filament = reflector || self.contract == "rg-scene/5";
        let remesh = filament || self.contract == "rg-scene/4";
        let effects = remesh || self.contract == "rg-scene/3";
        ensure!(
            (effects || matches!(self.contract.as_str(), "rg-scene/1" | "rg-scene/2"))
                && self.device == "OPTIX",
            "Expected a supported RG scene on OptiX"
        );
        ensure!(
            (160..=7680).contains(&self.width)
                && self.width.is_multiple_of(32)
                && self.height == self.width * 9 / 16
                && (1..=4096).contains(&self.samples),
            "Invalid image settings"
        );
        ensure!(
            (1..=120).contains(&self.rate)
                && (0.0..=360.0).contains(&self.shutter)
                && (1.4..=64.0).contains(&self.f_stop)
                && (0.0..=1.0).contains(&self.threshold)
                && (-4.0..=4.0).contains(&self.exposure)
                && self.duration > 0.
                && self.duration <= 60.1
                && (1.0..=240.0).contains(&self.fps)
                && (0.25..=2.0).contains(&self.speed),
            "Invalid motion or exposure settings"
        );
        let duration = if let Some(map) = &self.timing {
            ensure!(self.speed == 1., "Directed shots use film seconds");
            map.validate(self.duration, |t| {
                self.shots.binary_search_by(|s| s.t.total_cmp(&t)).is_ok()
            })?;
            map.duration
        } else {
            self.duration
        };
        let count = (duration * f64::from(self.rate) / self.speed).ceil() as u32;
        ensure!(
            !self.frames.is_empty()
                && self.frames.len() <= count as usize
                && self.frames.iter().all(|&i| i < count)
                && self
                    .at
                    .is_none_or(|t| (0.0..=duration).contains(&t) && self.frames == [0]),
            "Invalid frame schedule"
        );
        ensure!(
            self.keys.len() <= 512
                && (1..=704).contains(&self.objects.len())
                && (!self.keys.is_empty()
                    || effects
                        && self
                            .objects
                            .iter()
                            .any(|o| o.sections.as_ref().is_some_and(|s| !s.is_empty())))
                && !self.surfaces.is_empty()
                && !self.shots.is_empty()
                && self.shots.len() <= 256,
            "Invalid body, surface or shot count"
        );
        if let Some(g) = &self.gallery {
            let floor = self.surfaces.last().unwrap();
            ensure!(
                self.space == Space::Room
                    && (0.03..=0.2).contains(&(g.step - floor.size.y))
                    && (0.8..=2.).contains(&(floor.pos.z - floor.size.z * 0.5 - g.back))
                    && (1.2..=2.).contains(&(g.side - floor.size.x * 0.5)),
                "Invalid workshop aisle"
            );
        }
        if let Some(keys) = &self.exposures {
            ensure!(
                keys.len() <= count as usize
                    && keys.windows(2).all(|w| w[0] < w[1])
                    && keys.iter().all(|&i| i < count)
                    && self.frames.iter().all(|i| keys.binary_search(i).is_ok()),
                "Invalid exposure schedule"
            );
        }
        let mut end = 0.;
        let mut total = 0;
        for s in &self.shots {
            total += s.frames.len();
            ensure!(
                s.t == end
                    && s.end > s.t
                    && (2.0..=120.0).contains(&s.fov)
                    && !s.frames.is_empty()
                    && total <= 16384
                    && s.frames.iter().all(|v| {
                        (0.0001..=200000.).contains(&v.focus)
                            && (2.0..=120.0).contains(&v.fov.unwrap_or(s.fov))
                            && v.eye.is_finite()
                            && v.target.is_finite()
                            && v.eye.distance(v.target) >= 0.0001
                    }),
                "Invalid shot coverage"
            );
            end = s.end;
        }
        ensure!(end == duration, "Incomplete edit");
        let mut seen = vec![false; self.keys.len()];
        ensure!(
            self.lights == 0 || effects && self.lights <= 512,
            "Invalid workshop light count"
        );
        let mut mesh_bytes = 0usize;
        let mut triangles = 0usize;
        for o in &self.objects {
            if let Some(sections) = &o.sections {
                ensure!(
                    (self.contract == "rg-scene/2" || effects)
                        && o.shapes.is_empty()
                        && o.profiles.is_empty()
                        && o.track.is_none(),
                    "Ambiguous workshop geometry"
                );
                for s in sections {
                    ensure!(
                        (1..=16_777_216).contains(&s.vertices)
                            && (1..=6_000_000).contains(&s.triangles)
                            && s.color <= 0xffffff
                            && (0.0..=1.0).contains(&s.roughness)
                            && (0.0..=1.0).contains(&s.metalness)
                            && !s.finish.is_empty(),
                        "Invalid workshop section"
                    );
                    ensure!(
                        s.instances == 0 || (effects && s.flex && s.instances <= 16384),
                        "Invalid workshop instances"
                    );
                    ensure!(
                        match s.emitter {
                            Some([slot, gain]) =>
                                ((filament && s.finish == "filament")
                                    || (reflector && s.finish == "reflector"))
                                    && (slot as usize) < self.lights
                                    && (1..=32767).contains(&gain)
                                    && !s.flex
                                    && !s.porous,
                            None => !matches!(s.finish.as_str(), "filament" | "reflector"),
                        },
                        "Invalid filament binding"
                    );
                    if let Some(topology) = &s.topology {
                        ensure!(
                            remesh
                                && s.flex
                                && s.instances == 0
                                && (s.finish == "liquid" || s.porous)
                                && s.vertices == 3 * s.triangles
                                && topology.len()
                                    == self.exposures.as_ref().unwrap_or(&self.frames).len()
                                && topology.iter().all(|&[v, f]| f <= s.triangles
                                    && (v == 0) == (f == 0)
                                    && v <= 3 * f),
                            "Invalid animated topology"
                        );
                    }
                    mesh_bytes += (s.vertices * 32 + s.triangles * 12) * s.instances.max(1);
                    triangles += s.triangles * s.instances.max(1);
                    ensure!(
                        mesh_bytes <= 512 << 20 && triangles <= 6_000_000,
                        "Workshop geometry budget exceeded"
                    );
                }
            } else {
                ensure!(o.kind != Kind::Workshop, "Missing workshop mesh");
            }
            if let Some(i) = o.index {
                ensure!(
                    self.keys.get(i) == Some(&o.key) && !seen[i],
                    "Invalid body binding for {}",
                    o.key
                );
                seen[i] = true;
            }
            ensure!(
                o.rot.is_finite()
                    && o.rot.length_squared() > 0.9
                    && o.pos.is_finite()
                    && o.shapes.len() <= 1024
                    && o.profiles.len() <= 12
                    && o.profiles
                        .iter()
                        .all(|p| (2..=128).contains(&p.points.len()))
                    && o.track
                        .as_ref()
                        .is_none_or(|t| (2..=4096).contains(&t.path.len())),
                "Invalid body geometry for {}",
                o.key
            );
        }
        ensure!(seen.iter().all(|s| *s), "Missing moving body");
        Ok(())
    }
}
fn default_f_stop() -> f64 {
    5.6
}

fn default_threshold() -> f32 {
    0.018
}
