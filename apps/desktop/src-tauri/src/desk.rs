//! The writing desk (docs/desk): Shiro outside its main window. A system shortcut opens a small
//! capture window from any app, a tray item shows today's words and starts a sprint, and a pill
//! shows the sprint while the writer is elsewhere. Nothing here counts words or picks a language:
//! the app's windows send the lines to show, so the tray says what Home says.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// The capture window's label.
pub const CAPTURE: &str = "capture";
/// The sprint pill's label.
pub const PILL: &str = "pill";
const TRAY: &str = "desk";

// ---------------------------------------------------------------- which window is which

/// The desk's own windows: they hold no book, answer no agent and are hidden, never closed.
pub fn is_desk_window(label: &str) -> bool {
    label == CAPTURE || label == PILL
}

/// The window that answers the local API among these labels: the first window while it is open,
/// else another of the app's. Never a desk window, which has no book to answer about.
pub fn api_window_of<I: IntoIterator<Item = String>>(labels: I) -> Option<String> {
    let mut app: Vec<String> = labels.into_iter().filter(|l| !is_desk_window(l)).collect();
    if app.iter().any(|l| l == "main") {
        return Some("main".into());
    }
    app.sort();
    app.into_iter().next()
}

/// Which book each app window shows, and which app window was last in front: where a capture
/// goes by default.
#[derive(Default, Debug)]
pub struct Routing {
    projects: HashMap<String, String>,
    front: Option<String>,
}

impl Routing {
    /// A window shows this project now, or none (Home).
    pub fn set(&mut self, label: &str, project: Option<String>) {
        if is_desk_window(label) {
            return;
        }
        match project {
            Some(p) if !p.is_empty() => {
                self.projects.insert(label.into(), p);
            }
            _ => {
                self.projects.remove(label);
            }
        }
    }

    /// An app window came to the front.
    pub fn focused(&mut self, label: &str) {
        if !is_desk_window(label) {
            self.front = Some(label.into());
        }
    }

    pub fn closed(&mut self, label: &str) {
        self.projects.remove(label);
        if self.front.as_deref() == Some(label) {
            self.front = None;
        }
    }

    /// The window to raise or to send an action to: the one last in front, if still open.
    pub fn front(&self) -> Option<&str> {
        self.front.as_deref()
    }

    /// The book of the window last in front; when that one shows no book, another window's.
    pub fn project(&self) -> Option<String> {
        if let Some(p) = self.front.as_ref().and_then(|f| self.projects.get(f)) {
            return Some(p.clone());
        }
        let mut labels: Vec<&String> = self.projects.keys().collect();
        labels.sort();
        labels.first().map(|l| self.projects[*l].clone())
    }
}

// ---------------------------------------------------------------- keys

/// Keys for a system shortcut, as the plugin reads them: `Control+Alt+Shift+Super+KeyI`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Keys {
    pub control: bool,
    pub alt: bool,
    pub shift: bool,
    /// Command on a Mac, the Windows key, Super.
    pub sup: bool,
    /// The physical key: `KeyI`, `Digit1`, `F5`, `Space`.
    pub key: String,
}

/// Why keys cannot be a system shortcut.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyProblem {
    /// Not keys at all.
    Invalid,
    /// No modifier, or Shift alone: every app would lose a letter.
    Bare,
    /// Keys the system or input methods use (docs/desk, section 4.1).
    Reserved,
}

impl KeyProblem {
    pub fn code(self) -> &'static str {
        match self {
            KeyProblem::Invalid => "invalid",
            KeyProblem::Bare => "bare",
            KeyProblem::Reserved => "reserved",
        }
    }
}

const NAMED: &[&str] = &[
    "Space",
    "Minus",
    "Equal",
    "BracketLeft",
    "BracketRight",
    "Backslash",
    "Semicolon",
    "Quote",
    "Comma",
    "Period",
    "Slash",
    "Backquote",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "Insert",
    "Delete",
];

/// The key's name as the plugin reads it, from `KeyI`, `i`, `Digit1`, `1`, `f5`, `space`.
fn key_name(token: &str) -> Option<String> {
    let t = token.trim();
    let lower = t.to_ascii_lowercase();
    if let Some(named) = NAMED.iter().find(|n| n.eq_ignore_ascii_case(t)) {
        return Some((*named).into());
    }
    let letter = |c: char| format!("Key{}", c.to_ascii_uppercase());
    let mut chars = lower.chars();
    match (chars.next(), chars.next()) {
        (Some(c), None) if c.is_ascii_alphabetic() => return Some(letter(c)),
        (Some(c), None) if c.is_ascii_digit() => return Some(format!("Digit{c}")),
        _ => {}
    }
    if let Some(rest) = lower.strip_prefix("key") {
        let mut r = rest.chars();
        if let (Some(c), None) = (r.next(), r.next()) {
            if c.is_ascii_alphabetic() {
                return Some(letter(c));
            }
        }
    }
    if let Some(rest) = lower.strip_prefix("digit") {
        if rest.len() == 1 && rest.chars().all(|c| c.is_ascii_digit()) {
            return Some(format!("Digit{rest}"));
        }
    }
    if let Some(rest) = lower.strip_prefix('f') {
        if let Ok(n) = rest.parse::<u8>() {
            if (1..=24).contains(&n) {
                return Some(format!("F{n}"));
            }
        }
    }
    None
}

impl Keys {
    /// Reads `Ctrl+Alt+Shift+Super+KeyI` in any order and any case; the modifiers go by any of
    /// their names. One key, at least one modifier that is not Shift.
    pub fn parse(text: &str) -> Result<Keys, KeyProblem> {
        let mut keys = Keys {
            control: false,
            alt: false,
            shift: false,
            sup: false,
            key: String::new(),
        };
        for token in text.split('+') {
            match token.trim().to_ascii_lowercase().as_str() {
                "" => return Err(KeyProblem::Invalid),
                "ctrl" | "control" => keys.control = true,
                "alt" | "option" => keys.alt = true,
                "shift" => keys.shift = true,
                "super" | "cmd" | "command" | "meta" | "win" => keys.sup = true,
                _ => {
                    if !keys.key.is_empty() {
                        return Err(KeyProblem::Invalid);
                    }
                    keys.key = key_name(token).ok_or(KeyProblem::Invalid)?;
                }
            }
        }
        if keys.key.is_empty() {
            return Err(KeyProblem::Invalid);
        }
        if !(keys.control || keys.alt || keys.sup) {
            return Err(KeyProblem::Bare);
        }
        Ok(keys)
    }

    /// One spelling for the same keys, whatever was typed: what is kept and compared.
    pub fn text(&self) -> String {
        let mut parts: Vec<&str> = vec![];
        if self.control {
            parts.push("Control");
        }
        if self.alt {
            parts.push("Alt");
        }
        if self.shift {
            parts.push("Shift");
        }
        if self.sup {
            parts.push("Super");
        }
        parts.push(&self.key);
        parts.join("+")
    }

    fn is(&self, control: bool, alt: bool, shift: bool, sup: bool, key: &str) -> bool {
        self.control == control
            && self.alt == alt
            && self.shift == shift
            && self.sup == sup
            && self.key == key
    }

    /// Keys the system, an input method or a common tool already uses on `os` ("macos",
    /// "windows", "linux"): a system shortcut on them would break typing or switching language.
    pub fn reserved(&self, os: &str) -> bool {
        let letter = self.key.starts_with("Key");
        match os {
            "macos" => {
                // Input sources, Spotlight and its Finder search, and what launchers take.
                self.is(true, false, false, false, "Space")
                    || self.is(false, true, false, false, "Space")
                    || self.is(false, false, false, true, "Space")
                    || self.is(false, false, true, true, "Space")
                    || self.is(false, true, false, true, "Space")
            }
            "windows" => {
                // The window menu, the language switch, input methods, PowerToys Run; and
                // Ctrl+Alt is AltGr, which types letters on European layouts.
                self.is(false, true, false, false, "Space")
                    || self.is(false, false, false, true, "Space")
                    || self.is(true, false, false, false, "Space")
                    || self.is(false, true, false, true, "Space")
                    || (self.control && self.alt && !self.sup && letter)
            }
            _ => {
                // The window menu, the input source switch, input methods.
                self.is(false, true, false, false, "Space")
                    || self.is(false, false, false, true, "Space")
                    || self.is(true, false, false, false, "Space")
            }
        }
    }

