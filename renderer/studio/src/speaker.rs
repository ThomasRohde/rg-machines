//! Shared Windows playback device. The GPUI player and terminal monitor
//! both deliver interleaved stereo PCM16 to the same bounded WinMM queue.
use anyhow::{Result, bail, ensure};
use std::collections::VecDeque;
use windows_sys::Win32::Media::Audio::*;

// A single long buffer for a video, or a small rolling queue for the live
// comparison player. Only the playback thread touches the output device.
pub(crate) struct Speaker {
    handle: HWAVEOUT,
    queue: VecDeque<Block>,
}
struct Block {
    header: Box<WAVEHDR>,
    pcm: Vec<u8>,
}
impl Speaker {
    #[allow(dead_code)]
    pub fn play(pcm: Vec<u8>) -> Result<Self> {
        let mut speaker = Self::open()?;
        speaker.write(pcm)?;
        Ok(speaker)
    }
    pub fn open() -> Result<Self> {
        let format = WAVEFORMATEX {
            wFormatTag: WAVE_FORMAT_PCM as u16,
            nChannels: 2,
            nSamplesPerSec: 48000,
            nAvgBytesPerSec: 192000,
            nBlockAlign: 4,
            wBitsPerSample: 16,
            cbSize: 0,
        };
        let mut handle = std::ptr::null_mut();
        unsafe {
            ensure!(
                waveOutOpen(&mut handle, WAVE_MAPPER, &format, 0, 0, CALLBACK_NULL) == 0,
                "Check your Windows playback device."
            );
        }
        Ok(Self {
            handle,
            queue: VecDeque::new(),
        })
    }
    pub fn write(&mut self, mut pcm: Vec<u8>) -> Result<()> {
        ensure!(
            !pcm.is_empty() && pcm.len().is_multiple_of(4) && pcm.len() <= u32::MAX as usize,
            "Invalid playback buffer."
        );
        let mut header = Box::new(WAVEHDR {
            lpData: pcm.as_mut_ptr(),
            dwBufferLength: pcm.len() as u32,
            ..Default::default()
        });
        let len = std::mem::size_of::<WAVEHDR>() as u32;
        // Moving a queue entry never moves either allocation borrowed by WinMM.
        unsafe {
            ensure!(
                waveOutPrepareHeader(self.handle, &mut *header, len) == 0,
                "Windows could not prepare audio."
            );
            let ptr = &raw mut *header;
            self.queue.push_back(Block { header, pcm });
            ensure!(
                waveOutWrite(self.handle, ptr, len) == 0,
                "Windows could not play the soundtrack."
            );
        }
        Ok(())
    }
    pub fn pending(&self) -> usize {
        self.queue.len()
    }
    // Let WinMM arbitrate ownership. Never inspect a header flag from Rust
    // while the driver can be writing to the header on another thread.
    pub fn completed(&mut self) -> Result<Option<usize>> {
        let Some(block) = self.queue.front_mut() else {
            return Ok(None);
        };
        let len = std::mem::size_of::<WAVEHDR>() as u32;
        match unsafe { waveOutUnprepareHeader(self.handle, &raw mut *block.header, len) } {
            0 => Ok(self.queue.pop_front().map(|b| b.pcm.len() / 4)),
            WAVERR_STILLPLAYING => Ok(None),
            _ => bail!("The playback device stopped responding."),
        }
    }
}
impl Drop for Speaker {
    fn drop(&mut self) {
        unsafe {
            waveOutReset(self.handle);
            while let Some(mut block) = self.queue.pop_front() {
                if waveOutUnprepareHeader(
                    self.handle,
                    &raw mut *block.header,
                    std::mem::size_of::<WAVEHDR>() as u32,
                ) != 0
                {
                    // A failed device can still own the memory. Never free
                    // that allocation out from under the audio driver.
                    std::mem::forget(block);
                }
            }
            waveOutClose(self.handle);
        }
    }
}
