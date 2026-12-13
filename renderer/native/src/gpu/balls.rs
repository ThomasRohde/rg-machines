//! Shutter samples for the optional, direct sun -> glass ball -> wood solver.
//! The same high-resolution triangles handle visibility, reflection,
//! transmission, inlay and shadow rays in all modes.
use super::device::{Buffer, Device};
use crate::{
    motion::{Exposure, KEYS, Pose},
    scene::{Finish, Job, Tag},
};
use anyhow::Result;
use glam::{Quat, Vec3};

struct Ball {
    root: Option<usize>,
    pose: Pose,
    local: Vec3,
    radius: f32,
}

pub(super) struct Balls<'a> {
    balls: Vec<Ball>,
    pub keys: Buffer<'a>,
}
impl<'a> Balls<'a> {
    pub fn new(device: &'a Device, job: &Job) -> Result<Self> {
        let mut balls = Vec::new();
        for body in &job.objects {
            if body.material != Finish::Glass {
                continue;
            }
            for shape in &body.shapes {
                if matches!(shape.tag, Tag::Marble | Tag::Bob) {
                    balls.push(Ball {
                        root: body.index,
                        pose: Pose::new(body.pos, body.rot),
                        local: shape.pos,
                        radius: shape.size.x * 0.5,
                    });
                }
            }
        }
        let keys = device.alloc(balls.len() * KEYS * size_of::<[f32; 4]>())?;
        Ok(Self { balls, keys })
    }
    pub fn len(&self) -> u32 {
        self.balls.len() as u32
    }
    pub fn update(&self, frame: &Exposure) -> Result<()> {
        if self.balls.is_empty() {
            return Ok(());
        }
        let mut keys = Vec::with_capacity(self.balls.len() * KEYS);
        for b in &self.balls {
            let poses = b.root.map_or([b.pose; KEYS], |i| frame.motion[i]);
            for pose in poses {
                let center =
                    Vec3::from_array(pose.position) + Quat::from_array(pose.rotation) * b.local;
                keys.push(center.extend(b.radius).to_array());
            }
        }
        self.keys.write(&keys)
    }
}