    /// The keys, checked for `os`, in their one spelling.
    pub fn checked(text: &str, os: &str) -> Result<String, KeyProblem> {
        let keys = Keys::parse(text)?;
        if keys.reserved(os) {
            return Err(KeyProblem::Reserved);
        }
        Ok(keys.text())
    }
}

/// The capture keys Shiro starts with, then the ones it suggests when those are taken
/// (docs/desk, section 4.1 says why these).
pub fn suggested_keys(os: &str) -> Vec<String> {
    let modifiers = if os == "macos" {
        "Control+Alt+Super"
    } else {
        "Shift+Super"
    };
    ["KeyI", "KeyJ", "KeyK", "KeyU"]
        .iter()
        .map(|k| format!("{modifiers}+{k}"))
        .collect()
}

pub fn default_keys(os: &str) -> String {
    suggested_keys(os).remove(0)
}

// ---------------------------------------------------------------- settings

/// The desk's settings on this computer (`desk.json`). Not on the account: keys free here are
/// taken on another computer, and Rust reads them before any window exists.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// The keys that open the capture window; none when the writer cleared them.
    pub capture_key: Option<String>,
    /// The keys that open it already recording a memo. None unless the writer sets them.
    pub voice_key: Option<String>,
    /// The memo records while the voice keys are held, and is kept when they are let go.
    pub voice_hold: bool,
    /// Shiro stays in the tray when its last window closes. Unset: on while a shortcut is set.
    pub keep_ready: Option<bool>,
    /// The pill shows during a sprint while Shiro is not in front.
    pub pill: bool,
    /// Where the writer left the pill, in physical pixels.
    pub pill_at: Option<(i32, i32)>,
    /// The capture field starts with the clipboard's text.
    pub clipboard: bool,
    /// The address of the browser's page is added to a capture (macOS).
    pub browser_url: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            capture_key: Some(default_keys(std::env::consts::OS)),
            voice_key: None,
            voice_hold: false,
            keep_ready: None,
            pill: true,
            pill_at: None,
            clipboard: false,
            browser_url: false,
        }
    }
}

impl Settings {
    /// Whether Shiro stays when its last window closes. Never without a tray: a process with no
    /// window and nothing to click would be invisible.
    pub fn stays(&self, tray: bool) -> bool {
        tray && self
            .keep_ready
            .unwrap_or(self.capture_key.is_some() || self.voice_key.is_some())
    }
}

/// The file's settings; one that is missing or unreadable gives the defaults.
pub fn load(file: &Path) -> Settings {
    crate::backup::load(file)
}

pub fn save(file: &Path, settings: &Settings) -> Result<(), String> {
    crate::backup::save(file, settings)
}

/// What the tray says, sent by the app's windows in the writer's language and kept
/// (`desk-tray.json`) so it is right at the next launch before a page has loaded.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct TrayText {
    /// Beside the icon in the Mac's menu bar: `412/1,000`. Empty for none.
    pub title: String,
    /// Today's words, the goal and the run, as one line: the menu's first line and the tooltip.
    pub status: String,
    pub capture: String,
    pub voice: String,
    pub sprint: String,
    /// What Start sprint offers: the last plan, then the usual lengths.
    pub sprints: Vec<SprintChoice>,
    pub pause: String,
    pub open: String,
    pub quit: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SprintChoice {
    /// `last`, or the minutes.
    pub id: String,
    pub text: String,
}

impl Default for TrayText {
    fn default() -> Self {
        TrayText {
            title: String::new(),
            status: String::new(),
            capture: "Capture".into(),
            voice: "Voice memo".into(),
            sprint: "Start sprint".into(),
            sprints: [10, 15, 25, 45, 60]
                .iter()
                .map(|m| SprintChoice {
                    id: m.to_string(),
                    text: format!("{m} min"),
                })
                .collect(),
            pause: "Pause shortcut".into(),
            open: "Open Shiro".into(),
            quit: "Quit Shiro".into(),
        }
    }
}

// ---------------------------------------------------------------- what a launch asks for

/// What a launch, a second launch or a link asks of the running app.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ask {
    /// The capture window, recording at once with `voice`, starting with `text` when given.
    Capture { voice: bool, text: Option<String> },
    /// Start in the tray, with no window (launch at login).
    Hidden,
    /// The app's window.
    Open,
}

/// Reads a launch's arguments: `--capture`, `--voice`, `--hidden`, a `shiro://capture` link.
pub fn ask_of<S: AsRef<str>>(args: &[S]) -> Ask {
    let mut ask = Ask::Open;
    for a in args.iter().skip(1) {
        let a = a.as_ref();
        if let Some(link) = ask_of_link(a) {
            return link;
        }
        match a {
            "--capture" | "capture" if !matches!(ask, Ask::Capture { .. }) => {
                ask = Ask::Capture {
                    voice: false,
                    text: None,
                }
            }
            "--voice" => {
                ask = Ask::Capture {
                    voice: true,
                    text: None,
                }
            }
            "--hidden" if ask == Ask::Open => ask = Ask::Hidden,
            _ => {}
        }
    }
    ask
}

/// `shiro://capture`, `shiro://capture?voice=1`, `shiro://capture?text=A%20line`. Anything else
/// is not a link of the desk's.
pub fn ask_of_link(link: &str) -> Option<Ask> {
    let rest = link.strip_prefix("shiro://")?;
    let (place, query) = rest.split_once('?').unwrap_or((rest, ""));
    if place.trim_end_matches('/') != "capture" {
        return None;
    }
    let mut voice = false;
    let mut text = None;
    for pair in query.split('&') {
        let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
        match name {
            "voice" => voice = value != "0" && value != "false",
            "text" => {
                let v = crate::percent_decode(&value.replace('+', " ")).ok()?;
                // A link is something another program wrote: what it can put in the field is
                // bounded, and the writer still presses Enter to keep it.
                let v: String = v.chars().take(4000).collect();
                if !v.trim().is_empty() {
                    text = Some(v);
                }
            }
            _ => {}
        }
    }
    Some(Ask::Capture { voice, text })
}

// ---------------------------------------------------------------- state

/// What a shortcut is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Which {
    Capture,
    Voice,
}

#[derive(Default)]
pub struct Desk {
    settings: Mutex<Settings>,
    text: Mutex<TrayText>,
    /// Why each shortcut is not working: `taken`, `invalid`, `bare`, `reserved`, `wayland`.
    problems: Mutex<HashMap<&'static str, String>>,
    registered: Mutex<Vec<(Which, Shortcut)>>,
    /// The tray's Pause shortcut: until unticked or the app restarts.
    paused: AtomicBool,
    tray: AtomicBool,
    routing: Mutex<Routing>,
    /// What the capture window was last asked to do, until its page takes it.
    shown: Mutex<Option<serde_json::Value>>,
    /// What an app window was last asked to do (start a sprint), until its page takes it.
    action: Mutex<Option<serde_json::Value>>,
    /// The sprint the pill shows, as the window running it sent it.
    sprint: Mutex<Option<serde_json::Value>>,
    /// The voice keys are down (hold to talk): repeats of the press are not new presses.
    held: AtomicBool,
    /// The keys the desktop's portal gave on Wayland, as it names them.
    portal: Mutex<HashMap<&'static str, String>>,
    portal_on: AtomicBool,
    /// The window that had the keys before the capture window took them (Windows).
    #[cfg(windows)]
    before: Mutex<isize>,
}

fn file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(name))
}

