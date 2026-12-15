//! One sample cursor and one WinMM queue for both monitor channels. The
//! crossfade and loudness trim are confined to audition. Deliveries and
//! video previews always use the selected track at its unmodified level.
use crate::{
    audio::{Receipt, Track},
    engine::Cancel,
    media::Speaker,
    storage,
};
use anyhow::{Context, Result, ensure};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::Read,
    sync::{
        Arc,
        atomic::{AtomicU8, AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

pub const RATE: usize = 48_000;
pub const BARS: usize = 104;
const BLOCK: usize = RATE / 100;
const BLOCKS: usize = 4;
pub type Pair = [Option<Arc<Wave>>; 2];

pub struct Wave {
    pub receipt: Receipt,
    pub peaks: [f32; BARS],
    // The existing WinMM playback path outputs 16-bit. Store a bounded
    // monitor copy here. The CLI keeps the original unmodified WAV for export.
    pcm: Vec<u8>,
}
impl Wave {
    pub fn read(receipt: Receipt, frames: usize, cancel: &Cancel) -> Result<Self> {
        let path = receipt.path.as_ref().context("No cached soundtrack.")?;
        let bits = if receipt.track == Track::Studio {
            24
        } else {
            16
        };
        let stride = bits / 4;
        ensure!(
            (1..=241 * RATE).contains(&frames)
                && receipt.cached
                && receipt.track != Track::Silent
                && receipt.lufs.is_finite()
                && receipt.peak.is_finite()
                && receipt.peak >= 0.
                && !receipt.key.is_empty(),
            "Invalid Studio Audio cache receipt."
        );
        let bytes = frames * stride;
        ensure!(
            storage::plain(path, false)? == (44 + bytes) as u64,
            "The cached soundtrack length changed. Generate it again."
        );
        let mut file = File::open(path)?;
        let mut header = [0; 44];
        file.read_exact(&mut header)?;
        let word = |i| u32::from_le_bytes(header[i..i + 4].try_into().unwrap()) as usize;
        let short = |i| u16::from_le_bytes(header[i..i + 2].try_into().unwrap()) as usize;
        ensure!(
            &header[..4] == b"RIFF"
                && word(4) == bytes + 36
                && &header[8..16] == b"WAVEfmt "
                && word(16) == 16
                && short(20) == 1
                && short(22) == 2
                && word(24) == RATE
                && word(28) == RATE * stride
                && short(32) == stride
                && short(34) == bits
                && &header[36..40] == b"data"
                && word(40) == bytes,
            "Expected a complete 48 kHz stereo PCM{bits} soundtrack."
        );
        let mut peaks = [0f32; BARS];
        let mut checksum = Sha256::new();
        checksum.update(header);
        let mut pcm = Vec::with_capacity(frames * 4);
        let mut buf = vec![0; 8192 * stride];
        for start in (0..frames).step_by(8192) {
            cancel.check()?;
            let n = (frames - start).min(8192);
            let block = &mut buf[..n * stride];
            file.read_exact(block)?;
            checksum.update(&*block);
            for (i, sample) in block.chunks_exact(bits / 8).enumerate() {
                let v = if bits == 24 {
                    let s = i32::from_le_bytes([0, sample[0], sample[1], sample[2]]);
                    (((s >> 8) + 128) >> 8).min(i16::MAX as i32) as i16
                } else {
                    i16::from_le_bytes([sample[0], sample[1]])
                };
                pcm.extend_from_slice(&v.to_le_bytes());
                let bin = (start + i / 2) * BARS / frames;
                peaks[bin] = peaks[bin].max(f32::from(v).abs() / 32768.);
            }
        }
        ensure!(
            receipt.sha256 == Some(format!("{:x}", checksum.finalize())),
            "The cached soundtrack changed during playback preparation. Generate it again."
        );
        Ok(Self {
            receipt,
            peaks,
            pcm,
        })
    }
    pub fn frames(&self) -> usize {
        self.pcm.len() / 4
    }
    pub fn tail(&self, frame: usize) -> Result<Vec<u8>> {
        ensure!(
            frame < self.frames(),
            "Preview starts outside the soundtrack."
        );
        Ok(self.pcm[frame * 4..].to_vec())
    }
    fn sample(&self, index: usize) -> f32 {
        f32::from(i16::from_le_bytes([
            self.pcm[index * 2],
            self.pcm[index * 2 + 1],
        ]))
    }
}

/// Match integrated loudness by attenuating the louder recording. Never
/// boost a sparse or silent source to meet a target. Preserve peak headroom.
pub fn trims(pair: &Pair) -> Option<[f32; 2]> {
    let a = &pair[0].as_ref()?.receipt;
    let b = &pair[1].as_ref()?.receipt;
    if a.lufs.min(b.lufs) <= -100. || a.peak.min(b.peak) == 0. {
        return None;
    }
    let target = a.lufs.min(b.lufs);
    let scale = |level: f32| 10f32.powf((target - level) / 20.);
    let (a_gain, b_gain) = (scale(a.lufs), scale(b.lufs));
    let safe = 1f32.min(0.98 / (a.peak * a_gain).max(b.peak * b_gain));
    Some([a_gain * safe, b_gain * safe])
}

#[derive(Clone, Default)]
pub struct Monitor {
    pub token: Cancel,
    mode: Arc<AtomicU8>,
    frame: Arc<AtomicUsize>,
}
impl Monitor {
    pub fn at(start: usize) -> Self {
        Self {
            frame: Arc::new(AtomicUsize::new(start)),
            ..Default::default()
        }
    }
    pub fn switch(&self, track: Track, matched: bool, muted: bool) {
        let bits = (track == Track::Studio) as u8 | ((matched as u8) << 1) | ((muted as u8) << 2);
        self.mode.store(bits, Ordering::Release);
    }
    pub fn position(&self) -> usize {
        self.frame.load(Ordering::Acquire)
    }
    pub fn play(&self, pair: &Pair, start: usize) -> Result<()> {
        self.token.check()?;
        let mut mixer = Mixer::new(pair, start)?;
        let mut speaker = Speaker::open()?;
        let mut last = Instant::now();
        self.frame.store(start, Ordering::Release);
        loop {
            self.token.check()?;
            while let Some(n) = speaker.completed()? {
                self.frame.fetch_add(n, Ordering::Release);
                last = Instant::now();
            }
            while speaker.pending() < BLOCKS && mixer.cursor < mixer.end {
                let mode = self.mode.load(Ordering::Acquire);
                speaker.write(mixer.next(mode)?)?;
            }
            if speaker.pending() == 0 {
                return Ok(());
            }
            ensure!(
                last.elapsed() < Duration::from_secs(3),
                "Playback device timed out."
            );
            thread::sleep(Duration::from_millis(3));
        }
    }
}

struct Mixer<'a> {
    pair: &'a Pair,
    cursor: usize,
    end: usize,
    gains: [f32; 2],
    trims: [f32; 2],
}
impl<'a> Mixer<'a> {
    fn new(pair: &'a Pair, start: usize) -> Result<Self> {
        let mut inputs = pair.iter().flatten();
        let end = inputs
            .next()
            .context("Generate the soundtrack first.")?
            .frames();
        ensure!(
            start < end && inputs.all(|wave| wave.frames() == end),
            "The two recordings do not share the same timeline."
        );
        Ok(Self {
            pair,
            cursor: start,
            end,
            gains: [0.; 2],
            trims: trims(pair).unwrap_or([1.; 2]),
        })
    }
    fn next(&mut self, mode: u8) -> Result<Vec<u8>> {
        let selection = usize::from(mode & 1);
        ensure!(
            self.pair[selection].is_some(),
            "The selected soundtrack is unavailable."
        );
        let mut target = [0f32; 2];
        if mode & 4 == 0 {
            target[selection] = if mode & 2 != 0 {
                self.trims[selection]
            } else {
                1.
            };
        }
        if self.cursor == 0 {
            // Preserve a strike on sample zero. Ramp only into seeks or switches.
            self.gains = target;
        }
        let frames = BLOCK.min(self.end - self.cursor);
        let mut pcm = Vec::with_capacity(4 * frames);
        for i in 0..frames {
            // A linear 10 ms crossfade keeps correlated attacks below the
            // higher input peak. Both channels advance on this same cursor.
            let t = (i + 1) as f32 / BLOCK as f32;
            for ch in 0..2 {
                let index = 2 * self.cursor + ch;
                let mut value = 0.;
                for (j, wave) in self.pair.iter().enumerate() {
                    let gain = self.gains[j] + (target[j] - self.gains[j]) * t;
                    if let Some(wave) = wave {
                        value += gain * wave.sample(index);
                    }
                }
                pcm.extend_from_slice(&(value.round() as i16).to_le_bytes());
            }
            self.cursor += 1;
        }
        self.gains = target;
        Ok(pcm)
    }
}

#[cfg(test)]
mod tests;
