//! HDR OptiX denoiser. Full-resolution, current-frame spatial filter.
//! All three inputs have been accumulated through the same lens and shutter.
use super::{
    device::{Buffer, Device, check},
    ffi::*,
};
use anyhow::Result;
use std::ptr::null_mut;

struct Filter(Raw);
impl Drop for Filter {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                rg_destroy_denoiser(self.0);
            }
        }
    }
}
pub(super) struct Denoiser<'a> {
    handle: Filter,
    w: u32,
    h: u32,
    sizes: [usize; 2],
    state: Buffer<'a>,
    scratch: Buffer<'a>,
    intensity: Buffer<'a>,
    output: Buffer<'a>,
}
impl<'a> Denoiser<'a> {
    pub fn new(device: &'a Device, w: u32, h: u32) -> Result<Self> {
        let mut sizes = [0; 2];
        let mut handle = Filter(null_mut());
        unsafe {
            check(rg_denoiser(
                device.ctx,
                w,
                h,
                sizes.as_mut_ptr(),
                &mut handle.0,
            ))?;
        }
        let state = device.alloc(sizes[0])?;
        let scratch = device.alloc(sizes[1])?;
        let intensity = device.alloc(4)?;
        let output = device.alloc((w * h) as usize * 12)?;
        unsafe {
            check(rg_setup(
                handle.0,
                w,
                h,
                sizes.as_ptr(),
                state.addr,
                scratch.addr,
            ))?;
        }
        device.sync()?;
        Ok(Self {
            handle,
            w,
            h,
            sizes,
            state,
            scratch,
            intensity,
            output,
        })
    }
    pub fn filter(&self, color: &Buffer, albedo: &Buffer, normal: &Buffer) -> Result<&Buffer<'a>> {
        unsafe {
            check(rg_denoise(
                self.handle.0,
                self.w,
                self.h,
                self.sizes.as_ptr(),
                self.state.addr,
                self.scratch.addr,
                self.intensity.addr,
                color.addr,
                albedo.addr,
                normal.addr,
                self.output.addr,
            ))?;
        }
        Ok(&self.output)
    }
}
