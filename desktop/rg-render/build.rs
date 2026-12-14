use resvg::{tiny_skia, usvg};
use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-changed=assets/mark.svg");
    println!("cargo:rerun-if-changed=assets/app.rc");
    let dir = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let tree = usvg::Tree::from_data(include_bytes!("assets/mark.svg"), &usvg::Options::default())
        .unwrap();
    // Multi-resolution Windows icon and the in-app mark share a single source.
    let sizes = [16u32, 20, 24, 32, 40, 48, 64, 96, 128, 256];
    let mut icon = vec![0, 0, 1, 0, sizes.len() as u8, 0];
    let mut images = Vec::new();
    for size in sizes {
        let scale = size as f32 / 64.;
        let mut pixels = tiny_skia::Pixmap::new(size, size).unwrap();
        resvg::render(
            &tree,
            tiny_skia::Transform::from_scale(scale, scale),
            &mut pixels.as_mut(),
        );
        let png = pixels.encode_png().unwrap();
        if size == 128 {
            fs::write(dir.join("mark.png"), &png).unwrap();
        }
        icon.extend([size as u8, size as u8, 0, 0, 1, 0, 32, 0]);
        icon.extend((png.len() as u32).to_le_bytes());
        icon.extend(((6 + 16 * sizes.len() + images.len()) as u32).to_le_bytes());
        images.extend(png);
    }
    icon.extend(images);
    fs::write(dir.join("mark.ico"), icon).unwrap();
    let rc = include_str!("assets/app.rc").replace(
        "@ICON@",
        &dir.join("mark.ico").to_string_lossy().replace('\\', "/"),
    );
    let version = env!("CARGO_PKG_VERSION");
    let numbers: Vec<u16> = version
        .split('.')
        .map(|part| {
            part.parse()
                .expect("expected major.minor.patch in 0..65535")
        })
        .collect();
    assert_eq!(numbers.len(), 3, "use a three-part desktop release version");
    let numeric = format!("{},{},{},0", numbers[0], numbers[1], numbers[2]);
    let rc = rc
        .replace("@NUMERIC_VERSION@", &numeric)
        .replace("@VERSION@", version);
    fs::write(dir.join("app.rc"), rc).unwrap();
    embed_resource::compile(dir.join("app.rc"), embed_resource::NONE)
        .manifest_required()
        .unwrap();
}
