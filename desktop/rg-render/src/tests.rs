use crate::{
    engine::{Cancel, Engine, Event, Film, Shot, open_error},
    media::Media,
    model::*,
    storage::{self, Store},
    workspace::timecode,
};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
};
use tempfile::tempdir;

#[path = "audio_tests.rs"]
mod audio_tests;

#[path = "audio_window_test.rs"]
mod audio_window_test;

#[path = "catalog_window_test.rs"]
mod catalog_window_test;

fn film() -> Film {
    Film {
        digest: "ab".repeat(32),
        name: "Test film".into(),
        duration: 5.,
        timing: None,
        speed: 1.,
        motion: 240,
        recording: None,
        scenery: true,
        audio: true,
        audio_only: false,
        camera: "directed".into(),
        space: "workshop".into(),
        shots: vec![
            Shot {
                start: 0.,
                end: 2.,
                label: "Start".into(),
            },
            Shot {
                start: 2.,
                end: 5.,
                label: "Bell".into(),
            },
        ],
        warnings: Vec::new(),
    }
}

fn job(root: &Path, kind: Kind) -> Job {
    let source = root.join("Source with spaces.rgfilm");
    Job::plan(
        kind,
        &film(),
        &source,
        root,
        "First edit",
        &Settings::default(),
        if kind == Kind::Still {
            (44, 44)
        } else {
            (0, 119)
        },
    )
    .unwrap()
}

fn engine() -> Engine {
    Engine {
        root: PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .ancestors()
            .nth(2)
            .unwrap()
            .to_owned(),
    }
}

#[test]
fn desktop_uses_native_production_with_original_sound() {
    let root = tempdir().unwrap();
    let j = job(root.path(), Kind::Movie);
    let r = j.request();
    assert_eq!(r.argv[1], j.source.to_string_lossy());
    assert!(r.argv.windows(2).any(|s| s == ["--backend", "rust"]));
    assert!(r.argv.windows(2).any(|s| s == ["--mode", "production"]));
    assert!(r.argv.contains(&"--mp4-only".to_owned()));
    assert_eq!(r.digest.as_ref(), Some(&j.film.digest));
    assert!(!r.clip && !r.silent);
    assert_eq!(j.total(), 120);
    assert_eq!(j.settings.width, 1920);
    assert_eq!(j.path().extension().unwrap(), "mp4");
    let json = serde_json::to_value(r).unwrap();
    assert_eq!(json["version"], 1);
    assert_eq!(json["clip"], false);
}

#[test]
fn range_is_inclusive_and_timestamps_follow_recorded_speed() {
    let root = tempdir().unwrap();
    let mut movie = job(root.path(), Kind::Movie);
    movie.first = 32;
    movie.last = 53;
    movie.settings.audio = false;
    movie.settings.retain = Retain::Master;
    let r = movie.request();
    assert!(r.clip && r.silent);
    assert!(r.argv.windows(2).any(|s| s == ["--frames", "32-53"]));
    assert!(!r.argv.iter().any(|a| a == "--mp4-only"));
    let media = Media::from_job(&movie);
    assert_eq!(media.count, 22);
    assert_eq!(media.time(0), 32. / 24.);
    assert_eq!(media.index(0.), 0);
    assert_eq!(media.index(50.), 21);
    assert_eq!(media.index(media.time(17)), 17);
    assert_eq!(timecode(44, 24), "00:01:20");
    let mut still = job(root.path(), Kind::Still);
    still.film.speed = 0.25;
    assert_eq!(still.film.count(24), 480);
    assert_eq!(still.film.shot(7.99), "Start");
    assert_eq!(still.film.shot(8.), "Bell");
    let argv = still.request().argv;
    let at = argv.iter().position(|a| a == "--at").unwrap();
    assert_eq!(argv[at + 1].parse::<f64>().unwrap(), 44. * 0.25 / 24.);
    assert_eq!(still.total(), 1);
    assert!(still.path().ends_with("First edit.png"));
}

