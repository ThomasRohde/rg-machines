use super::*;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::fs;
use tempfile::tempdir;

fn fixture(tag: &str) -> Release {
    let name = format!("RG-Render-{tag}-Windows-x64-Setup.exe");
    let asset = |name: &str, size: u64| {
        json!({
            "name": name, "size": size, "digest":format!("sha256:{}","ab".repeat(32)),
            "state":"uploaded","uploader":{"id":ACTIONS},
            "browser_download_url":format!("{RELEASES}/download/rg-render-v{tag}/{name}")
        })
    };
    serde_json::from_value(json!({
        "tag_name":format!("rg-render-v{tag}"),"draft":false,"prerelease":false,
        "author":{"id":ACTIONS},
        "assets":[asset(&name,1234),asset(&format!("{name}.sha256"),105),asset(&format!("{name}.sha256.sig"),64)]
    })).unwrap()
}

#[test]
fn numeric_versions_match_windows_and_ignore_unrelated_or_unpublished_builds() {
    for s in [
        "1.0",
        "1.0.0.0",
        "1.00.0",
        "+1.2.3",
        "1.1.1-beta",
        "1.2.3+4",
        "1.2.3/../",
        "65536.0.1",
    ] {
        assert!(Version::parse(s).is_none(), "{s}");
    }
    assert_eq!(Version::parse("65535.0.1"), Some(Version([65535, 0, 1])));
    let mut draft = fixture("3.0.0");
    draft.draft = true;
    let mut preview = fixture("4.0.0");
    preview.prerelease = true;
    let mut other = fixture("5.0.0");
    other.tag_name = "v5.0.0".into();
    let mut unofficial = fixture("6.0.0");
    unofficial.author = Some(Actor { id: 1 });
    let all = [
        draft,
        fixture("1.10.0"),
        preview,
        other,
        unofficial,
        fixture("1.9.9"),
    ];
    assert_eq!(
        newest(&all, Version([1, 9, 9])).unwrap(),
        Some(Version([1, 10, 0]))
    );
    assert_eq!(newest(&all, Version([1, 10, 0])).unwrap(), None);
    assert_eq!(newest(&all, Version([2, 0, 0])).unwrap(), None);
    // A previous release does not need to implement the new update protocol.
    let mut old = fixture("1.0.0");
    old.assets.clear();
    assert_eq!(newest(&[old], Version::current()).unwrap(), None);
}

#[test]
fn release_must_have_one_exact_complete_actions_upload_for_each_file() {
    let next = Version([1, 2, 3]);
    let good = || fixture("1.2.3");
    assert!(good().package(next).is_ok());
    assert!(good().package(Version([1, 2, 4])).is_err());
    let mut r = good();
    r.assets.push(good().assets.remove(0));
    assert!(r.package(next).is_err());
    let mut r = good();
    r.assets.remove(1);
    assert!(r.package(next).is_err());
    for corrupt in [
        (|a: &mut Asset| a.browser_download_url.push_str("?override")) as fn(&mut Asset),
        |a| a.digest = None,
        |a| a.digest = Some("sha256:0".into()),
        |a| a.uploader = Some(Actor { id: 123 }),
        |a| a.name = "Other.exe".into(),
        |a| a.size = 0,
        |a| a.size = MAX_INSTALLER + 1,
        |a| a.state = "open".into(),
    ] {
        let mut r = good();
        corrupt(&mut r.assets[0]);
        assert!(newest(&[r], Version([1, 2, 2])).is_err());
    }
}

#[test]
fn redirects_are_limited_to_github_over_https() {
    for url in [
        "https://github.com/x",
        "https://release-assets.githubusercontent.com/download?token=short",
    ] {
        assert!(allowed(&Url::parse(url).unwrap()));
    }
    for url in [
        "http://github.com",
        "https://user@github.com",
        "https://github.com:8443",
        "https://github.com.invalid/x",
        "https://127.0.0.1/",
        "file:///C:/test.exe",
        "https://raw.githubusercontent.com/a",
    ] {
        assert!(!allowed(&Url::parse(url).unwrap()));
    }
}

