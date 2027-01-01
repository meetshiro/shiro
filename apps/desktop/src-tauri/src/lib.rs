//! Shiro's desktop shell. The shell makes no call to a Shiro server: vault I/O and file
//! watching are local, and every vault path is checked against the vaults the writer opened.

mod ai;
mod backup;
mod clip;
mod crash;
mod desk;
mod dictation;
mod files;
mod handoff;
mod health;
mod localapi;
mod mcp;
mod panels;
mod presence;
mod projects;
mod secrets;
mod series;
mod speech;
mod update;
mod vault;
mod vaultio;

use notify::{RecursiveMode, Watcher};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager, RunEvent, State};

#[derive(Default)]
struct AppState {
    /// One watcher per vault, with how many windows asked for it: two windows can show the same
    /// project, and closing one must not stop the other hearing changes.
    watchers: Mutex<HashMap<String, (notify::RecommendedWatcher, usize)>>,
}

fn registry_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("projects.json"))
}

/// The vault root, if the writer opened or created it on this computer.
fn root(app: &tauri::AppHandle, root: &str) -> Result<PathBuf, String> {
    let list = projects::load(&registry_file(app)?);
    let known: Vec<PathBuf> = list.iter().map(|v| PathBuf::from(&v.path)).collect();
    if projects::is_known(&list, root) || series::allowed(&known, Path::new(root)) {
        Ok(PathBuf::from(root))
    } else {
        Err("This folder is not one of your projects".into())
    }
}

/// Set while the app quits: each window was asked to close and save what it holds.
static QUITTING: AtomicBool = AtomicBool::new(false);
/// Bumped when a window stops the quit, so the timer of that quit lets the app be.
static QUIT_ROUND: AtomicU64 = AtomicU64::new(0);

/// Whether the app is on its way out: desk windows then close like any other.
pub(crate) fn quitting() -> bool {
    QUITTING.load(Ordering::SeqCst)
}

/// A window kept itself open while quitting: its text could not be saved yet.
#[tauri::command]
fn quit_cancelled() {
    QUIT_ROUND.fetch_add(1, Ordering::SeqCst);
    QUITTING.store(false, Ordering::SeqCst);
}

#[tauri::command]
fn app_info() -> serde_json::Value {
    serde_json::json!({
        "version": env!("CARGO_PKG_VERSION"),
        "os": std::env::consts::OS,
        // How this copy was installed (app, nsis, appimage, deb, rpm; empty for a raw build).
        "bundle": update::bundle_name(),
    })
}

#[tauri::command]
fn projects_list(app: tauri::AppHandle) -> Result<Vec<projects::KnownVault>, String> {
    let list = projects::load(&registry_file(&app)?);
    Ok(list
        .into_iter()
        .filter(|v| Path::new(&v.path).is_dir())
        .collect())
}

fn register(app: &tauri::AppHandle, path: &Path, now: &str) -> Result<String, String> {
    let path = path.to_string_lossy().into_owned();
    let file = registry_file(app)?;
    let mut list = projects::load(&file);
    projects::add(&mut list, &path, now);
    projects::save(&file, &list)?;
    Ok(path)
}

/// Asks the writer for an existing folder to open as a project. `None` when they cancel.
#[tauri::command]
async fn projects_open_folder(
    app: tauri::AppHandle,
    now: String,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let Some(picked) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    register(&app, &path, &now).map(Some)
}

fn new_project_parent_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("new-project-folder.json"))
}

/// The folder new projects go in: the last one the writer picked, else Documents/Shiro.
fn new_project_parent(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let picked = std::fs::read_to_string(new_project_parent_file(app)?)
        .ok()
        .and_then(|t| serde_json::from_str::<PathBuf>(&t).ok())
        .filter(|p| p.is_dir());
    match picked {
        Some(p) => Ok(p),
        None => Ok(app
            .path()
            .document_dir()
            .map_err(|e| e.to_string())?
            .join("Shiro")),
    }
}

/// Where a new project with this title would be created, as the New project dialog shows it.
#[tauri::command]
fn projects_new_location(app: tauri::AppHandle, name: String) -> Result<String, String> {
    let dir = projects::free_dir(&new_project_parent(&app)?, &projects::folder_name(&name));
    Ok(projects::display(
        &dir,
        app.path().home_dir().ok().as_deref(),
    ))
}

/// Asks the writer for the folder new projects go in, and remembers it. False when they cancel.
#[tauri::command]
async fn projects_pick_new_location(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    let mut dialog = app.dialog().file();
    if let Ok(current) = new_project_parent(&app) {
        if current.is_dir() {
            dialog = dialog.set_directory(current);
        }
    }
    let Some(picked) = dialog.blocking_pick_folder() else {
        return Ok(false);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let file = new_project_parent_file(&app)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string(&path).map_err(|e| e.to_string())?;
    std::fs::write(file, text).map_err(|e| e.to_string())?;
    Ok(true)
}

/// Creates the folder for a new project, in the folder new projects go in, or one the writer
/// picks now when `choose` is set. The name is the project's title made safe for the file system.
#[tauri::command]
async fn projects_create_folder(
    app: tauri::AppHandle,
    name: String,
    choose: bool,
    now: String,
) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let parent = if choose {
        let Some(picked) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        picked.into_path().map_err(|e| e.to_string())?
    } else {
        new_project_parent(&app)?
    };
    let dir = projects::free_dir(&parent, &projects::folder_name(&name));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    register(&app, &dir, &now).map(Some)
}