/// The desk as kept on this computer.
pub fn init(app: &AppHandle) -> Desk {
    Desk {
        settings: Mutex::new(file(app, "desk.json").map(|f| load(&f)).unwrap_or_default()),
        text: Mutex::new(
            file(app, "desk-tray.json")
                .map(|f| crate::backup::load(&f))
                .unwrap_or_default(),
        ),
        ..Default::default()
    }
}

fn settings(app: &AppHandle) -> Settings {
    app.state::<Desk>().settings.lock().unwrap().clone()
}

/// A Wayland session: the plugin's X11 keys would work only while an XWayland window has them.
pub fn wayland() -> bool {
    cfg!(target_os = "linux")
        && (std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v.eq_ignore_ascii_case("wayland"))
            || std::env::var_os("WAYLAND_DISPLAY").is_some_and(|v| !v.is_empty()))
}

/// Whether Shiro stays in the tray once its last window is closed.
pub fn stays(app: &AppHandle) -> bool {
    let desk = app.state::<Desk>();
    let tray = desk.tray.load(Ordering::SeqCst);
    let stays = desk.settings.lock().unwrap().stays(tray);
    stays
}

// ---------------------------------------------------------------- the shortcut

/// The plugin, with what a press does. Registered from Rust only: no page can add a shortcut.
pub fn shortcut_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            let which = app
                .state::<Desk>()
                .registered
                .lock()
                .unwrap()
                .iter()
                .find(|(_, s)| s == shortcut)
                .map(|(w, _)| *w);
            match (which, event.state()) {
                (Some(Which::Capture), ShortcutState::Pressed) => toggle_capture(app),
                (Some(Which::Voice), ShortcutState::Pressed) => voice_pressed(app),
                (Some(Which::Voice), ShortcutState::Released) => voice_released(app),
                // A release of the capture keys does nothing.
                _ => {}
            }
        })
        .build()
}

/// Puts the settings' keys in place: the old ones go first, then each is registered and the
/// registration checked. Keys another app holds are said, not swallowed.
pub fn apply_keys(app: &AppHandle) {
    let desk = app.state::<Desk>();
    let s = settings(app);
    let shortcuts = app.global_shortcut();
    {
        let mut registered = desk.registered.lock().unwrap();
        for (_, old) in registered.drain(..) {
            let _ = shortcuts.unregister(old);
        }
    }
    let mut problems = HashMap::new();
    let paused = desk.paused.load(Ordering::SeqCst);
    let portal = desk.portal_on.load(Ordering::SeqCst);
    for (which, name, keys) in [
        (Which::Capture, "capture", s.capture_key.as_deref()),
        (Which::Voice, "voice", s.voice_key.as_deref()),
    ] {
        let Some(keys) = keys else { continue };
        let checked = match Keys::checked(keys, std::env::consts::OS) {
            Ok(k) => k,
            Err(p) => {
                problems.insert(name, p.code().to_string());
                continue;
            }
        };
        if wayland() {
            // The portal binds them (portal::start); without one, the writer binds a command.
            if !portal {
                problems.insert(name, "wayland".to_string());
            }
            continue;
        }
        if paused {
            continue;
        }
        let Ok(shortcut) = checked.parse::<Shortcut>() else {
            problems.insert(name, "invalid".to_string());
            continue;
        };
        match shortcuts.register(shortcut) {
            Ok(()) => desk.registered.lock().unwrap().push((which, shortcut)),
            Err(_) => {
                problems.insert(name, "taken".to_string());
            }
        }
    }
    // The same keys for both: the second registration fails, and that is the one to say.
    *desk.problems.lock().unwrap() = problems;
}

fn toggle_capture(app: &AppHandle) {
    let visible = app
        .get_webview_window(CAPTURE)
        .is_some_and(|w| w.is_visible().unwrap_or(false));
    if visible {
        hide_capture(app);
    } else {
        show_capture(app, false, None, false);
    }
}

fn voice_pressed(app: &AppHandle) {
    let desk = app.state::<Desk>();
    let hold = desk.settings.lock().unwrap().voice_hold;
    if hold {
        // The system repeats a held key: only the first press starts the memo.
        if desk.held.swap(true, Ordering::SeqCst) {
            return;
        }
        show_capture(app, true, None, true);
        return;
    }
    let visible = app
        .get_webview_window(CAPTURE)
        .is_some_and(|w| w.is_visible().unwrap_or(false));
    if visible {
        // Recording: this stops and keeps the memo. Not recording: it starts one.
        let _ = app.emit_to(CAPTURE, "desk-voice", "toggle");
    } else {
        show_capture(app, true, None, false);
    }
}

fn voice_released(app: &AppHandle) {
    let desk = app.state::<Desk>();
    if desk.held.swap(false, Ordering::SeqCst) {
        let _ = app.emit_to(CAPTURE, "desk-voice", "release");
    }
}

// ---------------------------------------------------------------- the capture window

#[cfg(target_os = "macos")]
tauri_nspanel::tauri_panel! {
    panel!(CapturePanel {
        config: {
            can_become_key_window: true,
            can_become_main_window: false,
            is_floating_panel: true
        }
    })
}

/// Builds the capture window, hidden. On macOS it is made a panel that takes the keys without
/// making Shiro the app in front (docs/desk, section 8); if that fails it stays a window.
fn build_capture(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let window =
        WebviewWindowBuilder::new(app, CAPTURE, WebviewUrl::App("index.html#/capture".into()))
            .title("Shiro")
            .inner_size(420.0, 260.0)
            .resizable(false)
            .decorations(false)
            .always_on_top(true)
            .visible_on_all_workspaces(true)
            .skip_taskbar(true)
            .visible(false)
            .disable_drag_drop_handler()
            .build()?;
    crate::health::watch(&window);
    #[cfg(target_os = "macos")]
    {
        use tauri_nspanel::{CollectionBehavior, PanelLevel, StyleMask, WebviewWindowExt};
        if let Ok(panel) = window.to_panel::<CapturePanel>() {
            let _ = panel.add_style_mask(StyleMask::empty().nonactivating_panel().value());
            panel.set_level(PanelLevel::Floating.value());
            panel.set_collection_behavior(
                CollectionBehavior::new()
                    .can_join_all_spaces()
                    .full_screen_auxiliary()
                    .value(),
            );
            panel.set_hides_on_deactivate(false);
        }
    }
    Ok(window)
}

/// The capture window, made if it is not there (the app just started, or a quit that a window
/// stopped had closed it).
fn capture_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(CAPTURE)
        .or_else(|| build_capture(app).ok())
}

/// Makes the capture window ahead of the first press, so the press only has to show it.
pub fn warm(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // After the first window has painted: the desk never slows the app's start.
        wait(Duration::from_millis(1200)).await;
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if !crate::quitting() {
                let _ = capture_window(&handle);
            }
        });
    });
}

async fn wait(d: Duration) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

/// Where a window of this size goes to be centred on the screen the pointer is on.
fn centred(app: &AppHandle, window: &WebviewWindow) {
    let Ok(point) = app.cursor_position() else {
        let _ = window.center();
        return;
    };
    let Ok(Some(monitor)) = app.monitor_from_point(point.x, point.y) else {
        let _ = window.center();
        return;
    };
    let Ok(size) = window.outer_size() else {
        let _ = window.center();
        return;
    };
    let area = monitor.work_area();
    let x = area.position.x + (area.size.width as i32 - size.width as i32) / 2;
    // A little above the middle, where the eye already is.
    let y = area.position.y + (area.size.height as i32 - size.height as i32) * 2 / 5;
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
}

