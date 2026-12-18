use crate::RATE;
use anyhow::{Result, ensure};
use serde::Deserialize;
use std::collections::BTreeMap;

pub type Point = [f32; 3];
pub type Rotation = [f32; 4];

#[derive(Default, Deserialize)]
pub struct Scene {
    pub duration: f64,
    pub timing: Option<crate::clock::Timing>,
    pub speed: f64,
    pub hz: f64,
    pub fps: u32,
    pub seed: u32,
    pub parts: Vec<Part>,
    pub keys: Vec<String>,
    pub hits: Vec<Hit>,
    pub water: Vec<Trace>,
    pub circuit: Vec<Trace>,
    pub camera: Vec<View>,
    pub environment: String,
    pub room: f32,
    pub ambience: f32,
    pub space: String,
    #[serde(skip)]
    pub samples: Vec<f32>,
    #[serde(skip)]
    pub indexes: BTreeMap<String, usize>,
    #[serde(skip)]
    pub tracks: BTreeMap<String, Vec<usize>>,
}
#[derive(Default, Deserialize)]
pub struct Part {
    pub id: String,
    pub kind: String,
    pub material: String,
    pub pos: Point,
    pub yaw: f32,
    pub mass: f32,
    pub friction: f32,
    pub bounce: f32,
    pub length: f32,
    pub height: f32,
    pub width: f32,
    pub angle: f32,
    pub count: u32,
    pub spacing: f32,
    pub pivot: f32,
    pub bend: f32,
    pub profile: Option<String>,
    #[serde(default)]
    pub tune: BTreeMap<String, f32>,
    pub pitch: Option<f32>,
    pub outlet: Option<Outlet>,
    pub ends: Option<[Option<Eyelet>; 2]>,
    #[serde(default)]
    pub beds: Vec<Bed>,
    pub rolls: bool,
    pub motion: String,
}

#[derive(Default, Deserialize)]
pub struct Bed {
    pub local: Point,
    pub half: Point,
    pub rotation: Rotation,
}
#[derive(Default, Deserialize)]
pub struct Eyelet {
    pub part: String,
    pub body: String,
    pub local: Point,
    /// The absolute position for eyelets on fixed assemblies.
    pub fixed: Option<Point>,
}

#[derive(Default, Deserialize)]
pub struct Outlet {
    pub to: Option<String>,
    pub fall: f32,
    pub pos: Point,
}
#[derive(Default, Deserialize)]
pub struct Trace {
    pub id: String,
    pub rows: Vec<f64>,
}
#[derive(Default, Deserialize, Clone, Copy)]
pub struct View {
    pub eye: Point,
    pub target: Point,
    pub fov: f32,
}
#[derive(Default, Deserialize, Clone)]
pub struct Hit {
    pub t: f64,
    pub a: String,
    pub b: String,
    pub pos: Point,
    pub impulse: f32,
    #[serde(rename = "type")]
    pub kind: String,
    pub note: Option<u32>,
    pub result: Option<String>,
}

