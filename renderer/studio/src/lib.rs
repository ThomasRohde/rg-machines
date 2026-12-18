//! Offline, deterministic RG workshop acoustics. Input is a private projection
//! of an already checked Take. Nothing here reconstructs the physics solver.
#![forbid(unsafe_code)]
#[path = "../../clock.rs"]
pub mod clock;
pub mod dsp;
mod retime;
mod timeline;
pub use timeline::*;
pub const RATE: f32 = 48_000.;
mod room;
mod space;
pub use space::{Mix, Stereo};
pub mod body;
pub mod impact;
mod master;
pub mod mechanism;
pub mod rolling;
mod special;
pub fn render(s: &Scene, file: &std::path::Path) -> anyhow::Result<()> {
    anyhow::ensure!(
        s.parts
            .iter()
            .all(|p| body::PROFILES.contains_key(p.kind.as_str())),
        "Unregistered Studio material profile"
    );
    let bank = body::Bank::new(s);
    let mut mix = Mix::new(s);
    println!("PROGRESS 0.06");
    impact::render(s, &bank, &mut mix);
    println!("PROGRESS 0.19");
    rolling::render(s, &bank, &mut mix);
    println!("PROGRESS 0.37");
    mechanism::render(s, &bank, &mut mix);
    println!("PROGRESS 0.48");
    special::render(s, &bank, &mut mix);
    println!("PROGRESS 0.69");
    let stereo = mix.finish();
    println!("PROGRESS 0.84");
    master::write(file, s, stereo)?;
    println!("PROGRESS 1");
    Ok(())
}
