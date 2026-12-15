//! Ownership boundaries. A job reserves a fresh directory, never adopts one,
//! and publishes only by creating new files. No recursive deletion.
use crate::{audio::Track, model::*};
use anyhow::{Context, Result, bail, ensure};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, BufRead, BufReader, Write},
    os::windows::{ffi::OsStrExt, fs::MetadataExt},
    path::{Path, PathBuf},
};
use windows_sys::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_REPARSE_POINT, GetDiskFreeSpaceExW};

pub struct Store {
    pub root: PathBuf,
    _lock: File,
}

impl Store {
    pub fn location() -> PathBuf {
        if let Some(path) = std::env::var_os("RG_STUDIO_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
        {
            return path;
        }
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join("RG Render")
    }
    pub fn acquire(root: PathBuf) -> Result<(Self, State)> {
        fs::create_dir_all(&root)?;
        let lock = File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(root.join("studio.lock"))?;
        lock.try_lock()
            .context("RG Render is already open. Use the existing studio window.")?;
        let path = root.join("studio.json");
        let mut state = if path.exists() {
            serde_json::from_slice::<State>(&fs::read(&path)?)
                .with_context(|| format!("Check settings at {}", path.display()))?
        } else {
            let mut s = State::default();
            if std::env::var_os("RG_STUDIO_HOME").is_some() {
                s.destination = root.join("Rendered films")
            }
            s
        };
        state.recover();
        Ok((Self { root, _lock: lock }, state))
    }
    pub fn cache(&self) -> PathBuf {
        self.root.join("Cache")
    }
    pub fn save(&self, state: &State) -> Result<()> {
        let path = self.root.join("studio.json");
        let temp = self.root.join(format!("{}.tmp", uuid::Uuid::new_v4()));
        let mut f = File::create_new(&temp)?;
        serde_json::to_writer(&mut f, state)?;
        f.flush()?;
        f.sync_all()?;
        drop(f);
        fs::rename(temp, path)?;
        Ok(())
    }
}

pub fn available(dir: &Path) -> Option<u64> {
    let path = dir.ancestors().find(|p| p.is_dir())?;
    let wide: Vec<_> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0;
    (unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    } != 0)
        .then_some(free)
}
pub(crate) fn plain(path: &Path, dir: bool) -> Result<u64> {
    let m = fs::symlink_metadata(path)?;
    ensure!(
        m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
            && if dir { m.is_dir() } else { m.is_file() },
        "Unexpected file or link at {}",
        path.display()
    );
    Ok(m.len())
}
pub(crate) fn digest(path: &Path) -> Result<String> {
    plain(path, false)?;
    let mut f = File::open(path)?;
    let mut hash = Sha256::new();
    io::copy(&mut f, &mut hash)?;
    Ok(format!("{:x}", hash.finalize()))
}
fn marker(job: &Job) -> PathBuf {
    job.dir.join(".rg-render")
}
fn check_owner(job: &Job) -> Result<()> {
    ensure!(
        job.owned
            && uuid::Uuid::parse_str(&job.id).is_ok()
            && safe_file(&job.name)
            && job.dir.is_absolute()
            && job.dir.file_name().is_some_and(|s| s == job.name.as_str()),
        "Invalid job location."
    );
    plain(&job.dir, true)?;
    let mark = marker(job);
    ensure!(
        plain(&mark, false)? == job.id.len() as u64 && fs::read_to_string(mark)? == job.id,
        "This folder no longer belongs to this job. Choose a new name."
    );
    if job.work().exists() {
        plain(&job.work(), true)?;
    }
    Ok(())
}
pub fn reserve(job: &mut Job) -> Result<()> {
    if job.owned {
        check_owner(job)?;
        // A crash can leave a completed file. Never re-use or overwrite an
        // unconfirmed output, even inside the private working directory.
        check_destinations(job)?;
        for name in ["film.mp4", "master.mov"] {
            let path = job.work().join(name);
            ensure!(
                !path.try_exists()?,
                "A previous delivery remains at {}. Move it before resuming.",
                path.display()
            );
        }
        for name in ["render.log", "job.json", "summary.json", ".rg-render.lock"] {
            let path = job.work().join(name);
            if path.try_exists()? {
                plain(&path, false)?;
            }
        }
        if job.work().join("summary.json").try_exists()? {
            let summary: Summary =
                serde_json::from_slice(&fs::read(job.work().join("summary.json"))?)?;
            let saved: Identity = serde_json::from_slice(&fs::read(job.work().join("job.json"))?)?;
            ensure!(
                summary.source == job.film.digest && summary.id == saved.id,
                "The previous job summary has changed. Choose a new name."
            );
        }
        for dir in ["frames", "linear", "receipts"] {
            let path = job.work().join(dir);
            if path.exists() {
                plain(&path, true)?;
            }
        }
        return Ok(());
    }
    ensure!(
        safe_file(&job.name)
            && job.dir.is_absolute()
            && job.dir.file_name().is_some_and(|n| n == job.name.as_str()),
        "Invalid output name"
    );
    let parent = job.dir.parent().context("Missing output folder")?;
    fs::create_dir_all(parent)?;
    let (temp, output) = job.settings.size(job.total(), job.kind == Kind::Still);
    let free =
        available(parent).context("Cannot check free space. Choose a writable local folder.")?;
    ensure!(
        free > temp + output + 256 * 1024 * 1024,
        "Not enough free space. Allow {} plus 256 MB or choose another folder.",
        size_text(temp + output)
    );
    fs::create_dir(&job.dir).with_context(|| {
        format!(
            "Cannot reserve {}. Choose a new name or output folder.",
            job.dir.display()
        )
    })?;
    File::create_new(marker(job))?.write_all(job.id.as_bytes())?;
    fs::create_dir(job.work())?;
    job.owned = true;
    Ok(())
}
fn check_destinations(job: &Job) -> Result<()> {
    let paths = match job.kind {
        Kind::Board => board_indices(&job.film)
            .iter()
            .map(|idx| job.dir.join(format!("{idx:06}.png")))
            .collect(),
        Kind::Still if job.settings.retain == Retain::All => {
            vec![job.path(), job.path().with_extension("exr")]
        }
        Kind::Movie if job.settings.retain != Retain::Movie => {
            vec![job.path(), job.path().with_extension("mov")]
        }
        _ => vec![job.path()],
    };
    for file in paths {
        ensure!(
            !file.try_exists()?,
            "Output exists at {}. Move it before resuming or choose a new name.",
            file.display()
        );
    }
    Ok(())
}
fn publish(source: &Path, out: &Path) -> Result<Receipt> {
    let bytes = plain(source, false)?;
    ensure!(
        bytes > 0 && !out.try_exists()?,
        "Output exists. Choose a new name. {}",
        out.display()
    );
    let hash = digest(source)?;
    if fs::hard_link(source, out).is_err() {
        let mut target = File::create_new(out)?;
        io::copy(&mut File::open(source)?, &mut target)?;
        target.sync_all()?;
    }
    ensure!(
        plain(out, false)? == bytes && digest(out)? == hash,
        "Output verification failed. The original frames are preserved."
    );
    Ok(Receipt {
        file: out.file_name().unwrap().to_string_lossy().to_string(),
        bytes,
        digest: hash,
    })
}
#[derive(Deserialize)]
struct Identity {
    id: String,
}
#[derive(Deserialize)]
struct Summary {
    id: String,
    source: String,
    // Older, resumable frame jobs predate the audio receipt. Every newly
    // encoded Preview or Movie must include the verified delivery selection.
    audio: Option<RenderedAudio>,
}
#[derive(Deserialize)]
struct RenderedAudio {
    track: Track,
    settings: Option<RenderedAcoustics>,
}
#[derive(Deserialize)]
struct RenderedAcoustics {
    environment: String,
    room: u8,
    ambience: u8,
}
impl RenderedAudio {
    fn matches(&self, job: &Job) -> bool {
        let expected = job.settings.studio;
        self.track == job.settings.track(&job.film)
            && (self.track != Track::Studio
                || self.settings.as_ref().is_some_and(|s| {
                    s.environment == expected.environment.cli()
                        && s.room == expected.room
                        && s.ambience == expected.ambience
                }))
    }
}
#[derive(Deserialize)]
struct Pair {
    id: String,
    index: u32,
    png: Stamp,
    exr: Stamp,
}
#[derive(Deserialize)]
struct Stamp {
    bytes: u64,
    sha256: String,
}
fn matches(path: &Path, stamp: &Stamp) -> Result<bool> {
    Ok(plain(path, false)? == stamp.bytes && digest(path)? == stamp.sha256)
}
fn remove_empty(dir: &Path) {
    if plain(dir, true).is_ok() {
        let _ = fs::remove_dir(dir);
    }
}
fn cleanup_frames(job: &Job, id: &str) -> Result<()> {
    check_owner(job)?;
    let root = job.work();
    plain(&root.join("job.json"), false)?;
    let saved: Identity = serde_json::from_slice(&fs::read(root.join("job.json"))?)?;
    ensure!(
        saved.id == id,
        "Different renderer job. Keeping production files."
    );
    let indices = match job.kind {
        Kind::Still => vec![0],
        Kind::Board => board_indices(&job.film),
        _ => (job.first..=job.last).collect(),
    };
    for dir in ["frames", "linear", "receipts"] {
        plain(&root.join(dir), true)?;
    }
    for index in indices {
        let receipt = root.join(format!("receipts/{index:06}.json"));
        let exr = root.join(format!("linear/{index:06}.exr"));
        let png = job.frame(index);
        plain(&receipt, false)?;
        let pair: Pair = serde_json::from_slice(&fs::read(&receipt)?)?;
        ensure!(
            pair.id == id
                && pair.index == index
                && matches(&png, &pair.png)?
                && matches(&exr, &pair.exr)?,
            "Frame changed since verification. Keeping remaining files."
        );
        for f in [exr, png, receipt] {
            fs::remove_file(f)?;
        }
    }
    for dir in ["frames", "linear", "receipts"] {
        remove_empty(&root.join(dir));
    }
    for name in ["film.mp4", "master.mov"] {
        let f = root.join(name);
        if f.exists()
            && job
                .outputs
                .iter()
                .any(|r| digest(&f).is_ok_and(|h| h == r.digest))
        {
            fs::remove_file(f)?;
        }
    }
    let log = root.join("render.log");
    if log.try_exists()? {
        let prefix = format!("RGDESKTOP {id} ");
        plain(&log, false)?;
        let owned = BufReader::new(File::open(&log)?).lines().all(|line| {
            line.is_ok_and(|s| {
                s.split_once(' ')
                    .is_some_and(|(_, body)| body.starts_with(&prefix))
            })
        });
        if owned {
            fs::remove_file(log)?;
        }
    }
    for name in ["summary.json", "job.json"] {
        let path = root.join(name);
        plain(&path, false)?;
        let current: Identity = serde_json::from_slice(&fs::read(&path)?)?;
        ensure!(
            current.id == id,
            "The renderer record was replaced. Kept for inspection."
        );
        fs::remove_file(path)?;
    }
    remove_empty(&root);
    Ok(())
}
pub fn deliver(job: &Job, id: &str, encoded: &[String]) -> Result<(Vec<Receipt>, Option<String>)> {
    check_owner(job)?;
    let root = job.work();
    plain(&root, true)?;
    plain(&root.join("summary.json"), false)?;
    let summary: Summary = serde_json::from_slice(&fs::read(root.join("summary.json"))?)?;
    check_destinations(job)?;
    ensure!(
        summary.id == id && summary.source == job.film.digest,
        "Unverified job summary. Keeping all production files."
    );
    let mut outputs = Vec::new();
    match job.kind {
        Kind::Board => {
            for index in board_indices(&job.film) {
                outputs.push(publish(
                    &job.frame(index),
                    &job.dir.join(format!("{index:06}.png")),
                )?);
            }
        }
        Kind::Still => {
            outputs.push(publish(&job.frame(0), &job.path())?);
            if job.settings.retain == Retain::All {
                outputs.push(publish(
                    &root.join("linear/000000.exr"),
                    &job.path().with_extension("exr"),
                )?);
            }
        }
        Kind::Preview | Kind::Movie => {
            let master = job.settings.retain != Retain::Movie;
            ensure!(
                encoded.iter().any(|n| n == "film.mp4")
                    && (!master || encoded.iter().any(|n| n == "master.mov")),
                "Requested movie was not verified. Keeping frames."
            );
            ensure!(
                summary.audio.is_some_and(|audio| audio.matches(job)),
                "The verified soundtrack differs from the queued settings. Keeping production files."
            );
            outputs.push(publish(&root.join("film.mp4"), &job.path())?);
            if master {
                outputs.push(publish(
                    &root.join("master.mov"),
                    &job.path().with_extension("mov"),
                )?);
            }
        }
    }
    let mut confirmed = job.clone();
    confirmed.outputs = outputs.clone();
    let mut note = None;
    if job.settings.retain != Retain::All || job.kind == Kind::Still {
        if let Err(e) = cleanup_frames(&confirmed, id) {
            note = Some(format!(
                "Delivery verified. Some production files remain. {e:#}"
            ));
        }
        if root.exists() && note.is_none() {
            note = Some(
                "The requested files are ready. Unrecognized production files were left untouched."
                    .into(),
            );
        }
        if !job.kind.cached() && !root.exists() {
            let _ = fs::remove_file(marker(job));
        }
    }
    Ok((outputs, note))
}
/// Validate just the playable file. An archived EXR or master can be moved
/// independently without invalidating the MP4 or still in the viewer.
pub fn playable(job: &Job) -> bool {
    let path = job.path();
    job.outputs.iter().any(|r| {
        path.file_name().is_some_and(|s| s == r.file.as_str())
            && plain(&path, false).ok() == Some(r.bytes)
            && digest(&path).is_ok_and(|s| s == r.digest)
    })
}

pub fn intact(job: &Job) -> bool {
    !job.outputs.is_empty()
        && job.outputs.iter().all(|r| {
            let p = job.dir.join(&r.file);
            safe_file(&r.file)
                && plain(&p, false).ok() == Some(r.bytes)
                && digest(&p).is_ok_and(|s| s == r.digest)
        })
}
pub fn evict(job: &Job, cache: &Path) -> Result<()> {
    ensure!(
        job.kind.cached() && job.stage == Stage::Completed && job.dir == cache.join(&job.id),
        "Only completed cache entries can be cleared."
    );
    plain(cache, true)?;
    check_owner(job)?;
    for item in &job.outputs {
        let p = job.dir.join(&item.file);
        if !safe_file(&item.file) || !p.exists() {
            continue;
        }
        if plain(&p, false)? == item.bytes && digest(&p)? == item.digest {
            fs::remove_file(p)?;
        }
    }
    if job.work().exists() {
        bail!("Production files still present. Kept for inspection.")
    }
    fs::remove_file(marker(job))?;
    remove_empty(&job.dir);
    Ok(())
}
