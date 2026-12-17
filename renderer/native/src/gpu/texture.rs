use super::{
    device::{Buffer, Device, check},
    ffi::*,
};
use anyhow::{Context, Result, ensure};
use std::path::Path;

pub(super) struct Texture<'a> {
    pub object: u64,
    _storage: Buffer<'a>,
}
impl<'a> Texture<'a> {
    pub fn energy(device: &'a Device) -> Result<Self> {
        let pixels = include_bytes!(concat!(env!("OUT_DIR"), "/ggx_energy.f32"));
        Self::allocate(device, pixels, 64, 128, true)
    }
    fn create(device: &'a Device, pixels: &[u8], size: u32) -> Result<Self> {
        Self::allocate(device, pixels, size, size, false)
    }
    fn allocate(
        device: &'a Device,
        pixels: &[u8],
        width: u32,
        height: u32,
        wide: bool,
    ) -> Result<Self> {
        ensure!(
            pixels.len() == width as usize * height as usize * if wide { 16 } else { 4 },
            "Bad RGBA texture size"
        );
        let storage = device.upload(pixels)?;
        let mut object = 0;
        unsafe {
            check(rg_texture(
                storage.addr,
                width,
                height,
                wide.into(),
                &mut object,
            ))?;
        }
        Ok(Self {
            object,
            _storage: storage,
        })
    }
}
impl Drop for Texture<'_> {
    fn drop(&mut self) {
        unsafe {
            rg_destroy_texture(self.object);
        }
    }
}

pub(super) struct Textures<'a> {
    _maps: Vec<Texture<'a>>,
    pub handles: [u64; 7],
}

impl<'a> Textures<'a> {
    pub fn load(device: &'a Device, path: &Path, grain: Option<&Path>) -> Result<Self> {
        let mut maps = Vec::new();
        // One 4K colour texture and one packed 2K normal + roughness per
        // species. The parent already verified all nine JPEG byte digests.
        for (stock, color) in [
            ("white_maple_veneer", "diff"),
            ("european_walnut_veneer_05", "diff"),
            ("fine_grained_wood", "col"),
        ] {
            let read = |suffix: &str, size: u32| -> Result<image::DynamicImage> {
                let file = path.join(format!("{stock}_{suffix}.jpg"));
                ensure!(
                    image::image_dimensions(&file)? == (size, size),
                    "Unexpected map dimensions"
                );
                image::open(&file).with_context(|| format!("Decoding {stock} {suffix}"))
            };
            let (diff, (normal, rough)) = rayon::join(
                || read(&format!("{color}_4k"), 4096).map(|p| p.into_rgba8()),
                || {
                    rayon::join(
                        || read("nor_gl_2k", 2048).map(|p| p.into_rgba8()),
                        || read("rough_2k", 2048).map(|p| p.into_luma8()),
                    )
                },
            );
            maps.push(Texture::create(device, &diff?.into_raw(), 4096)?);
            let mut packed = normal?.into_raw();
            for (rgba, r) in packed
                .as_chunks_mut::<4>()
                .0
                .iter_mut()
                .zip(rough?.into_raw())
            {
                rgba[3] = r;
            }
            maps.push(Texture::create(device, &packed, 2048)?);
        }
        if let Some(file) = grain {
            let mut tile = std::fs::File::open(file).context("Opening workshop grain")?;
            ensure!(
                tile.metadata()?.len() == 256 * 256 * 4,
                "Bad workshop grain size"
            );
            let mut bytes = vec![0; 256 * 256 * 4];
            std::io::Read::read_exact(&mut tile, &mut bytes)?;
            maps.push(Texture::create(device, &bytes, 256)?);
        }
        let handles = std::array::from_fn(|i| maps.get(i).map_or(0, |t| t.object));
        Ok(Self {
            _maps: maps,
            handles,
        })
    }
}