/// Shows the capture window over whatever is in front and gives it the keys. `voice` starts a
/// memo at once, `text` is put in the field, `hold` ends the memo when the keys are let go.
pub fn show_capture(app: &AppHandle, voice: bool, text: Option<String>, hold: bool) {
    let app = app.clone();
    let run = app.clone();
    let _ = run.run_on_main_thread(move || {
        #[cfg(windows)]
        remember_front(&app);
        let Some(window) = capture_window(&app) else {
            return;
        };
        *app.state::<Desk>().shown.lock().unwrap() =
            Some(serde_json::json!({ "voice": voice, "text": text, "hold": hold }));
        centred(&app, &window);
        #[cfg(target_os = "macos")]
        {
            use tauri_nspanel::ManagerExt;
            match app.get_webview_panel(CAPTURE) {
                Ok(panel) => panel.show_and_make_key(),
                Err(_) => {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = window.show();
            let _ = window.set_focus();
        }
        let _ = app.emit_to(CAPTURE, "desk-capture", ());
        #[cfg(target_os = "macos")]
        add_browser_url(&app);
    });
}

/// Hides the capture window and gives the keys back to the app that had them.
pub fn hide_capture(app: &AppHandle) {
    let app = app.clone();
    let run = app.clone();
    let _ = run.run_on_main_thread(move || {
        app.state::<Desk>().held.store(false, Ordering::SeqCst);
        let Some(window) = app.get_webview_window(CAPTURE) else {
            return;
        };
        #[cfg(target_os = "macos")]
        {
            use tauri_nspanel::ManagerExt;
            // The panel never made Shiro the app in front, so the other app still has the keys.
            match app.get_webview_panel(CAPTURE) {
                Ok(panel) => panel.hide(),
                Err(_) => {
                    let _ = window.hide();
                }
            }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = window.hide();
        }
        #[cfg(windows)]
        restore_front(&app);
        let _ = app.emit_to(CAPTURE, "desk-capture-hidden", ());
    });
}

#[cfg(windows)]
fn remember_front(app: &AppHandle) {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    // SAFETY: the call takes nothing and gives a handle or null.
    let front = unsafe { GetForegroundWindow() } as isize;
    let ours = app
        .webview_windows()
        .values()
        .any(|w| w.hwnd().is_ok_and(|h| h.0 as isize == front));
    *app.state::<Desk>().before.lock().unwrap() = if ours { 0 } else { front };
}

#[cfg(windows)]
fn restore_front(app: &AppHandle) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{IsWindow, SetForegroundWindow};
    let before = std::mem::take(&mut *app.state::<Desk>().before.lock().unwrap());
    if before == 0 {
        return;
    }
    // SAFETY: the handle is checked to still be a window; a stale one is left alone.
    unsafe {
        if IsWindow(before as _) != 0 {
            SetForegroundWindow(before as _);
        }
    }
}

/// The address of the page in the browser in front, when the writer asked for it: read by
/// AppleScript, which macOS allows only once the writer agreed. Anything going wrong adds nothing.
#[cfg(target_os = "macos")]
fn add_browser_url(app: &AppHandle) {
    if !settings(app).browser_url {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        if let Some(url) = browser_url() {
            let _ = app.emit_to(CAPTURE, "desk-capture-url", url);
        }
    });
}

#[cfg(target_os = "macos")]
fn browser_url() -> Option<String> {
    use std::process::Command;
    let out = |cmd: &str, args: &[&str]| -> Option<String> {
        let o = Command::new(cmd).args(args).output().ok()?;
        o.status
            .success()
            .then(|| String::from_utf8_lossy(&o.stdout).trim().to_string())
    };
    let front = out("/usr/bin/lsappinfo", &["front"])?;
    let info = out("/usr/bin/lsappinfo", &["info", "-only", "bundleid", &front])?;
    let id = info.split('"').nth(3)?.to_string();
    let script = browser_script(&id)?;
    let url = out("/usr/bin/osascript", &["-e", &script])?;
    crate::browser_address(&url).filter(|u| u.starts_with("http"))
}

/// The AppleScript that asks this browser for its tab's address; none for another app.
#[cfg(any(target_os = "macos", test))]
fn browser_script(bundle: &str) -> Option<String> {
    const SAFARI: &[&str] = &["com.apple.Safari", "com.apple.SafariTechnologyPreview"];
    const CHROME: &[&str] = &[
        "com.google.Chrome",
        "com.microsoft.edgemac",
        "com.brave.Browser",
        "company.thebrowser.Browser",
        "com.vivaldi.Vivaldi",
    ];
    if SAFARI.contains(&bundle) {
        Some(format!(
            "tell application id \"{bundle}\" to get URL of front document"
        ))
    } else if CHROME.contains(&bundle) {
        Some(format!(
            "tell application id \"{bundle}\" to get URL of active tab of front window"
        ))
    } else {
        None
    }
}

// ---------------------------------------------------------------- the app's windows

/// Opens the app's window, or raises the one last in front. Its label, to send it something.
pub fn open_main(app: &AppHandle) -> Option<String> {
    let desk = app.state::<Desk>();
    let windows = app.webview_windows();
    let front = desk.routing.lock().unwrap().front().map(String::from);
    let label = front
        .filter(|l| windows.contains_key(l))
        .or_else(|| api_window_of(windows.keys().cloned()));
    if let Some(label) = label {
        let w = windows.get(&label)?;
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Some(label);
    }
    build_main(app).ok().map(|w| w.label().to_string())
}

/// The first window, as the app's configuration describes it.
pub fn build_main(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let config = app
        .config()
        .app
        .windows
        .first()
        .cloned()
        .unwrap_or_default();
    let window = WebviewWindowBuilder::from_config(app, &config)?.build()?;
    crate::health::watch(&window);
    Ok(window)
}

/// Asks an app window to do something (start a sprint), opening one if there is none. The page
/// takes it when it is ready, so a window still loading does not miss it.
fn act(app: &AppHandle, action: serde_json::Value) {
    *app.state::<Desk>().action.lock().unwrap() = Some(action);
    let app = app.clone();
    let run = app.clone();
    let _ = run.run_on_main_thread(move || {
        if let Some(label) = open_main(&app) {
            let _ = app.emit_to(label, "desk-action", ());
        }
    });
}

/// Carries out what a launch or a link asked for.
pub fn answer(app: &AppHandle, ask: Ask) {
    match ask {
        Ask::Capture { voice, text } => show_capture(app, voice, text, false),
        Ask::Hidden => {}
        Ask::Open => {
            let app = app.clone();
            let run = app.clone();
            let _ = run.run_on_main_thread(move || {
                open_main(&app);
            });
        }
    }
}

/// A window event, for every window: desk windows hide instead of closing, and the desk keeps
/// track of which app window is in front and of the last one closing.
pub fn on_window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    let app = window.app_handle();
    let label = window.label();
    let desk = app.state::<Desk>();
    match event {
        tauri::WindowEvent::CloseRequested { api, .. } if is_desk_window(label) => {
            if !crate::quitting() {
                api.prevent_close();
                if label == CAPTURE {
                    hide_capture(app);
                } else {
                    let _ = window.hide();
                }
            }
        }
        tauri::WindowEvent::Focused(true) if !is_desk_window(label) => {
            desk.routing.lock().unwrap().focused(label);
            pill_visibility(app);
        }
        tauri::WindowEvent::Focused(false) if !is_desk_window(label) => {
            // The keys may be on their way to another of the app's windows: look once they land.
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(200));
                pill_visibility(&app);
            });
        }
        tauri::WindowEvent::Moved(at) if label == PILL => {
            desk.settings.lock().unwrap().pill_at = Some((at.x, at.y));
        }
        tauri::WindowEvent::Destroyed if !is_desk_window(label) => {
            desk.routing.lock().unwrap().closed(label);
            let app = app.clone();
            // After the window is gone from the app's list.
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(50));
                after_window_closed(&app);
            });
        }
        _ => {}
    }
}

/// The last app window closed: Shiro stays in the tray, ready for the shortcut, or quits as it
/// always did. The hidden capture window would otherwise keep a windowless app alive unseen.
fn after_window_closed(app: &AppHandle) {
    if crate::quitting() {
        return;
    }
    let left = app.webview_windows().keys().any(|l| !is_desk_window(l));
    if left {
        return;
    }
    keep_pill_place(app);
    if !stays(app) {
        app.exit(0);
    }
}

