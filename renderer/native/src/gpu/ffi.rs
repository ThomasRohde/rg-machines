//! All calls into the driver and the SDK go through this private module.
//! On Windows x64 the CUDA system calling convention is the C ABI.
use std::ffi::{c_char, c_int, c_void};
pub type Raw = *mut c_void;
pub type Status = *const c_char;

unsafe extern "C" {
    pub fn cuInit(flags: u32) -> i32;
    pub fn cuDeviceGet(device: *mut i32, index: i32) -> i32;
    pub fn cuDeviceGetCount(count: *mut i32) -> i32;
    pub fn cuDeviceGetName(name: *mut c_char, len: i32, device: i32) -> i32;
    pub fn cuDeviceGetAttribute(value: *mut i32, attr: i32, device: i32) -> i32;
    pub fn cuDeviceGetUuid(uuid: *mut u8, device: i32) -> i32;
    pub fn cuDriverGetVersion(version: *mut i32) -> i32;
    pub fn cuDevicePrimaryCtxRetain(ctx: *mut Raw, device: i32) -> i32;
    pub fn cuDevicePrimaryCtxRelease_v2(device: i32) -> i32;
    pub fn cuCtxSetCurrent(ctx: Raw) -> i32;
    pub fn cuCtxSynchronize() -> i32;
    pub fn cuGetErrorString(code: i32, message: *mut Status) -> i32;
    pub fn cuMemGetInfo_v2(free: *mut usize, total: *mut usize) -> i32;
    pub fn cuMemAlloc_v2(ptr: *mut u64, bytes: usize) -> i32;
    pub fn cuMemFree_v2(ptr: u64) -> i32;
    pub fn cuMemcpyHtoD_v2(ptr: u64, data: *const c_void, bytes: usize) -> i32;
    pub fn cuMemcpyDtoH_v2(data: *mut c_void, ptr: u64, bytes: usize) -> i32;

    pub fn rg_context(ctx: *mut Raw, ser: *mut u32) -> Status;
    pub fn rg_close(ctx: Raw);
    pub fn rg_pipeline(
        ctx: Raw,
        ptx: *const u8,
        len: usize,
        motion: c_int,
        register_limit: u32,
        stack: *mut u32,
        summary: *mut u8,
        headers: *mut u8,
        pipeline: *mut Raw,
    ) -> Status;
    pub fn rg_destroy_pipeline(p: Raw);
    pub fn rg_launch(p: Raw, sbt: u64, params: u64, size: usize, w: u32, h: u32) -> Status;
    pub fn rg_texture(data: u64, w: u32, h: u32, wide: u32, object: *mut u64) -> Status;
    pub fn rg_destroy_texture(object: u64);
    pub fn rg_motion(ctx: Raw, ptr: u64, out: *mut u64) -> Status;
    pub fn rg_accel(
        ctx: Raw,
        data: u64,
        count: u32,
        indices: u64,
        tris: u32,
        update: i32,
        sizes: *mut usize,
        output: u64,
        scratch: u64,
        handle: *mut u64,
    ) -> Status;
    pub fn rg_denoiser(ctx: Raw, w: u32, h: u32, sizes: *mut usize, d: *mut Raw) -> Status;
    pub fn rg_destroy_denoiser(d: Raw);
    pub fn rg_setup(
        d: Raw,
        w: u32,
        h: u32,
        sizes: *const usize,
        state: u64,
        scratch: u64,
    ) -> Status;
    pub fn rg_denoise(
        d: Raw,
        w: u32,
        h: u32,
        sizes: *const usize,
        state: u64,
        scratch: u64,
        intensity: u64,
        color: u64,
        albedo: u64,
        normal: u64,
        out: u64,
    ) -> Status;
}
