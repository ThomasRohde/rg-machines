//! Exercise the real asynchronous application controller, bridge and device
//! without taking window focus or playing audible sound in the test session.
use super::*;
use crate::{
    audio::{Operation, Track},
    panels::Pane,
};
use gpui_kit::{AppContext, WindowOptions};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};

#[test]
#[ignore = "uses a hidden GPUI window, the Studio Audio worker and an isolated profile"]
fn native_studio_audio_lifecycle_without_video() {
    let dir = tempdir().unwrap();
    let (store, mut state) = Store::acquire(dir.path().into()).unwrap();
    let export = dir.path().join("Studio test.wav");
    state.muted = true;
    let verdict = Arc::new(Mutex::new(String::from("Timed out")));
    let out = verdict.clone();
    gpui_kit::application()
        .with_assets(gpui_kit::assets::AllAssets)
        .run(move |cx| {
            gpui_kit::init(cx);
            crate::style::theme(cx);
            let direction = std::env::var_os("RG_STUDIO_TEST_DIRECTION").map(PathBuf::from);
            let directed = direction.is_some();
            let source = direction.unwrap_or_else(|| engine().example("Breakfast Bell"));
            let (window, studio) = gpui_kit::open_window(
                WindowOptions {
                    show: false,
                    focus: false,
                    ..Default::default()
                },
                cx,
                move |w, cx| {
                    cx.new(|cx| {
                        let mut s = crate::Studio::new(store, state, None, w, cx);
                        s.engine = engine();
                        s.system.diagnosis = Some("GPU disabled in this test".into());
                        s.open(source, w, cx);
                        s
                    })
                },
            )
            .unwrap();
            cx.spawn(async move |cx| {
                let mut phase = 0;
                for _ in 0..600 {
                    cx.background_executor()
                        .timer(Duration::from_millis(70))
                        .await;
                    let step = window
                        .update(cx, |_, w, cx| {
                            studio.update(cx, |s, cx| -> anyhow::Result<bool> {
                                use anyhow::{Context, ensure};
                                if s.opening.is_some() || s.sound.work.is_some() {
                                    return Ok(false);
                                }
                                if let Some(error) = s.error.as_ref().or(s.sound.error.as_ref()) {
                                    anyhow::bail!("Phase {phase}: {error}");
                                }
                                let film = s.film.as_ref().context("No film")?;
                                ensure!(
                                    s.run.is_none() && s.state.jobs.is_empty(),
                                    "Unexpected video job"
                                );
                                match phase {
                                    0 => {
                                        ensure!(
                                            s.settings.track(film) == Track::Original
                                                && s.sound.wave(Track::Original).is_some()
                                        );
                                        s.panel(Pane::Audio, w, cx);
                                        s.select_track(Track::Studio, w, cx);
                                        s.audio_start(Operation::Regenerate, w, cx);
                                        s.sound
                                            .work
                                            .as_ref()
                                            .context("Missing generation task")?
                                            .token
                                            .stop();
                                    }
                                    1 => {
                                        ensure!(s.sound.stopped, "Generation did not cancel");
                                        let mut settings = s.settings.studio;
                                        settings.room = 0;
                                        settings.ambience = 0;
                                        s.tune_audio(settings, w, cx);
                                        ensure!(s.sound.wave(Track::Studio).is_none());
                                        s.audio_start(Operation::Regenerate, w, cx);
                                    }
                                    2 => {
                                        let frames =
                                            (film.duration * 48000. / film.speed).ceil() as usize;
                                        for track in [Track::Original, Track::Studio] {
                                            ensure!(
                                                s.sound
                                                    .wave(track)
                                                    .context("Missing A/B track")?
                                                    .frames()
                                                    == frames
                                            );
                                        }
                                        if directed {
                                            ensure!(film.timing.is_some());
                                            eprintln!(
                                                "{} · both tracks · {} frames",
                                                film.name, frames
                                            );
                                        }
                                        s.seek_audio(4800, w, cx);
                                        s.listen(w, cx);
                                    }
                                    3 => {
                                        ensure!(s.sound.listening.is_some());
                                        if s.sound.position() <= 4800 {
                                            return Ok(false);
                                        }
                                        s.sound.channel = Track::Original;
                                        s.sync_monitor();
                                        ensure!(s.settings.track(film) == Track::Studio);
                                    }
                                    4 => {
                                        s.sound.pause();
                                        ensure!(s.sound.cursor > 4800);
                                        s.audio_start(Operation::Export(export.clone()), w, cx);
                                    }
                                    5 => {
                                        ensure!(s.sound.saved.as_ref() == Some(&export));
                                        ensure!(
                                            storage::digest(&export)?
                                                == s.sound
                                                    .wave(Track::Studio)
                                                    .unwrap()
                                                    .receipt
                                                    .sha256
                                                    .clone()
                                                    .unwrap()
                                        );
                                        let saved: State = serde_json::from_slice(&fs::read(
                                            s.store.root.join("studio.json"),
                                        )?)?;
                                        let mut restored = saved.defaults;
                                        restored.recall(film, &saved.film_audio, true);
                                        ensure!(restored.studio == s.settings.studio);
                                        s.open(s.source.clone(), w, cx);
                                    }
                                    6 => {
                                        ensure!(
                                            s.settings.track(film) == Track::Studio
                                                && s.settings.studio.room == 0
                                        );
                                        ensure!(s.sound.wave(Track::Studio).is_some());
                                        s.select_track(Track::Silent, w, cx);
                                        ensure!(
                                            s.settings.track(s.film.as_ref().unwrap())
                                                == Track::Silent
                                        );
                                        let Some(raw) = std::env::var_os("RG_STUDIO_TEST_TAKE")
                                        else {
                                            return Ok(true);
                                        };
                                        s.open(raw.into(), w, cx);
                                    }
                                    7 => {
                                        ensure!(
                                            !film.audio && s.sound.wave(Track::Original).is_none()
                                        );
                                        ensure!(s.settings.track(film) == Track::Silent);
                                        s.select_track(Track::Studio, w, cx);
                                        s.audio_start(Operation::Generate, w, cx);
                                    }
                                    _ => {
                                        ensure!(s.settings.track(film) == Track::Studio);
                                        let wave = s
                                            .sound
                                            .wave(Track::Studio)
                                            .context("No take soundtrack")?;
                                        ensure!(
                                            wave.frames()
                                                == (film.duration * 48000. / film.speed).ceil()
                                                    as usize
                                        );
                                        eprintln!(
                                            "{} · {} frames · audio-only workspace {}",
                                            film.name,
                                            wave.frames(),
                                            film.audio_only
                                        );
                                        return Ok(true);
                                    }
                                }
                                phase += 1;
                                Ok(false)
                            })
                        })
                        .unwrap();
                    match step {
                        Ok(false) => {}
                        result => {
                            *out.lock().unwrap() = match result {
                                Ok(_) => "ok".to_owned(),
                                Err(e) => format!("{e:#}"),
                            };
                            break;
                        }
                    }
                }
                cx.update(|cx| cx.quit());
            })
            .detach();
        });
    assert_eq!(*verdict.lock().unwrap(), "ok");
}
