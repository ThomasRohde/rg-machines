//! Only the local, pinned bridge understands film bytes and the GPU CLI.
use crate::process::Process;
use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use std::{
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant},
};

#[derive(Clone, Debug)]
pub struct Engine {
    pub root: PathBuf,
}
impl Engine {
    pub fn locate() -> Self {
        let exe = std::env::current_exe().expect("application location");
        let parent = exe.parent().unwrap();
        let packaged = parent.join("Runtime");
        let root = if parent.ends_with("desktop/rg-render/target/debug")
            || parent.ends_with("desktop/rg-render/target/release")
        {
            parent.ancestors().nth(4).unwrap().to_owned()
        } else {
            packaged
        };
        Self { root }
    }
    pub fn example(&self, name: &str) -> PathBuf {
        self.root.join("examples").join(format!("{name}.rgfilm"))
    }
    pub fn tool(&self, name: &str) -> PathBuf {
        let path = self.root.join("bin").join(format!("{name}.exe"));
        if self.root.ends_with("Runtime") || path.exists() {
            path
        } else {
            PathBuf::from(format!("{name}.exe"))
        }
    }
    fn command(&self) -> Result<Command> {
        let node = self.root.join(".tools/node_modules/node/bin/node.exe");
        let bridge = self.root.join("renderer/desktop.ts");
        ensure!(
            node.is_file() && bridge.is_file(),
            "Missing RG Render runtime. Run Setup again or extract the entire package, including Runtime."
        );
        let mut cmd = Command::new(node);
        cmd.arg(bridge)
            .current_dir(&self.root)
            .stderr(Stdio::piped());
        if self.root.ends_with("Runtime") {
            cmd.env("RG_FFMPEG", self.tool("ffmpeg"))
                .env("RG_FFPROBE", self.tool("ffprobe"));
            cmd.env_remove("RG_NATIVE").env_remove("RG_MATERIALS");
        }
        cmd.env_remove("NODE_OPTIONS").env_remove("NODE_PATH");
        Ok(cmd)
    }
    pub fn run(
        &self,
        request: Request,
        cancel: Cancel,
        mut receive: impl FnMut(Event),
    ) -> Result<()> {
        cancel.check()?;
        let mut command = self.command()?;
        if self.root.ends_with("Runtime")
            && !matches!(
                request.argv.first().map(String::as_str),
                Some("inspect" | "audio")
            )
        {
            for name in ["ffmpeg", "ffprobe"] {
                ensure!(
                    self.tool(name).is_file(),
                    "Missing {name}.exe. Run Setup again or extract the complete RG Render package."
                );
            }
            if request.argv.windows(2).any(|s| s == ["--backend", "rust"]) {
                ensure!(
                    self.root
                        .join("renderer/native/target/release/rg-native.exe")
                        .is_file(),
                    "The RG Native worker is missing. Run Setup again or restore the complete Runtime folder."
                );
            }
        }
        let mut process = Process::spawn(&mut command)?;
        let child = &mut process.child;
        let mut input = child.stdin.take().unwrap();
        let output = child.stdout.take().unwrap();
        let mut errors = child.stderr.take().unwrap();
        let stderr = thread::spawn(move || {
            let mut s = String::new();
            for line in BufReader::new(&mut errors).lines().map_while(Result::ok) {
                if s.len() > 4096 {
                    s.clear()
                }
                s.push_str(&line);
                s.push('\n');
            }
            s
        });
        let (send, events) = mpsc::sync_channel(16);
        thread::spawn(move || {
            for line in BufReader::new(output).lines() {
                if send.send(line).is_err() {
                    break;
                }
            }
        });
        serde_json::to_writer(&mut input, &request)?;
        writeln!(input)?;
        let mut stop = None;
        let mut done = false;
        let mut failure = None;
        loop {
            if cancel.stopped() && !done {
                let since = stop.get_or_insert_with(|| {
                    let _ = writeln!(input, "cancel");
                    Instant::now()
                });
                if since.elapsed() > Duration::from_secs(8) {
                    bail!("Cancelled. Resume to verify existing frames.")
                }
            }
            match events.recv_timeout(Duration::from_millis(100)) {
                Ok(line) => {
                    let event: Event =
                        serde_json::from_str(&line?).context("Unexpected RG Render response")?;
                    match &event {
                        Event::Done { .. } => done = true,
                        Event::Error { message } | Event::Cancelled { message } => {
                            failure = Some(message.clone())
                        }
                        _ => {}
                    }
                    receive(event);
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
        }
        drop(input);
        let status = child.wait()?;
        let tail = stderr.join().unwrap_or_default();
        if let Some(message) = failure {
            if self.root.ends_with("Runtime") && message.contains("scripts/setup-rg-") {
                bail!(
                    "{} Run Setup again or restore the complete package, then run diagnostics.",
                    message.split(". Run ").next().unwrap_or(&message)
                )
            }
            bail!("{message}")
        }
        ensure!(
            status.success() && done,
            "The render process ended early ({status}). {}",
            tail.trim()
        );
        Ok(())
    }
    pub fn inspect(&self, path: &Path, cancel: Cancel) -> Result<Film> {
        ensure!(
            path.is_file(),
            "Film not found. Open its new location or remove it from Recent films."
        );
        let mut film = None;
        let mut audio_only = false;
        self.run(
            Request::new(vec!["inspect".into(), path.to_string_lossy().to_string()]),
            cancel,
            |event| match event {
                Event::AudioOnly => audio_only = true,
                Event::Film { film: f } => film = Some(f),
                _ => {}
            },
        )?;
        let mut film = film.context("Missing film information")?;
        film.audio_only |= audio_only;
        Ok(film)
    }
}

/// Keep compatibility diagnostics specific, and give damaged exports a recovery step.
pub fn open_error(path: &Path, message: &str) -> String {
    let source = path.file_name().unwrap_or_default().to_string_lossy();
    if message.contains("Invalid RG Film. Unsupported version.")
        || message.contains("Invalid RG Film. Unsupported geometry.")
    {
        format!(
            "This version of RG Render can’t read the film format in {source}. Check for updates in Settings, then reopen the same file."
        )
    } else if message.contains("Invalid RG Film")
        || message.contains("unexpected end")
        || message.contains("Unexpected end")
    {
        format!(
            "Couldn’t open {source}. The file looks incomplete or damaged. Export it again from RG Machines."
        )
    } else {
        format!("{source}   ·   {message}")
    }
}

#[derive(Default, Clone)]
pub struct Cancel(Arc<AtomicBool>);
impl Cancel {
    pub fn stop(&self) {
        self.0.store(true, Ordering::Release)
    }
    pub fn stopped(&self) -> bool {
        self.0.load(Ordering::Acquire)
    }
    pub fn check(&self) -> Result<()> {
        ensure!(!self.stopped(), "Cancelled");
        Ok(())
    }
}

#[derive(Serialize, Debug)]
pub struct Request {
    version: u8,
    pub argv: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub digest: Option<String>,
    pub silent: bool,
    pub clip: bool,
}
impl Request {
    pub fn new(argv: Vec<String>) -> Self {
        Self {
            version: 1,
            argv,
            digest: None,
            silent: false,
            clip: false,
        }
    }
    pub fn doctor() -> Self {
        Self::new(vec!["doctor".into(), "--backend".into(), "rust".into()])
    }
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Shot {
    pub start: f64,
    pub end: f64,
    pub label: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Trace {
    pub nodes: u32,
    pub hz: u32,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Recording {
    pub parts: u32,
    pub tracks: u32,
    pub signal: u32,
    pub impact: u32,
    pub roll: u32,
    pub bell: u32,
    pub chime: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub water: Option<Trace>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub circuit: Option<Trace>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct DirectionTiming {
    pub take: f64,
    pub sound: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Film {
    pub digest: String,
    pub name: String,
    /// v2 reports edit seconds with speed one. Keep v1's constant-speed
    /// take clock and queued jobs unchanged.
    pub duration: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timing: Option<Box<DirectionTiming>>,
    pub speed: f64,
    pub motion: u32,
    // Existing queue entries predate per-category recording summaries.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recording: Option<Recording>,
    pub scenery: bool,
    pub audio: bool,
    #[serde(default, rename = "audioOnly")]
    pub audio_only: bool,
    pub camera: String,
    pub space: String,
    pub shots: Vec<Shot>,
    pub warnings: Vec<String>,
}
impl Film {
    pub fn timing_label(&self) -> String {
        if self.timing.is_some() {
            "Directed".into()
        } else {
            format!("{}×", self.speed)
        }
    }
    pub fn motion_label(&self) -> String {
        if let Some(r) = &self.recording
            && r.tracks == 0
        {
            return match (&r.water, &r.circuit) {
                (Some(w), Some(_)) => format!("{} Hz water · circuit events", w.hz),
                (Some(w), None) => format!("{} Hz water", w.hz),
                (None, Some(_)) => "Circuit events".into(),
                _ => "No moving bodies".into(),
            };
        }
        format!("{} Hz motion", self.motion)
    }
    pub fn seconds(&self) -> f64 {
        self.duration / self.speed
    }
    pub fn count(&self, rate: u32) -> u32 {
        (self.duration * rate as f64 / self.speed).ceil() as u32
    }
    pub fn shot(&self, time: f64) -> &str {
        self.shots
            .iter()
            .rev()
            .find(|s| s.start <= time * self.speed)
            .map(|s| s.label.as_str())
            .unwrap_or("Opening")
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "event", rename_all = "lowercase")]
pub enum Event {
    AudioOnly,
    Soundtrack(crate::audio::Receipt),
    Synthesis {
        progress: f32,
    },
    Film {
        film: Film,
    },
    Device {
        name: String,
        driver: Option<String>,
        memory: Option<u32>,
    },
    Gpu {
        load: u32,
        used: u32,
        total: u32,
    },
    Log {
        message: String,
    },
    Warning {
        message: String,
    },
    Stage {
        stage: String,
        file: Option<String>,
    },
    Prepared {
        id: String,
        ready: u32,
        total: u32,
    },
    Frame {
        index: u32,
        seconds: f64,
        completed: u32,
        eta: f64,
    },
    Done {
        id: Option<String>,
        files: Vec<String>,
    },
    Cancelled {
        message: String,
    },
    Error {
        message: String,
    },
}
