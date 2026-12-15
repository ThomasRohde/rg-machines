use super::*;
use crate::{
    audio::{Acoustics, Environment, Operation, Session, Track, request},
    audition::{RATE, Wave},
    media::Playback,
};

#[test]
fn old_profiles_open_in_their_original_state_and_opt_in_is_recording_specific() {
    let mut film = film();
    let mut settings: Settings = serde_json::from_value(json!({"audio":false})).unwrap();
    assert_eq!(settings.track(&film), Track::Silent);
    let restored: Settings = serde_json::from_value(json!({"audio":true})).unwrap();
    assert_eq!(restored.track(&film), Track::Original);
    let mut serialized = serde_json::to_value(&film).unwrap();
    serialized.as_object_mut().unwrap().remove("audioOnly");
    let previous: Film = serde_json::from_value(serialized).unwrap();
    assert!(!previous.audio_only);
    film.audio = false;
    assert_eq!(restored.track(&film), Track::Silent);
    settings.set_track(Track::Studio);
    settings.studio.environment = Environment::Room;
    settings.studio.room = 0;
    settings.studio.ambience = 0;
    let mut state = State::default();
    settings.remember(&film, &mut state.film_audio);
    let state: State = serde_json::from_slice(&serde_json::to_vec(&state).unwrap()).unwrap();
    let mut reopened = Settings::default();
    reopened.recall(&film, &state.film_audio, true);
    assert_eq!(reopened.track(&film), Track::Studio);
    assert_eq!(reopened.studio, settings.studio);
    film.digest = "55".repeat(32);
    let mut other = Settings::default();
    other.recall(&film, &state.film_audio, true);
    assert_eq!(other.track(&film), Track::Silent);
    assert_eq!(other.studio, Acoustics::default());
    film.audio = true;
    film.digest = "56".repeat(32);
    other.recall(&film, &state.film_audio, true);
    assert_eq!(other.track(&film), Track::Original);
    other.recall(&film, &state.film_audio, false);
    assert_eq!(other.track(&film), Track::Silent);
}

#[test]
fn cached_preview_never_plays_a_different_mix_while_the_new_mix_is_missing() {
    let root = tempdir().unwrap();
    let mut preview = Media::from_job(&job(root.path(), Kind::Preview));
    assert!(matches!(
        preview.playback(Track::Silent, None),
        Some(Playback::Muted)
    ));
    assert!(matches!(
        preview.playback(Track::Original, None),
        Some(Playback::Encoded)
    ));
    assert!(preview.playback(Track::Studio, None).is_none());
    preview.track = Track::Studio;
    assert!(preview.playback(Track::Original, None).is_none());
    assert!(preview.playback(Track::Studio, None).is_none());
    let movie = Media::from_job(&job(root.path(), Kind::Movie));
    assert!(matches!(
        movie.playback(Track::Studio, None),
        Some(Playback::Encoded)
    ));
}

#[test]
fn audio_selection_is_frozen_in_video_jobs_even_for_a_take_without_an_embedded_mix() {
    let root = tempdir().unwrap();
    let mut film = film();
    film.audio = false;
    let mut s = Settings::default();
    s.set_track(Track::Studio);
    s.studio.environment = Environment::Table;
    s.studio.room = 42;
    s.studio.ambience = 0;
    let plan = |kind, s: &Settings| {
        Job::plan(
            kind,
            &film,
            Path::new("Clockwork.rgtake"),
            root.path(),
            "Clock",
            s,
            (1, 23),
        )
        .unwrap()
    };
    let preview = plan(Kind::Preview, &s);
    let movie = plan(Kind::Movie, &s);
    assert!(movie.request().clip);
    assert_eq!(preview.settings.fps, THUMB_RATE);
    assert_eq!(preview.settings.studio, movie.settings.studio);
    for kind in [Kind::Board, Kind::Still] {
        let j = plan(kind, &s);
        assert!(j.request().argv.iter().all(|arg| arg != "--soundtrack"));
        assert_eq!(Media::from_job(&j).track, Track::Silent);
    }
    s.set_track(Track::Silent);
    let silent = plan(Kind::Preview, &s);
    assert!(silent.request().silent);
    assert!(
        silent
            .request()
            .argv
            .windows(2)
            .any(|a| a == ["--soundtrack", "silent"])
    );
    assert_eq!(Media::from_job(&silent).track, Track::Silent);
    for job in [movie, preview] {
        let reopened: Job = serde_json::from_slice(&serde_json::to_vec(&job).unwrap()).unwrap();
        let req = reopened.request();
        assert_eq!(req.digest.as_ref(), Some(&film.digest));
        assert!(!req.silent);
        assert_eq!(Media::from_job(&reopened).track, Track::Studio);
        for pair in [
            ["--soundtrack", "studio"],
            ["--environment", "table"],
            ["--room", "42"],
            ["--ambience", "0"],
        ] {
            assert!(req.argv.windows(2).any(|a| a == pair));
        }
    }
}

