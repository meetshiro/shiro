//! While Shiro works on a long task (docs/ai/max.md): the computer stays awake, and the writer
//! is told when the task needs them while the app is not in front. Nothing leaves this computer.
//!
//! Staying awake holds the system's own idle sleep off, never the display's: `caffeinate` on
//! macOS, `systemd-inhibit` on Linux, the thread execution state on Windows. Each ends with the
//! app, so a crash never leaves the computer awake for good.

#[cfg(unix)]
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_notification::NotificationExt;

/// What holds sleep off; dropping it lets the computer sleep again.
struct Hold {
    #[cfg(unix)]
    child: Child,
    #[cfg(windows)]
    stop: std::sync::mpsc::Sender<()>,
}

impl Drop for Hold {
    fn drop(&mut self) {
        #[cfg(unix)]
        {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
        #[cfg(windows)]
        {
            let _ = self.stop.send(());
        }
    }
}

#[derive(Default)]
pub struct Awake {
    hold: Mutex<Option<Hold>>,
}

/// The command that holds idle sleep off until this process ends, and its arguments.
#[cfg(unix)]
fn holder(pid: u32) -> (&'static str, Vec<String>) {
    if cfg!(target_os = "macos") {
        // -i: no idle sleep. -w: until the app itself is gone.
        ("/usr/bin/caffeinate", vec!["-i".into(), "-w".into(), pid.to_string()])
    } else {
        // The lock lasts as long as the command it runs: one that ends with the app.
        (
            "systemd-inhibit",
            vec![
                "--what=idle:sleep".into(),
                "--who=Shiro".into(),
                "--why=Working on a task".into(),
                "--mode=block".into(),
                "tail".into(),
                format!("--pid={pid}"),
                "-f".into(),
                "/dev/null".into(),
            ],
        )
    }
}

#[cfg(unix)]
fn hold() -> Option<Hold> {
    let (program, args) = holder(std::process::id());
    Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok()
        .map(|child| Hold { child })
}

#[cfg(windows)]
fn hold() -> Option<Hold> {
    #[link(name = "kernel32")]
    extern "system" {
        fn SetThreadExecutionState(flags: u32) -> u32;
    }
    const CONTINUOUS: u32 = 0x8000_0000;
    const SYSTEM_REQUIRED: u32 = 0x0000_0001;
    let (stop, stopped) = std::sync::mpsc::channel::<()>();
    // The state belongs to the thread that set it, so one thread keeps it until told to stop.
    std::thread::spawn(move || {
        unsafe { SetThreadExecutionState(CONTINUOUS | SYSTEM_REQUIRED) };
        let _ = stopped.recv();
        unsafe { SetThreadExecutionState(CONTINUOUS) };
    });
    Some(Hold { stop })
}

#[cfg(not(any(unix, windows)))]
fn hold() -> Option<Hold> {
    None
}

/// Keeps the computer awake while a task runs, or lets it sleep again. Asking twice holds once.
#[tauri::command]
pub fn keep_awake(awake: State<Awake>, on: bool) -> bool {
    let mut held = awake.hold.lock().unwrap_or_else(|e| e.into_inner());
    if !on {
        *held = None;
    } else if held.is_none() {
        *held = hold();
    }
    held.is_some()
}

/// A system notification, for a task that needs the writer while the app is not in front.
#[tauri::command]
pub fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    use super::*;

    #[cfg(unix)]
    #[test]
    fn the_hold_ends_with_the_app_and_never_keeps_the_display_on() {
        let (program, args) = holder(4242);
        if cfg!(target_os = "macos") {
            assert_eq!(program, "/usr/bin/caffeinate");
            assert_eq!(args, ["-i", "-w", "4242"]);
            // -d would keep the display on, -u would wake it.
            assert!(!args.iter().any(|a| a == "-d" || a == "-u"));
        } else {
            assert_eq!(program, "systemd-inhibit");
            assert!(args.contains(&"--what=idle:sleep".to_string()));
            assert!(args.contains(&"--pid=4242".to_string()));
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn holding_starts_one_process_and_dropping_it_ends_it() {
        let mut h = hold().expect("caffeinate ships with macOS");
        assert!(h.child.try_wait().unwrap().is_none(), "still holding");
        let pid = h.child.id();
        drop(h);
        // Reaped on drop: no process with that id is ours any more.
        let alive = Command::new("/bin/kill")
            .args(["-0", &pid.to_string()])
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        assert!(!alive);
    }
}
