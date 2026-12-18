//! The simulators continue to excite surfaces, resonators and mechanisms in
//! source seconds. Only the audible voices cross into presentation time.
//! Each traversal has its own playback of a cue. Holds carry no new motion.
use crate::clock::{Sound, Span, Timing};
use crate::{RATE, dsp::smooth};
use std::ops::Range;

const HZ: f64 = RATE as f64;
pub(crate) const FADE: usize = 144; // 3 ms to de-click a stopped or jumped source
#[inline]
fn index(t: f64) -> usize {
    (t * HZ).round() as usize
}

pub struct Edit {
    pub timing: Timing,
    traversals: Vec<Range<usize>>,
    motion: Vec<Range<usize>>,
}

impl Edit {
    pub fn new(timing: Timing) -> Self {
        let spans = &timing.spans;
        let mut traversals = Vec::new();
        let mut motion = Vec::new();
        let mut i = 0;
        for pass in spans.chunk_by(|a, b| (a.to - b.from).abs() < 1e-8) {
            traversals.push(i..i + pass.len());
            for run in pass.chunk_by(|a, b| a.to > a.from && b.to > b.from) {
                if run[0].to > run[0].from {
                    motion.push(i..i + run.len());
                }
                i += run.len();
            }
        }
        Self {
            timing,
            traversals,
            motion,
        }
    }

    /// The first span reaching the cue owns it, including a subsequent freeze.
    /// Return the audible interval. At a replay cut, the incoming traversal
    /// owns its first sample and the outgoing one excludes its endpoint.
    pub fn arrivals(&self, t: f64) -> impl Iterator<Item = Range<usize>> + '_ {
        self.traversals.iter().filter_map(move |pass| {
            let spans = &self.timing.spans[pass.clone()];
            let s = spans.get(spans.partition_point(|s| s.to < t))?;
            let start = index(s.inverse(t));
            let end = index(spans.last()?.end);
            (s.from <= t && start < end).then_some(start..end)
        })
    }

    /// Retime one source voice. Source position is passed separately so the
    /// stereo image follows physical placement even when the pitch is kept.
    pub fn stream(
        &self,
        t: f64,
        mono: &[f32],
        mut emit: impl FnMut(usize, &[f32], &dyn Fn(usize) -> usize),
    ) {
        if mono.is_empty() {
            return;
        }
        let stop = t + mono.len() as f64 / HZ;
        for run in &self.motion {
            let spans = &self.timing.spans[run.clone()];
            let first = spans.partition_point(|s| s.to <= t);
            let last = spans.partition_point(|s| s.from < stop);
            if first >= last {
                continue;
            }
            let spans = &spans[first..last];
            let a = spans[0];
            let b = spans[spans.len() - 1];
            let start = index(a.inverse(t));
            let end = index(b.inverse(stop));
            if start >= end {
                continue;
            }
            let at = |i: usize| {
                let time = (start + i) as f64 / HZ;
                let span = spans.partition_point(|s| s.start <= time).saturating_sub(1);
                index(spans[span].sample(time) - t).min(mono.len())
            };
            let mut voice = vec![0.; end - start];
            if self.timing.sound == Sound::Natural {
                stretch(&mut voice, mono, at);
            } else {
                resample(&mut voice, mono, spans, start, t);
            }
            // Only fade an interrupted edge. A material's attack and decay
            // should pass through this boundary without an extra envelope.
            let enter = a.from > t + 0.5 / HZ;
            let leave = b.to < stop - 0.5 / HZ;
            let count = FADE.min(voice.len() / 2);
            for k in 0..count {
                let gain = smooth(k as f32 / count as f32);
                if enter {
                    voice[k] *= gain;
                }
                if leave {
                    voice[end - start - 1 - k] *= gain;
                }
            }
            emit(start, &voice, &at);
        }
    }
}

