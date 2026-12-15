//! Sequential renderer queue. Each request owns one process tree. All GPU,
//! image decoding, integrity checks and publication run off the UI thread.
use super::*;
use crate::{engine::Event, storage};
use std::time::Instant;

pub struct Run {
    pub id: String,
    pub token: Cancel,
    pub start: Instant,
    pub ready: u32,
    pub eta: Option<f64>,
    pub average: f64,
    pub file: Option<String>,
    pub busy: Option<(u32, u32, u32)>,
    pub synthesis: Option<f32>,
}
impl Run {
    fn new(id: String) -> Self {
        Self {
            id,
            token: Cancel::default(),
            start: Instant::now(),
            ready: 0,
            eta: None,
            average: 0.,
            file: None,
            busy: None,
            synthesis: None,
        }
    }
}
enum Update {
    Event(Event),
    Image(u32, Picture),
    Finished(anyhow::Result<(Vec<Receipt>, Option<String>)>),
}
pub fn read_frame(path: &std::path::Path) -> anyhow::Result<Picture> {
    picture(&std::fs::read(path)?)
}
fn run_job(
    engine: Engine,
    job: Job,
    token: Cancel,
    tx: &async_channel::Sender<Update>,
) -> anyhow::Result<(Vec<Receipt>, Option<String>)> {
    let mut verified = None;
    let mut last = None::<Instant>;
    let mut count = 0;
    engine.run(job.request(), token, |event| {
        let index = match &event {
            Event::Frame { index, .. } => Some(*index),
            Event::Prepared { ready, .. } => {
                count = *ready;
                None
            }
            Event::Done {
                id: Some(id),
                files,
            } => {
                verified = Some((id.clone(), files.clone()));
                None
            }
            _ => None,
        };
        let _ = tx.send_blocking(Update::Event(event));
        if let Some(i) = index {
            count += 1;
            // Throttle live display decoding for short, fast preview frames.
            if job.kind == Kind::Board
                || count == job.total()
                || last.is_none_or(|t| t.elapsed().as_millis() >= 450)
            {
                if let Ok(p) = read_frame(&job.frame(i)) {
                    let _ = tx.send_blocking(Update::Image(i, p));
                }
                last = Some(Instant::now());
            }
        }
    })?;
    let (id, files) = verified.ok_or_else(|| anyhow::anyhow!("No final renderer receipt."))?;
    let _ = tx.send_blocking(Update::Event(Event::Stage {
        stage: "verifying".into(),
        file: None,
    }));
    storage::deliver(&job, &id, &files)
}

