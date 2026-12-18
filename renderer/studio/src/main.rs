//! Private worker entry point. Read a bounded score and pose stream prepared
//! by the desktop reader. No paths or executable instructions in the score.
#![deny(unsafe_code)]
#[cfg(windows)]
mod monitor;
#[cfg(windows)]
#[allow(unsafe_code)]
mod speaker;
use anyhow::{Context, Result, ensure};
use rg_studio::{Scene, render};
use std::{fs::File, io::Read, path::Path};

fn bounded(path: &Path, max: usize) -> Result<Vec<u8>> {
    let file = File::open(path)?;
    let n = file.metadata()?.len();
    ensure!(n <= max as u64, "Oversized Studio input");
    let mut bytes = Vec::with_capacity(n as usize);
    file.take(max as u64 + 1).read_to_end(&mut bytes)?;
    ensure!(bytes.len() == n as usize, "Studio input changed");
    Ok(bytes)
}
fn main() -> Result<()> {
    let mut args = std::env::args_os().skip(1);
    let root = args.next().context("Expected a Studio staging directory")?;
    #[cfg(windows)]
    if root == "--monitor" {
        let frames = args
            .next()
            .and_then(|v| v.to_str()?.parse().ok())
            .context("Expected a sample count")?;
        ensure!(args.next().is_none(), "Expected one sample count");
        return monitor::play(frames);
    }
    ensure!(args.next().is_none(), "Expected one directory");
    let dir = Path::new(&root);
    let mut s: Scene = serde_json::from_slice(&bounded(&dir.join("score.json"), 24 << 20)?)?;
    let buf = bounded(&dir.join("poses.f32"), 96 << 20)?;
    ensure!(buf.len() % 4 == 0, "Truncated pose data");
    let samples = buf
        .as_chunks::<4>()
        .0
        .iter()
        .map(|x| f32::from_le_bytes(*x))
        .collect();
    drop(buf);
    s.prepare(samples)?;
    if s.timing.is_some() {
        println!("TIMING 2");
    }
    render(&s, &dir.join("track.wav"))
}
