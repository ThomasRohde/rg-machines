use super::*;
use std::fs;
use tempfile::tempdir;

fn receipt(track: Track, lufs: f32, peak: f32) -> Receipt {
    Receipt {
        cached: true,
        track,
        key: "ef".repeat(32),
        sha256: None,
        path: None,
        lufs,
        peak,
    }
}

fn waveform(track: Track, level: f32, samples: &[i16]) -> Arc<Wave> {
    Arc::new(Wave {
        receipt: receipt(track, level, 0.9),
        peaks: [0.; BARS],
        pcm: samples
            .iter()
            .flat_map(|x| [*x, -*x])
            .flat_map(i16::to_le_bytes)
            .collect(),
    })
}
fn left(pcm: &[u8]) -> Vec<i16> {
    pcm.as_chunks::<4>()
        .0
        .iter()
        .map(|p| i16::from_le_bytes([p[0], p[1]]))
        .collect()
}
fn stereo(bits: u16, samples: &[u8]) -> Vec<u8> {
    let len = samples.len() as u32;
    let stride = bits / 4;
    let mut wav = b"RIFF".to_vec();
    wav.extend((36 + len).to_le_bytes());
    wav.extend(b"WAVEfmt ");
    wav.extend(16u32.to_le_bytes());
    wav.extend(1u16.to_le_bytes());
    wav.extend(2u16.to_le_bytes());
    wav.extend((RATE as u32).to_le_bytes());
    wav.extend((RATE as u32 * stride as u32).to_le_bytes());
    wav.extend(stride.to_le_bytes());
    wav.extend(bits.to_le_bytes());
    wav.extend(b"data");
    wav.extend(len.to_le_bytes());
    wav.extend(samples);
    wav
}

#[test]
fn wav_input_is_validated_and_monitor_conversion_never_changes_the_master() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("studio.wav");
    let r = || Receipt {
        path: Some(path.clone()),
        sha256: Some(storage::digest(&path).unwrap()),
        ..receipt(Track::Studio, -24., 1.)
    };
    let samples = [-8_388_608i32, 8_388_607, 256, -256, 0, 0]
        .into_iter()
        .flat_map(|v| v.to_le_bytes().into_iter().take(3))
        .collect::<Vec<_>>();
    let wav = stereo(24, &samples);
    fs::write(&path, &wav).unwrap();
    let token = Cancel::default();
    let wave = Wave::read(r(), 3, &token).unwrap();
    assert_eq!(wave.frames(), 3);
    assert_eq!(wave.peaks[0], 1.);
    assert_eq!(wave.sample(0), -32768.);
    assert_eq!(wave.sample(1), 32767.);
    assert_eq!(wave.tail(1).unwrap(), [1, 0, 255, 255, 0, 0, 0, 0]);
    assert!(wave.tail(3).is_err());
    assert_eq!(fs::read(&path).unwrap(), wav);
    assert!(Wave::read(r(), 2, &token).is_err());
    assert!(Wave::read(r(), usize::MAX, &token).is_err());
    let mismatched = Receipt {
        sha256: Some("0".repeat(64)),
        ..r()
    };
    assert!(Wave::read(mismatched, 3, &token).is_err());
    for idx in [0, 4, 8, 16, 20, 22, 24, 28, 32, 34, 36, 40] {
        let mut bad = wav.clone();
        bad[idx] ^= 1;
        fs::write(&path, bad).unwrap();
        assert!(Wave::read(r(), 3, &token).is_err());
    }
    let bytes = [0, 0, 255, 127];
    fs::write(&path, stereo(16, &bytes)).unwrap();
    let original = || Receipt {
        track: Track::Original,
        ..r()
    };
    assert_eq!(Wave::read(original(), 1, &token).unwrap().pcm, bytes);
    token.stop();
    assert!(Wave::read(original(), 1, &token).is_err());
}

#[test]
fn switching_tracks_crossfades_at_the_same_absolute_sample_and_seeking_keeps_the_tail() {
    let signal: Vec<i16> = (0..(BLOCK * 4 + 10)).map(|i| (23000 - i) as i16).collect();
    let start = 7;
    let pair = [
        Some(waveform(Track::Original, -16., &signal)),
        Some(waveform(Track::Studio, -22., &signal)),
    ];
    let mut mixer = Mixer::new(&pair, start).unwrap();
    let _ = mixer.next(0).unwrap();
    let switched = mixer.next(1).unwrap();
    assert_eq!(left(&switched), signal[start + BLOCK..start + BLOCK * 2]);
    assert_eq!(mixer.cursor, start + BLOCK * 2);
    let muted = left(&mixer.next(5).unwrap());
    assert!(muted.windows(2).all(|s| s[0] >= s[1] && s[0] - s[1] < 60));
    assert_eq!(muted.last(), Some(&0));
    let _ = mixer.next(1).unwrap();
    assert_eq!(left(&mixer.next(1).unwrap()), signal[start + BLOCK * 4..]);
    assert_eq!(mixer.cursor, signal.len());
}

#[test]
fn level_matching_is_monitor_only_and_silent_or_unavailable_channels_are_safe() {
    let original = waveform(Track::Original, -16., &[20000; 3 * BLOCK]);
    let studio = waveform(
        Track::Studio,
        -16. - 20. * 2f32.log10(),
        &[10000; 3 * BLOCK],
    );
    let pair = [Some(original.clone()), Some(studio.clone())];
    let gains = trims(&pair).unwrap();
    assert!((gains[0] - 0.5).abs() < 0.0001);
    assert_eq!(gains[1], 1.);
    let mut mixer = Mixer::new(&pair, 0).unwrap();
    let _ = mixer.next(2).unwrap();
    assert!(
        left(&mixer.next(3).unwrap())
            .into_iter()
            .all(|v| v == 10000)
    );
    assert_eq!(original.sample(0), 20000.);
    assert_eq!(studio.sample(0), 10000.);
    let silent = waveform(Track::Studio, -120., &[0; 3 * BLOCK]);
    assert!(trims(&[Some(original.clone()), Some(silent)]).is_none());
    let missing = [Some(original.clone()), None];
    assert!(Mixer::new(&missing, 0).unwrap().next(1).is_err());
    assert!(
        Mixer::new(
            &[Some(original), Some(waveform(Track::Studio, -12., &[1]))],
            0
        )
        .is_err()
    );
    assert!(Mixer::new(&[None, None], 0).is_err());
}

#[test]
#[ignore = "opens a Windows wave output device with digital silence only"]
fn winmm_playback_uses_the_same_clock_for_both_buffers() {
    let sample = vec![0; RATE / 4 + 7];
    let pair = [
        Some(waveform(Track::Original, -120., &sample)),
        Some(waveform(Track::Studio, -120., &sample)),
    ];
    let monitor = Monitor::default();
    let switch = monitor.clone();
    let task = thread::spawn(move || {
        thread::sleep(Duration::from_millis(80));
        switch.switch(Track::Studio, false, false);
    });
    let started = Instant::now();
    monitor.play(&pair, 7).unwrap();
    task.join().unwrap();
    assert_eq!(monitor.position(), sample.len());
    assert!(started.elapsed() >= Duration::from_millis(150));
}
