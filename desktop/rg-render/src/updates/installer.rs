//! Windows installation identity and temporary ownership. Keep a read handle
//! denying writes and deletion from the on-disk hash check through CreateProcess.
use super::{Cancel, INVALID, Package, UNREACHABLE};
use crate::storage::plain;
use anyhow::{Context, Result, ensure};
use sha2::{Digest, Sha256};
use std::{
    ffi::OsString,
    fs::{self, File},
    io::{Read, Write},
    os::windows::{ffi::OsStringExt, fs::OpenOptionsExt},
    path::{Path, PathBuf},
    process::Command,
    ptr::null_mut,
};
use uuid::Uuid;
use windows_sys::Win32::{
    Storage::FileSystem::{FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ},
    System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_SZ, RegGetValueW},
};

fn registered_dir() -> Option<PathBuf> {
    let mut buffer = vec![0u16; 32768];
    let mut bytes = (buffer.len() * 2) as u32;
    let result = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            windows_sys::w!(
                r"Software\Microsoft\Windows\CurrentVersion\Uninstall\RG.Machines.Render.Desktop_is1"
            ),
            windows_sys::w!("InstallLocation"),
            RRF_RT_REG_SZ,
            null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut bytes,
        )
    };
    if result != 0 || bytes < 4 || !bytes.is_multiple_of(2) {
        return None;
    }
    let path = PathBuf::from(OsString::from_wide(&buffer[..bytes as usize / 2 - 1]));
    path.is_absolute().then_some(path)
}

pub fn installed() -> bool {
    let Some(dir) = registered_dir() else {
        return false;
    };
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    matches!((exe.canonicalize(), dir.join("RG Render.exe").canonicalize()),
        (Ok(actual), Ok(registered)) if actual == registered)
}

const MARKER: &str = ".rg-update";
const SETUP: &str = "RG-Render-Setup.exe";

struct Staging {
    dir: PathBuf,
    launched: bool,
}
impl Staging {
    fn create(root: &Path) -> Result<Self> {
        let updates = root.join("Updates");
        if !updates.exists() {
            fs::create_dir(&updates)?;
        }
        plain(&updates, true)?;
        let id = Uuid::new_v4().to_string();
        let dir = updates.join(&id);
        fs::create_dir(&dir)?;
        File::create_new(dir.join(MARKER))?.write_all(id.as_bytes())?;
        Ok(Self {
            dir,
            launched: false,
        })
    }
    fn path(&self) -> PathBuf {
        self.dir.join(SETUP)
    }
}
impl Drop for Staging {
    fn drop(&mut self) {
        // Once Setup has started it needs its original path until it exits.
        if !self.launched {
            remove_stage(&self.dir);
        }
    }
}

// Never follow a saved path or recursively remove a directory. The running
// installer normally still owns the file when the previous studio exits.
fn remove_stage(dir: &Path) -> bool {
    let Some(id) = dir.file_name().and_then(|s| s.to_str()) else {
        return true;
    };
    let marker = dir.join(MARKER);
    if id.len() != 36
        || Uuid::parse_str(id).is_err()
        || !dir.parent().is_some_and(|p| plain(p, true).is_ok())
        || plain(dir, true).is_err()
        || plain(&marker, false).ok() != Some(36)
        || fs::read_to_string(&marker).as_deref().ok() != Some(id)
    {
        return true;
    }
    let path = dir.join(SETUP);
    if path.exists() {
        if plain(&path, false).is_err() {
            return true;
        }
        if fs::remove_file(path).is_err() {
            return false;
        }
    }
    let _ = fs::remove_file(marker);
    let _ = fs::remove_dir(dir);
    true
}

// Snapshot prior stages before this session can create one. Setup may take a
// few more seconds to exit after it relaunches the new studio.
pub fn sweep(root: &Path) {
    let dir = root.join("Updates");
    if plain(&dir, true).is_err() {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut previous: Vec<_> = entries.flatten().map(|e| e.path()).collect();
    std::thread::spawn(move || {
        for _ in 0..15 {
            previous.retain(|p| !remove_stage(p));
            if previous.is_empty() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
    });
}

pub struct Installer {
    _verified: File,
    stage: Staging,
}

pub(super) fn stage(
    root: &Path,
    package: &Package,
    mut source: impl Read,
    cancel: &Cancel,
    mut progress: impl FnMut(u8),
) -> Result<Installer> {
    cancel.check()?;
    let stage = Staging::create(root).context("Could not create the update folder.")?;
    let path = stage.path();
    let mut out = File::options()
        .create_new(true)
        .write(true)
        .share_mode(0)
        .open(&path)?;
    let mut buffer = vec![0u8; 128 * 1024];
    let mut size = 0;
    let mut percent = 0;
    loop {
        cancel.check()?;
        let n = source.read(&mut buffer).context(UNREACHABLE)?;
        if n == 0 {
            break;
        }
        size += n as u64;
        ensure!(size <= package.size, INVALID);
        out.write_all(&buffer[..n])
            .context("Could not save the installer. Check free disk space.")?;
        let value = (size * 100 / package.size) as u8;
        if percent != value {
            percent = value;
            progress(percent);
        }
    }
    cancel.check()?;
    ensure!(size == package.size, INVALID);
    out.sync_all()?;
    drop(out);
    let mut zone = path.as_os_str().to_owned();
    zone.push(":Zone.Identifier");
    fs::write(zone, b"[ZoneTransfer]\r\nZoneId=3\r\n")
        .context("Could not mark the downloaded installer.")?;
    let mut verified = File::options()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(&path)?;
    ensure!(plain(&path, false)? == package.size, INVALID);
    let mut hash = Sha256::new();
    loop {
        cancel.check()?;
        let n = verified.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hash.update(&buffer[..n]);
    }
    ensure!(format!("{:x}", hash.finalize()) == package.sha256, INVALID);
    Ok(Installer {
        _verified: verified,
        stage,
    })
}

impl Installer {
    pub fn launch(&mut self) -> Result<()> {
        ensure!(
            installed(),
            "This copy is no longer the installed RG Render."
        );
        Command::new(self.stage.path())
            .current_dir(&self.stage.dir)
            .args([
                "/SILENT",
                "/NORESTART",
                "/SP-",
                "/NOCLOSEAPPLICATIONS",
                "/RGUPDATE=1",
            ])
            .spawn()
            .context("Could not start the installer. Keep RG Render open and try again.")?;
        self.stage.launched = true;
        Ok(())
    }
}
