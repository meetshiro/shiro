//! Updates of the desktop app, on macOS, Windows and Linux. The shell looks for a newer version
//! 30 seconds after launch and every 6 hours, downloads it in the background, and tells the
//! windows it is ready; it installs when the writer clicks Restart, or the next time Shiro quits.
//! The checks run here and not in the page, so a release whose page fails to load can still
//! replace itself.
//!
//! What is installed, by the kind of copy (`bundle_type`, written into the binary when it is
//! bundled): on a Mac the app archive; on Windows the installer, which runs on its own once the
//! app has gone (and starts Shiro again after a Restart, not after a quit); on Linux the AppImage
//! replaces itself, and a .deb or .rpm goes through the system's package tool, which asks for the
//! password: those wait for Restart, since a password prompt after quitting would be a surprise.
//! A copy that is none of these (a raw build, a distribution's own package) does not update itself.
//!
//! Where the releases are and the key they are signed with are in tauri.conf.json
//! (`plugins.updater`, with each system's address in tauri.<system>.conf.json). The updater
//! checks a download's signature before installing it; without a key nothing is looked for, and
//! neither does a debug build. The release scripts turn on `bundle.createUpdaterArtifacts`,
//! which needs the private key, so a build from source does not.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::utils::config::BundleType;
use tauri::utils::platform::bundle_type;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

/// After launch, and between two looks.
const FIRST_LOOK: Duration = Duration::from_secs(30);
const LOOK_EVERY: Duration = Duration::from_secs(6 * 60 * 60);
/// The event each window hears when the state changes.
const EVENT: &str = "update";

/// What the app knows about a newer version of itself, as the page reads it.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum UpdateState {
    None,
    /// Downloaded and checked: installs with a restart, or when the app quits.
    Ready {
        version: String,
    },
    /// The app runs from where it cannot replace itself.
    Unmovable,
}

#[derive(Default)]
pub struct Updates {
    /// The update that is ready, and the file its archive was downloaded to.
    ready: Mutex<Option<(Update, PathBuf)>>,
    /// One look at a time: the timer's and Settings' "Check for updates" do not overlap.
    looking: tauri::async_runtime::Mutex<()>,
}

/// A copy run from its disk image, or from the folder macOS sets a quarantined app aside in
/// (App Translocation), cannot be replaced: both are read-only. The writer is told to move Shiro
/// to Applications instead of being offered an update that would fail.
pub fn unmovable(exe: &Path) -> bool {
    let p = exe.to_string_lossy();
    p.starts_with("/Volumes/") || p.contains("/AppTranslocation/")
}

/// The kinds of copy that can replace themselves: the Mac app, the Windows installer's, and on
/// Linux the AppImage and the .deb and .rpm packages.
fn updatable(kind: Option<BundleType>) -> bool {
    matches!(
        kind,
        Some(
            BundleType::App
                | BundleType::Nsis
                | BundleType::AppImage
                | BundleType::Deb
                | BundleType::Rpm
        )
    )
}

/// Whether quitting installs a downloaded update: everywhere but the Linux packages, whose
/// install asks for the password.
pub fn installs_on_quit(kind: Option<BundleType>) -> bool {
    !matches!(kind, Some(BundleType::Deb | BundleType::Rpm))
}

/// The kind of copy this is, in the words the page reads (`app_info`).
pub fn bundle_name() -> &'static str {
    match bundle_type() {
        Some(BundleType::App) => "app",
        Some(BundleType::Nsis) => "nsis",
        Some(BundleType::Msi) => "msi",
        Some(BundleType::AppImage) => "appimage",
        Some(BundleType::Deb) => "deb",
        Some(BundleType::Rpm) => "rpm",
        _ => "",
    }
}

/// Whether this build can update itself at all: a signing key is set, it is a release, and it
/// is a kind of copy that can replace itself.
fn configured(app: &AppHandle) -> bool {
    let key = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|u| u.get("pubkey"))
        .and_then(|k| k.as_str())
        .unwrap_or("");
    !key.trim().is_empty() && !cfg!(debug_assertions) && updatable(bundle_type())
}

fn archive_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("update.archive"))
}

fn state_now(app: &AppHandle) -> UpdateState {
    if !configured(app) {
        return UpdateState::None;
    }
    if std::env::current_exe()
        .map(|e| unmovable(&e))
        .unwrap_or(false)
    {
        return UpdateState::Unmovable;
    }
    match app.state::<Updates>().ready.lock() {
        Ok(r) => match r.as_ref() {
            Some((u, _)) => UpdateState::Ready {
                version: u.version.clone(),
            },
            None => UpdateState::None,
        },
        Err(_) => UpdateState::None,
    }
}

