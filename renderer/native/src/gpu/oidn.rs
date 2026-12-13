//! Intel Open Image Denoise 2.5.1 with pinned CUDA-only libraries.
//! One RT filter per feature is committed once per worker. The
//! worker retains its CUDA primary context and uses the default stream.
use super::{
    device::{Buffer, Device},
    ffi::Raw,
};
use crate::scene::Denoising;
use anyhow::{Context, Result, bail, ensure};
use libloading::os::windows::{
    LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32, Library,
};
use sha2::{Digest, Sha256};
use std::{
    ffi::{CStr, c_char},
    fs,
    path::Path,
    ptr::{null, null_mut},
};

type Text = *const c_char;
const FLOAT3: i32 = 3;
const FAST: i32 = 4;
const BALANCED: i32 = 5;
const HIGH: i32 = 6;
const CUDA: i32 = 3;
const VERSION: i32 = 20501;

const RUNTIME: &[(&str, &str)] = &[
    (
        "OpenImageDenoise.dll",
        "64ceb78b1e10342a5323ead6f346d7f2b2e1c69fe17c399bebbcef3df26bed16",
    ),
    (
        "OpenImageDenoise_core.dll",
        "18557e4424297ed892f2a0285dd565ec9065234a84bac1b84d16fd995371a422",
    ),
];
const GPU: &[(&str, &str)] = &[(
    "OpenImageDenoise_device_cuda.dll",
    "2216a1f96ae5c1c0b0a879b6a1f6c5fdaee409473dafb96751b1c27c29d321ba",
)];

#[derive(Clone, Copy)]
enum Backend {
    Cuda(i32),
    #[cfg(test)]
    Cpu,
}

impl Backend {
    fn modules(self) -> (&'static str, &'static [(&'static str, &'static str)]) {
        match self {
            Self::Cuda(_) => ("rg-cuda", GPU),
            #[cfg(test)]
            Self::Cpu => (
                "rg-cpu",
                &[
                    (
                        "OpenImageDenoise_device_cpu.dll",
                        "e22617f115ae4056c3417983545aebed1d75ac7c1baca086c39d18a84bf47d78",
                    ),
                    (
                        "tbb12.dll",
                        "454ea95817cd33b837540bbfe21f6bf415f6fbf2ad712c2353896d17492e763d",
                    ),
                ],
            ),
        }
    }
}

// API declarations from the pinned OpenImageDenoise/oidn.h. All function
// pointers are private and the owning library outlives every handle.
struct Api {
    new_cuda: unsafe extern "C" fn(*const i32, *const Raw, i32) -> Raw,
    #[cfg(test)]
    new_device: unsafe extern "C" fn(i32) -> Raw,
    #[cfg(test)]
    device_int: unsafe extern "C" fn(Raw, Text, i32),
    commit: unsafe extern "C" fn(Raw),
    get_int: unsafe extern "C" fn(Raw, Text) -> i32,
    error: unsafe extern "C" fn(Raw, *mut Text) -> i32,
    new_filter: unsafe extern "C" fn(Raw, Text) -> Raw,
    attach: unsafe extern "C" fn(Raw, Text, Raw, i32, usize, usize, usize, usize, usize),
    int: unsafe extern "C" fn(Raw, Text, i32),
    flag: unsafe extern "C" fn(Raw, Text, bool),
    prepare: unsafe extern "C" fn(Raw),
    run: unsafe extern "C" fn(Raw),
    release_filter: unsafe extern "C" fn(Raw),
    release_device: unsafe extern "C" fn(Raw),
    _library: Library,
    #[cfg(test)]
    _tbb: Option<Library>,
}