impl Studio {
    pub fn save(&mut self) {
        if let Err(e) = self.store.save(&self.state) {
            self.error = Some(format!("Could not save your workspace. {e:#}"))
        }
    }
    pub fn active_job(&self) -> Option<&Job> {
        let id = &self.run.as_ref()?.id;
        self.state.jobs.iter().find(|j| &j.id == id)
    }
    pub fn queue(&mut self, kind: Kind, window: &mut Window, cx: &mut Context<Self>) {
        let Some(film) = &self.film else { return };
        if film.audio_only {
            return;
        }
        if (kind.cached() || !self.settings.blender) && self.system.diagnosis.is_some() {
            if kind != Kind::Board {
                self.panel(Pane::Settings, window, cx);
            }
            return;
        }
        if kind.cached()
            && self.state.jobs.iter().any(|j| {
                j.kind == kind
                    && j.film.digest == film.digest
                    && (j.stage.active() || j.stage == Stage::Waiting)
            })
        {
            return;
        }
        let parent = if kind.cached() {
            self.store.cache()
        } else {
            self.state.destination.clone()
        };
        let at = ((self.seconds() * self.settings.fps as f64).round() as u32)
            .min(film.count(self.settings.fps) - 1);
        let range = match kind {
            Kind::Movie => self.selected_range(film, cx).unwrap_or((1, 0)),
            Kind::Still => (at, at),
            _ => (0, 0),
        };
        let typed = self.fields.name.read(cx).value();
        let name = if kind == Kind::Still {
            self.state
                .next_name(&format!("{} - frame {:04}", typed.trim(), at))
        } else {
            typed.trim().to_owned()
        };
        let plan = Job::plan(
            kind,
            film,
            &self.source,
            &parent,
            &name,
            &self.settings,
            range,
        );
        match plan {
            Err(e) => self.error = Some(e.to_string()),
            Ok(job) => {
                if self.state.reserved(&job.dir) || job.dir.exists() {
                    if kind == Kind::Movie {
                        self.fields.in_use = Some(job.name.clone());
                    }
                    self.error =
                        Some("That output name is in use. Choose another name or folder.".into());
                } else {
                    self.error = None;
                    self.state.jobs.push(job);
                    if kind == Kind::Movie {
                        self.reset_name(film.name.clone(), window, cx);
                    }
                    self.save();
                    self.schedule(window, cx);
                }
            }
        }
        cx.notify();
    }
    pub fn schedule(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.run.is_some() || self.system.checking.is_some() || self.closing {
            return;
        }
        while let Some(index) = self.state.next_waiting() {
            let job = &mut self.state.jobs[index];
            job.stage = Stage::Preparing;
            job.issue = None;
            let reserved = storage::reserve(job);
            if let Err(e) = reserved {
                let msg = format!("{e:#}");
                job.stage = Stage::Failed;
                job.issue = Some(msg.clone());
                self.error = Some(msg);
                self.save();
                continue;
            }
            let job = job.clone();
            if let Err(e) = self.store.save(&self.state) {
                self.state.jobs[index].stage = Stage::Failed;
                self.error = Some(format!("Could not save a recovery record. {e}"));
                break;
            }
            if job.kind != Kind::Board
                && !self.player.playing
                && self
                    .film
                    .as_ref()
                    .is_some_and(|f| f.digest == job.film.digest)
            {
                let autoplay = job.kind == Kind::Preview && self.player.autoplay;
                self.player.clear(window, cx);
                self.player.autoplay = autoplay;

                if let Some(p) = self.live.take() {
                    cx.drop_image(p, Some(window))
                }
            }
            let run = Run::new(job.id.clone());
            let token = run.token.clone();
            let active = run.id.clone();
            self.run = Some(run);
            // Wall-clock readout only while rendering. Progress itself comes from the worker.
            cx.spawn_in(window, async move |this, cx| {
                loop {
                    cx.background_executor()
                        .timer(std::time::Duration::from_secs(1))
                        .await;
                    let update = this.update_in(cx, |studio, _, cx| {
                        if studio.run.as_ref().is_some_and(|r| r.id == active) {
                            cx.notify();
                            true
                        } else {
                            false
                        }
                    });
                    if !matches!(update, Ok(true)) {
                        break;
                    }
                }
            })
            .detach();
            let engine = self.engine.clone();
            let (send, recv) = async_channel::bounded(12);
            std::thread::spawn(move || {
                let result = run_job(engine, job, token, &send);
                let _ = send.send_blocking(Update::Finished(result));
            });
            cx.spawn_in(window, async move |this, cx| {
                loop {
                    let update = recv.recv().await.unwrap_or_else(|_| {
                        Update::Finished(Err(anyhow::anyhow!("Render worker was interrupted.")))
                    });
                    let done = matches!(update, Update::Finished(_));
                    if this
                        .update_in(cx, |studio, w, cx| studio.progress(update, w, cx))
                        .is_err()
                        || done
                    {
                        break;
                    }
                }
            })
            .detach();
            break;
        }
    }
    fn progress(&mut self, update: Update, w: &mut Window, cx: &mut Context<Self>) {
        let Some(run) = &mut self.run else { return };
        let Some(job) = self.state.jobs.iter_mut().find(|j| j.id == run.id) else {
            return;
        };
        let current = self
            .film
            .as_ref()
            .is_some_and(|f| f.digest == job.film.digest);
        match update {
            Update::Event(event) => match event {
                Event::Device {
                    name,
                    driver,
                    memory,
                } => {
                    self.system.diagnosis = None;
                    self.gpu = name;
                    self.device_info = format!(
                        "{} MiB  ·  Driver {}",
                        memory.unwrap_or_default(),
                        driver.unwrap_or_default()
                    );
                }
                Event::Gpu { load, used, total } => run.busy = Some((load, used, total)),
                Event::Synthesis { progress } => run.synthesis = Some(progress.clamp(0., 1.)),
                Event::Soundtrack(_) => run.synthesis = None,
                Event::Log { message } | Event::Warning { message } => job.note(message),
                Event::Prepared { ready, total, id } => {
                    run.ready = ready;
                    job.ready = ready;
                    job.note(format!(
                        "Job {} · {ready} of {total} frames verified",
                        id.get(..12).unwrap_or(&id)
                    ));
                }
                Event::Stage { stage, file } => {
                    run.synthesis = None;
                    run.file = file;
                    job.stage = match stage.as_str() {
                        "encoding" => Stage::Encoding,
                        "verifying" => Stage::Verifying,
                        _ => Stage::Rendering,
                    };
                    self.save();
                }
                Event::Frame {
                    completed,
                    seconds,
                    eta,
                    ..
                } => {
                    job.ready = run.ready + completed;
                    run.average += (seconds - run.average) / completed as f64;
                    run.eta = Some(eta);
                }
                _ => {}
            },
            Update::Image(index, p)
                if current && (job.kind == Kind::Board || self.player.media.is_none()) =>
            {
                if job.kind == Kind::Board {
                    self.thumbs.insert(index, p);
                } else {
                    self.live_index = if job.kind == Kind::Still {
                        job.first
                    } else {
                        index
                    };
                    self.frame = ((self.live_index as f64 * self.settings.fps as f64
                        / job.settings.fps as f64)
                        .round() as u32)
                        .min(job.film.count(self.settings.fps) - 1);
                    if let Some(old) = self.live.replace(p) {
                        cx.drop_image(old, Some(w))
                    }
                }
            }
            Update::Image(_, _) => {}
            Update::Finished(result) => {
                let mut display = None;
                let refresh_audio = result.is_ok()
                    && current
                    && matches!(job.kind, Kind::Preview | Kind::Movie)
                    && job.settings.track(&job.film) == crate::audio::Track::Studio
                    && self.sound.wave(crate::audio::Track::Studio).is_none()
                    && self.sound.work.is_none();
                job.elapsed += run.start.elapsed().as_secs_f64();
                match result {
                    Ok((outputs, note)) => {
                        job.ready = job.total();
                        job.outputs = outputs;
                        job.stage = Stage::Completed;
                        job.issue = note;
                        if current && job.kind != Kind::Board {
                            // Start the finished movie at its first frame, even when the last
                            // rendered image was showing at the end of the range.
                            if job.kind != Kind::Still {
                                self.frame = (job.first as f64 * self.settings.fps as f64
                                    / job.settings.fps as f64)
                                    .round() as u32;
                            }
                            display = Some((
                                job.id.clone(),
                                job.kind == Kind::Preview && self.player.autoplay,
                            ));
                            self.player.autoplay = false;
                        }
                    }
                    Err(e) => {
                        let msg = format!("{e:#}");
                        job.note(msg.clone());
                        if current && job.kind == Kind::Preview {
                            self.player.autoplay = false;
                        }
                        if run.token.stopped() {
                            job.stage = Stage::Cancelled;
                            job.issue =
                                Some("Stopped. Resume to check and reuse finished frames.".into());
                        } else {
                            job.stage = Stage::Failed;
                            job.issue = Some(msg.clone());
                            self.error = Some(msg);
                        }
                    }
                }
                self.run = None;
                self.fields.free = storage::available(&self.state.destination);
                self.save();
                if self.closing {
                    if !self.sound.busy() {
                        w.remove_window();
                    }
                    return;
                }
                if refresh_audio {
                    self.audio_start(crate::audio::Operation::Probe, w, cx);
                }
                if let Some((id, play)) = display
                    && !self.player.playing
                    && self.sound.listening.is_none()
                {
                    self.load_result(&id, play, w, cx);
                }
                self.trim(false, w, cx);
                self.schedule(w, cx);
            }
        }
        w.refresh();
        cx.notify();
    }
    pub fn load_board(&mut self, generate: bool, window: &mut Window, cx: &mut Context<Self>) {
        for (_, p) in std::mem::take(&mut self.thumbs) {
            cx.drop_image(p, Some(window))
        }
        if let Some(p) = self.live.take() {
            cx.drop_image(p, Some(window))
        }
        self.player.clear(window, cx);
        self.view.focus = false;
        self.zoom(1.);

        self.frame = 0;
        self.range = None;
        let f = self.film.as_ref().unwrap();
        self.settings = self.state.defaults.clone();
        self.reset_name(f.name.clone(), window, cx);
        self.audio_open(window, cx);
        self.fields.free = storage::available(&self.state.destination);
        self.save();
        if self.film.as_ref().is_some_and(|f| f.audio_only) {
            return;
        }
        let digest = &self.film.as_ref().unwrap().digest;
        if let Some(job) = self.state.jobs.iter().rev().find(|j| {
            j.film.digest == *digest
                && j.kind == Kind::Board
                && j.stage == Stage::Completed
                && j.dir.is_dir()
        }) {
            let job = job.clone();
            let serial = self.serial;
            let (tx, rx) = async_channel::bounded(1);
            std::thread::spawn(move || {
                let mut thumbs = std::collections::BTreeMap::new();
                if storage::intact(&job) {
                    for i in board_indices(&job.film) {
                        if let Ok(p) = read_frame(&job.dir.join(format!("{i:06}.png"))) {
                            thumbs.insert(i, p);
                        }
                    }
                }
                let _ = tx.send_blocking(thumbs);
            });
            cx.spawn_in(window, async move |this, cx| {
                if let Ok(images) = rx.recv().await {
                    let _ = this.update_in(cx, |s, w, cx| {
                        if s.serial == serial {
                            if images.is_empty() {
                                if generate && s.source.is_file() {
                                    s.queue(Kind::Board, w, cx)
                                }
                            } else {
                                s.thumbs = images;
                                cx.notify()
                            }
                        }
                    });
                }
            })
            .detach();
        } else if generate && self.source.is_file() {
            self.queue(Kind::Board, window, cx);
        }
    }
}
