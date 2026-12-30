//! A local, size-limited log. Only event names and numeric counters go on disk.
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
#[cfg(any(target_os = "linux", test))]
use std::time::{Duration, Instant};

static LOG: OnceLock<Mutex<PathBuf>> = OnceLock::new();

pub fn start(dir: PathBuf) {
    if std::fs::create_dir_all(&dir).is_ok() && LOG.set(Mutex::new(dir)).is_ok() {
        sample_memory();
    }
}

#[cfg(target_os = "linux")]
fn sample_memory() {
    let _ = std::thread::Builder::new()
        .name("shiro-memory".into())
        .spawn(|| loop {
            sample();
            std::thread::sleep(Duration::from_secs(60));
        });
}

#[cfg(not(target_os = "linux"))]
fn sample_memory() {}

pub fn record(event: &'static str, value: u64) {
    if let Some(dir) = LOG.get().and_then(|d| d.lock().ok()) {
        let _ = append(&dir, event, value);
    }
}

fn append(dir: &Path, event: &str, value: u64) -> std::io::Result<()> {
    let path = dir.join("health.log");
    if path.metadata().is_ok_and(|m| m.len() >= 256 * 1024) {
        let previous = dir.join("health.previous.log");
        let _ = std::fs::remove_file(&previous);
        std::fs::rename(&path, previous)?;
    }
    let mut file = std::fs::OpenOptions::new().create(true).append(true).open(path)?;
    writeln!(file, "{} {event} {value}", chrono::Utc::now().timestamp())
}

#[cfg(target_os = "linux")]
fn sample() {
    fn rss(status: &str) -> u64 {
        status.lines()
            .find_map(|line| line.strip_prefix("VmRSS:"))
            .and_then(|s| s.split_whitespace().next()?.parse().ok())
            .unwrap_or(0)
    }
    if let Ok(status) = std::fs::read_to_string("/proc/self/status") {
        record("shell-kib", rss(&status));
    }
    // WebKit can spawn more than one web process (e.g. the capture window).
    let pid = std::process::id();
    if let Ok(children) = std::fs::read_to_string(format!("/proc/self/task/{pid}/children")) {
        for child in children.split_whitespace() {
            if let Ok(status) = std::fs::read_to_string(format!("/proc/{child}/status")) {
                if status.starts_with("Name:\tWebKitWeb") {
                    record("renderer-kib", rss(&status));
                }
            }
        }
    }
}

#[cfg(any(target_os = "linux", test))]
#[derive(Default)]
struct Restarts(std::collections::VecDeque<Instant>);

#[cfg(any(target_os = "linux", test))]
impl Restarts {
    fn allow(&mut self, now: Instant) -> bool {
        self.0.retain(|t| now.duration_since(*t) < Duration::from_secs(60));
        if self.0.len() >= 2 {
            return false;
        }
        self.0.push_back(now);
        true
    }
}

/// A successful mount distinguishes a working frontend from an HTML load that
/// ended with a blank page. No route, project name or document data is logged.
#[tauri::command]
pub fn renderer_ready(window: tauri::WebviewWindow) {
    if window.label() == "main" || window.label().starts_with("window-") {
        record("renderer-ready", 0);
    }
}

/// The listener lives on the native view. A dead page cannot run its own recovery.
/// Reload the current URL (including the project hash), leaving Rust workers intact.
#[cfg(target_os = "linux")]
pub fn watch(window: &tauri::WebviewWindow) {
    use glib::translate::IntoGlib;
    use std::cell::RefCell;
    use tauri::Manager;
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    use webkit2gtk::WebViewExt;

    let app = window.app_handle().clone();
    let label = window.label().to_owned();
    let result = window.with_webview(move |webview| {
        let restarts = RefCell::new(Restarts::default());
        webview.inner().connect_web_process_terminated(move |view, reason| {
            let reason = reason.into_glib();
            record("webkit-termination", reason as u64);
            // WebKitWebProcessTerminationReason 2 is an explicit termination.
            if reason == 2 || crate::quitting() {
                return;
            }
            if restarts.borrow_mut().allow(Instant::now()) {
                let view = view.clone();
                glib::idle_add_local_once(move || view.reload());
                return;
            }
            let handle = app.clone();
            let id = label.clone();
            app.dialog()
                .message("This Shiro window stopped repeatedly. Reload it or close this window? Recent unsaved changes may be missing.")
                .title("Shiro")
                .buttons(MessageDialogButtons::OkCancelCustom("Reload".into(), "Close window".into()))
                .show(move |reload| {
                    if !crate::quitting() {
                        if let Some(window) = handle.get_webview_window(&id) {
                            if reload {
                                let _ = window.reload();
                            } else {
                                let _ = window.destroy();
                            }
                        }
                    }
                });
        });
    });
    if result.is_err() {
        record("listener-failed", 0);
    }
}

#[cfg(not(target_os = "linux"))]
pub fn watch(_: &tauri::WebviewWindow) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renderer_restart_budget_is_per_window_and_expires() {
        let now = Instant::now();
        let mut budget = Restarts::default();
        assert!(budget.allow(now));
        assert!(budget.allow(now + Duration::from_secs(1)));
        assert!(!budget.allow(now + Duration::from_secs(30)));
        assert!(Restarts::default().allow(now));
        assert!(budget.allow(now + Duration::from_secs(60)));
    }

    #[test]
    fn log_rotates_at_the_limit() {
        let dir = tempfile::tempdir().unwrap();
        let log = dir.path().join("health.log");
        std::fs::write(&log, vec![0; 256 * 1024]).unwrap();
        append(dir.path(), "renderer-kib", 234).unwrap();
        assert!(dir.path().join("health.previous.log").is_file());
        assert!(std::fs::read_to_string(log).unwrap().ends_with(" renderer-kib 234\n"));
    }
}