/// Marks a known project as opened now, so Home lists it first.
#[tauri::command]
fn projects_touch(app: tauri::AppHandle, path: String, now: String) -> Result<(), String> {
    let path = root(&app, &path)?;
    register(&app, &path, &now).map(|_| ())
}

/// Plain names only, and never the secrets' own files: the page reads secrets through the
/// secret commands alone.
fn is_data_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        && !secrets::RESERVED
            .iter()
            .any(|r| r.eq_ignore_ascii_case(name) || name.eq_ignore_ascii_case(&format!("{r}.tmp")))
        && !name.to_ascii_lowercase().starts_with("secrets")
}

/// A small file of the app's own in its data folder (the plugin library on desktop without an
/// account, plugins spec section 3.2). Names are plain: letters, digits, dots and dashes.
fn app_data_file(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    if !is_data_name(name) {
        return Err("Not a data file name".into());
    }
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(name))
}

#[tauri::command]
fn app_data_read(app: tauri::AppHandle, name: String) -> Result<Option<String>, String> {
    match std::fs::read_to_string(app_data_file(&app, &name)?) {
        Ok(t) => Ok(Some(t)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn app_data_write(app: tauri::AppHandle, name: String, text: String) -> Result<(), String> {
    let file = app_data_file(&app, &name)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    // Written whole, then moved in place, so a crash never leaves half a library.
    let tmp = file.with_extension("tmp");
    std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

/// Opens a page in the writer's browser, or an address in their mail program: what the writer
/// clicked in the app (a checkout or billing page, a link in the manuscript, a help page). Never a
/// file or another program's link, except the install links Shiro makes for agents. A link that a
/// plugin panel asks to open is confirmed by the writer first, in the page (HtmlFrame.vue).
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let url = browser_address(&url)
        .or_else(|| localapi::is_agent_install(&url).then(|| url.clone()))
        .ok_or("Only web pages open from here")?;
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", &url])
        .spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(&url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

/// A web page with a host, or a mail address, written out the standard way: what the system is
/// given to open is what was checked. None for anything else.
fn browser_address(url: &str) -> Option<String> {
    let u = tauri::Url::parse(url).ok()?;
    let ok = match u.scheme() {
        "https" | "http" => u.host_str().is_some_and(|h| !h.is_empty()),
        "mailto" => true,
        _ => false,
    };
    ok.then(|| u.into())
}

#[tauri::command]
fn projects_forget(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let file = registry_file(&app)?;
    let mut list = projects::load(&file);
    list.retain(|v| v.path != path);
    projects::save(&file, &list)
}

#[tauri::command]
fn vault_reveal(app: tauri::AppHandle, root_path: String, path: String) -> Result<(), String> {
    let target = vault::resolve(&root(&app, &root_path)?, &path)?;
    if !target.exists() {
        return Err("Not found".into());
    }
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open")
        .arg("-R")
        .arg(&target)
        .spawn();
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("explorer")
        .arg(format!("/select,{}", target.display()))
        .spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = {
        let dir = if target.is_dir() {
            target.clone()
        } else {
            target
                .parent()
                .map(|p| p.to_path_buf())
                .unwrap_or(target.clone())
        };
        std::process::Command::new("xdg-open").arg(dir).spawn()
    };
    r.map(|_| ()).map_err(|e| e.to_string())
}

pub(crate) fn percent_decode(s: &str) -> Result<String, String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).map_err(|e| e.to_string())?;
            out.push(u8::from_str_radix(hex, 16).map_err(|e| e.to_string())?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

/// The series and universe folders that hold a project, innermost first.
#[tauri::command]
fn series_of(app: tauri::AppHandle, root_path: String) -> Result<Vec<String>, String> {
    let base = root(&app, &root_path)?;
    Ok(series::groups_of(&base)
        .iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect())
}

/// Turns a standalone project into book 1 of a new series. Returns the book's new path.
#[tauri::command]
fn series_create(
    app: tauri::AppHandle,
    root_path: String,
    name: String,
    series_json: String,
    now: String,
) -> Result<String, String> {
    let base = root(&app, &root_path)?;
    let (_, moved) = series::create(&base, &name, &series_json)?;
    let file = registry_file(&app)?;
    let mut list = projects::load(&file);
    list.retain(|v| v.path != root_path);
    projects::save(&file, &list)?;
    register(&app, &moved, &now)
}

/// Moves a standalone project into a series, at its end, after the app merged its World into the
/// series'. The old path is forgotten and the new one registered. Returns the book's new path.
#[tauri::command]
fn series_join(
    app: tauri::AppHandle,
    group_path: String,
    root_path: String,
    folder: String,
    now: String,
) -> Result<String, String> {
    let group = root(&app, &group_path)?;
    let base = root(&app, &root_path)?;
    let moved = series::join(&group, &base, &folder)?;
    let file = registry_file(&app)?;
    let mut list = projects::load(&file);
    list.retain(|v| v.path != root_path);
    projects::save(&file, &list)?;
    register(&app, &moved, &now)
}

/// Makes a new book folder inside a series and registers it. Returns its path.
#[tauri::command]
fn series_add_book(
    app: tauri::AppHandle,
    group_path: String,
    title: String,
    now: String,
) -> Result<String, String> {
    let group = root(&app, &group_path)?;
    let dir = series::add_book(&group, &title)?;
    register(&app, &dir, &now)
}

/// Watches a vault (or a series' or universe's folder) and emits `vault-changed` with the changed
/// paths, relative to the root. Shiro's own temp files and every `.shiro/cache` are ignored; the
/// rest of `.shiro/` is reported, and the app drops what it wrote itself.
#[tauri::command]
fn vault_watch(
    app: tauri::AppHandle,
    state: State<AppState>,
    root_path: String,
) -> Result<(), String> {
    let base = root(&app, &root_path)?;
    if let Some((_, windows)) = state
        .watchers
        .lock()
        .map_err(|e| e.to_string())?
        .get_mut(&root_path)
    {
        *windows += 1;
        return Ok(());
    }
    let emit_root = root_path.clone();
    let handle = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(event) = res else { return };
        let paths: Vec<String> = event
            .paths
            .iter()
            .filter_map(|p| p.strip_prefix(&base).ok())
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .filter(|p| !p.contains(".shiro-tmp") && !is_cache(p))
            .collect();
        if !paths.is_empty() {
            let _ = handle.emit(
                "vault-changed",
                serde_json::json!({ "root": emit_root, "paths": paths }),
            );
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(Path::new(&root_path), RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    state
        .watchers
        .lock()
        .map_err(|e| e.to_string())?
        .insert(root_path, (watcher, 1));
    Ok(())
}

/// A device-only file: `.shiro/cache` at the root, or in a book inside a series' folder.
fn is_cache(p: &str) -> bool {
    p == ".shiro/cache"
        || p.starts_with(".shiro/cache/")
        || p.contains("/.shiro/cache/")
        || p.ends_with("/.shiro/cache")
}

#[tauri::command]
fn vault_unwatch(state: State<AppState>, root_path: String) -> Result<(), String> {
    let mut watchers = state.watchers.lock().map_err(|e| e.to_string())?;
    if let Some((_, windows)) = watchers.get_mut(&root_path) {
        *windows -= 1;
        if *windows == 0 {
            watchers.remove(&root_path);
        }
    }
    Ok(())
}

// ---------------------------------------------------------------- windows

/// Opens another window on the app at a route: Home, to open a second project, or a project.
/// Async, as building a window from a command must be on Windows.
#[tauri::command]
async fn window_open(app: tauri::AppHandle, route: String) -> Result<(), String> {
    static NEXT: AtomicUsize = AtomicUsize::new(1);
    if !route.starts_with('/') {
        return Err("A route starts with /".into());
    }
    let label = format!("window-{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let url = tauri::WebviewUrl::App(format!("index.html#{route}").into());
    let window = tauri::WebviewWindowBuilder::new(&app, label, url)
        .title("Shiro")
        .inner_size(1440.0, 900.0)
        .min_inner_size(900.0, 600.0)
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
    health::watch(&window);
    Ok(())
}

/// Puts New Window at the top of the File menu in the menu bar, opening Home as the command
/// palette's does, and moves Close Window to Cmd+Shift+W: Cmd+W closes a tab in Shiro, and the
/// window once no tab is open. Only macOS has that default menu; elsewhere windows keep no menu bar.
#[cfg(target_os = "macos")]
fn add_new_window_to_file_menu(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{MenuItem, MenuItemKind};
    const NEW_WINDOW: &str = "new-window";
    const CLOSE_WINDOW: &str = "close-window";

    let Some(menu) = app.menu() else {
        return Ok(());
    };
    for item in menu.items()? {
        if let MenuItemKind::Submenu(file) = item {
            if file.text()? == "File" {
                let accelerator = Some("CmdOrCtrl+Shift+N");
                let new_window =
                    MenuItem::with_id(app, NEW_WINDOW, "New Window", true, accelerator)?;
                file.insert(&new_window, 0)?;
                // The predefined Close Window keeps Cmd+W, which the page never sees: put one of
                // ours in its place.
                let items = file.items()?;
                let close_at = items.iter().position(|item| match item {
                    MenuItemKind::Predefined(p) => p.text().is_ok_and(|t| t == "Close Window"),
                    _ => false,
                });
                if let Some(at) = close_at {
                    file.remove_at(at)?;
                    let accelerator = Some("CmdOrCtrl+Shift+W");
                    let close =
                        MenuItem::with_id(app, CLOSE_WINDOW, "Close Window", true, accelerator)?;
                    file.insert(&close, at)?;
                }
                break;
            }
        }
    }
    app.on_menu_event(|app, event| {
        if event.id() == CLOSE_WINDOW {
            // A close request, as the window's own button sends: the page saves before it goes.
            let focused = app
                .webview_windows()
                .into_values()
                .find(|w| w.is_focused().unwrap_or(false));
            if let Some(window) = focused {
                let _ = window.close();
            }
        } else if event.id() == NEW_WINDOW {
            // Not on the menu's own thread: building a window there can deadlock on some systems.
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = window_open(app, "/".into()).await;
            });
        }
    });
    Ok(())
}

/// The window that answers the local API: the first window while it is open, else another one.
/// Every window listens, so a request sent to all of them would be carried out more than once.
/// The desk's capture window and pill never answer: they hold no book (src/desk.rs).
fn api_window(app: &tauri::AppHandle) -> Option<String> {
    desk::api_window_of(app.webview_windows().into_keys())
}

// ---------------------------------------------------------------- automatic backups

/// Backup settings, the last backup of each vault, and the vaults open now.
struct Backups {
    settings: Mutex<backup::Settings>,
    status: Mutex<backup::Statuses>,
    /// Open vaults, with when each was last backed up or tried.
    open: Mutex<HashMap<String, Instant>>,
    /// How many windows have each vault open: it stays open until the last one closes it.
    windows: Mutex<HashMap<String, usize>>,
    /// Vaults being backed up now; a second request for one is dropped, not queued.
    running: Mutex<HashSet<String>>,
}

fn data_file(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(name))
}

/// Where copies go: the folder the writer chose, else the app's own Backups folder. A chosen
/// folder is never created, so an unplugged drive is reported rather than filled on this disk.
fn backup_folder(app: &tauri::AppHandle, s: &backup::Settings) -> Result<PathBuf, String> {
    match &s.folder {
        Some(f) => Ok(PathBuf::from(f)),
        None => {
            let dir = data_file(app, "Backups")?;
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            Ok(dir)
        }
    }
}

fn backup_view(app: &tauri::AppHandle, b: &Backups) -> Result<serde_json::Value, String> {
    let s = b.settings.lock().map_err(|e| e.to_string())?.clone();
    let folder = backup_folder(app, &s)?;
    let status: HashMap<String, backup::Status> = b
        .status
        .lock()
        .map_err(|e| e.to_string())?
        .iter()
        .map(|(k, v)| {
            let mut v = v.clone();
            v.fingerprint = None;
            (k.clone(), v)
        })
        .collect();
    Ok(serde_json::json!({
        "enabled": s.enabled,
        "keep": s.keep,
        "every": s.every,
        "folder": projects::display(&folder, app.path().home_dir().ok().as_deref()),
        "custom": s.folder.is_some(),
        "reachable": folder.is_dir(),
        "status": status,
    }))
}

/// Backs up one open vault now, unless backups are off, it is already being backed up, or
/// nothing changed. Records the outcome and tells the webview.
fn backup_vault(app: &tauri::AppHandle, root_path: &str) {
    let b = app.state::<Backups>();
    let Ok(settings) = b.settings.lock().map(|s| s.clone()) else {
        return;
    };
    if !settings.enabled || root(app, root_path).is_err() {
        return;
    }
    let started = b
        .running
        .lock()
        .map(|mut r| r.insert(root_path.to_string()))
        .unwrap_or(false);
    if !started {
        return;
    }
    let last = b
        .status
        .lock()
        .ok()
        .and_then(|s| s.get(root_path).cloned())
        .unwrap_or_default();
    let previous = match (&last.file, &last.fingerprint) {
        (Some(f), Some(p)) => Some((f.as_str(), p.as_str())),
        _ => None,
    };
    let now = chrono::Local::now();
    let result = backup_folder(app, &settings)
        .map_err(|detail| backup::Failure {
            code: "write",
            detail,
        })
        .and_then(|folder| {
            backup::run(Path::new(root_path), &folder, settings.keep, previous, now)
        });
    let iso = now
        .with_timezone(&chrono::Utc)
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let mut next = last.clone();
    match result {
        Ok(backup::Outcome::Made { file, fingerprint }) => {
            next = backup::Status {
                at: Some(iso),
                file: Some(file),
                fingerprint: Some(fingerprint),
                ..Default::default()
            };
        }
        Ok(backup::Outcome::Unchanged) => {
            next.error = None;
            next.detail = None;
            next.error_at = None;
        }
        Err(f) => {
            next.error = Some(f.code.to_string());
            next.detail = Some(f.detail);
            next.error_at = Some(iso);
        }
    }
    if let Ok(mut all) = b.status.lock() {
        all.insert(root_path.to_string(), next);
        if let Ok(file) = data_file(app, "backup-status.json") {
            let _ = backup::save(&file, &*all);
        }
    }
    if let Ok(mut r) = b.running.lock() {
        r.remove(root_path);
    }
    let _ = app.emit("backups-changed", serde_json::json!({ "root": root_path }));
}

fn backup_in_background(app: &tauri::AppHandle, root_path: String) {
    let app = app.clone();
    std::thread::spawn(move || backup_vault(&app, &root_path));
}

#[tauri::command]
fn backup_state(app: tauri::AppHandle, b: State<Backups>) -> Result<serde_json::Value, String> {
    backup_view(&app, &b)
}

#[tauri::command]
fn backup_set(
    app: tauri::AppHandle,
    b: State<Backups>,
    enabled: Option<bool>,
    keep: Option<u32>,
    every: Option<u32>,
    default_folder: Option<bool>,
) -> Result<serde_json::Value, String> {
    {
        let mut s = b.settings.lock().map_err(|e| e.to_string())?;
        if let Some(on) = enabled {
            s.enabled = on;
        }
        if let Some(k) = keep {
            s.keep = k.clamp(1, 500);
        }
        if let Some(m) = every {
            s.every = m.clamp(1, 24 * 60);
        }
        if default_folder == Some(true) {
            s.folder = None;
        }
        backup::save(&data_file(&app, "backup.json")?, &*s)?;
    }
    backup_view(&app, &b)
}

/// Asks for the folder copies go in. A folder inside a project is refused, since each backup
/// would hold the ones before it. Nothing when the writer cancels.
#[tauri::command]
async fn backup_pick_folder(
    app: tauri::AppHandle,
    b: State<'_, Backups>,
) -> Result<Option<serde_json::Value>, String> {
    use tauri_plugin_dialog::DialogExt;
    let Some(picked) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let known = projects::load(&registry_file(&app)?);
    if known
        .iter()
        .any(|v| path.starts_with(&v.path) || Path::new(&v.path).starts_with(&path))
    {
        return Err("inside".into());
    }
    {
        let mut s = b.settings.lock().map_err(|e| e.to_string())?;
        s.folder = Some(path.to_string_lossy().into_owned());
        backup::save(&data_file(&app, "backup.json")?, &*s)?;
    }
    // Every open project gets its first copy in the new place.
    let open: Vec<String> = b
        .open
        .lock()
        .map_err(|e| e.to_string())?
        .keys()
        .cloned()
        .collect();
    if let Ok(mut st) = b.status.lock() {
        for r in &open {
            if let Some(x) = st.get_mut(r) {
                x.fingerprint = None;
            }
        }
    }
    for r in open {
        backup_in_background(&app, r);
    }
    backup_view(&app, &b).map(Some)
}

/// A project was opened: it is backed up now and every few minutes until it closes.
#[tauri::command]
fn backup_opened(
    app: tauri::AppHandle,
    b: State<Backups>,
    root_path: String,
) -> Result<(), String> {
    root(&app, &root_path)?;
    *b.windows
        .lock()
        .map_err(|e| e.to_string())?
        .entry(root_path.clone())
        .or_default() += 1;
    b.open
        .lock()
        .map_err(|e| e.to_string())?
        .insert(root_path.clone(), Instant::now());
    backup_in_background(&app, root_path);
    Ok(())
}

/// A project was closed: one last copy of what the writer left.
#[tauri::command]
fn backup_closed(
    app: tauri::AppHandle,
    b: State<Backups>,
    root_path: String,
) -> Result<(), String> {
    let mut windows = b.windows.lock().map_err(|e| e.to_string())?;
    let left = windows.get(&root_path).map_or(0, |n| n.saturating_sub(1));
    if left == 0 {
        windows.remove(&root_path);
        b.open.lock().map_err(|e| e.to_string())?.remove(&root_path);
    } else {
        windows.insert(root_path.clone(), left);
    }
    drop(windows);
    backup_in_background(&app, root_path);
    Ok(())
}

#[tauri::command]
async fn backup_now(app: tauri::AppHandle, root_path: String) -> Result<serde_json::Value, String> {
    root(&app, &root_path)?;
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || backup_vault(&handle, &root_path))
        .await
        .map_err(|e| e.to_string())?;
    backup_view(&app, &app.state::<Backups>())
}

#[tauri::command]
fn backup_list(app: tauri::AppHandle, b: State<Backups>) -> Result<Vec<backup::Set>, String> {
    let s = b.settings.lock().map_err(|e| e.to_string())?.clone();
    Ok(backup::list(&backup_folder(&app, &s)?))
}

fn backup_copy(app: &tauri::AppHandle, file: &str) -> Result<PathBuf, String> {
    let b = app.state::<Backups>();
    let s = b.settings.lock().map_err(|e| e.to_string())?.clone();
    let path = PathBuf::from(file);
    if !backup::is_copy(&backup_folder(app, &s)?, &path) {
        return Err("Not one of Shiro's backups".into());
    }
    Ok(path)
}

/// Restores a copy as a new project in the folder new projects go in, and lists it.
fn backup_unpack<R: std::io::Read + std::io::Seek>(
    app: &tauri::AppHandle,
    reader: R,
    name: &str,
    now: &str,
) -> Result<String, String> {
    let dest = backup::restore(reader, name, &new_project_parent(app)?)?;
    register(app, &dest, now)
}

#[tauri::command]
async fn backup_restore(
    app: tauri::AppHandle,
    file: String,
    now: String,
) -> Result<String, String> {
    let path = backup_copy(&app, &file)?;
    let f = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    backup_unpack(&app, f, "Restored", &now)
}

/// Restores a zip the writer picks: a backup from another computer or an older folder.
#[tauri::command]
async fn backup_restore_pick(app: tauri::AppHandle, now: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let Some(picked) = app
        .dialog()
        .file()
        .add_filter("Zip", &["zip"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let name = path
        .file_stem()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Restored".into());
    let f = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    backup_unpack(&app, f, &name, &now).map(Some)
}

/// A copy's bytes, for the encrypted cloud backup.
#[tauri::command]
fn backup_read(app: tauri::AppHandle, file: String) -> Result<tauri::ipc::Response, String> {
    let path = backup_copy(&app, &file)?;
    Ok(tauri::ipc::Response::new(
        std::fs::read(path).map_err(|e| e.to_string())?,
    ))
}

/// Restores a zip the webview holds (a cloud backup it decrypted). The body is the raw bytes; the
/// name and time come in headers, percent-encoded.
#[tauri::command]
async fn backup_restore_bytes(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(percent_decode)
            .transpose()
    };
    let name = header("x-name")?.unwrap_or_else(|| "Restored".into());
    let now = header("x-now")?.unwrap_or_default();
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("Expected raw bytes".into());
    };
    backup_unpack(&app, std::io::Cursor::new(data.as_slice()), &name, &now)
}

/// Backs up open projects that are due, every half minute, for as long as the app runs.
fn backup_timer(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(30));
        let b = app.state::<Backups>();
        let Ok(every) = b.settings.lock().map(|s| s.every) else {
            continue;
        };
        let due: Vec<String> = match b.open.lock() {
            Ok(mut open) => open
                .iter_mut()
                .filter(|(_, t)| t.elapsed() >= Duration::from_secs(u64::from(every) * 60))
                .map(|(k, t)| {
                    *t = Instant::now();
                    k.clone()
                })
                .collect(),
            Err(_) => continue,
        };
        for r in due {
            backup_vault(&app, &r);
        }
    });
}

// ---------------------------------------------------------------- local MCP server and HTTP API

/// The local server's settings and, while it runs, the server.
struct LocalApi {
    config: Arc<Mutex<localapi::Config>>,
    pending: Arc<localapi::Pending>,
    server: Mutex<Option<localapi::Server>>,
}

fn local_api_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("local-api.json"))
}