/// Physical sound advances the tape head with the film clock. Use cubic
/// interpolation below original speed, and a windowed lowpass above it.
fn resample(out: &mut [f32], mono: &[f32], spans: &[Span], start: usize, t: f64) {
    let n = out.len();
    let get = |i: isize| mono.get(i as usize).copied().unwrap_or_default();
    for span in spans {
        let lo = index(span.start).saturating_sub(start).min(n);
        let hi = index(span.end).saturating_sub(start).min(n);
        let rate = (span.to - span.from) / (span.end - span.start);
        let offset = (span.from - t) * HZ + (start as f64 - span.start * HZ) * rate;
        for (i, sample) in out[lo..hi].iter_mut().enumerate() {
            let x = offset + (lo + i) as f64 * rate;
            let j = x.floor() as isize;
            let u = (x - j as f64) as f32;
            *sample = if rate <= 1.00001 {
                let (a, b, c, d) = (get(j - 1), get(j), get(j + 1), get(j + 2));
                b + 0.5
                    * u
                    * (c - a + u * (2. * a - 5. * b + 4. * c - d + u * (3. * (b - c) + d - a)))
            } else {
                let mut sum = 0.;
                let mut weight = 0.;
                for k in -7..=8 {
                    let d = (k as f32 - u) * std::f32::consts::PI;
                    let arg = d / rate as f32;
                    let sinc = if arg.abs() < 1e-5 {
                        1.
                    } else {
                        arg.sin() / arg
                    };
                    let w = sinc * (0.5 + 0.5 * (d / 8.).cos());
                    sum += get(j + k) * w;
                    weight += w;
                }
                sum / weight
            }
        }
    }
}

/// Natural sustained motion uses short overlapping grains at the original
/// sample rate. Match the join to the preceding waveform in a bounded window
/// so a rolling texture or motor can lengthen without detuning a fixed note.
fn stretch(out: &mut [f32], mono: &[f32], source: impl Fn(usize) -> usize) {
    const HOP: usize = 720;
    const OVERLAP: usize = 288;
    let mut filled: usize = 0;
    let hop = HOP.min((mono.len() / 2).max(1));
    for i in (0..out.len()).step_by(hop) {
        let length = (out.len() - i).min(HOP + OVERLAP).min(mono.len());
        let overlap = filled.saturating_sub(i).min(length);
        let desired = source(i).min(mono.len() - length);
        let mut from = desired;
        if overlap >= 32 {
            let score = |j| {
                let mut error = 0.;
                for k in (0..overlap).step_by(5) {
                    let d = mono[j + k] - out[i + k];
                    error += d * d;
                }
                error
            };
            let mut best = score(desired);
            if best > 1e-14 {
                for j in (desired.saturating_sub(96)..=(desired + 96).min(mono.len() - length))
                    .step_by(3)
                {
                    let error = score(j);
                    if error < best {
                        best = error;
                        from = j;
                    }
                }
            }
        }
        for k in 0..overlap {
            let gain = smooth(k as f32 / overlap as f32);
            out[i + k] += (mono[from + k] - out[i + k]) * gain;
        }
        out[i + overlap..i + length].copy_from_slice(&mono[from + overlap..from + length]);
        filled = i + length;
        if filled == out.len() {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn edit(sound: Sound) -> Edit {
        Edit::new(Timing {
            duration: 3.,
            spans: vec![
                Span {
                    start: 0.,
                    end: 1.,
                    from: 0.,
                    to: 0.5,
                },
                Span {
                    start: 1.,
                    end: 1.5,
                    from: 0.5,
                    to: 0.5,
                },
                Span {
                    start: 1.5,
                    end: 2.,
                    from: 0.5,
                    to: 1.,
                },
                Span {
                    start: 2.,
                    end: 3.,
                    from: 0.,
                    to: 1.,
                },
            ],
            sound,
        })
    }
    #[test]
    fn exact_trigger_no_retrigger_on_hold_and_real_replay() {
        let clock = edit(Sound::Natural);
        assert_eq!(
            clock.arrivals(0.5).collect::<Vec<_>>(),
            [48000..96000, 120000..144000]
        );
        assert_eq!(
            clock.arrivals(0.1).collect::<Vec<_>>(),
            [9600..96000, 100800..144000]
        );
        assert!(clock.arrivals(1.).next().is_none());
    }
    #[test]
    fn output_rate_and_pitch_follow_the_chosen_treatment() {
        let mono: Vec<f32> = (0..24000)
            .map(|i| (std::f32::consts::TAU * i as f32 / 48.).sin())
            .collect();
        for (sound, waves) in [(Sound::Natural, 1000), (Sound::Physical, 500)] {
            let clock = edit(sound);
            let mut count = 0;
            clock.stream(0., &mono, |start, out, location| {
                if start == 0 {
                    assert_eq!(out.len(), 48000);
                    let crossings = out.windows(2).filter(|x| x[0] <= 0. && x[1] > 0.).count();
                    assert!(crossings.abs_diff(waves) <= 1, "{sound:?}: {crossings}");
                    assert_eq!(location(24000), 12000);
                } else {
                    assert_eq!((start, out.len()), (96000, 24000));
                }
                count += 1;
            });
            assert_eq!(count, 2);
        }
    }
}