#[test]
fn existing_profiles_check_daily_and_never_treat_a_cached_version_as_an_installer() {
    let mut state: crate::State = serde_json::from_str(r#"{"inspector":331.0}"#).unwrap();
    let pref = &mut state.updates;
    assert!(pref.due(1234));
    pref.record(Some(Version::current()));
    assert_eq!(pref.available(), None);
    assert!(!pref.due(pref.checked + DAY - 1));
    assert!(pref.due(pref.checked + DAY));
    assert!(pref.due(pref.checked - 1));
    pref.automatic = false;
    assert!(!pref.due(pref.checked + DAY));
    let bytes = serde_json::to_vec(&state).unwrap();
    let saved: crate::State = serde_json::from_slice(&bytes).unwrap();
    assert!(!saved.updates.automatic);
    assert_eq!(saved.inspector, 331.);
    let root = tempdir().unwrap();
    assert!(download(Version::current(), root.path(), &Cancel::default(), |_| {}).is_err());
    assert!(download(Version([0, 0, 0]), root.path(), &Cancel::default(), |_| {}).is_err());
    assert!(fs::read_dir(root.path()).unwrap().next().is_none());
}

#[test]
fn signed_checksum_is_bound_to_the_exact_version_filename_digest_and_key() {
    use ring::signature::{Ed25519KeyPair, KeyPair};
    let der = Ed25519KeyPair::generate_pkcs8(&ring::rand::SystemRandom::new()).unwrap();
    let signer = Ed25519KeyPair::from_pkcs8(der.as_ref()).unwrap();
    let key = signer.public_key().as_ref().try_into().unwrap();
    let package = fixture("1.2.3").package(Version([1, 2, 3])).unwrap();
    let valid = format!("{}  {}\r\n", package.sha256, package.version.filename());
    let signature = signer.sign(valid.as_bytes());
    assert!(verify(&package, valid.as_bytes(), signature.as_ref(), key).is_ok());
    assert!(verify(&package, valid.as_bytes(), signature.as_ref(), PUBLIC_KEY).is_err());
    assert!(verify(&package, valid.as_bytes(), &[], key).is_err());
    let mut broken = signature.as_ref().to_vec();
    broken[1] ^= 1;
    assert!(verify(&package, valid.as_bytes(), &broken, key).is_err());
    for bad in [
        valid.replace("1.2.3", "1.2.4"),
        valid.replace("ab", "00"),
        format!("{valid}extra\n"),
    ] {
        assert!(verify(&package, bad.as_bytes(), signature.as_ref(), key).is_err());
        assert!(
            verify(
                &package,
                bad.as_bytes(),
                signer.sign(bad.as_bytes()).as_ref(),
                key
            )
            .is_err()
        );
    }
    let mut release = fixture("1.2.3");
    release.assets[2].size = 63;
    assert!(release.package(package.version).is_err());
    release.assets.pop();
    assert!(release.package(package.version).is_err());
}

fn package(data: &[u8]) -> Package {
    Package {
        version: Version([1, 2, 3]),
        size: data.len() as u64,
        sha256: format!("{:x}", Sha256::digest(data)),
    }
}

#[test]
fn bad_size_bad_hash_and_cancellation_leave_no_executable() {
    let root = tempdir().unwrap();
    let package = package(b"correct");
    for data in [b"short".as_slice(), b"too large", b"changed"] {
        assert!(installer::stage(root.path(), &package, data, &Cancel::default(), |_| {}).is_err());
    }
    let cancel = Cancel::default();
    assert!(
        installer::stage(
            root.path(),
            &package,
            b"correct".as_slice(),
            &cancel,
            |_| cancel.stop()
        )
        .is_err()
    );
    assert!(
        fs::read_dir(root.path().join("Updates"))
            .unwrap()
            .next()
            .is_none()
    );
}

#[test]
fn verified_installer_is_locked_through_handoff_and_discarded_on_drop() {
    let root = tempdir().unwrap();
    let data = vec![42; 260000];
    let mut events = vec![];
    let ready = installer::stage(
        root.path(),
        &package(&data),
        &data[..],
        &Cancel::default(),
        |percent| events.push(percent),
    )
    .unwrap();
    assert_eq!(events.last(), Some(&100));
    assert!(events.len() > 1 && events.windows(2).all(|p| p[0] < p[1]));
    let dir = fs::read_dir(root.path().join("Updates"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let exe = dir.join("RG-Render-Setup.exe");
    assert_eq!(fs::read(&exe).unwrap(), data);
    assert!(fs::write(&exe, b"replaced").is_err());
    assert!(fs::remove_file(&exe).is_err());
    let unrelated = dir.join("personal.txt");
    fs::write(&unrelated, b"keep").unwrap();
    drop(ready);
    assert!(!exe.exists());
    assert_eq!(fs::read(unrelated).unwrap(), b"keep");
}

#[test]
fn clean_only_marked_update_directories() {
    let root = tempdir().unwrap();
    let id = uuid::Uuid::new_v4().to_string();
    let owned = root.path().join("Updates").join(&id);
    let unrelated = root
        .path()
        .join("Updates")
        .join(uuid::Uuid::new_v4().to_string());
    for dir in [&owned, &unrelated] {
        fs::create_dir_all(dir).unwrap();
        fs::write(dir.join(".rg-update"), &id).unwrap();
        fs::write(dir.join("RG-Render-Setup.exe"), b"data").unwrap();
    }
    sweep(root.path());
    for _ in 0..100 {
        if !owned.exists() {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    assert!(!owned.exists());
    assert!(unrelated.join("RG-Render-Setup.exe").is_file());
}

#[test]
#[ignore = "post-publication only, downloads the public installer without executing it"]
fn published_update_download() -> Result<()> {
    let version = check_from(Version([0, 0, 0]))?.context("No public RG Render release")?;
    assert_eq!(version, Version::current());
    println!("Offered {version} to an older installation.");
    let root = tempdir()?;
    let mut percent = 0;
    let ready = fetch(version, root.path(), &Cancel::default(), |n| percent = n)?;
    assert_eq!(percent, 100);
    drop(ready);
    assert!(fs::read_dir(root.path().join("Updates"))?.next().is_none());
    println!("Verified and discarded RG Render {version}.");
    Ok(())
}