fn local_api_view(api: &LocalApi) -> Result<serde_json::Value, String> {
    let c = api.config.lock().map_err(|e| e.to_string())?;
    let running = api.server.lock().map_err(|e| e.to_string())?.is_some();
    let clients: Vec<_> = c
        .clients
        .iter()
        .map(|x| {
            serde_json::json!({
                "id": x.id,
                "name": x.name,
                "role": x.role_name(),
                "createdAt": x.created_at,
                "tool": x.tool,
                "lastUsedAt": x.last_used_at,
            })
        })
        .collect();
    Ok(
        serde_json::json!({ "enabled": c.enabled, "port": c.port, "running": running, "clients": clients }),
    )
}

fn local_api_save(app: &tauri::AppHandle, api: &LocalApi) -> Result<(), String> {
    let c = api.config.lock().map_err(|e| e.to_string())?;
    localapi::save(&local_api_file(app)?, &c)
}

/// Starts or stops the server to match the settings.
fn local_api_apply(app: &tauri::AppHandle, api: &LocalApi) -> Result<(), String> {
    let (enabled, port) = {
        let c = api.config.lock().map_err(|e| e.to_string())?;
        (c.enabled, c.port)
    };
    let mut server = api.server.lock().map_err(|e| e.to_string())?;
    if let Some(s) = server.as_ref() {
        if enabled && s.port == port {
            return Ok(());
        }
        s.stop();
        *server = None;
    }
    if enabled {
        let handle = app.clone();
        let emit: localapi::Emit = Arc::new(move |f| {
            api_window(&handle)
                .map(|w| handle.emit_to(w.as_str(), "local-api-request", f).is_ok())
                .unwrap_or(false)
        });
        *server = Some(localapi::Server::start(
            port,
            api.config.clone(),
            api.pending.clone(),
            emit,
            local_api_file(app).ok(),
        )?);
    }
    Ok(())
}

