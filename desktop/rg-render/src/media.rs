//! Decode on demand. A video stream never accumulates more than two queued
//! frames. The exported stereo soundtrack is bounded by the film contract.
use crate::{
    audio::Track,
    audition::Wave,
    engine::{Cancel, Engine},
    model::{Job, Kind},
    process::Process,
    style::{Picture, image_bgra},
};
use anyhow::{Context, Result, ensure};
use async_channel::Sender;
use std::{
    io::Read,
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
#[path = "../../../renderer/studio/src/speaker.rs"]
mod speaker;
pub(crate) use speaker::Speaker;

#[derive(Clone, Debug)]
pub struct Media {
    pub id: String,
    pub kind: Kind,
    pub file: PathBuf,
    pub width: u32,
    pub rate: u32,
    pub first: u32,
    pub count: u32,
    pub track: Track,
}
pub enum Playback {
    Muted,
    Encoded,
    Preview(std::sync::Arc<Wave>),
}
impl Media {
    /// Preview frames are reusable even when a different track is selected.
    /// A missing selection returns None. Never use an unrelated encoded mix.
    pub fn playback(
        &self,
        selected: Track,
        wave: Option<&std::sync::Arc<Wave>>,
    ) -> Option<Playback> {
        if self.kind != Kind::Preview {
            return Some(if self.track == Track::Silent {
                Playback::Muted
            } else {
                Playback::Encoded
            });
        }
        if selected == Track::Silent {
            Some(Playback::Muted)
        } else if let Some(wave) = wave.filter(|w| w.receipt.track == selected) {
            Some(Playback::Preview(wave.clone()))
        } else if selected == Track::Original && self.track == Track::Original {
            Some(Playback::Encoded)
        } else {
            None
        }
    }
    pub fn from_job(job: &Job) -> Self {
        Self {
            id: job.id.clone(),
            kind: job.kind,
            file: job.path(),
            width: job.settings.width,
            rate: job.settings.fps,
            first: job.first,
            count: job.total(),
            track: if matches!(job.kind, Kind::Movie | Kind::Preview) {
                job.settings.track(&job.film)
            } else {
                Track::Silent
            },
        }
    }
    pub fn time(&self, index: u32) -> f64 {
        (index + self.first) as f64 / self.rate as f64
    }
    pub fn index(&self, seconds: f64) -> u32 {
        ((seconds * self.rate as f64).round() as u32)
            .saturating_sub(self.first)
            .min(self.count - 1)
    }
    fn decoder(&self, engine: &Engine, index: u32) -> Command {
        let mut cmd = Command::new(engine.tool("ffmpeg"));
        cmd.args([
            "-nostdin",
            "-v",
            "error",
            "-threads",
            "3",
            "-filter_threads",
            "2",
            "-ss",
            &format!("{:.9}", index as f64 / self.rate as f64),
            "-i",
        ])
        .arg(&self.file)
        .stderr(Stdio::null());
        cmd
    }
    fn audio(&self, engine: &Engine, index: u32) -> Result<Vec<u8>> {
        let mut cmd = self.decoder(engine, index);
        cmd.args(["-vn", "-ac", "2", "-ar", "48000", "-f", "s16le", "pipe:1"]);
        let mut p = Process::spawn(&mut cmd)?;
        let mut pcm = Vec::new();
        const LIMIT: u64 = 46 * 1024 * 1024;
        p.child
            .stdout
            .take()
            .unwrap()
            .take(LIMIT)
            .read_to_end(&mut pcm)?;
        ensure!(
            pcm.len() < LIMIT as usize && !pcm.is_empty() && p.child.wait()?.success(),
            "Could not decode the stereo track."
        );
        Ok(pcm)
    }
    pub fn stream(
        &self,
        engine: &Engine,
        index: u32,
        play: bool,
        playback: Playback,
        stop: Cancel,
        tx: &Sender<Packet>,
    ) -> Result<()> {
        stop.check()?;
        ensure!(
            self.file.is_file(),
            "This result has moved. Locate the file or render it again."
        );
        ensure!(
            [768, 960, 1920, 3840].contains(&self.width)
                && self.rate > 0
                && self.count > 0
                && index < self.count,
            "Invalid media dimensions or time."
        );
        let width = if play {
            self.width.min(1920)
        } else {
            self.width
        };
        let height = width * 9 / 16;
        let mut cmd = self.decoder(engine, index);
        cmd.args([
            "-an",
            "-vf",
            &format!("scale={width}:{height}:flags=bilinear"),
            "-pix_fmt",
            "bgra",
            "-fps_mode",
            "passthrough",
        ]);
        if !play {
            cmd.args(["-frames:v", "1"]);
        }
        cmd.args(["-f", "rawvideo", "pipe:1"]);
        let mut p = Process::spawn(&mut cmd)?;
        let mut out = p.child.stdout.take().unwrap();
        let mut audio = None;
        let end = if play { self.count } else { index + 1 };
        let mut start = Instant::now();
        for i in index..end {
            stop.check()?;
            let mut raw = vec![0u8; (width * height * 4) as usize];
            out.read_exact(&mut raw).context(
                "This result could not be decoded. Check the movie and FFmpeg installation.",
            )?;
            if i == index {
                if play && !matches!(playback, Playback::Muted) {
                    // A preview can reuse its video across soundtrack changes.
                    // An explicit movie review always decodes the delivery itself.
                    let pcm = if let Playback::Preview(wave) = &playback {
                        wave.tail((u64::from(index) * 48_000 / u64::from(self.rate)) as usize)
                    } else {
                        self.audio(engine, index)
                    };
                    let played = pcm.and_then(|pcm| {
                        stop.check()?;
                        Speaker::play(pcm)
                    });
                    match played {
                        Ok(s) => {
                            audio = Some(s);
                            let _ = tx.send_blocking(Packet::Audio);
                        }
                        Err(e) => {
                            let _ = tx.send_blocking(Packet::Warning(format!(
                                "Audio unavailable. {e:#}"
                            )));
                        }
                    }
                }
                start = Instant::now();
            }
            let due = Duration::from_secs_f64((i - index) as f64 / self.rate as f64);
            // When decode lags behind the clock, discard stale display frames,
            // never stretch the recording or slow the soundtrack.
            if i > index
                && i + 1 < end
                && start.elapsed() > due + Duration::from_secs_f64(1. / self.rate as f64)
            {
                continue;
            }
            wait_until(&stop, start, due)?;
            let frame = image::RgbaImage::from_raw(width, height, raw).unwrap();
            let packet = Packet::Image(i, image_bgra(frame));
            if tx.send_blocking(packet).is_err() {
                break;
            }
        }
        if play {
            wait_until(
                &stop,
                start,
                Duration::from_secs_f64((end - index) as f64 / self.rate as f64),
            )?
        }
        drop(audio);
        Ok(())
    }
}
fn wait_until(stop: &Cancel, start: Instant, due: Duration) -> Result<()> {
    while let Some(left) = due.checked_sub(start.elapsed()) {
        stop.check()?;
        thread::sleep(left.min(Duration::from_millis(12)));
    }
    stop.check()
}
pub enum Packet {
    Image(u32, Picture),
    Audio,
    Warning(String),
    End(Result<()>),
}
