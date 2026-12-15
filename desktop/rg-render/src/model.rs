use crate::{
    audio::{Acoustics, Preference, Track},
    engine::{Film, Request},
};
use anyhow::{Result, ensure};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub const THUMB_RATE: u32 = 12;
pub const THUMB_WIDTH: u32 = 768;
pub const CACHE_LIMIT: u64 = 1024 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum Quality {
    #[default]
    Production,
    Cinematic,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum Retain {
    #[default]
    Movie,
    Master,
    All,
}
impl Retain {
    pub fn label(self) -> &'static str {
        match self {
            Self::Movie => "Movie only",
            Self::Master => "Movie + ProRes master",
            Self::All => "Keep all frames & master",
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub quality: Quality,
    pub width: u32,
    pub fps: u32,
    pub exposure: f32,
    pub shutter: u32,
    pub audio: bool,
    // Keep the 1.1 'audio' field so previous profiles, including muted jobs,
    // retain their meaning. Studio is an explicit opt-in for each recording.
    pub studio: Acoustics,
    pub retain: Retain,
    pub blender: bool,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            quality: Quality::Production,
            width: 1920,
            fps: 24,
            exposure: 0.,
            shutter: 90,
            audio: true,
            studio: Acoustics::default(),
            retain: Retain::Movie,
            blender: false,
        }
    }
}
impl Settings {
    pub fn track(&self, film: &Film) -> Track {
        if self.audio && self.studio.enabled {
            Track::Studio
        } else if self.audio && film.audio {
            Track::Original
        } else {
            Track::Silent
        }
    }
    pub fn set_track(&mut self, track: Track) {
        self.audio = track != Track::Silent;
        self.studio.enabled = track == Track::Studio;
    }
    pub fn label(&self) -> &'static str {
        if self.blender {
            "Cycles"
        } else if self.quality == Quality::Production {
            "Production"
        } else {
            "Cinematic"
        }
    }
    pub fn resolution(&self) -> &'static str {
        match self.width {
            3840 => "4K",
            1920 => "1080p",
            960 => "540p",
            _ => "432p",
        }
    }
    pub fn preview() -> Self {
        Self {
            width: THUMB_WIDTH,
            fps: THUMB_RATE,
            ..Self::default()
        }
    }
    pub fn size(&self, frames: u32, still: bool) -> (u64, u64) {
        // Keep in sync with renderer/job.ts. This is a conservative planning
        // estimate. The worker repeats its check with verified cache hits.
        let pixels = self.width as u64 * (self.width * 9 / 16) as u64 * frames as u64;
        let temp = pixels * 13;
        let finished = if still {
            if self.retain == Retain::All {
                temp
            } else {
                pixels * 5
            }
        } else {
            (pixels as f64
                * if self.retain == Retain::Movie {
                    0.21
                } else {
                    1.18
                }
                * (24. / self.fps as f64).max(1.))
            .ceil() as u64
        };
        (temp, finished)
    }
}
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub enum Kind {
    Board,
    Preview,
    Still,
    Movie,
}
impl Kind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Board => "Filmstrip",
            Self::Preview => "Preview",
            Self::Still => "Still",
            Self::Movie => "Movie",
        }
    }
    pub fn cached(self) -> bool {
        matches!(self, Self::Preview | Self::Board)
    }
}
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
pub enum Stage {
    Waiting,
    Preparing,
    Rendering,
    Encoding,
    Verifying,
    Completed,
    Cancelled,
    Interrupted,
    Failed,
}
impl Stage {
    pub fn active(self) -> bool {
        matches!(
            self,
            Self::Preparing | Self::Rendering | Self::Encoding | Self::Verifying
        )
    }
    pub fn resumable(self) -> bool {
        matches!(self, Self::Failed | Self::Interrupted | Self::Cancelled)
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Job {
    pub id: String,
    pub kind: Kind,
    pub film: Film,
    pub source: PathBuf,
    pub dir: PathBuf,
    pub name: String,
    pub settings: Settings,
    pub first: u32,
    pub last: u32,
    pub stage: Stage,
    pub ready: u32,
    pub elapsed: f64,
    pub log: Vec<String>,
    pub issue: Option<String>,
    pub owned: bool,
    pub outputs: Vec<Receipt>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Receipt {
    pub file: String,
    pub bytes: u64,
    pub digest: String,
}

pub fn board_indices(film: &Film) -> Vec<u32> {
    let n = film.count(THUMB_RATE);
    // Uniform cells make the strip correspond to the scrub position.
    let cells = n.min(10);
    (0..cells).map(|i| i * n / cells).collect()
}
pub fn safe_file(name: &str) -> bool {
    let base = name.split('.').next().unwrap_or("").trim().to_uppercase();
    !name.is_empty()
        && !base.is_empty()
        && name.len() <= 110
        && !name.ends_with(['.', ' '])
        && !name
            .chars()
            .any(|c| c.is_control() || r#"<>:"/\|?*"#.contains(c))
        && !matches!(
            base.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
        )
        && !((base.starts_with("COM") || base.starts_with("LPT"))
            && base.chars().count() == 4
            && base.chars().last().unwrap().is_numeric())
}
pub fn suggested_name(name: &str) -> String {
    let safe = name
        .chars()
        .map(|c| {
            if c.is_control() || r#"<>:"/\|?*"#.contains(c) {
                '-'
            } else {
                c
            }
        })
        .take(54)
        .collect::<String>();
    let safe = safe.trim().trim_matches('.');
    if safe_file(safe) {
        safe.to_owned()
    } else {
        "RG Film".into()
    }
}

impl Job {
    pub fn plan(
        kind: Kind,
        film: &Film,
        source: &Path,
        parent: &Path,
        name: &str,
        settings: &Settings,
        range: (u32, u32),
    ) -> Result<Self> {
        let id = Uuid::new_v4().to_string();
        let name = if kind.cached() { id.as_str() } else { name };
        ensure!(
            safe_file(name),
            "Choose a valid Windows filename without an extension or path."
        );
        ensure!(parent.is_absolute(), "Choose an absolute output folder.");
        ensure!(
            !film.audio_only,
            "Only Studio Audio is available for this recording."
        );
        let s = if kind.cached() {
            Settings {
                audio: kind == Kind::Preview && settings.audio,
                studio: settings.studio,
                ..Settings::preview()
            }
        } else {
            settings.clone()
        };
        ensure!(
            [12, 24, 25, 30, 48, 50, 60].contains(&s.fps)
                && [768, 960, 1920, 3840].contains(&s.width),
            "Unsupported frame rate or resolution."
        );
        let (first, last) = if kind.cached() {
            (0, film.count(s.fps) - 1)
        } else {
            range
        };
        ensure!(
            first <= last && last < film.count(s.fps),
            "Choose a range from frame 0 to {}.",
            film.count(s.fps) - 1
        );
        Ok(Self {
            dir: parent.join(name),
            name: name.to_string(),
            id,
            kind,
            film: film.clone(),
            source: source.into(),
            settings: s,
            first,
            last,
            stage: Stage::Waiting,
            ready: 0,
            elapsed: 0.,
            log: vec![],
            issue: None,
            owned: false,
            outputs: vec![],
        })
    }
    pub fn total(&self) -> u32 {
        match self.kind {
            Kind::Board => board_indices(&self.film).len() as u32,
            Kind::Still => 1,
            _ => self.last - self.first + 1,
        }
    }
    pub fn work(&self) -> PathBuf {
        self.dir.join("Production")
    }
    pub fn path(&self) -> PathBuf {
        self.dir.join(format!(
            "{}.{}",
            self.name,
            if self.kind == Kind::Still {
                "png"
            } else {
                "mp4"
            }
        ))
    }
    pub fn frame(&self, index: u32) -> PathBuf {
        self.work().join(format!("frames/{index:06}.png"))
    }
    pub fn request(&self) -> Request {
        let s = &self.settings;
        let action = match self.kind {
            Kind::Movie => "render",
            Kind::Still => "still",
            _ => "preview",
        };
        let mut args = vec![
            action.to_owned(),
            self.source.to_string_lossy().to_string(),
            "--backend".into(),
            if s.blender { "blender" } else { "rust" }.into(),
            "--width".into(),
            s.width.to_string(),
            "--fps".into(),
            s.fps.to_string(),
            format!("--exposure={}", s.exposure),
            "--out".into(),
            self.work().to_string_lossy().to_string(),
        ];
        if !s.blender {
            args.extend(["--mode".into(), s.label().to_lowercase()]);
        }
        if self.owned {
            args.push("--resume".into())
        }
        let mut clip = false;
        if self.kind == Kind::Still {
            args.extend([
                "--at".into(),
                (self.first as f64 * self.film.speed / s.fps as f64).to_string(),
            ]);
        } else {
            args.extend([
                "--shutter".into(),
                s.shutter.to_string(),
                "--chronological".into(),
            ]);
        }
        match self.kind {
            Kind::Movie => {
                args.extend([
                    "--preset".into(),
                    if s.width == 3840 {
                        "cinema-4k"
                    } else {
                        "cinema-hd"
                    }
                    .into(),
                ]);
                if s.retain == Retain::Movie {
                    args.push("--mp4-only".into())
                }
                if self.total() != self.film.count(s.fps) {
                    clip = true;
                    args.extend(["--frames".into(), format!("{}-{}", self.first, self.last)]);
                }
            }
            Kind::Board => args.extend([
                "--frames".into(),
                board_indices(&self.film)
                    .iter()
                    .map(u32::to_string)
                    .collect::<Vec<_>>()
                    .join(","),
            ]),
            _ => {}
        }
        // Filmstrips and stills have no timeline to deliver. In particular,
        // opening a recording must never start an unsolicited synthesis job.
        let track = s.track(&self.film);
        if matches!(self.kind, Kind::Preview | Kind::Movie) {
            track.append(&mut args, s.studio);
        }
        let mut req = Request::new(args);
        req.clip = clip;
        req.silent = track == Track::Silent;
        req.digest = Some(self.film.digest.clone());
        req
    }
    pub fn note(&mut self, line: String) {
        if self.log.len() >= 64 {
            self.log.remove(0);
        }
        self.log.push(line.chars().take(640).collect());
    }
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(default)]
pub struct State {
    pub recent: Vec<PathBuf>,
    pub defaults: Settings,
    pub destination: PathBuf,
    pub inspector: f32,
    pub hide_inspector: bool,
    pub hide_strip: bool,
    pub muted: bool,
    pub jobs: Vec<Job>,
    pub film_audio: Vec<Preference>,
    pub updates: crate::updates::Preferences,
}
impl Default for State {
    fn default() -> Self {
        let destination = std::env::var_os("USERPROFILE")
            .map(PathBuf::from)
            .unwrap_or_default()
            .join("Videos/RG Render");
        Self {
            recent: Vec::new(),
            defaults: Settings::default(),
            destination,
            inspector: 302.,
            hide_inspector: false,
            hide_strip: false,
            muted: false,
            jobs: vec![],
            film_audio: vec![],
            updates: Default::default(),
        }
    }
}
impl State {
    pub fn queue_len(&self) -> usize {
        self.jobs
            .iter()
            .filter(|j| j.stage.active() || j.stage == Stage::Waiting)
            .count()
    }
    /// Persisted queue order is stable. An interrupted or cancelled job never
    /// starts again without an explicit request to resume.
    pub fn next_waiting(&self) -> Option<usize> {
        if self.jobs.iter().any(|j| j.stage.active()) {
            return None;
        }
        self.jobs.iter().position(|j| j.stage == Stage::Waiting)
    }
    pub fn cancel_waiting(&mut self, id: &str) -> bool {
        if let Some(j) = self
            .jobs
            .iter_mut()
            .find(|j| j.id == id && j.stage == Stage::Waiting)
        {
            j.stage = Stage::Cancelled;
            return true;
        }
        false
    }
    pub fn recover(&mut self) {
        for job in &mut self.jobs {
            if job.stage.active() || job.stage == Stage::Waiting {
                job.stage = Stage::Interrupted;
                job.issue = Some(
                    "The studio closed before this job finished. Resume to check existing frames."
                        .into(),
                );
            }
        }
    }
    pub fn next_name(&self, name: &str) -> String {
        let base = suggested_name(name);
        for n in 1..10000 {
            let trial = if n == 1 {
                base.clone()
            } else {
                format!("{base} {n}")
            };
            let path = self.destination.join(&trial);
            if !path.exists() && !self.reserved(&path) {
                return trial;
            }
        }
        format!("Film {}", Uuid::new_v4())
    }
    pub fn reserved(&self, path: &Path) -> bool {
        self.jobs.iter().any(|j| {
            (j.stage.active() || j.stage == Stage::Waiting || j.owned)
                && j.dir.to_string_lossy().to_lowercase() == path.to_string_lossy().to_lowercase()
        })
    }
}
pub fn size_text(bytes: u64) -> String {
    if bytes >= 1024 * 1024 * 1024 {
        format!("{:.1} GiB", bytes as f64 / (1024f64.powi(3)))
    } else if bytes >= 1024 * 1024 {
        format!("{:.0} MiB", bytes as f64 / (1024f64.powi(2)))
    } else {
        format!("{} KiB", bytes.div_ceil(1024))
    }
}
pub fn clock(seconds: f64) -> String {
    let n = seconds.round() as u64;
    if n >= 3600 {
        format!("{}h {:02}m", n / 3600, n / 60 % 60)
    } else if n >= 60 {
        format!("{}m {:02}s", n / 60, n % 60)
    } else {
        format!("{n}s")
    }
}