#[tauri::command]
fn local_api_get(api: State<LocalApi>) -> Result<serde_json::Value, String> {
    local_api_view(&api)
}

#[tauri::command]
fn local_api_set(
    app: tauri::AppHandle,
    api: State<LocalApi>,
    enabled: bool,
    port: Option<u16>,
) -> Result<serde_json::Value, String> {
    {
        let mut c = api.config.lock().map_err(|e| e.to_string())?;
        c.enabled = enabled;
        if let Some(p) = port.filter(|p| *p >= 1024) {
            c.port = p;
        }
    }
    local_api_save(&app, &api)?;
    let started = local_api_apply(&app, &api);
    if let Err(e) = started {
        api.config.lock().map_err(|e| e.to_string())?.enabled = false;
        local_api_save(&app, &api)?;
        return Err(e);
    }
    local_api_view(&api)
}

/// Connects a client. The webview makes the token and shows it once; only its hash is kept.
#[tauri::command]
fn local_api_add_client(
    app: tauri::AppHandle,
    api: State<LocalApi>,
    id: String,
    name: String,
    token: String,
    now: String,
    tool: Option<String>,
) -> Result<serde_json::Value, String> {
    if token.len() < 32 {
        return Err("Token too short".into());
    }
    api.config
        .lock()
        .map_err(|e| e.to_string())?
        .clients
        .push(localapi::Client {
            id,
            name,
            // A new agent edits and suggests; Settings › MCP can set it to suggest only.
            role: localapi::default_role(),
            token_hash: localapi::hash(&token),
            created_at: now,
            tool,
            last_used_at: None,
        });
    local_api_save(&app, &api)?;
    local_api_view(&api)
}

