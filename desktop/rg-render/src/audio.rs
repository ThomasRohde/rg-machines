//! The desktop delegates validation, cache identity, synthesis and lossless
//! publication to the same reader as the command line. No GPU job is involved.
use super::{
    Cancel, Engine, Film, Kind, Settings, Studio,
    engine::{Event, Request},
};
use crate::audition::{Monitor, Pair, RATE, Wave};
use anyhow::{Context as _, Result, ensure};
use gpui_kit::*;
use serde::{Deserialize, Serialize};
use std::{
    cell::Cell,
    path::{Path, PathBuf},
    rc::Rc,
    sync::Arc,
    thread,
    time::Duration,
};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Track {
    #[default]
    Original,
    Studio,
    Silent,
}
impl Track {
    pub fn label(self) -> &'static str {
        match self {
            Self::Original => "Original",
            Self::Studio => "Studio",
            Self::Silent => "Silent",
        }
    }
    pub fn append(self, argv: &mut Vec<String>, studio: Acoustics) {
        argv.extend(["--soundtrack".into(), self.label().to_lowercase()]);
        if self == Self::Studio {
            argv.extend([
                "--environment".into(),
                studio.environment.cli().into(),
                "--room".into(),
                studio.room.to_string(),
                "--ambience".into(),
                studio.ambience.to_string(),
            ]);
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default, Serialize, Deserialize)]
pub enum Environment {
    #[default]
    Auto,
    Table,
    Room,
}
impl Environment {
    pub fn cli(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Table => "table",
            Self::Room => "room",
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Acoustics {
    pub enabled: bool,
    pub environment: Environment,
    pub room: u8,
    pub ambience: u8,
}
impl Default for Acoustics {
    fn default() -> Self {
        Self {
            enabled: false,
            environment: Environment::Auto,
            room: 65,
            ambience: 12,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Preference {
    digest: String,
    track: Track,
    acoustics: Acoustics,
}
impl Settings {
    pub fn remember(&self, film: &Film, list: &mut Vec<Preference>) {
        list.retain(|p| p.digest != film.digest);
        list.insert(
            0,
            Preference {
                digest: film.digest.clone(),
                track: self.track(film),
                acoustics: self.studio,
            },
        );
        list.truncate(32);
    }
    pub fn recall(&mut self, film: &Film, list: &[Preference], default_audio: bool) {
        if let Some(p) = list.iter().find(|p| p.digest == film.digest) {
            self.studio = p.acoustics;
            self.studio.room = self.studio.room.min(100);
            self.studio.ambience = self.studio.ambience.min(100);
            self.set_track(p.track);
        } else {
            // A previously silent recording must stay silent on first open.
            self.studio = Acoustics::default();
            self.audio = default_audio && film.audio;
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct Receipt {
    pub track: Track,
    pub cached: bool,
    pub key: String,
    pub path: Option<PathBuf>,
    pub sha256: Option<String>,
    pub lufs: f32,
    pub peak: f32,
}
#[derive(Clone, Debug)]
pub enum Operation {
    Probe,
    Generate,
    Regenerate,
    Export(PathBuf),
}
pub struct Work {
    pub command: Operation,
    pub token: Cancel,
    pub progress: f32,
}
#[derive(Default)]
pub struct Session {
    pub waves: Pair,
    pub work: Option<Work>,
    pub error: Option<String>,
    pub saved: Option<PathBuf>,
    pub stopped: bool,
    pub listening: Option<Monitor>,
    pub cursor: usize,
    pub channel: Track,
    pub unmatched: bool,
    pub panel: bool,
    pub timeline: Rc<Cell<Bounds<Pixels>>>,
    pub levels: [Rc<Cell<Bounds<Pixels>>>; 2],
    pub resume: Option<(String, u32)>,
    request_id: u64,
    listen_id: u64,
}
impl Session {
    pub fn wave(&self, track: Track) -> Option<&Arc<Wave>> {
        self.waves.get(track as usize)?.as_ref()
    }
    pub fn busy(&self) -> bool {
        self.work
            .as_ref()
            .is_some_and(|w| !matches!(w.command, Operation::Probe))
    }
    pub fn position(&self) -> usize {
        self.listening
            .as_ref()
            .map_or(self.cursor, Monitor::position)
    }
    pub fn pause(&mut self) {
        self.listen_id += 1;
        if let Some(playing) = self.listening.take() {
            playing.token.stop();
            self.cursor = playing.position();
        }
    }
    fn invalidate(&mut self) {
        self.request_id += 1;
        if let Some(work) = self.work.take() {
            work.token.stop();
        }
        self.resume = None;
    }
    pub fn reset(&mut self) {
        self.pause();
        self.invalidate();
        *self = Self {
            listen_id: self.listen_id,
            request_id: self.request_id,
            ..Default::default()
        };
    }
}

pub fn request(
    source: &Path,
    digest: &str,
    track: Track,
    settings: Acoustics,
    action: &Operation,
) -> Request {
    let mut args = vec!["audio".into(), source.to_string_lossy().to_string()];
    track.append(&mut args, settings);
    match action {
        Operation::Probe if track == Track::Studio => args.push("--status".into()),
        Operation::Regenerate => args.push("--regenerate".into()),
        Operation::Export(path) => {
            args.extend(["--out".into(), path.to_string_lossy().to_string()])
        }
        _ => {}
    }
    let mut req = Request::new(args);
    req.digest = Some(digest.to_owned());
    req
}

enum Update {
    Progress(f32),
    Loaded(Track, Option<Arc<Wave>>),
    Done(Result<()>),
}
struct Task {
    engine: Engine,
    source: PathBuf,
    film: Film,
    acoustics: Acoustics,
    selected: Track,
    command: Operation,
    need_original: bool,
    token: Cancel,
}
impl Task {
    fn load(
        &self,
        track: Track,
        command: &Operation,
        send: &async_channel::Sender<Update>,
    ) -> Result<()> {
        self.token.check()?;
        let req = request(
            &self.source,
            &self.film.digest,
            track,
            self.acoustics,
            command,
        );
        let mut receipt = None;
        self.engine
            .run(req, self.token.clone(), |event| match event {
                Event::Soundtrack(r) => receipt = Some(r),
                Event::Synthesis { progress } => {
                    let _ = send.try_send(Update::Progress(progress.clamp(0., 1.)));
                }
                _ => {}
            })?;
        let receipt = receipt.context("Missing Studio Audio receipt.")?;
        ensure!(
            track == receipt.track,
            "The renderer returned a different soundtrack."
        );
        if let Operation::Export(path) = command {
            ensure!(
                receipt.cached && Some(crate::storage::digest(path)?) == receipt.sha256,
                "The soundtrack export did not match the selected mix."
            );
            return Ok(());
        }
        self.token.check()?;
        let waveform = if receipt.cached {
            let count = (self.film.duration * RATE as f64 / self.film.speed).ceil() as usize;
            Some(Arc::new(Wave::read(receipt, count, &self.token)?))
        } else {
            ensure!(
                matches!(command, Operation::Probe),
                "Studio Audio did not generate a soundtrack."
            );
            None
        };
        let _ = send.send_blocking(Update::Loaded(track, waveform));
        Ok(())
    }
    fn run(&self, send: &async_channel::Sender<Update>) -> Result<()> {
        if matches!(self.command, Operation::Probe) {
            // Probe Studio without authorizing synthesis, including on a muted
            // take. Extract an existing Original for immediate A/B playback.
            let original = if self.need_original {
                self.load(Track::Original, &Operation::Probe, send)
            } else {
                Ok(())
            };
            self.load(Track::Studio, &Operation::Probe, send)?;
            original
        } else {
            self.load(self.selected, &self.command, send)?;
            if self.need_original
                && self.selected == Track::Studio
                && !matches!(self.command, Operation::Export(_))
            {
                self.load(Track::Original, &Operation::Probe, send)?;
            }
            Ok(())
        }
    }
}

impl Studio {
    pub fn audio_open(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        self.sound.reset();
        let Some(film) = &self.film else { return };
        self.settings
            .recall(film, &self.state.film_audio, self.state.defaults.audio);
        self.sound.panel = film.audio_only;
        self.sound.channel = self.settings.track(film);
        self.audio_start(Operation::Probe, w, cx);
    }

    pub fn audio_start(&mut self, command: Operation, w: &mut Window, cx: &mut Context<Self>) {
        let Some(film) = self.film.clone() else {
            return;
        };
        let selected = self.settings.track(&film);
        if self.sound.busy() || (selected == Track::Silent && !matches!(command, Operation::Probe))
        {
            return;
        }
        self.sound.invalidate();
        self.sound.error = None;
        self.sound.stopped = false;
        if !matches!(command, Operation::Probe) {
            self.sound.pause();
            // A manual command can supersede a slider's pending save.
            self.save();
        }
        if matches!(command, Operation::Generate | Operation::Regenerate) {
            self.sound.channel = selected;
            if self
                .player
                .media
                .as_ref()
                .is_some_and(|m| m.kind == Kind::Preview)
            {
                self.player.pause();
            }
        }
        let ticket = self.sound.request_id;
        let token = Cancel::default();
        self.sound.work = Some(Work {
            command: command.clone(),
            token: token.clone(),
            progress: 0.,
        });
        let task = Task {
            engine: self.engine.clone(),
            source: self.source.clone(),
            need_original: film.audio && self.sound.wave(Track::Original).is_none(),
            film,
            acoustics: self.settings.studio,
            selected,
            command,
            token,
        };
        let (send, receive) = async_channel::bounded(12);
        thread::spawn(move || {
            let result = task.run(&send);
            let _ = send.send_blocking(Update::Done(result));
        });
        cx.spawn_in(w, async move |this, cx| {
            loop {
                let update = receive.recv().await.unwrap_or_else(|_| {
                    Update::Done(Err(anyhow::anyhow!("Audio worker was interrupted.")))
                });
                let done = matches!(update, Update::Done(_));
                let keep = this.update_in(cx, |studio, w, cx| {
                    if ticket != studio.sound.request_id {
                        return false;
                    }
                    match update {
                        Update::Progress(p) => {
                            if let Some(work) = &mut studio.sound.work {
                                work.progress = p;
                            }
                        }
                        Update::Loaded(track, wave) => {
                            studio.sound.waves[track as usize] = wave;
                        }
                        Update::Done(result) => studio.audio_finished(result, w, cx),
                    }
                    w.refresh();
                    cx.notify();
                    true
                });
                if done || !matches!(keep, Ok(true)) {
                    break;
                }
            }
        })
        .detach();
        cx.notify();
    }

    fn audio_finished(&mut self, result: Result<()>, w: &mut Window, cx: &mut Context<Self>) {
        let Some(work) = self.sound.work.take() else {
            return;
        };
        let success = result.is_ok();
        if let Err(e) = result {
            if work.token.stopped() {
                self.sound.stopped = true;
            } else {
                self.sound.error = Some(format!("{e:#}"));
            }
        } else if let Operation::Export(path) = work.command {
            self.sound.saved = Some(path);
        }
        if self.closing {
            if self.run.is_none() {
                w.remove_window();
            }
            return;
        }
        if let Some((id, index)) = self.sound.resume.take()
            && success
            && !work.token.stopped()
            && self
                .player
                .media
                .as_ref()
                .is_some_and(|media| media.id == id)
        {
            self.decode(index, true, w, cx);
        }
    }

    pub fn select_track(&mut self, track: Track, w: &mut Window, cx: &mut Context<Self>) {
        let Some(film) = &self.film else { return };
        if (track == Track::Original && !film.audio) || self.sound.busy() {
            return;
        }
        self.sound.resume = None;
        self.sound.channel = track;
        self.sound.saved = None;
        self.sound.stopped = false;
        self.settings.set_track(track);
        self.settings.remember(film, &mut self.state.film_audio);
        if track == Track::Silent || self.sound.wave(track).is_none() {
            self.sound.pause();
        } else {
            self.sync_monitor();
        }
        if self
            .player
            .media
            .as_ref()
            .is_some_and(|m| m.kind == Kind::Movie)
        {
            self.player.clear(w, cx);
            if let Some(id) = self.result_for(Kind::Preview).map(|p| p.id.clone()) {
                self.load_result(&id, false, w, cx);
            }
        } else if self.player.playing {
            let play = track == Track::Silent || self.sound.wave(track).is_some();
            self.decode(self.player.index, play, w, cx);
        }
        self.save();
        w.refresh();
        cx.notify();
    }

    pub fn tune_audio(&mut self, settings: Acoustics, w: &mut Window, cx: &mut Context<Self>) {
        let Some(film) = &self.film else { return };
        if self.sound.busy() || settings == self.settings.studio {
            return;
        }
        self.sound.pause();
        self.sound.invalidate();
        self.sound.channel = Track::Studio;
        self.sound.saved = None;
        self.sound.waves[Track::Studio as usize] = None;
        self.sound.error = None;
        self.sound.stopped = false;
        self.settings.studio = settings;
        self.settings.remember(film, &mut self.state.film_audio);
        if self
            .player
            .media
            .as_ref()
            .is_some_and(|m| m.kind == Kind::Movie)
        {
            self.player.clear(w, cx);
        } else if self.player.playing {
            self.player.pause();
        }
        // Coalesce slider moves. Only the final setting launches a local
        // cache probe. A newly requested mix invalidates this ticket too.
        let ticket = self.sound.request_id;
        cx.spawn_in(w, async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(260))
                .await;
            let _ = this.update_in(cx, |s, w, cx| {
                if ticket == s.sound.request_id {
                    s.save();
                    s.audio_start(Operation::Probe, w, cx);
                }
            });
        })
        .detach();
        w.refresh();
        cx.notify();
    }

    pub fn save_wav(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        let Some(film) = &self.film else { return };
        let track = self.settings.track(film);
        if self.sound.busy() || track == Track::Silent {
            return;
        }
        let ticket = self.sound.request_id;
        let default = format!(
            "{} - {}.wav",
            crate::model::suggested_name(&film.name),
            track.label()
        );
        let target = self
            .state
            .destination
            .ancestors()
            .find(|p| p.is_dir())
            .unwrap_or(&self.store.root);
        let choose = cx.prompt_for_new_path(target, Some(&default));
        cx.spawn_in(w, async move |this, cx| {
            let result = choose.await;
            let _ = this.update_in(cx, |s, w, cx| {
                if ticket != s.sound.request_id
                    || !s
                        .film
                        .as_ref()
                        .is_some_and(|f| s.settings.track(f) == track)
                {
                    return;
                }
                match result {
                    Ok(Ok(Some(mut path))) => {
                        if !path
                            .extension()
                            .is_some_and(|ext| ext.eq_ignore_ascii_case("wav"))
                        {
                            path.as_mut_os_string().push(".wav");
                        }
                        s.sound.saved = None;
                        s.audio_start(Operation::Export(path), w, cx);
                    }
                    Ok(Ok(None)) => {}
                    _ => s.sound.error = Some("Could not open Save As. Try again.".into()),
                }
                w.refresh();
                cx.notify();
            });
        })
        .detach();
    }

    pub fn sync_monitor(&self) {
        if let Some(monitor) = &self.sound.listening {
            monitor.switch(
                self.sound.channel,
                self.sound.panel && !self.sound.unmatched,
                self.state.muted,
            );
        }
    }
    pub fn listen(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        if self.sound.listening.is_some() {
            self.sound.pause();
        } else if self.sound.work.is_none() {
            let Some(wave) = self.sound.wave(self.sound.channel) else {
                return;
            };
            if self.sound.cursor >= wave.frames() {
                self.sound.cursor = 0;
            }
            let cursor = self.sound.cursor;
            self.sound.resume = None;
            self.player.pause();
            self.player.autoplay = false;
            let monitor = Monitor::at(cursor);
            self.sound.listening = Some(monitor.clone());
            self.sync_monitor();
            let id = self.sound.listen_id;
            let inputs = self.sound.waves.clone();
            let (send, receive) = async_channel::bounded(1);
            thread::spawn(move || {
                let result = monitor.play(&inputs, cursor);
                let _ = send.send_blocking(result);
            });
            cx.spawn_in(w, async move |this, cx| {
                loop {
                    cx.background_executor()
                        .timer(Duration::from_millis(33))
                        .await;
                    let result = match receive.try_recv() {
                        Ok(result) => Some(result),
                        Err(async_channel::TryRecvError::Empty) => None,
                        Err(_) => Some(Err(anyhow::anyhow!("Playback was interrupted."))),
                    };
                    let keep = this.update_in(cx, |s, w, cx| {
                        if s.sound.listen_id != id {
                            return false;
                        }
                        let done = result.is_some();
                        if let Some(result) = result {
                            s.sound.pause();
                            if let Err(e) = result {
                                s.sound.error = Some(format!("{e:#}"));
                            }
                        }
                        w.refresh();
                        cx.notify();
                        !done
                    });
                    if !matches!(keep, Ok(true)) {
                        break;
                    }
                }
            })
            .detach();
        }
        w.refresh();
        cx.notify();
    }
    pub fn seek_audio(&mut self, frame: usize, w: &mut Window, cx: &mut Context<Self>) {
        let play = self.sound.listening.is_some();
        self.sound.pause();
        self.sound.cursor = frame;
        if play {
            self.listen(w, cx);
        }
        w.refresh();
        cx.notify();
    }
}
