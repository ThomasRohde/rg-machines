//! Stable Windows releases of this product only. The API never chooses a
//! download host, a local path, a command line or an executable to launch.
mod installer;
#[cfg(test)]
mod tests;

use crate::engine::Cancel;
use anyhow::{Context, Result, ensure};
pub use installer::{Installer, installed, sweep};
use reqwest::{
    Url,
    blocking::{Client, Response},
    redirect::Policy,
};
use serde::{Deserialize, Serialize};
use std::{
    fmt,
    io::Read,
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const API: &str = "https://api.github.com/repos/ThomasRohde/rg-machines/releases";
const RELEASES: &str = "https://github.com/ThomasRohde/rg-machines/releases";
const ACTIONS: u64 = 41898282; // github-actions[bot]
const MAX_INSTALLER: u64 = 512 * 1024 * 1024;
const DAY: u64 = 86_400;
const INVALID: &str = "Could not verify this release. Check again later.";
const UNREACHABLE: &str = "Could not reach GitHub. Check your connection and try again.";

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
pub struct Version([u16; 3]);

impl Version {
    fn parse(value: &str) -> Option<Self> {
        let mut parts = value.split('.');
        let v = Self([
            parts.next()?.parse().ok()?,
            parts.next()?.parse().ok()?,
            parts.next()?.parse().ok()?,
        ]);
        (v.to_string() == value).then_some(v)
    }
    pub fn current() -> Self {
        Self::parse(env!("CARGO_PKG_VERSION")).expect("stable Windows version")
    }
    pub fn notes(self) -> String {
        format!("{RELEASES}/tag/rg-render-v{self}")
    }
    fn filename(self) -> String {
        format!("RG-Render-{self}-Windows-x64-Setup.exe")
    }
}
impl fmt::Display for Version {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let [major, minor, patch] = self.0;
        write!(f, "{major}.{minor}.{patch}")
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Preferences {
    pub automatic: bool,
    checked: u64,
    // This is a reminder only. Fetch the exact public release again on request.
    available: Option<Version>,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            automatic: true,
            checked: 0,
            available: None,
        }
    }
}

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
impl Preferences {
    pub fn due(&self, now: u64) -> bool {
        self.automatic && (self.checked == 0 || self.checked > now || now - self.checked >= DAY)
    }
    pub fn record(&mut self, version: Option<Version>) {
        self.checked = now();
        self.available = version;
    }
    pub fn available(&self) -> Option<Version> {
        self.available.filter(|v| *v > Version::current())
    }
    pub fn checked_today(&self) -> bool {
        now().checked_sub(self.checked).is_some_and(|age| age < DAY)
    }
}

#[derive(Deserialize)]
struct Actor {
    id: u64,
}
#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    author: Option<Actor>,
    assets: Vec<Asset>,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    state: String,
    size: u64,
    digest: Option<String>,
    uploader: Option<Actor>,
    browser_download_url: String,
}

struct Package {
    version: Version,
    size: u64,
    sha256: String,
}

impl Release {
    fn version(&self) -> Option<Version> {
        if self.draft || self.prerelease || self.author.as_ref()?.id != ACTIONS {
            return None;
        }
        Version::parse(self.tag_name.strip_prefix("rg-render-v")?)
    }
    fn asset(&self, name: &str) -> Result<&Asset> {
        let mut found = self.assets.iter().filter(|a| a.name == name);
        let asset = found.next().context(INVALID)?;
        ensure!(
            found.next().is_none()
                && asset.state == "uploaded"
                && asset.uploader.as_ref().is_some_and(|u| u.id == ACTIONS)
                && asset.browser_download_url
                    == format!("{RELEASES}/download/{}/{name}", self.tag_name),
            INVALID
        );
        Ok(asset)
    }
    fn package(&self, version: Version) -> Result<Package> {
        ensure!(self.version() == Some(version), INVALID);
        let file = version.filename();
        let asset = self.asset(&file)?;
        let hash = asset
            .digest
            .as_deref()
            .and_then(|d| d.strip_prefix("sha256:"))
            .context(INVALID)?;
        ensure!(
            hash.len() == 64
                && hash
                    .bytes()
                    .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
                && (1..=MAX_INSTALLER).contains(&asset.size)
                && (1..=256).contains(&self.asset(&format!("{file}.sha256"))?.size),
            INVALID
        );
        ensure!(
            self.asset(&format!("{file}.sha256.sig"))?.size == 64,
            INVALID
        );
        Ok(Package {
            version,
            size: asset.size,
            sha256: hash.to_owned(),
        })
    }
}