impl Api {
    fn load(root: &Path, backend: Backend) -> Result<Self> {
        let (dir, plugins) = backend.modules();
        let base = root
            .join("oidn-2.5.1")
            .join(dir)
            .canonicalize()
            .context("Run scripts/setup-rg-native.ps1 to install Open Image Denoise or select --denoiser optix")?;
        // Never ask the loader to search user or movie directories.
        let modules = RUNTIME.iter().chain(plugins);
        ensure!(
            fs::read_dir(&base)?.count() == RUNTIME.len() + plugins.len(),
            "Unexpected OIDN modules"
        );
        for (file, sha) in modules {
            let path = base.join(file);
            let meta = fs::symlink_metadata(&path)?;
            ensure!(
                meta.is_file() && meta.len() <= 64 * 1024 * 1024,
                "Unexpected OIDN file {file}"
            );
            ensure!(
                format!("{:x}", Sha256::digest(fs::read(&path)?)) == *sha,
                "Unexpected OIDN hash for {file}"
            );
        }
        let flags = LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32;
        // SAFETY: all DLLs in this private directory are pinned above.
        // On this worker target C and system calling conventions agree.
        unsafe {
            #[cfg(test)]
            let tbb = if matches!(backend, Backend::Cpu) {
                Some(Library::load_with_flags(base.join("tbb12.dll"), flags)?)
            } else {
                None
            };
            let library = Library::load_with_flags(base.join("OpenImageDenoise.dll"), flags)?;
            Ok(Self {
                new_cuda: *library.get(b"oidnNewCUDADevice\0")?,
                #[cfg(test)]
                new_device: *library.get(b"oidnNewDevice\0")?,
                #[cfg(test)]
                device_int: *library.get(b"oidnSetDeviceInt\0")?,
                commit: *library.get(b"oidnCommitDevice\0")?,
                get_int: *library.get(b"oidnGetDeviceInt\0")?,
                error: *library.get(b"oidnGetDeviceError\0")?,
                new_filter: *library.get(b"oidnNewFilter\0")?,
                attach: *library.get(b"oidnSetSharedFilterImage\0")?,
                int: *library.get(b"oidnSetFilterInt\0")?,
                flag: *library.get(b"oidnSetFilterBool\0")?,
                prepare: *library.get(b"oidnCommitFilter\0")?,
                run: *library.get(b"oidnExecuteFilter\0")?,
                release_filter: *library.get(b"oidnReleaseFilter\0")?,
                release_device: *library.get(b"oidnReleaseDevice\0")?,
                _library: library,
                #[cfg(test)]
                _tbb: tbb,
            })
        }
    }
}

struct Filters {
    api: Api,
    device: Raw,
    stages: Vec<Raw>,
}
impl Drop for Filters {
    fn drop(&mut self) {
        // SAFETY: each acquired, non-null handle is registered exactly once.
        unsafe {
            for stage in self.stages.drain(..).rev() {
                (self.api.release_filter)(stage)
            }
            if !self.device.is_null() {
                (self.api.release_device)(self.device)
            }
        }
    }
}
impl Filters {
    fn check(&self) -> Result<()> {
        let mut reason = null();
        // OIDN accepts a null device when querying a creation error.
        let result = unsafe { (self.api.error)(self.device, &mut reason) };
        if result != 0 {
            let message = if reason.is_null() {
                "unknown".into()
            } else {
                unsafe { CStr::from_ptr(reason) }.to_string_lossy()
            };
            bail!("OIDN {result}: {message}")
        }
        Ok(())
    }

    /// The caller owns tightly packed float3 images w*h long, accessible
    /// to the same device, which must remain live until Filters is dropped.
    unsafe fn bind(
        root: &Path,
        backend: Backend,
        size: [usize; 2],
        images: [Raw; 4],
        mode: Denoising,
    ) -> Result<Self> {
        // Keep the beauty pass at high quality in all modes. Only
        // change the prefilter for the albedo and normal features.
        let quality = match mode {
            Denoising::Oidn => HIGH,
            Denoising::OidnBalanced => BALANCED,
            Denoising::OidnQuick => FAST,
            Denoising::OidnFast | Denoising::OidnSpatial => 0,
            _ => bail!("Expected an OIDN mode"),
        };
        let clean = quality != 0 || mode == Denoising::OidnSpatial;
        let api = Api::load(root, backend)?;
        let (device, expected) = match backend {
            Backend::Cuda(id) => (unsafe { (api.new_cuda)(&id, &null_mut(), 1) }, CUDA),
            #[cfg(test)]
            Backend::Cpu => (unsafe { (api.new_device)(1) }, 1),
        };
        let mut set = Self {
            api,
            device,
            stages: Vec::new(),
        };
        set.check()?;
        ensure!(!device.is_null(), "No OIDN device");
        let a = &set.api;
        let [w, h] = size;
        let [color, albedo, normal, output] = images;
        unsafe {
            #[cfg(test)]
            if matches!(backend, Backend::Cpu) {
                (a.device_int)(device, c"numThreads".as_ptr(), 1);
            }
            (a.commit)(device);
            set.check()?;
            ensure!(
                (a.get_int)(device, c"type".as_ptr()) == expected
                    && (a.get_int)(device, c"version".as_ptr()) == VERSION,
                "OIDN version or device mismatch"
            );
            let guides = [(c"albedo", albedo), (c"normal", normal)];
            for idx in (if quality != 0 { 0 } else { 2 })..3 {
                let f = (a.new_filter)(device, c"RT".as_ptr());
                if !f.is_null() {
                    set.stages.push(f)
                }
                set.check()?;
                ensure!(!f.is_null(), "OIDN filter creation failed");
                let attach = |name: &CStr, ptr: Raw| {
                    (a.attach)(f, name.as_ptr(), ptr, FLOAT3, w, h, 0, 0, 0)
                };
                if let Some(&(name, ptr)) = guides.get(idx) {
                    attach(name, ptr);
                    attach(c"output", ptr);
                } else {
                    for (name, ptr) in guides {
                        attach(name, ptr)
                    }
                    attach(c"color", color);
                    attach(c"output", output);
                    (a.flag)(f, c"hdr".as_ptr(), true);
                    (a.flag)(f, c"cleanAux".as_ptr(), clean);
                }
                (a.int)(f, c"quality".as_ptr(), if idx < 2 { quality } else { HIGH });
                (a.int)(f, c"maxMemoryMB".as_ptr(), 1024);
                (a.prepare)(f);
                set.check()?;
            }
        }
        Ok(set)
    }
    fn execute(&self) -> Result<()> {
        for &stage in &self.stages {
            // SAFETY: synchronous execution. All input, guide and output
            // allocations are alive for the lifetime of these filters.
            unsafe { (self.api.run)(stage) };
            self.check()?;
        }
        Ok(())
    }
}

