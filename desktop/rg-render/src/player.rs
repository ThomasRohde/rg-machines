use super::*;
use crate::{
    audio::Operation,
    media::{Media, Packet, Playback},
    storage,
};
use std::time::Duration;

#[derive(Default)]
pub struct Player {
    pub media: Option<Media>,
    pub image: Option<Picture>,
    pub index: u32,
    pub playing: bool,
    pub audio: bool,
    pub loading: bool,
    pub token: Cancel,
    generation: u64,
    pub autoplay: bool,
}
impl Player {
    pub fn pause(&mut self) {
        self.token.stop();
        self.generation += 1;
        self.playing = false;
        self.loading = false;
        self.audio = false;
    }
    pub fn clear(&mut self, w: &mut Window, cx: &mut App) {
        self.pause();
        if let Some(p) = self.image.take() {
            cx.drop_image(p, Some(w))
        }
        self.media = None;
        self.index = 0;
        self.autoplay = false;
    }
}
impl Studio {
    pub fn result_for(&self, kind: Kind) -> Option<&Job> {
        let digest = &self.film.as_ref()?.digest;
        self.state
            .jobs
            .iter()
            .rev()
            .find(|j| j.kind == kind && j.stage == Stage::Completed && &j.film.digest == digest)
    }
    pub fn load_result(&mut self, id: &str, play: bool, w: &mut Window, cx: &mut Context<Self>) {
        let Some(job) = self
            .state
            .jobs
            .iter()
            .find(|j| j.id == id && j.stage == Stage::Completed)
            .cloned()
        else {
            return;
        };
        if job.kind == Kind::Board {
            return;
        }
        self.sound.pause();
        self.sound.resume = None;
        if self
            .film
            .as_ref()
            .is_none_or(|f| f.digest != job.film.digest)
        {
            self.serial += 1;
            if let Some(token) = self.opening.take() {
                token.stop()
            }
            self.film = Some(job.film.clone());
            self.source = job.source.clone();
            w.set_window_title(&format!("{} — RG Render", job.film.name));
            // Replaying a delivery must never start new GPU work.
            self.load_board(false, w, cx);
        }
        let start = if play { 0. } else { self.seconds() };
        self.player.clear(w, cx);
        if let Some(p) = self.live.take() {
            cx.drop_image(p, Some(w))
        }
        self.player.loading = true;
        self.error = None;
        let generation = self.player.generation;
        let media = Media::from_job(&job);
        let (tx, rx) = async_channel::bounded(1);
        std::thread::spawn(move || {
            let _ = tx.send_blocking(storage::playable(&job));
        });
        cx.spawn_in(w,async move |this,cx|{
            let ok=rx.recv().await.unwrap_or(false);
            let _=this.update_in(cx,|studio,w,cx|{
                if generation!=studio.player.generation{return}
                studio.player.loading=false;
                if ok{
                    let i=media.index(start);
                    studio.player.media=Some(media);
                    studio.decode(i,play,w,cx);
                }else{
                    if media.kind==Kind::Preview {
                        // A damaged cache entry must not hide Generate preview.
                        studio.state.jobs.retain(|j|j.id!=media.id);
                        studio.save();
                    }
                    studio.error=Some("The result has moved or changed. Choose a different result or render it again.".into());
                }
                cx.notify()
            });
        }).detach();
        cx.notify();
    }
    pub fn seconds(&self) -> f64 {
        if let Some(media) = &self.player.media {
            return media.time(self.player.index);
        }
        if self.live.is_some()
            && let Some(job) = self.active_job()
            && self
                .film
                .as_ref()
                .is_some_and(|f| f.digest == job.film.digest)
        {
            return (if job.kind == Kind::Still {
                job.first
            } else {
                self.live_index
            }) as f64
                / job.settings.fps as f64;
        }
        self.frame as f64 / self.settings.fps as f64
    }
    pub fn play(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        self.focus.focus(w, cx);
        if self.sound.listening.is_some() || self.film.as_ref().is_some_and(|f| f.audio_only) {
            self.listen(w, cx);
        } else if self.sound.resume.take().is_some() || self.player.playing {
            self.player.pause();
        } else if let Some(m) = &self.player.media
            && m.kind != Kind::Still
        {
            let i = if self.player.index + 1 >= m.count {
                0
            } else {
                self.player.index
            };
            self.decode(i, true, w, cx);
        } else if let Some(job) = self.result_for(Kind::Preview) {
            self.load_result(&job.id.clone(), true, w, cx);
        } else {
            if self.system.diagnosis.is_some() {
                self.panel(Pane::Settings, w, cx);
                return;
            }
            self.queue(Kind::Preview, w, cx);
            self.player.autoplay = true;
        }
        cx.notify();
    }
    pub fn toggle_mute(&mut self, w: &mut Window, cx: &mut Context<Self>) {
        self.state.muted = !self.state.muted;
        self.sync_monitor();
        if self.player.playing {
            self.decode(self.player.index, true, w, cx)
        }
        self.save();
        cx.notify();
    }
    pub fn seek(&mut self, sec: f64, w: &mut Window, cx: &mut Context<Self>) {
        let Some(film) = &self.film else { return };
        if film.audio_only {
            self.seek_audio((sec * crate::audition::RATE as f64).round() as usize, w, cx);
            return;
        }
        self.sound.pause();
        self.sound.resume = None;
        let limit = film.count(self.settings.fps) - 1;
        self.frame = ((sec * self.settings.fps as f64).round() as u32).min(limit);
        if let Some(p) = self.live.take() {
            cx.drop_image(p, Some(w))
        }
        if let Some(m) = &self.player.media
            && m.kind != Kind::Still
            && sec + 1e-6 >= m.time(0)
            && sec < m.time(m.count) + 1e-6
        {
            self.decode(m.index(sec), false, w, cx);
        } else {
            self.player.clear(w, cx);
        }
        cx.notify();
    }
    pub fn step(&mut self, delta: i32, w: &mut Window, cx: &mut Context<Self>) {
        if self.film.as_ref().is_some_and(|film| film.audio_only) {
            if let Some(wave) = self.sound.wave(self.sound.channel) {
                let frame = self
                    .sound
                    .position()
                    .saturating_add_signed(delta as isize * crate::audition::RATE as isize)
                    .min(wave.frames() - 1);
                self.seek_audio(frame, w, cx);
            }
            return;
        }
        self.sound.pause();
        self.sound.resume = None;
        if let Some(m) = &self.player.media
            && m.kind != Kind::Still
        {
            let i = (self.player.index as i32 + delta).clamp(0, m.count as i32 - 1);
            self.decode(i as u32, false, w, cx);
        } else {
            self.seek(
                self.seconds() + delta as f64 / self.settings.fps as f64,
                w,
                cx,
            );
        }
        cx.notify();
    }
    pub fn decode(&mut self, index: u32, play: bool, w: &mut Window, cx: &mut Context<Self>) {
        let Some(media) = self.player.media.clone() else {
            return;
        };
        self.player.pause();
        let play = play && media.kind != Kind::Still;
        if play {
            self.sound.pause();
        }
        let playback = if !play || self.state.muted {
            Playback::Muted
        } else {
            let Some(film) = self.film.as_ref() else {
                return;
            };
            let chosen = self.settings.track(film);
            let Some(playback) = media.playback(chosen, self.sound.wave(chosen)) else {
                // Do not play a cached preview with a stale mix. Prepare the
                // requested track and then resume at this exact video frame.
                if self.sound.work.is_none() {
                    self.audio_start(Operation::Generate, w, cx);
                }
                self.sound.resume = Some((media.id, index));
                cx.notify();
                return;
            };
            playback
        };
        let generation = self.player.generation;
        self.player.playing = play;
        self.player.loading = true;
        self.player.index = index;
        self.player.token = Cancel::default();
        self.frame = (media.time(index) * self.settings.fps as f64).round() as u32;
        let token = self.player.token.clone();
        let engine = self.engine.clone();
        cx.spawn_in(w, async move |this, cx| {
            // Coalesce pointer movement before opening a decoder.
            if !play {
                cx.background_executor()
                    .timer(Duration::from_millis(48))
                    .await;
            }
            if token.stopped() {
                return;
            }
            let (tx, rx) = async_channel::bounded(2);
            std::thread::spawn(move || {
                let result = media.stream(&engine, index, play, playback, token, &tx);
                let _ = tx.send_blocking(Packet::End(result));
            });
            while let Ok(packet) = rx.recv().await {
                let keep = this.update_in(cx, |s, w, cx| {
                    if s.player.generation != generation {
                        return false;
                    }
                    match packet {
                        Packet::Image(i, p) => {
                            if let Some(old) = s.player.image.replace(p) {
                                cx.drop_image(old, Some(w))
                            }
                            s.player.index = i;
                            s.player.loading = false;
                            if let (Some(m), Some(film)) = (&s.player.media, &s.film) {
                                s.frame = ((m.time(i) * s.settings.fps as f64).round() as u32)
                                    .min(film.count(s.settings.fps) - 1);
                            }
                        }
                        Packet::Audio => s.player.audio = true,
                        Packet::Warning(msg) => s.error = Some(msg),
                        Packet::End(result) => {
                            if let Err(e) = result {
                                s.error = Some(format!("{e:#}"))
                            }
                            s.player.pause();
                            cx.notify();
                            return false;
                        }
                    }
                    cx.notify();
                    true
                });
                if !matches!(keep, Ok(true)) {
                    break;
                }
            }
        })
        .detach();
        cx.notify();
    }
}
