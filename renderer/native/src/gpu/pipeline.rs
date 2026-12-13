use super::{
    device::{Buffer, Device, check},
    ffi::*,
};
use anyhow::Result;
use bytemuck::Pod;
use std::ptr::null_mut;

pub(super) static COMPACT_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/compact.ptx"));
pub(super) static GRAIN_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/grain.ptx"));
pub(super) static BALL_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/caustic.ptx"));
pub(super) static CACHE_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/atlas.ptx"));
pub(super) static PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/trace.ptx"));

struct Program(Raw);
impl Drop for Program {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                rg_destroy_pipeline(self.0);
            }
        }
    }
}
pub(super) struct Pipeline<'a> {
    program: Program,
    records: Buffer<'a>,
    params: Buffer<'a>,
}
impl<'a> Pipeline<'a> {
    pub fn new<T: Pod>(device: &'a Device, motion: bool, source: &[u8]) -> Result<Self> {
        let mut program = Program(null_mut());
        let mut sbt = [0u8; 96];
        unsafe {
            check(rg_pipeline(
                device.ctx,
                source.as_ptr(),
                source.len(),
                motion.into(),
                sbt.as_mut_ptr(),
                &mut program.0,
            ))?;
        }
        let records = device.upload(&sbt)?;
        let params = device.alloc(size_of::<T>())?;
        Ok(Self {
            program,
            records,
            params,
        })
    }
    pub fn launch<T: Pod>(&self, data: &T, w: u32, h: u32) -> Result<()> {
        self.params.write(std::slice::from_ref(data))?;
        unsafe {
            check(rg_launch(
                self.program.0,
                self.records.addr,
                self.params.addr,
                self.params.bytes,
                w,
                h,
            ))
        }
    }
}