// ---------------------------------------------------------------- the tray

/// Whether the tray's library is there on Linux: without it, making the tray stops the app.
fn tray_possible() -> bool {
    #[cfg(target_os = "linux")]
    {
        [
            "libayatana-appindicator3.so.1",
            "libappindicator3.so.1",
            "libayatana-appindicator3.so",
            "libappindicator3.so",
        ]
        .iter()
        // SAFETY: the libraries are the system's tray libraries, loaded only to see they exist;
        // the tray loads the same ones.
        .any(|name| unsafe { libloading::Library::new(name).is_ok() })
    }
    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

fn tray_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
    let desk = app.state::<Desk>();
    let text = desk.text.lock().unwrap().clone();
    let menu = Menu::new(app)?;
    if !text.status.is_empty() {
        menu.append(&MenuItem::with_id(
            app,
            "desk-status",
            &text.status,
            false,
            None::<&str>,
        )?)?;
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    menu.append(&MenuItem::with_id(
        app,
        "desk-capture",
        &text.capture,
        true,
        None::<&str>,
    )?)?;
    menu.append(&MenuItem::with_id(
        app,
        "desk-voice",
        &text.voice,
        true,
        None::<&str>,
    )?)?;
    if !text.sprints.is_empty() {
        let sprint = Submenu::with_id(app, "desk-sprint", &text.sprint, true)?;
        for choice in &text.sprints {
            let id = format!("desk-sprint-{}", choice.id);
            sprint.append(&MenuItem::with_id(
                app,
                id,
                &choice.text,
                true,
                None::<&str>,
            )?)?;
        }
        menu.append(&sprint)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    let has_keys = {
        let s = desk.settings.lock().unwrap();
        s.capture_key.is_some() || s.voice_key.is_some()
    };
    if has_keys && !wayland() {
        menu.append(&CheckMenuItem::with_id(
            app,
            "desk-pause",
            &text.pause,
            true,
            desk.paused.load(Ordering::SeqCst),
            None::<&str>,
        )?)?;
    }
    menu.append(&MenuItem::with_id(
        app,
        "desk-open",
        &text.open,
        true,
        None::<&str>,
    )?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(
        app,
        "desk-quit",
        &text.quit,
        true,
        None::<&str>,
    )?)?;
    Ok(menu)
}

/// What a click in the tray's menu does.
fn on_tray_menu(app: &AppHandle, id: &str) {
    match id {
        "desk-capture" => show_capture(app, false, None, false),
        "desk-voice" => show_capture(app, true, None, false),
        "desk-open" => answer(app, Ask::Open),
        "desk-pause" => {
            let desk = app.state::<Desk>();
            desk.paused.fetch_xor(true, Ordering::SeqCst);
            apply_keys(app);
            refresh_tray(app);
            let _ = app.emit("desk-changed", ());
        }
        // Quit is always real: the same path as the menu's, which saves each window first.
        "desk-quit" => app.exit(0),
        _ => {
            if let Some(choice) = id.strip_prefix("desk-sprint-") {
                act(
                    app,
                    serde_json::json!({ "kind": "sprint", "minutes": choice.parse::<u32>().ok() }),
                );
            }
        }
    }
}

/// Makes the tray item. Without it (no tray library on Linux) Shiro does not stay ready.
pub fn build_tray(app: &AppHandle) {
    if !tray_possible() {
        return;
    }
    let Ok(menu) = tray_menu(app) else { return };
    let text = app.state::<Desk>().text.lock().unwrap().clone();
    let mut tray = tauri::tray::TrayIconBuilder::with_id(TRAY)
        .menu(&menu)
        .show_menu_on_left_click(true)
        .tooltip(tooltip(&text))
        .on_menu_event(|app, event| on_tray_menu(app, event.id().as_ref()));
    // In the Mac's menu bar the mark alone, which takes the bar's colour; elsewhere the icon.
    if cfg!(target_os = "macos") {
        if let Ok(icon) =
            tauri::image::Image::from_bytes(include_bytes!("../icons/tray-template.png"))
        {
            tray = tray.icon(icon).icon_as_template(true);
        }
        if !text.title.is_empty() {
            tray = tray.title(&text.title);
        }
    } else if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    if tray.build(app).is_ok() {
        app.state::<Desk>().tray.store(true, Ordering::SeqCst);
    }
}

fn tooltip(text: &TrayText) -> String {
    if text.status.is_empty() {
        "Shiro".into()
    } else {
        format!("Shiro · {}", text.status)
    }
}

fn refresh_tray(app: &AppHandle) {
    let Some(tray) = app.tray_by_id(TRAY) else {
        return;
    };
    let text = app.state::<Desk>().text.lock().unwrap().clone();
    if let Ok(menu) = tray_menu(app) {
        let _ = tray.set_menu(Some(menu));
    }
    let _ = tray.set_tooltip(Some(tooltip(&text)));
    #[cfg(target_os = "macos")]
    let _ = tray.set_title(if text.title.is_empty() {
        None
    } else {
        Some(text.title.as_str())
    });
}

// ---------------------------------------------------------------- the sprint pill

fn build_pill(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, PILL, WebviewUrl::App("index.html#/pill".into()))
        .title("Shiro")
        .inner_size(236.0, 44.0)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .disable_drag_drop_handler()
        .build()?;
    crate::health::watch(&window);
    match settings(app).pill_at {
        Some((x, y)) if on_a_screen(app, x, y) => {
            let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
        }
        _ => {
            // Top right of the main screen, clear of the menu bar and the window buttons.
            if let Ok(Some(m)) = app.primary_monitor() {
                let area = m.work_area();
                let w = window.outer_size().map(|s| s.width as i32).unwrap_or(236);
                let x = area.position.x + area.size.width as i32 - w - 24;
                let _ = window.set_position(tauri::PhysicalPosition::new(x, area.position.y + 24));
            }
        }
    }
    Ok(window)
}

/// Whether a kept place is still on a screen: a monitor unplugged since must not hide the pill.
fn on_a_screen(app: &AppHandle, x: i32, y: i32) -> bool {
    app.available_monitors().is_ok_and(|ms| {
        ms.iter().any(|m| {
            let p = m.position();
            let s = m.size();
            x >= p.x && y >= p.y && x < p.x + s.width as i32 - 40 && y < p.y + s.height as i32 - 20
        })
    })
}

/// Shows the pill while a sprint runs and no app window is in front; hides it otherwise.
fn pill_visibility(app: &AppHandle) {
    let app = app.clone();
    let run = app.clone();
    let _ = run.run_on_main_thread(move || {
        let desk = app.state::<Desk>();
        let wanted = desk.settings.lock().unwrap().pill && desk.sprint.lock().unwrap().is_some();
        let in_front = app
            .webview_windows()
            .iter()
            .any(|(l, w)| !is_desk_window(l) && w.is_focused().unwrap_or(false));
        let show = wanted && !in_front && !crate::quitting();
        let window = match app.get_webview_window(PILL) {
            Some(w) => w,
            None if show => match build_pill(&app) {
                Ok(w) => w,
                Err(_) => return,
            },
            None => return,
        };
        if show {
            let _ = window.show();
        } else if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
            keep_pill_place(&app);
        }
    });
}

/// Writes down where the pill was left.
pub fn keep_pill_place(app: &AppHandle) {
    let s = settings(app);
    if let Ok(f) = file(app, "desk.json") {
        if load(&f) != s {
            let _ = save(&f, &s);
        }
    }
}

// ---------------------------------------------------------------- the Wayland portal

#[cfg(target_os = "linux")]
mod portal {
    use super::*;
    use ashpd::desktop::global_shortcuts::{GlobalShortcuts, NewShortcut};
    use futures_util::StreamExt;

