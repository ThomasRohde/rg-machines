//! Private transport for the CLI. Read only the number of frames it
//! promised. The device requests a new 10 ms block as each slot opens.
use crate::speaker::Speaker;
use anyhow::{Result, ensure};
use std::{
    io::{self, Read, Write},
    thread,
    time::{Duration, Instant},
};

pub fn play(mut frames: usize) -> Result<()> {
    ensure!(
        (1..=241 * 48_000).contains(&frames),
        "Invalid monitor length"
    );
    let mut device = Speaker::open()?;
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    let mut last = Instant::now();
    loop {
        while device.completed()?.is_some() {
            last = Instant::now();
        }
        while frames > 0 && device.pending() < 4 {
            let count = frames.min(480);
            writeln!(output, "NEXT {count}")?;
            output.flush()?;
            let mut pcm = vec![0; count * 4];
            input.read_exact(&mut pcm)?;
            device.write(pcm)?;
            frames -= count;
        }
        if device.pending() == 0 {
            return Ok(());
        }
        ensure!(
            last.elapsed() < Duration::from_secs(3),
            "Playback device timed out"
        );
        thread::sleep(Duration::from_millis(2));
    }
}