pub(super) struct Oidn<'a> {
    // Drop the bindings before freeing any of the shared images.
    set: Filters,
    output: Buffer<'a>,
}
impl<'a> Oidn<'a> {
    /// # Safety
    /// The renderer must keep the three inputs allocated in the current
    /// primary context through the end of the filter's lifetime.
    pub(super) unsafe fn new(
        device: &'a Device,
        luts: &Path,
        size: [u32; 2],
        inputs: [&Buffer<'a>; 3],
        mode: Denoising,
    ) -> Result<Self> {
        let root = luts
            .parent()
            .and_then(Path::parent)
            .context("Native resource directory missing")?;
        let [w, h] = size.map(|n| n as usize);
        let bytes = w * h * 12;
        ensure!(
            inputs.iter().all(|b| b.bytes == bytes),
            "Wrong OIDN image dimensions"
        );
        let output = device.alloc(bytes)?;
        let [color, albedo, normal] = inputs.map(|b| b.addr as Raw);
        let images = [color, albedo, normal, output.addr as Raw];
        let set =
            unsafe { Filters::bind(root, Backend::Cuda(device.ordinal()), [w, h], images, mode) }?;
        Ok(Self { set, output })
    }
    pub(super) fn filter(&self) -> Result<&Buffer<'a>> {
        self.set.execute()?;
        Ok(&self.output)
    }
}

#[test]
#[ignore = "OIDN CPU runtime, installed by setup-rg-native.ps1"]
fn denoise_test_pattern() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.tools/native");
    let mut random = 17u32;
    let mut image = (0..128 * 96)
        .map(|i| {
            random = random.wrapping_mul(1664525).wrapping_add(1013904223);
            let patch = if i % 128 < 64 { 0.25 } else { 0.75 };
            [patch + ((random >> 16) as f32 / 65536. - 0.5) * 0.25; 3]
        })
        .collect::<Vec<_>>();
    for mode in [
        Denoising::OidnFast,
        Denoising::OidnQuick,
        Denoising::OidnSpatial,
        Denoising::OidnBalanced,
        Denoising::Oidn,
    ] {
        let mut albedo = vec![[0.6f32; 3]; image.len()];
        let mut normal = vec![[0f32, 0., 1.]; image.len()];
        let mut output = vec![[f32::NAN; 3]; image.len()];
        let ptrs = [
            image.as_mut_ptr().cast(),
            albedo.as_mut_ptr().cast(),
            normal.as_mut_ptr().cast(),
            output.as_mut_ptr().cast(),
        ];
        // SAFETY: live, contiguous arrays are released after the filter.
        let filters = unsafe { Filters::bind(&root, Backend::Cpu, [128, 96], ptrs, mode) }.unwrap();
        filters.execute().unwrap();
        drop(filters);
        let error = |pixels: &[[f32; 3]]| {
            pixels
                .iter()
                .enumerate()
                .map(|(i, x)| {
                    let patch = if i % 128 < 64 { 0.25 } else { 0.75 };
                    (x[0] - patch).abs()
                })
                .sum::<f32>()
                / pixels.len() as f32
        };
        println!(
            "mode={mode:?} MAE {:.5} -> {:.5}",
            error(&image),
            error(&output)
        );
        assert!(output.iter().flatten().all(|v| v.is_finite()));
        assert!(error(&output) < error(&image) * 0.55);
    }
}
