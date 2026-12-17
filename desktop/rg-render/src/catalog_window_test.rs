//! Hardware smoke test for the native file-drop, filmstrip, preview and movie.
//! Run in its own process. It never uses the operator's queue or speakers.
use super::*;
use anyhow::{Context, ensure};
use gpui_kit::{
    AppContext, ExternalPaths, FileDropEvent, PlatformInput, WindowOptions, point, px, size,
};
use std::{
    env,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

#[test]
#[ignore = "renders a real recording with GPUI, OptiX, the local runtime and FFmpeg"]
fn catalog_drop_to_movie() {
    let source = env::var_os("RG_STUDIO_TEST_TAKE")
        .map(PathBuf::from)
        .unwrap_or_else(|| engine().root.join("review/table.rgtake"));
    assert!(source.is_absolute() && source.is_file());
    let digest = hash(&fs::read(&source).unwrap());
    let temp = tempdir().unwrap();
    // A caller can keep the result by selecting a new output directory.
    let root = env::var_os("RG_STUDIO_TEST_OUTPUT")
        .map(PathBuf::from)
        .unwrap_or_else(|| temp.path().join("Studio"));
    assert!(root.is_absolute());
    fs::create_dir(&root).unwrap();
    let (store, mut state) = Store::acquire(root.clone()).unwrap();
    state.destination = root.join("Rendered films");
    state.muted = true;
    state.defaults.fps = 60;
    let verdict = Arc::new(Mutex::new(String::from("Timed out")));
    let out = verdict.clone();
    gpui_kit::application()
        .with_assets(gpui_kit::assets::AllAssets)
        .run(move |cx| {
            gpui_kit::init(cx);
            crate::style::theme(cx);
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
                        s
                    })
                },
            )
            .unwrap();
            cx.spawn(async move |cx| {
                // Without a first Windows show event, the client can still
                // have CW_USEDEFAULT dimensions. Request a real layout.
                window
                    .update(cx, |_, w, _| w.resize(size(px(1140.), px(740.))))
                    .unwrap();
                cx.background_executor()
                    .timer(Duration::from_millis(300))
                    .await;
                window
                    .update(cx, |_, w, cx| {
                        // A hidden window has no OS paint loop. Lay out the
                        // drop targets and enter with the mouse first.
                        w.draw(cx).clear(cx);
                        let bounds = w.viewport_size();
                        let position = point(bounds.width * 0.4, bounds.height * 0.4);
                        println!("Dropping at {position:?} in {bounds:?}");
                        w.dispatch_event(
                            PlatformInput::MouseMove(gpui_kit::MouseMoveEvent {
                                position,
                                ..Default::default()
                            }),
                            cx,
                        );
                        for event in [
                            FileDropEvent::Entered {
                                position,
                                paths: ExternalPaths(vec![source].into()),
                            },
                            FileDropEvent::Pending { position },
                            FileDropEvent::Submit { position },
                        ] {
                            w.dispatch_event(PlatformInput::FileDrop(event), cx);
                        }
                    })
                    .unwrap();
                let mut submitted = false;
                // The longer built-in machines can take over an hour at 60 fps.
                // Keep the timeout for a stuck worker, even after a partial film.
                let mut completed = 0;
                let mut progress = Instant::now();
                while progress.elapsed() < Duration::from_secs(3600) {
                    cx.background_executor()
                        .timer(Duration::from_millis(500))
                        .await;
                    let step = window
                        .update(cx, |_, w, cx| {
                            studio.update(cx, |s, cx| -> anyhow::Result<bool> {
                                if let Some(error) =
                                    s.error.as_ref().or(s.system.diagnosis.as_ref())
                                {
                                    anyhow::bail!("{error}");
                                }
                                if s.opening.is_some() || s.system.checking.is_some() {
                                    return Ok(false);
                                }
                                let film = s.film.as_ref().context("No film after drop")?;
                                ensure!(film.digest == digest && !film.audio_only);
                                if !submitted {
                                    let counts = film
                                        .recording
                                        .as_ref()
                                        .context("Missing recording summary")?;
                                    if digest == "03c1180e5fe386d7cd7737866cab487888b22f8f719dca34d8464c682b543018" {
                                        ensure!(counts.parts == 11 && counts.tracks == 17 && counts.signal == 18 && counts.impact == 20);
                                        ensure!(film.duration == 4.6 && film.motion == 60 && !film.audio && film.count(60) == 276);
                                    }
                                    println!(
                                        "{}: {} parts, {} tracks, {} signals, {} impacts, {} s",
                                        film.name,
                                        counts.parts,
                                        counts.tracks,
                                        counts.signal,
                                        counts.impact,
                                        film.duration
                                    );
                                    s.queue(Kind::Preview, w, cx);
                                    s.queue(Kind::Movie, w, cx);
                                    submitted = true;
                                    return Ok(false);
                                }
                                let frames: u32 = s.state.jobs.iter().map(|j| j.ready).sum();
                                if frames > completed {
                                    completed = frames;
                                    progress = Instant::now();
                                }
                                for kind in [Kind::Board, Kind::Preview, Kind::Movie] {
                                    let job = s
                                        .state
                                        .jobs
                                        .iter()
                                        .find(|j| j.kind == kind)
                                        .with_context(|| format!("Missing {kind:?}"))?;
                                    if job.stage.active() || job.stage == Stage::Waiting {
                                        return Ok(false);
                                    }
                                    ensure!(
                                        job.stage == Stage::Completed && job.ready == job.total(),
                                        "{kind:?}: {:?} {:?}",
                                        job.stage,
                                        job.issue
                                    );
                                    ensure!(
                                        job.film.digest == digest
                                            && job.last + 1 == film.count(job.settings.fps)
                                    );
                                }
                                for job in &s.state.jobs {
                                    ensure!(storage::intact(job), "Damaged {:?}", job.kind);
                                    println!(
                                        "{:?}: {} verified frames in {}",
                                        job.kind,
                                        job.total(),
                                        job.dir.display()
                                    );
                                }
                                Ok(true)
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