    /// The keys as the portal's shortcut syntax writes them: `CTRL+ALT+SHIFT+LOGO+i`.
    pub fn trigger(keys: &Keys) -> String {
        let mut parts: Vec<String> = vec![];
        if keys.control {
            parts.push("CTRL".into());
        }
        if keys.alt {
            parts.push("ALT".into());
        }
        if keys.shift {
            parts.push("SHIFT".into());
        }
        if keys.sup {
            parts.push("LOGO".into());
        }
        // The key by its keysym name, as the portal's syntax asks.
        let key = if let Some(letter) = keys.key.strip_prefix("Key") {
            letter.to_ascii_lowercase()
        } else if let Some(digit) = keys.key.strip_prefix("Digit") {
            digit.to_string()
        } else {
            match keys.key.as_str() {
                "Space" => "space",
                "Minus" => "minus",
                "Equal" => "equal",
                "BracketLeft" => "bracketleft",
                "BracketRight" => "bracketright",
                "Backslash" => "backslash",
                "Semicolon" => "semicolon",
                "Quote" => "apostrophe",
                "Comma" => "comma",
                "Period" => "period",
                "Slash" => "slash",
                "Backquote" => "grave",
                "ArrowUp" => "Up",
                "ArrowDown" => "Down",
                "ArrowLeft" => "Left",
                "ArrowRight" => "Right",
                "PageUp" => "Page_Up",
                "PageDown" => "Page_Down",
                // Home, End, Insert, Delete and the function keys are named the same.
                other => other,
            }
            .to_string()
        };
        parts.push(key);
        parts.join("+")
    }

    /// Asks the desktop's GlobalShortcuts portal for the desk's shortcuts and listens for them.
    /// Without a portal, or when the writer refuses, the shortcuts stay a command to bind.
    pub fn start(app: &AppHandle) {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            if run(&app).await.is_none() {
                app.state::<Desk>().portal_on.store(false, Ordering::SeqCst);
                apply_keys(&app);
                let _ = app.emit("desk-changed", ());
            }
        });
    }

    async fn run(app: &AppHandle) -> Option<()> {
        let s = settings(app);
        let mut wanted = vec![];
        for (id, label, keys) in [
            ("capture", "Capture a thought in Shiro", &s.capture_key),
            ("voice", "Record a voice memo in Shiro", &s.voice_key),
        ] {
            let Some(keys) = keys.as_deref().and_then(|k| Keys::parse(k).ok()) else {
                continue;
            };
            let preferred = trigger(&keys);
            wanted.push(NewShortcut::new(id, label).preferred_trigger(preferred.as_str()));
        }
        if wanted.is_empty() {
            return Some(());
        }
        let shortcuts = GlobalShortcuts::new().await.ok()?;
        let session = shortcuts.create_session().await.ok()?;
        let bound = shortcuts
            .bind_shortcuts(&session, &wanted, None)
            .await
            .ok()?
            .response()
            .ok()?;
        let desk = app.state::<Desk>();
        {
            let mut given = desk.portal.lock().unwrap();
            given.clear();
            for b in bound.shortcuts() {
                let name = if b.id() == "voice" {
                    "voice"
                } else {
                    "capture"
                };
                given.insert(name, b.trigger_description().to_string());
            }
        }
        desk.portal_on.store(true, Ordering::SeqCst);
        apply_keys(app);
        let _ = app.emit("desk-changed", ());
        let pressed = shortcuts.receive_activated().await.ok()?;
        let released = shortcuts.receive_deactivated().await.ok()?;
        let mut events = futures_util::stream::select(
            Box::pin(pressed.map(|e| (true, e.shortcut_id().to_string()))),
            Box::pin(released.map(|e| (false, e.shortcut_id().to_string()))),
        );
        while let Some((down, id)) = events.next().await {
            if app.state::<Desk>().paused.load(Ordering::SeqCst) {
                continue;
            }
            match (down, id.as_str()) {
                (true, "voice") => voice_pressed(app),
                (false, "voice") => voice_released(app),
                (true, _) => toggle_capture(app),
                // A release of the capture keys does nothing.
                (false, _) => {}
            }
        }
        // The session ended (the portal went away): the keys no longer answer.
        None
    }
}

// ---------------------------------------------------------------- start

/// Starts the desk once the app is set up: the keys, the tray, the capture window kept warm.
pub fn start(app: &AppHandle) {
    build_tray(app);
    apply_keys(app);
    #[cfg(target_os = "linux")]
    if wayland() {
        portal::start(app);
    }
    warm(app);
}

// ---------------------------------------------------------------- commands

/// The command a desktop shortcut can run to open the capture window of the running copy.
fn capture_command() -> String {
    let exe = std::env::var("APPIMAGE")
        .ok()
        .filter(|p| !p.is_empty())
        .or_else(|| {
            std::env::current_exe()
                .ok()
                .map(|p| p.to_string_lossy().into_owned())
        })
        .unwrap_or_else(|| "shiro".into());
    if exe.contains(' ') {
        format!("\"{exe}\" --capture")
    } else {
        format!("{exe} --capture")
    }
}

fn view(app: &AppHandle) -> serde_json::Value {
    use tauri_plugin_autostart::ManagerExt;
    let desk = app.state::<Desk>();
    let s = desk.settings.lock().unwrap().clone();
    let tray = desk.tray.load(Ordering::SeqCst);
    let os = std::env::consts::OS;
    let desktop = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    serde_json::json!({
        "settings": s,
        "os": os,
        "ready": s.stays(tray),
        "tray": tray,
        "gnome": desktop.to_ascii_lowercase().contains("gnome"),
        "wayland": wayland(),
        "portal": desk.portal_on.load(Ordering::SeqCst),
        "portalKeys": *desk.portal.lock().unwrap(),
        "paused": desk.paused.load(Ordering::SeqCst),
        "problems": *desk.problems.lock().unwrap(),
        "suggested": suggested_keys(os),
        "command": capture_command(),
        "autostart": app.autolaunch().is_enabled().ok(),
    })
}

#[tauri::command]
pub fn desk_get(app: AppHandle) -> serde_json::Value {
    view(&app)
}

/// What Settings can change. A field left out stays as it is; keys sent as `null` are cleared.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Patch {
    #[serde(default, deserialize_with = "some")]
    capture_key: Option<Option<String>>,
    #[serde(default, deserialize_with = "some")]
    voice_key: Option<Option<String>>,
    voice_hold: Option<bool>,
    keep_ready: Option<bool>,
    pill: Option<bool>,
    clipboard: Option<bool>,
    browser_url: Option<bool>,
    autostart: Option<bool>,
}

/// `null` is a value here (no keys), told apart from a field that was not sent.
fn some<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<String>>, D::Error> {
    Option::<String>::deserialize(d).map(Some)
}

/// Keys from Settings in their one spelling, or the code of what is wrong with them.
fn keys_from(patch: Option<String>) -> Result<Option<String>, String> {
    match patch {
        None => Ok(None),
        Some(k) => Keys::checked(&k, std::env::consts::OS)
            .map(Some)
            .map_err(|p| p.code().to_string()),
    }
}

#[tauri::command]
pub fn desk_set(
    app: AppHandle,
    desk: State<Desk>,
    patch: Patch,
) -> Result<serde_json::Value, String> {
    use tauri_plugin_autostart::ManagerExt;
    let keys_changed = patch.capture_key.is_some() || patch.voice_key.is_some();
    {
        let mut s = desk.settings.lock().unwrap();
        if let Some(k) = patch.capture_key {
            s.capture_key = keys_from(k)?;
        }
        if let Some(k) = patch.voice_key {
            s.voice_key = keys_from(k)?;
        }
        if let Some(v) = patch.voice_hold {
            s.voice_hold = v;
        }
        if let Some(v) = patch.keep_ready {
            s.keep_ready = Some(v);
        }
        if let Some(v) = patch.pill {
            s.pill = v;
        }
        if let Some(v) = patch.clipboard {
            s.clipboard = v;
        }
        if let Some(v) = patch.browser_url {
            s.browser_url = v;
        }
        save(&file(&app, "desk.json")?, &s)?;
    }
    if let Some(on) = patch.autostart {
        let launch = app.autolaunch();
        if on {
            launch.enable().map_err(|e| e.to_string())?;
        } else {
            launch.disable().map_err(|e| e.to_string())?;
        }
    }
    if keys_changed {
        // New keys end a pause: the writer just asked for them.
        desk.paused.store(false, Ordering::SeqCst);
        apply_keys(&app);
        #[cfg(target_os = "linux")]
        if wayland() {
            portal::start(&app);
        }
    }
    refresh_tray(&app);
    pill_visibility(&app);
    let _ = app.emit("desk-changed", ());
    Ok(view(&app))
}