fn allowed(url: &Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && matches!(
            url.host_str(),
            Some("github.com" | "api.github.com" | "release-assets.githubusercontent.com")
        )
}
fn client() -> Result<Client> {
    Client::builder()
        .https_only(true)
        .user_agent(concat!("RG-Render/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(8))
        .redirect(Policy::custom(|a| {
            if a.previous().len() < 4 && allowed(a.url()) {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .build()
        .map_err(|_| anyhow::anyhow!(UNREACHABLE))
}
fn get(client: &Client, url: &str, seconds: u64) -> Result<Response> {
    let response = client
        .get(url)
        .timeout(Duration::from_secs(seconds))
        .send()
        .map_err(|_| anyhow::anyhow!(UNREACHABLE))?;
    match response.status().as_u16() {
        200 => Ok(response),
        403 | 429 => anyhow::bail!("GitHub is limiting requests. Try again later."),
        _ => anyhow::bail!("GitHub could not supply this release. Try again later."),
    }
}
fn small(client: &Client, url: &str, limit: u64) -> Result<Vec<u8>> {
    let mut bytes = vec![];
    get(client, url, 20)?
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .context(UNREACHABLE)?;
    ensure!(bytes.len() as u64 <= limit, INVALID);
    Ok(bytes)
}
fn newest(releases: &[Release], current: Version) -> Result<Option<Version>> {
    let candidate = releases
        .iter()
        .filter_map(|r| Some((r.version()?, r)))
        .max_by_key(|(v, _)| *v);
    if let Some((version, release)) = candidate
        && version > current
    {
        release.package(version)?;
        return Ok(Some(version));
    }
    Ok(None)
}
pub fn check() -> Result<Option<Version>> {
    check_from(Version::current())
}
fn check_from(current: Version) -> Result<Option<Version>> {
    let json = small(&client()?, &format!("{API}?per_page=100"), 4 * 1024 * 1024)?;
    newest(
        &serde_json::from_slice::<Vec<Release>>(&json).context(INVALID)?,
        current,
    )
}

const PUBLIC_KEY: &[u8; 32] = include_bytes!("../update.pub");
fn verify(
    package: &Package,
    checksum: &[u8],
    signature: &[u8],
    public_key: &[u8; 32],
) -> Result<()> {
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, public_key)
        .verify(checksum, signature)
        .map_err(|_| anyhow::anyhow!(INVALID))?;
    let line = format!("{}  {}", package.sha256, package.version.filename());
    ensure!(
        checksum == format!("{line}\r\n").as_bytes() || checksum == format!("{line}\n").as_bytes(),
        INVALID
    );
    Ok(())
}

pub fn download(
    version: Version,
    root: &Path,
    cancel: &Cancel,
    progress: impl FnMut(u8),
) -> Result<Installer> {
    ensure!(version > Version::current(), INVALID);
    fetch(version, root, cancel, progress)
}
fn fetch(
    version: Version,
    root: &Path,
    cancel: &Cancel,
    progress: impl FnMut(u8),
) -> Result<Installer> {
    cancel.check()?;
    let client = client()?;
    let json = small(
        &client,
        &format!("{API}/tags/rg-render-v{version}"),
        512 * 1024,
    )?;
    let package = serde_json::from_slice::<Release>(&json)
        .context(INVALID)?
        .package(version)?;
    let url = format!(
        "{RELEASES}/download/rg-render-v{version}/{}",
        version.filename()
    );
    cancel.check()?;
    let checksum = small(&client, &format!("{url}.sha256"), 256)?;
    let signature = small(&client, &format!("{url}.sha256.sig"), 64)?;
    verify(&package, &checksum, &signature, PUBLIC_KEY)?;
    cancel.check()?;
    let response = get(&client, &url, 15 * 60)?;
    ensure!(
        response.content_length().is_none_or(|n| n == package.size),
        INVALID
    );
    installer::stage(root, &package, response, cancel, progress)
}