#[tauri::command]
fn local_api_update_client(
    app: tauri::AppHandle,
    api: State<LocalApi>,
    id: String,
    role: Option<String>,
    name: Option<String>,
    token: Option<String>,
    remove: Option<bool>,
) -> Result<serde_json::Value, String> {
    {
        let mut c = api.config.lock().map_err(|e| e.to_string())?;
        if remove == Some(true) {
            c.clients.retain(|x| x.id != id);
        } else if let Some(x) = c.clients.iter_mut().find(|x| x.id == id) {
            if let Some(r) = role.filter(|r| localapi::ROLES.contains(&r.as_str())) {
                x.role = r;
            }
            if let Some(n) = name.map(|n| n.trim().chars().take(60).collect::<String>()) {
                if !n.is_empty() {
                    x.name = n;
                }
            }
            // A new key: the old one stops working at once, and "connected" starts over.
            if let Some(t) = token {
                if t.len() < 32 {
                    return Err("Token too short".into());
                }
                x.token_hash = localapi::hash(&t);
                x.last_used_at = None;
            }
        }
    }
    local_api_save(&app, &api)?;
    local_api_view(&api)
}

/// The webview's answer to a forwarded request.
#[tauri::command]
fn local_api_respond(api: State<LocalApi>, id: u64, response: localapi::Response) {
    api.pending.answer(id, response);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        // First, so a second launch stops before anything else starts: it hands what it was
        // asked (`--capture`, a shiro://capture link) to the copy already running, and goes.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            desk::answer(app, desk::ask_of(&args));
        }))
        .plugin(desk::shortcut_plugin())
        .plugin(tauri_plugin_deep_link::init())
        // Launch at login starts in the tray, with no window (docs/desk, section 11).
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .manage(update::Updates::default())
        .manage(files::Picks::default())
        .manage(AppState::default())
        .manage(vaultio::Queues::default())
        .manage(ai::Models::default())
        .manage(mcp::Procs::default())
        .manage(panels::Pages::default())
        .manage(speech::Speech::default())
        .manage(presence::Awake::default())
        .manage(dictation::Dictation::default())
        .register_uri_scheme_protocol(panels::SCHEME, panels::respond)
        .on_window_event(desk::on_window_event);
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_nspanel::init());
    builder
        .setup(|app| {
            let handle = app.handle().clone();
            // A panic from here on is kept for the next start to offer as a crash report.
            if let Ok(dir) = handle.path().app_data_dir() {
                crash::install(crash::folder(&dir));
                health::start(dir.join("diagnostics"));
            }
            ai::restore(&handle);
            #[cfg(target_os = "macos")]
            add_new_window_to_file_menu(&handle)?;
            // Secrets: nothing is read here; the store is only chosen.
            app.manage(secrets::init(
                handle.path().app_data_dir().map_err(|e| e.to_string())?,
            ));
            let config = local_api_file(&handle)
                .map(|f| localapi::load(&f))
                .unwrap_or_default();
            let api = LocalApi {
                config: Arc::new(Mutex::new(config)),
                pending: Arc::new(localapi::Pending::default()),
                server: Mutex::new(None),
            };
            // A port taken by another app leaves the server off; Settings shows it.
            let _ = local_api_apply(&handle, &api);
            app.manage(api);
            app.manage(Backups {
                settings: Mutex::new(
                    data_file(&handle, "backup.json")
                        .map(|f| backup::load(&f))
                        .unwrap_or_default(),
                ),
                status: Mutex::new(
                    data_file(&handle, "backup-status.json")
                        .map(|f| backup::load(&f))
                        .unwrap_or_default(),
                ),
                open: Mutex::new(HashMap::new()),
                windows: Mutex::new(HashMap::new()),
                running: Mutex::new(HashSet::new()),
            });
            backup_timer(handle.clone());
            // The desk: its keys, its tray, its capture window kept warm (docs/desk).
            app.manage(desk::init(&handle));
            desk::start(&handle);
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let links = handle.clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        if let Some(ask) = desk::ask_of_link(url.as_str()) {
                            desk::answer(&links, ask);
                        }
                    }
                });
            }
            // The first window. A launch at login, or one that only asks for the capture
            // window, opens none while Shiro stays in the tray.
            let args: Vec<String> = std::env::args().collect();
            let ask = desk::ask_of(&args);
            if ask == desk::Ask::Open || !desk::stays(&handle) {
                desk::build_main(&handle)?;
            }
            if let desk::Ask::Capture { .. } = ask {
                desk::answer(&handle, ask);
            }
            update::start(handle);
            Ok(())
        })
        // The vault's file commands go to their vault's worker thread, so the window never waits
        // on the disk (vaultio.rs); the rest run as they always did.
        .invoke_handler(vaultio::first(tauri::generate_handler![
            app_info,
            handoff::handoff_set,
            clip::page_get,
            crash::crash_reports_take,
            health::renderer_ready,
            quit_cancelled,
            projects_list,
            projects_open_folder,
            projects_create_folder,
            projects_new_location,
            projects_pick_new_location,
            projects_touch,
            projects_forget,
            open_url,
            vault_reveal,
            app_data_read,
            app_data_write,
            series_of,
            series_create,
            series_add_book,
            series_join,
            vault_watch,
            vault_unwatch,
            window_open,
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_remove,
            secrets::secret_status,
            secrets::secret_unlock,
            secrets::secret_move,
            ai::hardware,
            ai::models_installed,
            ai::models_downloads,
            ai::models_download,
            ai::models_pause,
            ai::models_cancel,
            ai::models_remove,
            ai::models_add_file,
            ai::models_start,
            ai::models_search_start,
            ai::models_stop,
            ai::models_running,
            files::import_pick,
            files::import_read,
            files::import_done,
            files::export_save,
            files::export_folder,
            local_api_get,
            local_api_set,
            local_api_add_client,
            local_api_update_client,
            local_api_respond,
            mcp::mcp_spawn,
            mcp::mcp_send,
            mcp::mcp_kill,
            mcp::oauth_listen,
            mcp::open_auth_page,
            panels::panel_page,
            panels::panel_release,
            backup_state,
            backup_set,
            backup_pick_folder,
            backup_opened,
            backup_closed,
            backup_now,
            backup_list,
            backup_restore,
            backup_restore_pick,
            backup_read,
            backup_restore_bytes,
            speech::speech_voices,
            speech::speech_speak,
            speech::speech_stop,
            presence::keep_awake,
            presence::notify,
            dictation::dictation_models,
            dictation::dictation_microphone,
            dictation::dictation_start,
            dictation::dictation_stop,
            dictation::dictation_transcribe,
            dictation::dictation_unload,
            dictation::dictation_live,
            desk::desk_get,
            desk::desk_set,
            desk::desk_capture_show,
            desk::desk_capture_focus,
            desk::desk_capture_hide,
            desk::desk_capture_take,
            desk::desk_project,
            desk::desk_tray,
            desk::desk_sprint,
            desk::desk_sprint_now,
            desk::desk_action_take,
            desk::desk_open,
            update::update_state,
            update::update_check,
            update::update_install
        ]))
        .build(tauri::generate_context!())
        .expect("error while running Shiro")
        .run(|app, event| {
            // Quitting (Cmd+Q, the menu, the dock) closes each window first, so each saves the
            // text it holds before the app goes; a window that cannot save says so and stays.
            // The last window closed, nobody asked to quit, and Shiro stays ready for the
            // shortcut: it lives on in the tray. A quit that was asked for (the menu, the tray,
            // Cmd+Q, the system shutting down) carries a code or comes while quitting, and goes on.
            if let RunEvent::ExitRequested {
                api, code: None, ..
            } = &event
            {
                if !quitting() && desk::stays(app) {
                    api.prevent_exit();
                    return;
                }
            }
            // The Dock icon clicked with no window open: the app's window comes back.
            #[cfg(target_os = "macos")]
            if let RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = &event
            {
                desk::answer(app, desk::Ask::Open);
            }
            if let RunEvent::ExitRequested { api, .. } = &event {
                let windows = app.webview_windows();
                if !windows.is_empty() && !QUITTING.swap(true, Ordering::SeqCst) {
                    api.prevent_exit();
                    let round = QUIT_ROUND.load(Ordering::SeqCst);
                    for w in windows.values() {
                        let _ = w.close();
                    }
                    // A window that never answers (its page hung) does not keep the app open.
                    let handle = app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_secs(15));
                        if QUITTING.load(Ordering::SeqCst)
                            && QUIT_ROUND.load(Ordering::SeqCst) == round
                        {
                            handle.exit(0);
                        }
                    });
                }
            }
            // Quitting backs up every open project before the app goes, whatever the webview does.
            if let RunEvent::Exit = event {
                desk::keep_pill_place(app);
                // What the page asked to write is on the disk before the backups read it.
                app.state::<vaultio::Queues>().finish();
                let open: Vec<String> = app
                    .state::<Backups>()
                    .open
                    .lock()
                    .map(|o| o.keys().cloned().collect())
                    .unwrap_or_default();
                for r in open {
                    backup_vault(app, &r);
                }
                // The process ends without dropping the app's state: the model servers are
                // stopped here, or they would outlive Shiro.
                app.state::<ai::Models>().stop_all();
                // An update downloaded while the writer worked installs now, so the next launch
                // is the new version.
                update::install_on_exit(app);
            }
        });
}

