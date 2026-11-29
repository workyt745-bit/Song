//! Gives memory back to Windows.
//!
//! The web engine (WebView2) keeps pages it used a while ago in RAM. Windows can take those pages back
//! without anyone noticing: when the app needs them again they are loaded again in a blink.
//! Task Manager then shows a much smaller number. This runs every little while, for Pulse and the
//! engine processes that belong to it, and does nothing on other systems.

#[cfg(windows)]
mod win {
    use std::ffi::c_void;
    type Handle = *mut c_void;

    #[repr(C)]
    struct ProcessEntry32W {
        size: u32,
        usage: u32,
        pid: u32,
        heap: usize,
        module: u32,
        threads: u32,
        parent: u32,
        pri: i32,
        flags: u32,
        exe: [u16; 260],
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcessId() -> u32;
        fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> Handle;
        fn Process32FirstW(snap: Handle, entry: *mut ProcessEntry32W) -> i32;
        fn Process32NextW(snap: Handle, entry: *mut ProcessEntry32W) -> i32;
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
        fn CloseHandle(h: Handle) -> i32;
        fn K32EmptyWorkingSet(process: Handle) -> i32;
    }

    const TH32CS_SNAPPROCESS: u32 = 0x2;
    const PROCESS_SET_QUOTA: u32 = 0x0100;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

    pub fn trim_all() {
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap.is_null() || snap as isize == -1 {
                return;
            }
            let mut all: Vec<(u32, u32)> = Vec::new();
            let mut e: ProcessEntry32W = std::mem::zeroed();
            e.size = std::mem::size_of::<ProcessEntry32W>() as u32;
            if Process32FirstW(snap, &mut e) != 0 {
                loop {
                    all.push((e.pid, e.parent));
                    if Process32NextW(snap, &mut e) == 0 {
                        break;
                    }
                }
            }
            CloseHandle(snap);
            // Pulse itself and everything it started (the web engine's processes).
            let mut mine: Vec<u32> = vec![GetCurrentProcessId()];
            loop {
                let before = mine.len();
                for &(pid, parent) in &all {
                    if mine.contains(&parent) && !mine.contains(&pid) {
                        mine.push(pid);
                    }
                }
                if mine.len() == before {
                    break;
                }
            }
            for pid in mine {
                let h = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
                if !h.is_null() {
                    K32EmptyWorkingSet(h);
                    CloseHandle(h);
                }
            }
        }
    }
}

/// Starts the background helper. Pulse is quiet most of the time, so this wakes up only twice a minute.
pub fn start() {
    #[cfg(windows)]
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(8));
        loop {
            win::trim_all();
            std::thread::sleep(std::time::Duration::from_secs(30));
        }
    });
}
