//! Windows subprocess lifetime. Close the last handle to cancel the whole tree,
//! even if the desktop is terminated while Node is running a GPU worker.
use anyhow::{Context, Result};
use std::io;
use std::os::windows::{io::AsRawHandle, process::CommandExt};
use std::process::{Child, Command, Stdio};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE},
    System::{JobObjects::*, Threading::CREATE_NO_WINDOW},
};

struct Tree(HANDLE);
impl Drop for Tree {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}

pub struct Process {
    pub child: Child,
    _tree: Tree,
}
impl Process {
    pub fn spawn(cmd: &mut Command) -> Result<Self> {
        // The Node bridge waits for its first input line before launching anything.
        let tree = Tree(unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) });
        if tree.0.is_null() {
            return Err(io::Error::last_os_error().into());
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { std::mem::zeroed() };
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if unsafe {
            SetInformationJobObject(
                tree.0,
                JobObjectExtendedLimitInformation,
                (&info as *const _ as *const std::ffi::c_void).cast(),
                std::mem::size_of_val(&info) as u32,
            )
        } == 0
        {
            return Err(io::Error::last_os_error()).context("Protect worker lifetime");
        }
        let mut child = cmd
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .with_context(|| {
                format!(
                    "Cannot start {}. Check the RG Render installation.",
                    cmd.get_program().to_string_lossy()
                )
            })?;
        if unsafe { AssignProcessToJobObject(tree.0, child.as_raw_handle()) } == 0 {
            let error = io::Error::last_os_error();
            let _ = child.kill();
            let _ = child.wait();
            return Err(error).context("Attach worker to RG Render");
        }
        Ok(Self { child, _tree: tree })
    }
}
impl Drop for Process {
    fn drop(&mut self) {
        if self.child.try_wait().ok().flatten().is_none() {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
    }
}