/// Looks for a newer version and downloads it. Whatever goes wrong (no network, no release
/// published yet, a signature that does not match) leaves the app as it is, to try again later.
async fn look(app: &AppHandle) -> UpdateState {
    let before = state_now(app);
    if !configured(app) || before != UpdateState::None {
        return before;
    }
    let updates = app.state::<Updates>();
    let _one = updates.looking.lock().await;
    // Another look finished while this one waited.
    if state_now(app) != UpdateState::None {
        return state_now(app);
    }
    let found = match app.updater() {
        Ok(u) => u.check().await,
        Err(e) => Err(e),
    };
    let update = match found {
        Ok(Some(u)) => u,
        Ok(None) => return UpdateState::None,
        Err(e) => {
            eprintln!("[update] check: {e}");
            return UpdateState::None;
        }
    };
    // The signature is checked as part of the download.
    let bytes = match update.download(|_, _| {}, || {}).await {
        Ok(b) => b,
        Err(e) => {
            eprintln!("[update] download: {e}");
            return UpdateState::None;
        }
    };
    // On disk rather than in memory for as long as the app stays open.
    let file = match archive_file(app).and_then(|f| {
        std::fs::write(&f, &bytes)
            .map(|_| f)
            .map_err(|e| e.to_string())
    }) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("[update] keep: {e}");
            return UpdateState::None;
        }
    };
    if let Ok(mut r) = updates.ready.lock() {
        *r = Some((update, file));
    }
    let now = state_now(app);
    let _ = app.emit(EVENT, now.clone());
    now
}

/// Installs the update that is ready. True if one was installed. `restart`: start the new version
/// once it is in (Windows; elsewhere the caller restarts). On Windows the installer runs once the
/// app has gone, so this does not return when it works.
fn install(app: &AppHandle, restart: bool) -> Result<bool, String> {
    let taken = app
        .state::<Updates>()
        .ready
        .lock()
        .map_err(|e| e.to_string())?
        .take();
    let Some((update, file)) = taken else {
        return Ok(false);
    };
    let bytes = std::fs::read(&file).map_err(|e| e.to_string())?;
    // The local model servers run from the app's folder: on Windows a running one keeps its files
    // locked and the installer could not replace them.
    app.state::<crate::ai::Models>().stop_all();
    let _ = std::fs::remove_file(&file);
    update
        .restart_after_install(restart)
        .install(bytes)
        .map_err(|e| e.to_string())
        .map(|_| true)
}

/// Quitting with an update downloaded installs it before the app goes (RunEvent::Exit), except
/// for the Linux packages, which wait for Restart.
pub fn install_on_exit(app: &AppHandle) {
    if !installs_on_quit(bundle_type()) {
        return;
    }
    if let Err(e) = install(app, false) {
        eprintln!("[update] install on quit: {e}");
    }
}

/// Looks 30 seconds after launch, then every 6 hours, for as long as the app runs.
pub fn start(app: AppHandle) {
    if !configured(&app) {
        return;
    }
    std::thread::spawn(move || {
        std::thread::sleep(FIRST_LOOK);
        loop {
            tauri::async_runtime::block_on(look(&app));
            std::thread::sleep(LOOK_EVERY);
        }
    });
}

#[tauri::command]
pub fn update_state(app: AppHandle) -> UpdateState {
    state_now(&app)
}

/// Settings, About, "Check for updates": looks now.
#[tauri::command]
pub async fn update_check(app: AppHandle) -> UpdateState {
    look(&app).await
}

/// Restart: installs the update and starts the new version. The page saved everything first.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    if state_now(&app) == UpdateState::None {
        look(&app).await;
    }
    if install(&app, true)? {
        app.restart();
    }
    Err("No update is ready".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_where_the_app_cannot_replace_itself() {
        assert!(unmovable(Path::new(
            "/Volumes/Shiro/Shiro.app/Contents/MacOS/Shiro"
        )));
        assert!(unmovable(Path::new(
            "/private/var/folders/x1/abc/T/AppTranslocation/6B2F/d/Shiro.app/Contents/MacOS/Shiro"
        )));
        assert!(!unmovable(Path::new(
            "/Applications/Shiro.app/Contents/MacOS/Shiro"
        )));
        assert!(!unmovable(Path::new(
            "/Users/ines/Applications/Shiro.app/Contents/MacOS/Shiro"
        )));
    }

    #[test]
    fn updates_the_copies_it_can_replace() {
        assert!(updatable(Some(BundleType::App)));
        assert!(updatable(Some(BundleType::Nsis)));
        assert!(updatable(Some(BundleType::AppImage)));
        assert!(updatable(Some(BundleType::Deb)));
        assert!(updatable(Some(BundleType::Rpm)));
        // Not released as an MSI; a raw build or another packager's copy updates its own way.
        assert!(!updatable(Some(BundleType::Msi)));
        assert!(!updatable(None));
    }

    #[test]
    fn linux_packages_wait_for_a_restart() {
        assert!(installs_on_quit(Some(BundleType::App)));
        assert!(installs_on_quit(Some(BundleType::Nsis)));
        assert!(installs_on_quit(Some(BundleType::AppImage)));
        assert!(!installs_on_quit(Some(BundleType::Deb)));
        assert!(!installs_on_quit(Some(BundleType::Rpm)));
    }

    #[test]
    fn tells_the_page_its_state_in_the_words_it_reads() {
        let json = |s: UpdateState| serde_json::to_string(&s).unwrap();
        assert_eq!(json(UpdateState::None), r#"{"status":"none"}"#);
        assert_eq!(
            json(UpdateState::Ready {
                version: "1.2.0".into()
            }),
            r#"{"status":"ready","version":"1.2.0"}"#
        );
        assert_eq!(json(UpdateState::Unmovable), r#"{"status":"unmovable"}"#);
    }
}