/// Shows the capture window. Also what the native test drives: a test cannot press a system key.
#[tauri::command]
pub fn desk_capture_show(app: AppHandle, voice: Option<bool>, text: Option<String>) {
    show_capture(&app, voice.unwrap_or(false), text, false);
}

#[tauri::command]
pub fn desk_capture_focus(app: AppHandle) {
    if let Some(w) = app.get_webview_window(CAPTURE) {
        let _ = w.set_focus();
    }
}

#[tauri::command]
pub fn desk_capture_hide(app: AppHandle) {
    hide_capture(&app);
}

/// What the capture window was asked to do when it was shown, handed over once; with it, the
/// book a capture goes to by default, the clipboard when the writer asked for it, and whether
/// dictation is running in a book.
#[tauri::command]
pub fn desk_capture_take(app: AppHandle, desk: State<Desk>) -> serde_json::Value {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    let shown = desk.shown.lock().unwrap().take();
    let clipboard = (shown.is_some() && desk.settings.lock().unwrap().clipboard)
        .then(|| app.clipboard().read_text().ok())
        .flatten()
        .map(|t| t.chars().take(20_000).collect::<String>())
        .filter(|t| !t.trim().is_empty());
    serde_json::json!({
        "shown": shown,
        "project": desk.routing.lock().unwrap().project(),
        "clipboard": clipboard,
        "appOpen": app.webview_windows().keys().any(|l| !is_desk_window(l)),
    })
}

/// An app window says which book it shows (none on Home).
#[tauri::command]
pub fn desk_project(window: tauri::Window, desk: State<Desk>, project: Option<String>) {
    desk.routing.lock().unwrap().set(window.label(), project);
}

/// The tray's lines, in the writer's language, from an app window; from the capture window only
/// while no app window is open, since theirs are the live numbers.
#[tauri::command]
pub fn desk_tray(
    app: AppHandle,
    window: tauri::Window,
    desk: State<Desk>,
    text: TrayText,
) -> Result<(), String> {
    if is_desk_window(window.label()) && app.webview_windows().keys().any(|l| !is_desk_window(l)) {
        return Ok(());
    }
    {
        let mut kept = desk.text.lock().unwrap();
        if *kept == text {
            return Ok(());
        }
        *kept = text.clone();
    }
    let _ = crate::backup::save(&file(&app, "desk-tray.json")?, &text);
    refresh_tray(&app);
    Ok(())
}

/// The sprint under way in an app window, for the pill; `null` when there is none.
#[tauri::command]
pub fn desk_sprint(app: AppHandle, desk: State<Desk>, sprint: Option<serde_json::Value>) {
    *desk.sprint.lock().unwrap() = sprint.clone();
    pill_visibility(&app);
    let _ = app.emit_to(PILL, "desk-sprint", sprint);
}

/// The sprint as last sent: the pill asks when its page has loaded.
#[tauri::command]
pub fn desk_sprint_now(desk: State<Desk>) -> Option<serde_json::Value> {
    desk.sprint.lock().unwrap().clone()
}

/// What an app window was asked to do from the tray, handed over once.
#[tauri::command]
pub fn desk_action_take(window: tauri::Window, desk: State<Desk>) -> Option<serde_json::Value> {
    if is_desk_window(window.label()) {
        return None;
    }
    desk.action.lock().unwrap().take()
}

