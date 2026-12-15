//! Optional local feature estimator for OIDN. Filtering only the noisy
//! auxiliary signals keeps radiance unchanged before the RT filter.
//! The ray program never reads another pixel's path or sample count.
use super::{
    Params,
    device::{Buffer, Device},
    pipeline::{Pipeline, SPATIAL_PTX},
};
use anyhow::Result;
use bytemuck::{Pod, Zeroable};

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Features {
    base: Params,
    tint: u64,
    axis: u64,
}
const _: () = assert!(size_of::<Features>() == 1032);

pub(super) struct Spatial<'a> {
    pass: Pipeline<'a>,
    pub tint: Buffer<'a>,
    pub axis: Buffer<'a>,
}

impl<'a> Spatial<'a> {
    pub fn new(device: &'a Device, bytes: usize) -> Result<Self> {
        let (pass, _) = Pipeline::new::<Features>(device, false, SPATIAL_PTX, 0)?;
        Ok(Self {
            pass,
            tint: device.alloc(bytes)?,
            axis: device.alloc(bytes)?,
        })
    }
    pub fn prepare(&self, mut base: Params) -> Result<()> {
        base.first_y = 0;
        let p = Features {
            base,
            tint: self.tint.addr,
            axis: self.axis.addr,
        };
        self.pass.launch(&p, base.width, base.height)
    }
}
