# RG Render Windows releases

## Version policy

[Cargo.toml](Cargo.toml) is the source of the desktop version. The app, Windows version resources, installer, checksum filename, Git tag and release notes must agree. Windows stores a fourth numeric component of zero. Each of the three decimal components must be in the range 0–65535. Use stable versions without leading zeros, suffixes or build metadata. The web app, renderer CLI, worker and film format have separate versions.

| Change | Increment | Example from 1.0.0 |
| --- | --- | --- |
| A fix, installer repair, dependency update or rebuild with the same supported behavior | Patch | 1.0.1 |
| A backward-compatible feature such as a new export choice | Minor | 1.1.0 |
| An incompatible change such as dropping a supported film format or breaking saved workspace compatibility without migration | Major | 2.0.0 |

Increment the highest affected component and reset lower components to zero. A new worker build can require a fresh render even when the file format stays compatible. Document that in the release notes. Keep the Inno Setup AppId and the Windows profile location stable across upgrades.

Published tags and assets are permanent. For a corrected binary, issue a new patch release. Do not reuse the version or move the tag.

## Prepare a version

From the checkout root on a development branch, preview the next version, then apply it. Replace the summary with the actual change.

```powershell
.\scripts\bump-rg-desktop.ps1 -Part patch -Notes 'Describe the change here.' -WhatIf
.\scripts\bump-rg-desktop.ps1 -Part patch -Notes 'Describe the change here.'
```

The command updates only the desktop package entries in Cargo.toml and Cargo.lock and creates `desktop/rg-render/releases/X.Y.Z.md`. Review the notes, requirements, filenames and upgrade advice. Commit the changes together. The script does not create a tag or publish.

## Build and test locally

Use the [Windows build prerequisites](../../renderer/native/README.md#install-from-source), PowerShell 7 and Inno Setup 6.7.3 or 6.7.4. Set `RG_ISCC` to the compiler executable if installed elsewhere. The pinned project-local Node executable must exist at `.tools\node_modules\node\bin\node.exe`. If setup used a system Node installation, provision that path using the version in `.node-version`. Run from the repository root.

```powershell
.\scripts\setup-rg-native.ps1 -BuildOnly
$version = .\scripts\desktop-version.ps1
$build = "output\windows-$version"
.\scripts\build-rg-installer.ps1 -Destination $build
.\scripts\test-rg-installer.ps1 -Setup "$build\release\RG-Render-$version-Windows-x64-Setup.exe" -Repair -Gpu
```

Use a new build folder and a Windows account without an existing installed copy. The test checks the digest and version, installs in a new test directory, verifies managed files, shortcuts, associations and film inspection, then uninstalls. `-Repair` exercises same-version repair. `-Gpu` runs the real worker diagnostics. The hosted runner uses neither switch. Also open the app on RTX hardware before publishing a change to rendering or playback.

The installer obtains [FFmpeg and FFprobe](https://github.com/GyanD/codexffmpeg/releases/tag/9.1) and two Blender colour tables from upstream. The [installer source](installer/Setup.iss) pins the archives, extracted binaries and tables. Review the [notices](THIRD-PARTY.txt), checksums and GPU terms when changing dependencies. Only the installer and checksum in the release directory belong in GitHub Releases. Leave private portable archives, staged folders, logs and user recordings out of the release.

## Publish from master

The [Windows workflow](../../.github/workflows/rg-render-windows.yml) builds on pushes to the desktop development branch. A manual run also creates a test artifact without publishing. Review the build and web checks, then merge the approved work into master. With a clean local master synchronized to origin/master, create an annotated tag on that exact commit.

```powershell
git fetch origin --tags
if ($LASTEXITCODE -or (git branch --show-current) -ne 'master' -or (git status --porcelain) -or (git rev-parse HEAD) -ne (git rev-parse origin/master)) { throw 'Check master before releasing.' }
$version = .\scripts\desktop-version.ps1
$tag = "rg-render-v$version"
git tag -a $tag -m "RG Render $version"
if ($LASTEXITCODE) { throw 'Check for an existing tag.' }
git push origin "refs/tags/$tag"
```

Only a pushed `rg-render-vX.Y.Z` tag matching the manifest, release notes and master history can publish. The Windows job has read-only repository access. The separate publishing job checks the downloaded artifact and tag again before creating a release. The website has a separate manual deployment workflow.

Watch both jobs through completion. For a transient infrastructure failure, rerun the failed jobs on the same tag. For a code or packaging defect, fix it on a branch and prepare the next version. Verify the public release points to the intended commit and download the installer and checksum from its assets.

## Verify a download

From the folder containing the downloaded files, substitute the release version in this example.

```powershell
$file = 'RG-Render-1.0.0-Windows-x64-Setup.exe'
$expected = (Get-Content -LiteralPath "$file.sha256" -Raw).Split(' ')[0]
if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) { throw 'Download checksum mismatch.' }
```

The checksum checks file integrity. This release does not have an Authenticode signature.
