use super::{
    device::{Buffer, Device, check},
    ffi::*,
};
use anyhow::Result;
use bytemuck::Pod;
use std::ptr::null_mut;

pub(super) static REORDER_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/reorder.ptx"));
pub(super) static REGROUP_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/regroup.ptx"));
pub(super) static GUIDES_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/guides.ptx"));
pub(super) static INLAY_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/inlay.ptx"));
pub(super) static OPTICS_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/optics.ptx"));
pub(super) static COMPACT_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/compact.ptx"));
pub(super) static PACKED_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/packed.ptx"));
pub(super) static PANELS_PTX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/panels.ptx"));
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
#[derive(serde::Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub(super) struct Compilation {
    register_limit: u32,
    raygen_stack: u32,
    hit_stack: u32,
    miss_stack: u32,
    traversal_stack: u32,
    state_stack: u32,
    continuation_stack: u32,
    #[serde(skip_serializing_if = "String::is_empty")]
    log: String,
}

pub(super) struct Pipeline<'a> {
    program: Program,
    records: Buffer<'a>,
    params: Buffer<'a>,
}
impl<'a> Pipeline<'a> {
    pub fn new<T: Pod>(
        device: &'a Device,
        motion: bool,
        source: &[u8],
        register_limit: u32,
    ) -> Result<(Self, Compilation)> {
        let mut program = Program(null_mut());
        #[repr(align(16))]
        struct Headers([u8; 96]);
        let mut sbt = Headers([0u8; 96]);
        let mut stack = [0u32; 6];
        let mut summary = [0u8; 4096];
        // SAFETY: the C++ bridge writes six stack sizes, a bounded 4096-byte
        // diagnostic, three aligned SBT headers, and one pipeline handle.
        unsafe {
            check(rg_pipeline(
                device.ctx,
                source.as_ptr(),
                source.len(),
                motion.into(),
                register_limit,
                stack.as_mut_ptr(),
                summary.as_mut_ptr(),
                sbt.0.as_mut_ptr(),
                &mut program.0,
            ))?;
        }
        let records = device.upload(&sbt.0)?;
        let params = device.alloc(size_of::<T>())?;
        let [
            raygen_stack,
            hit_stack,
            miss_stack,
            traversal_stack,
            state_stack,
            continuation_stack,
        ] = stack;
        let log = std::ffi::CStr::from_bytes_until_nul(&summary)?
            .to_string_lossy()
            .trim()
            .to_owned();
        Ok((
            Self {
                program,
                records,
                params,
            },
            Compilation {
                register_limit,
                raygen_stack,
                hit_stack,
                miss_stack,
                traversal_stack,
                state_stack,
                continuation_stack,
                log,
            },
        ))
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