#[test]
fn directed_edit_uses_film_seconds_for_the_cut_list_and_still_request() {
    let root = tempdir().unwrap();
    let mut still = job(root.path(), Kind::Still);
    still.film.timing = Some(Box::new(crate::engine::DirectionTiming {
        take: 2.,
        sound: "Natural".into(),
    }));
    let serialized = serde_json::to_string(&still.film).unwrap();
    let reloaded: Film = serde_json::from_str(&serialized).unwrap();
    assert_eq!(reloaded.seconds(), 5.);
    assert_eq!(reloaded.timing_label(), "Directed");
    assert_eq!(reloaded.count(24), 120);
    assert_eq!(reloaded.shot(1.999), "Start");
    assert_eq!(reloaded.shot(2.), "Bell");
    still.first = 94;
    let args = still.request().argv;
    let at = args.iter().position(|a| a == "--at").unwrap();
    assert_eq!(args[at + 1].parse::<f64>().unwrap(), 94. / 24.);
}

#[test]
fn thumbnails_are_sparse_and_do_not_inherit_the_delivery_preset() {
    let dir = tempdir().unwrap();
    let s = Settings {
        width: 3840,
        quality: Quality::Cinematic,
        blender: true,
        ..Default::default()
    };
    let j = Job::plan(
        Kind::Board,
        &film(),
        Path::new("x.rgfilm"),
        dir.path(),
        "ignored",
        &s,
        (0, 0),
    )
    .unwrap();
    assert_eq!(j.total(), 10);
    assert_eq!(j.settings.fps, 12);
    assert_eq!(j.settings.width, 768);
    assert!(!j.settings.blender);
    assert_eq!(
        board_indices(&film()),
        [0, 6, 12, 18, 24, 30, 36, 42, 48, 54]
    );
    let mut short = film();
    short.duration = 0.1;
    assert_eq!(board_indices(&short), [0, 1]);
    let preview = job(dir.path(), Kind::Preview);
    assert_eq!(preview.total(), 60);
    assert_ne!(preview.dir, j.dir);
}

#[test]
fn paths_ranges_and_reservations_cannot_collide() {
    for name in [
        "", "..", ".", "name.", "NUL.png", "Con", "COM9", "Lpt²", "AUX", "a?b", r"C:\a", r"../b",
        "x:y", "a ",
    ] {
        assert!(!safe_file(name), "{name}");
    }
    assert!(safe_file("Åben 01 – Ø"));
    let dir = tempdir().unwrap();
    let j = job(dir.path(), Kind::Movie);
    for range in [(4, 3), (0, 120)] {
        assert!(
            Job::plan(
                j.kind,
                &j.film,
                &j.source,
                dir.path(),
                "Test",
                &j.settings,
                range
            )
            .is_err()
        );
    }
    let mut state = State {
        destination: dir.path().to_owned(),
        ..Default::default()
    };
    state.jobs.push(j.clone());
    assert_eq!(state.next_name("first EDIT"), "first EDIT 2");
    fs::create_dir(dir.path().join("first EDIT 2")).unwrap();
    assert_eq!(state.next_name("first EDIT"), "first EDIT 3");
    let mut duplicate = job(dir.path(), Kind::Movie);
    fs::create_dir(&duplicate.dir).unwrap();
    fs::write(duplicate.path(), b"existing movie").unwrap();
    assert!(storage::reserve(&mut duplicate).is_err());
    assert_eq!(fs::read(duplicate.path()).unwrap(), b"existing movie");
}

#[test]
fn settings_lock_and_recovery_only_interrupt_unfinished_jobs() {
    let dir = tempdir().unwrap();
    let (store, mut state) = Store::acquire(dir.path().into()).unwrap();
    assert!(Store::acquire(dir.path().into()).is_err());
    state.defaults.quality = Quality::Cinematic;
    state.inspector = 321.;
    state.hide_strip = true;
    state.recent.push(dir.path().join("My Film.rgfilm"));
    for stage in [
        Stage::Waiting,
        Stage::Preparing,
        Stage::Rendering,
        Stage::Encoding,
        Stage::Verifying,
        Stage::Completed,
        Stage::Failed,
        Stage::Cancelled,
    ] {
        let mut j = job(dir.path(), Kind::Movie);
        j.stage = stage;
        j.ready = 16;
        state.jobs.push(j);
    }
    store.save(&state).unwrap();
    store.save(&state).unwrap();
    drop(store);
    let (_store, after) = Store::acquire(dir.path().into()).unwrap();
    assert_eq!(after.recent, state.recent);
    assert!(after.hide_strip);
    assert_eq!(after.inspector, 321.);
    assert_eq!(after.defaults.quality, Quality::Cinematic);
    for (before, recovered) in state.jobs.iter().zip(after.jobs.iter()) {
        assert_eq!(before.id, recovered.id);
        assert_eq!(recovered.ready, 16);
        assert_eq!(
            if before.stage.active() || before.stage == Stage::Waiting {
                Stage::Interrupted
            } else {
                before.stage
            },
            recovered.stage
        );
        assert_eq!(
            recovered.stage.resumable(),
            before.stage != Stage::Completed
        );
    }
}

