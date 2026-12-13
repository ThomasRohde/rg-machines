use super::ffi::*;
use anyhow::{Context, Result, bail, ensure};
use bytemuck::Pod;
use serde::Serialize;
use std::{
    cell::Cell,
    ffi::CStr,
    mem::size_of_val,
    ptr::{null, null_mut},
};

pub(super) fn check(error: Status) -> Result<()> {
    // Bridge strings are thread-local until the next call. Copy now.
    if !error.is_null() {
        bail!("{}", unsafe { CStr::from_ptr(error) }.to_string_lossy());
    }
    Ok(())
}
fn cuda(code: i32) -> Result<()> {
    if code != 0 {
        let mut msg = null();
        unsafe {
            cuGetErrorString(code, &mut msg);
        }
        if msg.is_null() {
            bail!("CUDA driver error {code}");
        }
        bail!(
            "CUDA {code}: {}",
            unsafe { CStr::from_ptr(msg) }.to_string_lossy()
        );
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub name: String,
    pub uuid: String,
    pub compute: String,
    pub cuda_driver: i32,
    pub reordering: bool,
    pub total_mib: usize,
    pub initial_free_mib: usize,
}

struct Primary(i32);
impl Drop for Primary {
    fn drop(&mut self) {
        unsafe {
            cuCtxSetCurrent(null_mut());
            cuDevicePrimaryCtxRelease_v2(self.0);
        }
    }
}

/// Single-threaded owning context. Resources borrow it and cannot escape
/// to the CPU encoder thread. The private worker uses the default stream.
pub struct Device {
    pub info: DeviceInfo,
    pub(super) ctx: Raw,
    _primary: Primary,
    used: Cell<usize>,
    peak: Cell<usize>,
}
impl Device {
    pub fn open() -> Result<Self> {
        let mut count = 0;
        let mut driver = 0;
        unsafe {
            cuda(cuInit(0)).context(
                "No usable NVIDIA GPU. Check the NVIDIA driver and CUDA_VISIBLE_DEVICES",
            )?;
            cuda(cuDeviceGetCount(&mut count))?;
            cuda(cuDriverGetVersion(&mut driver))?;
        }
        let mut selected = None;
        for i in 0..count {
            let (mut id, mut major, mut minor) = (0, 0, 0);
            unsafe {
                cuda(cuDeviceGet(&mut id, i))?;
                // CU_DEVICE_ATTRIBUTE_COMPUTE_CAPABILITY_MAJOR/MINOR
                cuda(cuDeviceGetAttribute(&mut major, 75, id))?;
                cuda(cuDeviceGetAttribute(&mut minor, 76, id))?;
            }
            if major * 10 + minor >= 75 {
                selected = Some((id, major, minor));
                break;
            }
        }
        let (id, major, minor) =
            selected.context("No supported OptiX device (compute capability 7.5 or later)")?;
        let mut name = [0i8; 256];
        let mut uuid = [0u8; 16];
        let mut current = null_mut();
        unsafe {
            cuda(cuDeviceGetName(name.as_mut_ptr(), name.len() as i32, id))?;
            cuda(cuDeviceGetUuid(uuid.as_mut_ptr(), id))?;
            cuda(cuDevicePrimaryCtxRetain(&mut current, id))?;
        }
        let primary = Primary(id);
        unsafe {
            cuda(cuCtxSetCurrent(current))?;
        }
        let (free, total) = memory()?;
        let mut ctx = null_mut();
        let mut reordering = 0;
        unsafe {
            check(rg_context(&mut ctx, &mut reordering))?;
        }
        let info = DeviceInfo {
            name: unsafe { CStr::from_ptr(name.as_ptr()) }
                .to_string_lossy()
                .into_owned(),
            uuid: uuid.iter().map(|b| format!("{b:02x}")).collect(),
            compute: format!("{major}.{minor}"),
            cuda_driver: driver,
            reordering: reordering != 0,
            total_mib: total >> 20,
            initial_free_mib: free >> 20,
        };
        Ok(Self {
            ctx,
            _primary: primary,
            info,
            used: Cell::new(0),
            peak: Cell::new(0),
        })
    }
    pub(super) fn ordinal(&self) -> i32 {
        self._primary.0
    }
    pub fn sync(&self) -> Result<()> {
        unsafe { cuda(cuCtxSynchronize()) }.context("Synchronizing GPU work")
    }
    pub fn peak_mib(&self) -> f64 {
        self.peak.get() as f64 / 1048576.
    }
    pub(super) fn alloc(&self, bytes: usize) -> Result<Buffer<'_>> {
        let bytes = bytes.max(1);
        let mut addr = 0;
        if bytes >= 8 * 1024 * 1024 {
            let (free, _) = memory()?;
            ensure!(
                free > bytes + (192 << 20),
                "Insufficient GPU memory: need {} MiB plus reserve, {} MiB available",
                bytes >> 20,
                free >> 20
            );
        }
        unsafe { cuda(cuMemAlloc_v2(&mut addr, bytes)) }
            .with_context(|| format!("Allocating {bytes} bytes on GPU"))?;
        self.used.set(self.used.get() + bytes);
        self.peak.set(self.used.get().max(self.peak.get()));
        Ok(Buffer {
            device: self,
            addr,
            bytes,
        })
    }
    pub(super) fn upload<T: Pod>(&self, data: &[T]) -> Result<Buffer<'_>> {
        let buffer = self.alloc(size_of_val(data))?;
        buffer.write(data)?;
        Ok(buffer)
    }
}
impl Drop for Device {
    fn drop(&mut self) {
        unsafe {
            cuCtxSynchronize();
            rg_close(self.ctx);
        }
    }
}
fn memory() -> Result<(usize, usize)> {
    let (mut f, mut t) = (0, 0);
    unsafe {
        cuda(cuMemGetInfo_v2(&mut f, &mut t))?;
    }
    Ok((f, t))
}

pub(super) struct Buffer<'a> {
    device: &'a Device,
    pub addr: u64,
    pub bytes: usize,
}
impl Buffer<'_> {
    pub fn write<T: Pod>(&self, slice: &[T]) -> Result<()> {
        let n = size_of_val(slice);
        ensure!(n <= self.bytes, "GPU write exceeds allocation");
        unsafe { cuda(cuMemcpyHtoD_v2(self.addr, slice.as_ptr().cast(), n)) }
    }
    pub fn read<T: Pod>(&self, slice: &mut [T]) -> Result<()> {
        let n = size_of_val(slice);
        ensure!(n <= self.bytes, "GPU read exceeds allocation");
        unsafe { cuda(cuMemcpyDtoH_v2(slice.as_mut_ptr().cast(), self.addr, n)) }
    }
}
impl Drop for Buffer<'_> {
    fn drop(&mut self) {
        unsafe {
            cuMemFree_v2(self.addr);
        }
        self.device.used.set(self.device.used.get() - self.bytes);
    }
}