/// Opens the app's window from a desk window ("Create a project"), with something to do there.
#[tauri::command]
pub fn desk_open(app: AppHandle, action: Option<serde_json::Value>) {
    match action {
        Some(a) => act(&app, a),
        None => answer(&app, Ask::Open),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_read_in_any_spelling_and_kept_in_one() {
        for typed in [
            "Control+Alt+Super+KeyI",
            "ctrl+option+cmd+i",
            "super+I+alt+control",
            " Ctrl + Alt + Command + keyi ",
        ] {
            assert_eq!(
                Keys::parse(typed).unwrap().text(),
                "Control+Alt+Super+KeyI",
                "{typed}"
            );
        }
        assert_eq!(
            Keys::parse("shift+win+1").unwrap().text(),
            "Shift+Super+Digit1"
        );
        assert_eq!(Keys::parse("alt+f12").unwrap().text(), "Alt+F12");
        assert_eq!(
            Keys::parse("Ctrl+Shift+space").unwrap().text(),
            "Control+Shift+Space"
        );
        assert_eq!(
            Keys::parse("ctrl+arrowup").unwrap().text(),
            "Control+ArrowUp"
        );
    }

    #[test]
    fn what_is_not_a_shortcut_is_refused() {
        for typed in [
            "",
            "Ctrl+",
            "Ctrl+Alt",
            "Ctrl+I+J",
            "Ctrl+F25",
            "Ctrl+Escape",
            "Ctrl+é",
        ] {
            assert_eq!(Keys::parse(typed), Err(KeyProblem::Invalid), "{typed}");
        }
        // A letter alone, or with Shift, is a letter someone is typing.
        assert_eq!(Keys::parse("I"), Err(KeyProblem::Bare));
        assert_eq!(Keys::parse("Shift+I"), Err(KeyProblem::Bare));
        assert_eq!(Keys::parse("F5"), Err(KeyProblem::Bare));
    }

    #[test]
    fn keys_the_system_uses_are_refused_on_that_system_only() {
        let refused = |keys: &str, os: &str| Keys::checked(keys, os) == Err(KeyProblem::Reserved);
        // macOS: input sources, Spotlight, launchers.
        for keys in [
            "Ctrl+Space",
            "Alt+Space",
            "Cmd+Space",
            "Shift+Cmd+Space",
            "Alt+Cmd+Space",
        ] {
            assert!(refused(keys, "macos"), "{keys}");
        }
        // Windows: the window menu, the language switch, input methods, PowerToys Run.
        for keys in ["Alt+Space", "Win+Space", "Ctrl+Space", "Win+Alt+Space"] {
            assert!(refused(keys, "windows"), "{keys}");
        }
        // Ctrl+Alt is AltGr on Windows: with a letter it types one, with Shift too.
        assert!(refused("Ctrl+Alt+E", "windows"));
        assert!(refused("Ctrl+Alt+Shift+I", "windows"));
        assert!(!refused("Ctrl+Alt+F5", "windows"));
        assert!(!refused("Ctrl+Alt+Shift+I", "macos"));
        assert!(!refused("Ctrl+Alt+T", "linux"));
        assert!(refused("Super+Space", "linux"));
    }

    #[test]
    fn the_keys_shiro_starts_with_pass_its_own_rules_and_the_plugin_reads_them() {
        for os in ["macos", "windows", "linux"] {
            let all = suggested_keys(os);
            assert_eq!(all[0], default_keys(os));
            for keys in all {
                assert_eq!(
                    Keys::checked(&keys, os).as_deref(),
                    Ok(keys.as_str()),
                    "{os}"
                );
                assert!(keys.parse::<Shortcut>().is_ok(), "{keys}");
            }
        }
        assert_eq!(default_keys("macos"), "Control+Alt+Super+KeyI");
        assert_eq!(default_keys("windows"), "Shift+Super+KeyI");
    }

    #[test]
    fn every_key_the_recorder_can_send_is_one_the_plugin_reads() {
        let mut keys: Vec<String> = NAMED.iter().map(|k| k.to_string()).collect();
        keys.extend(('A'..='Z').map(|c| format!("Key{c}")));
        keys.extend((0..=9).map(|d| format!("Digit{d}")));
        keys.extend((1..=24).map(|n| format!("F{n}")));
        for key in keys {
            let text = Keys::parse(&format!("Control+{key}")).unwrap().text();
            assert!(text.parse::<Shortcut>().is_ok(), "{text}");
        }
    }

    #[test]
    fn settings_start_with_keys_and_stay_as_saved() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("deeper").join("desk.json");
        // No file yet: the defaults, with keys, so the shortcut works from the first launch.
        let fresh = load(&file);
        assert_eq!(fresh, Settings::default());
        assert_eq!(fresh.capture_key, Some(default_keys(std::env::consts::OS)));
        assert!(fresh.pill && !fresh.clipboard && !fresh.browser_url && fresh.voice_key.is_none());

        let mine = Settings {
            capture_key: None,
            voice_key: Some("Control+Shift+KeyM".into()),
            voice_hold: true,
            keep_ready: Some(false),
            pill: false,
            pill_at: Some((-1200, 40)),
            clipboard: true,
            browser_url: true,
        };
        save(&file, &mine).unwrap();
        assert_eq!(load(&file), mine);
        // Keys the writer cleared stay cleared: `null` in the file is not "missing".
        assert!(std::fs::read_to_string(&file)
            .unwrap()
            .contains("\"captureKey\": null"));

        // A file from an older version, with fewer fields, keeps what it has.
        std::fs::write(&file, r#"{ "pill": false }"#).unwrap();
        let older = load(&file);
        assert!(!older.pill);
        assert_eq!(older.capture_key, Settings::default().capture_key);
        // A broken file is not a reason to lose the shortcut.
        std::fs::write(&file, "{ not json").unwrap();
        assert_eq!(load(&file), Settings::default());
    }

    #[test]
    fn shiro_stays_ready_only_with_a_shortcut_or_when_asked_and_never_without_a_tray() {
        let with_keys = Settings::default();
        assert!(with_keys.stays(true));
        assert!(!with_keys.stays(false));
        let no_keys = Settings {
            capture_key: None,
            ..Settings::default()
        };
        assert!(!no_keys.stays(true));
        let voice_only = Settings {
            voice_key: Some("Control+Shift+KeyM".into()),
            ..no_keys.clone()
        };
        assert!(voice_only.stays(true));
        // The writer's own choice wins either way.
        let asked = Settings {
            keep_ready: Some(true),
            ..no_keys
        };
        assert!(asked.stays(true));
        assert!(!asked.stays(false));
        let refused = Settings {
            keep_ready: Some(false),
            ..Settings::default()
        };
        assert!(!refused.stays(true));
    }

    #[test]
    fn the_local_api_never_goes_to_a_desk_window() {
        let labels = |l: &[&str]| l.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(
            api_window_of(labels(&["capture", "main", "pill", "window-1"])).as_deref(),
            Some("main")
        );
        // `capture` sorts before `window-1`: it must not take over once `main` is closed.
        assert_eq!(
            api_window_of(labels(&["capture", "window-2", "window-1", "pill"])).as_deref(),
            Some("window-1")
        );
        assert_eq!(api_window_of(labels(&["capture", "pill"])), None);
        assert_eq!(api_window_of(labels(&[])), None);
        assert!(is_desk_window("capture") && is_desk_window("pill"));
        assert!(!is_desk_window("main") && !is_desk_window("window-1"));
        assert!(!is_desk_window("capture-2"));
    }

    #[test]
    fn a_capture_goes_to_the_book_of_the_window_last_in_front() {
        let mut r = Routing::default();
        assert_eq!(r.project(), None);
        r.set("main", Some("glass".into()));
        r.set("window-1", Some("salt".into()));
        // Nothing was in front yet: one of the open books, the same one each time.
        assert_eq!(r.project().as_deref(), Some("glass"));
        r.focused("window-1");
        assert_eq!(r.project().as_deref(), Some("salt"));
        assert_eq!(r.front(), Some("window-1"));
        // The desk's own windows taking the keys change nothing.
        r.focused("capture");
        r.set("capture", Some("nope".into()));
        assert_eq!(r.project().as_deref(), Some("salt"));
        // The window in front goes Home: the other window's book is still open.
        r.set("window-1", None);
        assert_eq!(r.project().as_deref(), Some("glass"));
        r.set("window-1", Some("salt".into()));
        r.closed("window-1");
        assert_eq!(r.front(), None);
        assert_eq!(r.project().as_deref(), Some("glass"));
        r.closed("main");
        assert_eq!(r.project(), None);
    }

    #[test]
    fn a_launch_says_what_it_wants() {
        let capture = |voice, text: Option<&str>| Ask::Capture {
            voice,
            text: text.map(String::from),
        };
        assert_eq!(ask_of(&["Shiro"]), Ask::Open);
        assert_eq!(ask_of::<&str>(&[]), Ask::Open);
        assert_eq!(ask_of(&["Shiro", "--hidden"]), Ask::Hidden);
        assert_eq!(ask_of(&["Shiro", "--capture"]), capture(false, None));
        assert_eq!(
            ask_of(&["Shiro", "--hidden", "--capture"]),
            capture(false, None)
        );
        assert_eq!(ask_of(&["Shiro", "--voice"]), capture(true, None));
        assert_eq!(ask_of(&["Shiro", "shiro://capture"]), capture(false, None));
        assert_eq!(
            ask_of(&["Shiro", "shiro://capture/?voice=1"]),
            capture(true, None)
        );
        assert_eq!(
            ask_of(&["Shiro", "shiro://capture?text=A%20line%2C+kept"]),
            capture(false, Some("A line, kept"))
        );
        // The program's own name is not an argument, and other links are not the desk's.
        assert_eq!(ask_of(&["--capture"]), Ask::Open);
        assert_eq!(ask_of(&["Shiro", "shiro://project/card"]), Ask::Open);
        assert_eq!(ask_of_link("https://example.com/capture"), None);
        assert_eq!(
            ask_of_link("shiro://capture?text=%20"),
            Some(capture(false, None))
        );
    }

    #[test]
    fn only_browsers_are_asked_for_their_page() {
        assert!(browser_script("com.apple.Safari")
            .unwrap()
            .ends_with("URL of front document"));
        assert!(browser_script("com.google.Chrome")
            .unwrap()
            .ends_with("URL of active tab of front window"));
        assert_eq!(browser_script("com.apple.mail"), None);
        assert_eq!(browser_script("x\" to quit --"), None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn the_portal_is_asked_for_the_same_keys() {
        let keys = Keys::parse("Shift+Super+KeyI").unwrap();
        assert_eq!(portal::trigger(&keys), "SHIFT+LOGO+i");
        let keys = Keys::parse("Control+Alt+F5").unwrap();
        assert_eq!(portal::trigger(&keys), "CTRL+ALT+F5");
        let keys = Keys::parse("Control+Digit1").unwrap();
        assert_eq!(portal::trigger(&keys), "CTRL+1");
    }

    #[test]
    fn the_tray_speaks_english_until_a_window_says_otherwise() {
        let text = TrayText::default();
        assert_eq!(text.capture, "Capture");
        assert_eq!(text.sprints.len(), 5);
        assert_eq!(tooltip(&text), "Shiro");
        let said: TrayText = serde_json::from_str(
            r#"{ "status": "412 / 1 000 mots", "capture": "Capturer", "sprints": [] }"#,
        )
        .unwrap();
        assert_eq!(said.capture, "Capturer");
        assert_eq!(said.quit, "Quit Shiro");
        assert_eq!(tooltip(&said), "Shiro · 412 / 1 000 mots");
    }
}
