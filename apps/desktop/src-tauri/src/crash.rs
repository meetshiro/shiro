//! Panics of the shell, kept for the app to offer as crash reports at the next start.
//!
//! A release build aborts on a panic (`panic = "abort"`), so nothing can be sent while it happens,
//! and nothing leaves the computer here at all: the hook writes the panic's message, where in the
//! source it happened and the thread to a small file in the app's data folder. At the next start
//! the main window takes them (`crash_reports_take`) and treats them as any other crash report
//! (packages/ui/src/crash/reports.ts): asked about first unless the writer chose otherwise.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// The folder the panics are kept in, set once at start.
static DIR: OnceLock<PathBuf> = OnceLock::new();
/// At most this many are kept: a panic at every start is one fault.
const MAX_KEPT: usize = 5;
/// The longest message kept, in characters.
const MAX_MESSAGE: usize = 500;

/// Keeps the shell's panics in `dir` from now on, then lets the default hook print them.
pub fn install(dir: PathBuf) {
    if DIR.set(dir).is_err() {
        return;
    }
    let default = std::panic::take_hook();
    // The hook's argument is not named: its type was renamed in Rust 1.81, above the MSRV.
    std::panic::set_hook(Box::new(move |info| {
        let payload = info.payload();
        let message = payload
            .downcast_ref::<&str>()
            .map(|s| s.to_string())
            .or_else(|| payload.downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "panic".to_string());
        let location = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()));
        let thread = std::thread::current().name().map(str::to_string);
        if let Some(dir) = DIR.get() {
            let _ = write(dir, &message, location.as_deref(), thread.as_deref());
        }
        default(info);
    }));
}

/// Writes one panic to `dir`, unless it already holds `MAX_KEPT`.
fn write(
    dir: &Path,
    message: &str,
    location: Option<&str>,
    thread: Option<&str>,
) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    if kept(dir).len() >= MAX_KEPT {
        return Ok(());
    }
    let message: String = message.chars().take(MAX_MESSAGE).collect();
    let body = serde_json::json!({
        "message": message,
        "location": location,
        "thread": thread,
        "version": env!("CARGO_PKG_VERSION"),
    });
    let at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    fs::write(dir.join(format!("panic-{at}.json")), body.to_string())
}

fn kept(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir)
        .map(|r| {
            r.flatten()
                .map(|e| e.path())
                .filter(|p| {
                    p.file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| n.starts_with("panic-") && n.ends_with(".json"))
                })
                .collect()
        })
        .unwrap_or_default();
    files.sort();
    files
}

/// The panics kept since the last start, oldest first, removed as they are read.
pub fn take(dir: &Path) -> Vec<serde_json::Value> {
    kept(dir)
        .into_iter()
        .filter_map(|p| {
            let text = fs::read_to_string(&p).ok();
            let _ = fs::remove_file(&p);
            serde_json::from_str(&text?).ok()
        })
        .collect()
}

/// The folder the panics are kept in: `crash/` in the app's data folder.
pub fn folder(app_data: &Path) -> PathBuf {
    app_data.join("crash")
}

#[tauri::command]
pub fn crash_reports_take() -> Vec<serde_json::Value> {
    DIR.get().map(|d| take(d)).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_panics_until_taken_and_no_more_than_five() {
        let dir = tempfile::tempdir().unwrap();
        for i in 0..7 {
            write(
                dir.path(),
                &format!("boom {i}"),
                Some("src/vault.rs:1:1"),
                Some("main"),
            )
            .unwrap();
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        let taken = take(dir.path());
        assert_eq!(taken.len(), MAX_KEPT);
        assert_eq!(taken[0]["message"], "boom 0");
        assert_eq!(taken[0]["location"], "src/vault.rs:1:1");
        assert_eq!(taken[0]["thread"], "main");
        assert!(take(dir.path()).is_empty());
    }

    #[test]
    fn cuts_a_long_message() {
        let dir = tempfile::tempdir().unwrap();
        write(dir.path(), &"x".repeat(2000), None, None).unwrap();
        let taken = take(dir.path());
        assert_eq!(
            taken[0]["message"].as_str().unwrap().chars().count(),
            MAX_MESSAGE
        );
        assert!(taken[0]["location"].is_null());
    }
}