#[cfg(test)]
mod tests {
    #[test]
    fn leaves_out_only_device_caches() {
        assert!(super::is_cache(".shiro/cache/recovery/a.md"));
        assert!(super::is_cache("Book 1/.shiro/cache/analysis.json"));
        assert!(!super::is_cache(".shiro/ledger/01J0.json"));
        assert!(!super::is_cache("Manuscript/cache/x.md"));
    }

    #[test]
    fn the_page_cannot_read_or_write_the_secrets_files() {
        assert!(super::is_data_name("plugins.json"));
        for name in [
            "secrets.json",
            "secrets.dev.json",
            "secrets-config.json",
            "secrets-index.json",
            "Secrets.JSON",
            "secrets.json.tmp",
        ] {
            assert!(!super::is_data_name(name), "{name}");
        }
    }

    #[test]
    fn opens_web_pages_and_mail_addresses_only() {
        // What the writer clicks: Shiro's pages, a checkout or billing page, a link in the
        // manuscript, an address to write to.
        for url in [
            "https://api.meetshiro.com/v1/auth/google?r=1",
            "https://meetshiro.com/cloud",
            "https://checkout.stripe.com/c/pay/cs_test_x#fid",
            "https://billing.stripe.com/p/session/x",
            "https://console.anthropic.com/settings/keys",
            "http://example.com/an-old-page",
            "mailto:editor@example.com",
        ] {
            assert_eq!(super::browser_address(url).as_deref(), Some(url));
        }
        // The system opens the address as it was read, not as it was typed.
        assert_eq!(
            super::browser_address("https:///example.com").as_deref(),
            Some("https://example.com/")
        );
        // Never a file, a program, a script, or something that is not an address.
        for url in [
            "file:///etc/passwd",
            "file://C:/Windows/System32/calc.exe",
            "C:\\Windows\\System32\\calc.exe",
            "/Applications/Calculator.app",
            "javascript:alert(1)",
            "data:text/html,<script>1</script>",
            "ms-msdt:/id PCWDiagnostic",
            "vscode://file/etc/passwd",
            "https://",
            "meetshiro.com",
            "",
        ] {
            assert_eq!(super::browser_address(url), None, "{url}");
        }
    }
}