impl Scene {
    // Source synthesis stays on the legacy take clock. Directed edits pass
    // through Mix before spatialisation, room reflections and mastering.
    pub fn frame(&self, t: f64) -> usize {
        (t * RATE as f64 / self.speed).round() as usize
    }
    pub fn len(&self) -> usize {
        (self.duration * RATE as f64 / self.speed).ceil() as usize
    }
    pub fn output_len(&self) -> usize {
        self.timing.as_ref().map_or_else(
            || self.len(),
            |map| (map.duration * RATE as f64).ceil() as usize,
        )
    }
    pub fn natural(&self) -> bool {
        self.timing
            .as_ref()
            .is_some_and(|map| map.sound == crate::clock::Sound::Natural)
    }
    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
    pub fn ticks(&self) -> usize {
        (self.duration * self.fps as f64).round() as usize + 1
    }
    pub fn part(&self, id: &str) -> Option<&Part> {
        if id.is_empty() {
            return None;
        }
        if self.indexes.is_empty() {
            self.parts.iter().find(|p| p.id == id)
        } else {
            self.indexes.get(id).map(|i| &self.parts[*i])
        }
    }
    pub fn pose(&self, index: usize, tick: usize) -> (Point, Rotation) {
        let offset = (tick.min(self.ticks() - 1) * self.keys.len() + index) * 7;
        let a = &self.samples[offset..offset + 7];
        ([a[0], a[1], a[2]], [a[3], a[4], a[5], a[6]])
    }
    pub fn at(&self, index: usize, t: f64) -> Point {
        let at = t.max(0.) * self.fps as f64;
        let tick = at as usize;
        lerp(
            self.pose(index, tick).0,
            self.pose(index, tick + 1).0,
            at.fract() as f32,
        )
    }
    pub fn position(&self, id: &str, t: f64) -> Point {
        if let Some(i) = self.tracks.get(id).and_then(|v| v.first()) {
            return self.at(*i, t);
        }
        self.part(id)
            .map_or([0.; 3], |p| add(p.pos, [0., p.height * 0.5, 0.]))
    }
    pub fn prepare(&mut self, samples: Vec<f32>) -> Result<()> {
        ensure!(
            (0.01..=60.1).contains(&self.duration)
                && [0.25, 0.5, 0.75, 1., 1.5, 2.].contains(&self.speed)
                && (1..=240).contains(&self.fps)
                && (self.fps as f64..=1000.).contains(&self.hz),
            "Invalid Studio clock"
        );
        ensure!(
            self.parts.len() <= 192
                && self.hits.len() <= 80_000
                && self.keys.len() <= 512
                && self.camera.len() <= 8000
                && (0.0..=1.).contains(&self.room)
                && (0.0..=1.).contains(&self.ambience),
            "Invalid Studio score"
        );
        ensure!(
            samples.len() == self.ticks() * self.keys.len() * 7
                && samples.iter().all(|v| v.is_finite() && v.abs() <= 50000.),
            "Invalid recorded Studio poses"
        );
        if let Some(map) = &self.timing {
            // The archive reader checks replay boundaries against camera cuts.
            ensure!(self.speed == 1., "Directed sound uses film seconds");
            map.validate(self.duration, |_| true)?;
        }
        self.samples = samples;
        self.indexes.clear();
        self.tracks.clear();
        for (i, p) in self.parts.iter().enumerate() {
            ensure!(
                !p.id.is_empty()
                    && self.indexes.insert(p.id.clone(), i).is_none()
                    && p.mass > 0.
                    && p.width > 0.
                    && p.length > 0.,
                "Invalid Studio part"
            );
        }
        for (i, key) in self.keys.iter().enumerate() {
            let id = key.split_once(':').map_or(key.as_str(), |k| k.0);
            ensure!(self.indexes.contains_key(id), "Unknown Studio body");
            self.tracks.entry(id.to_owned()).or_default().push(i);
        }
        let mut last = 0.;
        for h in &self.hits {
            ensure!(
                h.t >= last
                    && h.t <= self.duration + 0.001
                    && self.part(&h.a).is_some()
                    && (h.b.is_empty() || self.part(&h.b).is_some())
                    && h.impulse >= 0.,
                "Invalid Studio event"
            );
            last = h.t;
        }
        for (streams, stride) in [(&self.water, 3), (&self.circuit, 4)] {
            ensure!(
                streams.len() <= self.parts.len()
                    && streams.iter().all(|trace| self.part(&trace.id).is_some()
                        && !trace.rows.is_empty()
                        && trace.rows.len() % stride == 0),
                "Invalid Studio trace"
            );
        }
        Ok(())
    }
}

#[inline]
pub fn add(a: Point, b: Point) -> Point {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
#[inline]
pub fn sub(a: Point, b: Point) -> Point {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
#[inline]
pub fn mul(a: Point, f: f32) -> Point {
    [a[0] * f, a[1] * f, a[2] * f]
}
#[inline]
pub fn dot(a: Point, b: Point) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline]
pub fn norm(a: Point) -> f32 {
    dot(a, a).sqrt()
}
#[inline]
pub fn lerp(a: Point, b: Point, f: f32) -> Point {
    add(a, mul(sub(b, a), f))
}
pub fn cross(a: Point, b: Point) -> Point {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
pub fn rotate(q: Rotation, p: Point) -> Point {
    let v = [q[0], q[1], q[2]];
    let u = mul(cross(v, p), 2.);
    add(p, add(mul(u, q[3]), cross(v, u)))
}
/// Smallest relative angle. Chord length is well conditioned near rest
/// where acos(dot) with Float32 inputs can invent audible axle jitter.
pub fn angle(a: Rotation, b: Rotation) -> f32 {
    let mut same = 0.;
    let mut opposite = 0.;
    for i in 0..4 {
        same += (a[i] - b[i]).powi(2);
        opposite += (a[i] + b[i]).powi(2);
    }
    4. * (same.min(opposite).sqrt() * 0.5).min(1.).asin()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_drift() {
        for speed in [0.25, 0.5, 0.75, 1., 1.5, 2.] {
            let s = Scene {
                duration: 59.98333333333,
                speed,
                ..Default::default()
            };
            for tick in 0..14396 {
                let t = tick as f64 / 240.;
                assert!((s.frame(t) as f64 - t * 48000. / speed).abs() <= 0.50000001);
            }
            assert_eq!(s.len(), (s.duration * 48000. / speed).ceil() as usize);
        }
    }
    #[test]
    fn sign_flip_is_silent() {
        assert_eq!(angle([0., 0., 0., 1.], [0., 0., 0., -1.]), 0.);
    }
}