#[test]
fn corrupt_state_is_left_in_place() {
    let dir = tempdir().unwrap();
    let state = dir.path().join("studio.json");
    fs::write(&state, b"{incomplete").unwrap();
    assert!(Store::acquire(dir.path().into()).is_err());
    assert_eq!(fs::read(state).unwrap(), b"{incomplete");
}

#[test]
fn marker_replacement_refuses_resume_or_cleanup() {
    let root = tempdir().unwrap();
    let mut j = job(root.path(), Kind::Preview);
    storage::reserve(&mut j).unwrap();
    storage::reserve(&mut j).unwrap();
    fs::write(j.dir.join(".rg-render"), b"unrelated").unwrap();
    assert!(storage::reserve(&mut j).is_err());
    j.stage = Stage::Completed;
    assert!(storage::evict(&j, root.path()).is_err());
    assert!(j.work().is_dir());
}

fn hash(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

#[test]
fn cleanup_uses_receipts_and_never_owns_neighbour_files() {
    let root = tempdir().unwrap();
    let mut j = job(root.path(), Kind::Preview);
    storage::reserve(&mut j).unwrap();
    fs::remove_dir(j.work()).unwrap();
    let file = j.path();
    fs::write(&file, b"movie").unwrap();
    fs::write(j.dir.join("keep.txt"), b"notes").unwrap();
    j.outputs.push(Receipt {
        file: file.file_name().unwrap().to_str().unwrap().into(),
        bytes: 5,
        digest: hash(b"movie"),
    });
    j.stage = Stage::Failed;
    assert!(storage::evict(&j, root.path()).is_err());
    assert!(storage::intact(&j));
    j.stage = Stage::Completed;
    assert!(storage::evict(&j, &root.path().join("wrong")).is_err());
    fs::write(&file, b"other").unwrap();
    assert!(!storage::intact(&j));
    storage::evict(&j, root.path()).unwrap();
    assert_eq!(fs::read(file).unwrap(), b"other");
    assert_eq!(fs::read(j.dir.join("keep.txt")).unwrap(), b"notes");
}

#[test]
fn failed_verification_or_an_output_race_preserves_source_data() {
    let root = tempdir().unwrap();
    let mut j = job(root.path(), Kind::Movie);
    storage::reserve(&mut j).unwrap();
    let id = "ab".repeat(32);
    let original = j.work().join("film.mp4");
    fs::write(&original, b"encoded").unwrap();
    fs::write(
        j.work().join("summary.json"),
        json!({"id":id,"source":j.film.digest}).to_string(),
    )
    .unwrap();
    assert!(storage::deliver(&j, &id, &[]).is_err());
    assert!(!j.path().exists());
    fs::write(j.path(), b"keep").unwrap();
    assert!(storage::deliver(&j, &id, &["film.mp4".into()]).is_err());
    assert_eq!(fs::read(j.path()).unwrap(), b"keep");
    assert_eq!(fs::read(original).unwrap(), b"encoded");
}

#[test]
fn wire_protocol_handles_live_telemetry_and_rejects_bad_events() {
    let data = r#"{"event":"frame","index":12,"completed":3,"seconds":1.4,"eta":50.2}"#;
    assert!(matches!(
        serde_json::from_str::<Event>(data).unwrap(),
        Event::Frame {
            index: 12,
            completed: 3,
            ..
        }
    ));
    assert!(serde_json::from_str::<Event>(r#"{"event":"unknown"}"#).is_err());
    assert!(serde_json::from_str::<Event>(r#"{"event":"frame","completed":3}"#).is_err());
    let token = Cancel::default();
    let other = token.clone();
    other.stop();
    assert!(token.check().is_err());
}

#[test]
fn missing_dependencies_and_damaged_inputs_have_recovery_steps() {
    let d = tempdir().unwrap();
    let file = d.path().join("A film.rgfilm");
    let e = Engine {
        root: d.path().into(),
    };
    assert!(
        e.inspect(&file, Cancel::default())
            .unwrap_err()
            .to_string()
            .contains("not found")
    );
    fs::write(&file, b"film").unwrap();
    assert!(
        e.inspect(&file, Cancel::default())
            .unwrap_err()
            .to_string()
            .contains("entire package")
    );
    assert!(open_error(&file, "Invalid RG Film.").contains("Export it again"));
    for reason in ["Unsupported version.", "Unsupported geometry."] {
        let message = open_error(&file, &format!("Invalid RG Film. {reason}"));
        assert!(message.contains("A film.rgfilm"));
        assert!(message.contains("Check for updates"));
        assert!(!message.contains("damaged"));
    }
    assert!(
        open_error(&file, "Invalid RG Film. SHA-256 mismatch for mix.wav.").contains("damaged")
    );
    assert!(open_error(&file, "Unsupported ramp profile").contains("ramp profile"));
}

#[test]
fn trace_only_movies_report_water_or_circuit_timing() {
    let mut f = film();
    assert_eq!(f.motion_label(), "240 Hz motion");
    let mut recording =
        json!({"parts":4,"tracks":0,"signal":3,"impact":0,"roll":0,"bell":0,"chime":0});
    f.recording = Some(serde_json::from_value(recording.clone()).unwrap());
    assert_eq!(serde_json::to_value(&f.recording).unwrap(), recording);
    recording["water"] = json!({"nodes":4,"hz":15});
    f.recording = Some(serde_json::from_value(recording.clone()).unwrap());
    assert_eq!(f.motion_label(), "15 Hz water");
    recording["circuit"] = json!({"nodes":3,"hz":240});
    f.recording = Some(serde_json::from_value(recording.clone()).unwrap());
    assert_eq!(f.motion_label(), "15 Hz water · circuit events");
    recording["tracks"] = json!(1);
    f.recording = Some(serde_json::from_value(recording).unwrap());
    assert_eq!(f.motion_label(), "240 Hz motion");
}

#[test]
fn older_queue_entries_omit_the_recording_summary() {
    let saved = serde_json::to_value(film()).unwrap();
    assert!(saved.get("recording").is_none());
    assert!(
        serde_json::from_value::<Film>(saved)
            .unwrap()
            .recording
            .is_none()
    );
}

#[test]
#[ignore = "inspects the bundled films with the packaged reader protocol"]
fn examples_expose_the_complete_director_edit_to_the_studio() {
    let e = engine();
    for name in ["Breakfast Bell", "Across the Room"] {
        let film = e.inspect(&e.example(name), Cancel::default()).unwrap();
        assert_eq!(film.name, name);
        assert_eq!(film.camera, "Director");
        assert_eq!(film.motion, 240);
        let recording = film.recording.as_ref().unwrap();
        assert!(recording.tracks > 0 && recording.parts > 0);
        assert!(recording.bell > 0 && recording.impact > 0);
        assert_eq!(film.speed, 1.);
        assert!(film.audio && film.scenery && film.warnings.is_empty());
        assert_eq!(film.shots.first().unwrap().start, 0.);
        assert_eq!(film.shots.last().unwrap().end, film.duration);
        for pair in film.shots.windows(2) {
            assert_eq!(pair[0].end, pair[1].start);
            assert_eq!(film.shot(pair[1].start), pair[1].label);
        }
    }
}

#[test]
#[ignore = "uses the pinned local Node runtime and bundled examples"]
fn actual_reader_refuses_input_substitution_before_any_gpu_work() {
    let e = engine();
    let original = e.example("Breakfast Bell");
    let f = e.inspect(&original, Cancel::default()).unwrap();
    assert_eq!(f.name, "Breakfast Bell");
    let dir = tempdir().unwrap();
    let mut j = job(dir.path(), Kind::Movie);
    j.film = f;
    j.source = e.example("Across the Room");
    let err = e.run(j.request(), Cancel::default(), |_| {}).unwrap_err();
    assert!(err.to_string().contains("changed on disk"), "{err:#}");
    assert!(!j.dir.exists());
}

/// Exercise GPUI's Windows file-drop path from Entered through Submit in a
/// real application window. Block the scheduler here so the test is GPU-free.
#[test]
#[ignore = "opens the native GPUI window and reads the local Across the Room export"]
fn native_window_accepts_external_film() {
    use gpui_kit::{
        AppContext, ExternalPaths, FileDropEvent, PlatformInput, WindowOptions, point, px,
    };
    use std::{
        sync::{Arc, Mutex},
        time::Duration,
    };
    let temp = tempdir().unwrap();
    let (store, state) = Store::acquire(temp.path().into()).unwrap();
    let direction = std::env::var_os("RG_STUDIO_TEST_DIRECTION").map(PathBuf::from);
    let directed = direction.is_some();
    let verdict = Arc::new(Mutex::new(String::new()));
    let out = verdict.clone();
    gpui_kit::application()
        .with_assets(gpui_kit::assets::AllAssets)
        .run(move |cx| {
            gpui_kit::init(cx);
            crate::style::theme(cx);
            let e = engine();
            let file = direction.unwrap_or_else(|| e.example("Across the Room"));
            let (window, studio) = gpui_kit::open_window(
                WindowOptions {
                    show: !directed,
                    focus: !directed,
                    ..Default::default()
                },
                cx,
                move |w, cx| {
                    cx.new(|cx| {
                        let mut s = crate::Studio::new(store, state, None, w, cx);
                        s.engine = e;
                        s.system.checking = Some(Cancel::default());
                        s
                    })
                },
            )
            .unwrap();
            if !directed {
                cx.activate(true);
            }
            cx.spawn(async move |cx| {
                let position = point(px(240.), px(190.));
                if directed {
                    // Lay out a real target in a hidden window, which has no
                    // platform paint or mouse events before the simulated drop.
                    window
                        .update(cx, |_, w, _| w.resize(gpui_kit::size(px(1140.), px(740.))))
                        .unwrap();
                    cx.background_executor()
                        .timer(Duration::from_millis(300))
                        .await;
                    window
                        .update(cx, |_, w, cx| {
                            w.draw(cx).clear(cx);
                            w.dispatch_event(
                                PlatformInput::MouseMove(gpui_kit::MouseMoveEvent {
                                    position,
                                    ..Default::default()
                                }),
                                cx,
                            );
                        })
                        .unwrap();
                }
                for event in [
                    FileDropEvent::Entered {
                        position,
                        paths: ExternalPaths(vec![file].into()),
                    },
                    FileDropEvent::Pending { position },
                    FileDropEvent::Submit { position },
                ] {
                    cx.background_executor()
                        .timer(Duration::from_millis(300))
                        .await;
                    window
                        .update(cx, |_, w, cx| {
                            w.dispatch_event(PlatformInput::FileDrop(event), cx);
                            if directed {
                                w.draw(cx).clear(cx);
                            }
                        })
                        .unwrap();
                }
                for _ in 0..200 {
                    cx.background_executor()
                        .timer(Duration::from_millis(100))
                        .await;
                    let done = cx.update(|cx| {
                        let s = studio.read(cx);
                        if let Some(film) = &s.film {
                            *out.lock().unwrap() = if directed {
                                assert!(film.timing.is_some());
                                assert_eq!(film.shots.last().unwrap().end, film.duration);
                                assert_eq!(film.speed, 1.);
                                assert_eq!(film.count(24), (film.duration * 24.).ceil() as u32);
                                film.timing_label()
                            } else {
                                film.name.clone()
                            };
                            return true;
                        }
                        if let Some(error) = &s.error {
                            *out.lock().unwrap() = error.clone();
                            return true;
                        }
                        false
                    });
                    if done {
                        break;
                    }
                }
                cx.update(|cx| cx.quit());
            })
            .detach();
        });
    assert_eq!(
        *verdict.lock().unwrap(),
        if directed {
            "Directed"
        } else {
            "Across the Room"
        }
    );
}

fn complete_still(root: &Path, unrelated: bool) -> Job {
    let mut j = job(root, Kind::Still);
    storage::reserve(&mut j).unwrap();
    let dir = j.work();
    let id = "d1".repeat(32);
    for sub in ["frames", "linear", "receipts"] {
        fs::create_dir(dir.join(sub)).unwrap();
    }
    let png = b"verified-display";
    let exr = b"verified-scene-linear";
    fs::write(j.frame(0), png).unwrap();
    fs::write(dir.join("linear/000000.exr"), exr).unwrap();
    let receipt = json!({"id":id,"index":0,"png":{"bytes":png.len(),"sha256":hash(png)},"exr":{"bytes":exr.len(),"sha256":hash(exr)}});
    fs::write(dir.join("receipts/000000.json"), receipt.to_string()).unwrap();
    fs::write(dir.join("job.json"), json!({"id":id}).to_string()).unwrap();
    fs::write(
        dir.join("summary.json"),
        json!({"id":id,"source":j.film.digest}).to_string(),
    )
    .unwrap();
    let mut log = format!("2026-01-03T00:00:00Z RGDESKTOP {id} ready\n");
    if unrelated {
        log.push_str("user data\n");
        fs::write(dir.join("keep.txt"), "custom").unwrap();
    }
    fs::write(dir.join("render.log"), log).unwrap();
    let (outputs, note) = storage::deliver(&j, &id, &[]).unwrap();
    assert_eq!(note.is_some(), unrelated);
    j.outputs = outputs;
    assert!(storage::intact(&j));
    assert_eq!(fs::read(j.path()).unwrap(), png);
    assert!(!j.frame(0).exists());
    j
}

#[test]
fn positive_receipts_remove_only_owned_files_after_publication() {
    let root = tempdir().unwrap();
    let clean = complete_still(&root.path().join("clean"), false);
    assert!(!clean.work().exists());
    assert_eq!(fs::read_dir(clean.dir).unwrap().count(), 1);
    let extra = complete_still(&root.path().join("mixed"), true);
    assert_eq!(
        fs::read_to_string(extra.work().join("keep.txt")).unwrap(),
        "custom"
    );
    assert!(
        fs::read_to_string(extra.work().join("render.log"))
            .unwrap()
            .ends_with("user data\n")
    );
}

#[test]
fn output_collision_in_secondary_format_stops_before_publishing_either() {
    let root = tempdir().unwrap();
    let mut j = job(root.path(), Kind::Movie);
    j.settings.retain = Retain::Master;
    storage::reserve(&mut j).unwrap();
    let master = j.path().with_extension("mov");
    fs::write(&master, b"my master").unwrap();
    assert!(storage::reserve(&mut j).is_err());
    let id = "31".repeat(32);
    fs::write(
        j.work().join("summary.json"),
        json!({"id":id,"source":j.film.digest}).to_string(),
    )
    .unwrap();
    fs::write(j.work().join("film.mp4"), b"encoded").unwrap();
    assert!(storage::deliver(&j, &id, &["film.mp4".into(), "master.mov".into()]).is_err());
    assert!(!j.path().exists());
    assert_eq!(fs::read(master).unwrap(), b"my master");
}

#[test]
fn incomplete_package_is_detected_before_launching_a_child() {
    let root = tempdir().unwrap();
    let e = Engine {
        root: root.path().join("Runtime"),
    };
    for f in [
        ".tools/node_modules/node/bin/node.exe",
        "renderer/desktop.ts",
    ] {
        let p = e.root.join(f);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, b"placeholder").unwrap();
    }
    let failure = e
        .run(crate::engine::Request::doctor(), Cancel::default(), |_| {})
        .unwrap_err();
    assert!(failure.to_string().contains("Missing ffmpeg.exe"));
}

#[test]
fn the_update_restart_gate_counts_every_kind_of_pending_work() {
    let dir = tempdir().unwrap();
    let mut state = State::default();
    assert_eq!(state.queue_len(), 0);
    for kind in [Kind::Board, Kind::Preview, Kind::Movie, Kind::Still] {
        state.jobs = vec![job(dir.path(), kind)];
        for stage in [
            Stage::Waiting,
            Stage::Preparing,
            Stage::Rendering,
            Stage::Encoding,
            Stage::Verifying,
        ] {
            state.jobs[0].stage = stage;
            assert_eq!(state.queue_len(), 1);
        }
        for stage in [
            Stage::Completed,
            Stage::Failed,
            Stage::Cancelled,
            Stage::Interrupted,
        ] {
            state.jobs[0].stage = stage;
            assert_eq!(state.queue_len(), 0);
        }
    }
}

#[test]
fn pending_cancel_never_touches_disk_or_interrupts_the_current_job() {
    let root = tempdir().unwrap();
    let mut state = State::default();
    let first = job(root.path(), Kind::Movie);
    let mut second = job(root.path(), Kind::Still);
    second.name = "Second".into();
    second.dir = root.path().join(&second.name);
    let mut third = job(root.path(), Kind::Movie);
    third.name = "Third".into();
    third.dir = root.path().join(&third.name);
    state.jobs = vec![first, second, third];
    assert_eq!(state.next_waiting(), Some(0));
    let active = state.jobs[0].id.clone();
    let pending = state.jobs[1].id.clone();
    state.jobs[0].stage = Stage::Preparing;
    assert_eq!(state.next_waiting(), None);
    assert!(!state.cancel_waiting(&active));
    assert!(state.cancel_waiting(&pending));
    assert!(!state.jobs[1].dir.exists());
    assert_eq!(state.jobs[1].stage, Stage::Cancelled);
    for stage in [Stage::Rendering, Stage::Encoding, Stage::Verifying] {
        state.jobs[0].stage = stage;
        assert_eq!(state.next_waiting(), None);
    }
    state.jobs[0].stage = Stage::Completed;
    assert_eq!(state.next_waiting(), Some(2));
    state.recover();
    assert_eq!(state.next_waiting(), None);
    assert_eq!(state.jobs[2].stage, Stage::Interrupted);
}

#[test]
fn moving_an_optional_master_does_not_prevent_verified_mp4_playback() {
    let root = tempdir().unwrap();
    let mut j = job(root.path(), Kind::Movie);
    fs::create_dir(&j.dir).unwrap();
    fs::write(j.path(), b"encoded").unwrap();
    j.outputs = vec![
        Receipt {
            file: "First edit.mp4".into(),
            bytes: 7,
            digest: hash(b"encoded"),
        },
        Receipt {
            file: "First edit.mov".into(),
            bytes: 5,
            digest: hash(b"moved"),
        },
    ];
    assert!(!storage::intact(&j));
    assert!(storage::playable(&j));
    fs::write(j.path(), b"changed").unwrap();
    assert!(!storage::playable(&j));
}

#[test]
#[ignore = "uses the pinned local Node runtime to start a short-lived process tree"]
fn managed_process_terminates_descendants_when_the_owner_closes() {
    use std::{
        io::{BufRead, BufReader, Write},
        process::Command,
    };
    use windows_sys::Win32::{
        Foundation::{CloseHandle, WAIT_OBJECT_0, WAIT_TIMEOUT},
        System::Threading::{OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject},
    };
    let mut cmd = Command::new(engine().root.join(".tools/node_modules/node/bin/node.exe"));
    // The stdin handshake is the same one used before starting a GPU worker.
    cmd.args(["--input-type=commonjs","-e",r#"
        process.stdin.once('data',()=>{
            const child=require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},12000)'],{windowsHide:true,stdio:'ignore'})
            console.log(child.pid)
        })
    "#]);
    let mut process = crate::process::Process::spawn(&mut cmd).unwrap();
    writeln!(process.child.stdin.as_mut().unwrap(), "start").unwrap();
    let id = BufReader::new(process.child.stdout.take().unwrap())
        .lines()
        .next()
        .unwrap()
        .unwrap()
        .parse::<u32>()
        .unwrap();
    // Open only the synchronization handle for the specific test descendant.
    let grandchild = unsafe { OpenProcess(PROCESS_SYNCHRONIZE, 0, id) };
    assert!(!grandchild.is_null());
    let before = unsafe { WaitForSingleObject(grandchild, 0) };
    drop(process);
    let after = unsafe { WaitForSingleObject(grandchild, 3000) };
    unsafe {
        CloseHandle(grandchild);
    }
    assert_eq!(before, WAIT_TIMEOUT);
    assert_eq!(after, WAIT_OBJECT_0);
}