#[test]
fn delivery_refuses_a_mismatched_soundtrack_or_room_before_publishing() {
    let dir = tempdir().unwrap();
    let mut movie = job(dir.path(), Kind::Movie);
    movie.settings.set_track(Track::Studio);
    movie.settings.studio.room = 25;
    movie.settings.retain = Retain::All;
    storage::reserve(&mut movie).unwrap();
    let id = "72".repeat(32);
    let files = ["film.mp4".into(), "master.mov".into()];
    for file in &files {
        fs::write(movie.work().join(file), b"encoded").unwrap();
    }
    let deliver = |track: &str, room: u8| {
        let data = json!({"id":id,"source":movie.film.digest,
            "audio":{"track":track,"settings":{"environment":"auto","room":room,"ambience":12}}});
        fs::write(movie.work().join("summary.json"), data.to_string()).unwrap();
        storage::deliver(&movie, &id, &files)
    };
    for (track, room) in [("original", 25), ("silent", 25), ("studio", 65)] {
        assert!(deliver(track, room).is_err());
        assert!(!movie.path().exists() && !movie.path().with_extension("mov").exists());
    }
    assert_eq!(deliver("studio", 25).unwrap().0.len(), 2);
}

#[test]
fn audio_commands_are_independent_of_the_gpu_and_carry_the_verified_source_digest() {
    let root = tempdir().unwrap();
    let mut film = film();
    film.audio_only = true;
    film.audio = false;
    let input = Path::new("Midnight in the Toy Shop.rgtake");
    assert!(
        Job::plan(
            Kind::Movie,
            &film,
            input,
            root.path(),
            "Shop",
            &Settings::default(),
            (0, 10)
        )
        .is_err()
    );
    let req = |op| {
        request(
            input,
            &film.digest,
            Track::Studio,
            Acoustics::default(),
            &op,
        )
    };
    assert!(req(Operation::Probe).argv.iter().any(|a| a == "--status"));
    assert!(
        req(Operation::Regenerate)
            .argv
            .iter()
            .any(|a| a == "--regenerate")
    );
    let out = root.path().join("Studio export.wav");
    let export = req(Operation::Export(out.clone()));
    assert_eq!(export.digest.as_ref(), Some(&film.digest));
    assert_eq!(export.argv[0], "audio");
    assert_eq!(export.argv[1], input.to_string_lossy());
    assert_eq!(export.argv.last().unwrap(), &out.to_string_lossy());
    for pair in [
        ["--environment", "auto"],
        ["--room", "65"],
        ["--ambience", "12"],
    ] {
        assert!(export.argv.windows(2).any(|a| a == pair));
    }
    let original = request(
        input,
        &film.digest,
        Track::Original,
        Acoustics::default(),
        &Operation::Probe,
    );
    assert_eq!(
        original.argv,
        ["audio", input.to_str().unwrap(), "--soundtrack", "original"]
    );
}

#[test]
fn audio_bridge_is_strict_and_workspace_changes_cancel_both_workers() {
    let status = json!({"event":"soundtrack","track":"studio","cached":false, "key":"a", "path":null,"lufs":-120.0,"peak":0.0});
    assert!(
        matches!(serde_json::from_value::<Event>(status.clone()).unwrap(), Event::Soundtrack(r) if !r.cached && r.track == Track::Studio)
    );
    let mut invalid = status;
    invalid["track"] = json!("fallback");
    assert!(serde_json::from_value::<Event>(invalid).is_err());
    assert!(
        matches!(serde_json::from_value::<Event>(json!({"event":"synthesis", "progress":0.25})).unwrap(), Event::Synthesis { progress } if progress == 0.25)
    );
    let mut session = Session::default();
    let token = Cancel::default();
    session.work = Some(crate::audio::Work {
        token: token.clone(),
        command: Operation::Generate,
        progress: 0.,
    });
    let other = crate::audition::Monitor::default();
    session.listening = Some(other.clone());
    session.resume = Some((String::from("earlier preview"), 22));
    session.reset();
    assert!(token.stopped() && other.token.stopped());
    assert!(session.resume.is_none() && !session.busy());
}

#[test]
#[ignore = "requires the local Node bridge, example and compiled Studio Audio worker"]
fn independent_audio_bridge_generates_exports_and_reuses_the_same_recording() {
    let e = engine();
    let source = e.example("Breakfast Bell");
    let film = e.inspect(&source, Cancel::default()).unwrap();
    let dir = tempdir().unwrap();
    let token = Cancel::default();
    let export = dir.path().join("Breakfast Bell.wav");
    let run = |track, action| {
        let mut reply = None;
        let req = request(&source, &film.digest, track, Acoustics::default(), &action);
        e.run(req, token.clone(), |event| {
            if let Event::Soundtrack(r) = event {
                reply = Some(r)
            }
        })
        .unwrap();
        let receipt = reply.unwrap();
        assert!(receipt.cached);
        assert_eq!(receipt.track, track);
        Wave::read(
            receipt,
            (film.duration * RATE as f64 / film.speed).ceil() as usize,
            &token,
        )
        .unwrap()
    };
    let original = run(Track::Original, Operation::Generate);
    let studio = run(Track::Studio, Operation::Regenerate);
    let check = run(Track::Studio, Operation::Probe);
    let saved = run(Track::Studio, Operation::Export(export.clone()));
    assert_eq!(studio.frames(), original.frames());
    assert_ne!(studio.receipt.key, original.receipt.key);
    assert_eq!(studio.receipt.key, check.receipt.key);
    assert_eq!(studio.receipt.key, saved.receipt.key);
    assert_eq!(
        fs::read(export).unwrap(),
        fs::read(studio.receipt.path.unwrap()).unwrap()
    );
    assert_ne!(original.peaks, studio.peaks);
    let swapped = request(
        &e.example("Across the Room"),
        &film.digest,
        Track::Studio,
        Acoustics::default(),
        &Operation::Generate,
    );
    assert!(
        e.run(swapped, token, |_| {})
            .unwrap_err()
            .to_string()
            .contains("changed on disk")
    );
}
