//! Shiro's AI on this computer: the machine's memory for the model
//! recommendation, model downloads (resumable, checked against sha256) and the llama.cpp server.
//! Nothing here runs unless the writer asks: no download, no server and no request on its own.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Manager, State};

/// Shiro's llama.cpp server listens here, on this computer only.
pub const PORT: u16 = 8737;
/// The search server (docs/search): a second llama.cpp server with the search model, so the chat
/// model keeps running while the book is read. On this computer only.
pub const SEARCH_PORT: u16 = 8738;

// ---------------------------------------------------------------- hardware

#[derive(Serialize)]
pub struct Hardware {
    machine: String,
    /// Gigabytes.
    memory: u64,
    #[serde(rename = "appleSilicon")]
    apple_silicon: bool,
}

#[tauri::command]
pub fn hardware() -> Hardware {
    use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};
    let sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_memory(MemoryRefreshKind::nothing().with_ram())
            .with_cpu(CpuRefreshKind::nothing()),
    );
    let brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .unwrap_or_default();
    Hardware {
        machine: if brand.is_empty() {
            std::env::consts::OS.to_string()
        } else {
            brand
        },
        memory: (sys.total_memory() as f64 / 1024f64.powi(3)).round() as u64,
        apple_silicon: cfg!(all(target_os = "macos", target_arch = "aarch64")),
    }
}

// ---------------------------------------------------------------- models

const RUN: u8 = 0;
const PAUSE: u8 = 1;
const CANCEL: u8 = 2;

#[derive(Clone, Serialize)]
pub struct Download {
    file: String,
    done: u64,
    total: u64,
    state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip)]
    flag: Arc<AtomicU8>,
}

#[derive(Default)]
pub struct Models {
    downloads: Arc<Mutex<HashMap<String, Download>>>,
    server: Mutex<Option<(String, Child)>>,
    search: Mutex<Option<(String, Child)>>,
}

impl Models {
    /// Stops the chat and the search server and waits until each is gone. Called when the app
    /// quits: nothing else ends them then, and a server left behind keeps the model's memory
    /// and answers the next launch on the same port.
    pub fn stop_all(&self) {
        for slot in [&self.server, &self.search] {
            if let Ok(mut s) = slot.lock() {
                if let Some((_, mut child)) = s.take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
        }
    }
}

impl Drop for Models {
    fn drop(&mut self) {
        self.stop_all();
    }
}

/// Which of the two servers: the chat model's, or the search model's.
#[derive(Clone, Copy)]
enum Slot {
    Chat,
    Search,
}

impl Slot {
    fn of(self, state: &Models) -> &Mutex<Option<(String, Child)>> {
        match self {
            Slot::Chat => &state.server,
            Slot::Search => &state.search,
        }
    }
    fn port(self) -> u16 {
        match self {
            Slot::Chat => PORT,
            Slot::Search => SEARCH_PORT,
        }
    }
}

pub fn models_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("models");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// A model file name, never a path: a `.gguf` file, or one of whisper.cpp's `ggml-*.bin`
/// speech models for dictation (`dictation.rs`).
pub fn safe_name(file: &str) -> Result<&str, String> {
    let name = file.rsplit('/').next().unwrap_or(file);
    let lower = name.to_ascii_lowercase();
    if name.is_empty()
        || name.contains('\\')
        || name.contains("..")
        || !(lower.ends_with(".gguf") || is_speech_model(&lower))
    {
        return Err("Not a model file".into());
    }
    Ok(name)
}

/// A whisper.cpp speech model: `ggml-small.bin`, `ggml-large-v3-turbo-q5_0.bin`.
pub fn is_speech_model(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("ggml-") && lower.ends_with(".bin")
}

/// Models download from Hugging Face only (the R2 mirror arrives with Shiro Cloud).
pub fn allowed_url(url: &str) -> bool {
    url.starts_with("https://huggingface.co/")
}

#[derive(Serialize)]
pub struct Installed {
    file: String,
    size: u64,
}

#[tauri::command]
pub fn models_installed(app: tauri::AppHandle) -> Result<Vec<Installed>, String> {
    let dir = models_dir(&app)?;
    let mut out = vec![];
    for e in std::fs::read_dir(dir).map_err(|e| e.to_string())?.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if name.to_ascii_lowercase().ends_with(".gguf") {
            out.push(Installed {
                file: name,
                size: e.metadata().map(|m| m.len()).unwrap_or(0),
            });
        }
    }
    out.sort_by(|a, b| a.file.cmp(&b.file));
    Ok(out)
}

#[tauri::command]
pub fn models_downloads(state: State<Models>) -> Result<Vec<Download>, String> {
    Ok(state
        .downloads
        .lock()
        .map_err(|e| e.to_string())?
        .values()
        .cloned()
        .collect())
}

fn free_space(dir: &Path) -> Option<u64> {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    disks
        .list()
        .iter()
        .filter(|d| dir.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .map(|d| d.available_space())
}

/// Starts or resumes a download in the background; `models_downloads` reports progress.
#[tauri::command]
pub fn models_download(
    app: tauri::AppHandle,
    state: State<Models>,
    url: String,
    file: String,
    sha256: Option<String>,
) -> Result<(), String> {
    if !allowed_url(&url) {
        return Err("Models download from Hugging Face only".into());
    }
    let name = safe_name(&file)?.to_string();
    let dir = models_dir(&app)?;
    let flag = Arc::new(AtomicU8::new(RUN));
    {
        let mut map = state.downloads.lock().map_err(|e| e.to_string())?;
        if map.get(&name).is_some_and(|d| d.state == "running") {
            return Ok(());
        }
        let done = std::fs::metadata(dir.join(format!("{name}.part")))
            .map(|m| m.len())
            .unwrap_or(0);
        map.insert(
            name.clone(),
            Download {
                file: name.clone(),
                done,
                total: 0,
                state: "running".into(),
                error: None,
                flag: flag.clone(),
            },
        );
    }
    let downloads = state.downloads.clone();
    tauri::async_runtime::spawn(async move {
        let result = fetch(&downloads, &dir, &name, &url, sha256.as_deref(), &flag).await;
        let mut map = match downloads.lock() {
            Ok(m) => m,
            Err(_) => return,
        };
        match result {
            Ok(()) => {
                map.remove(&name);
            }
            Err(e) if flag.load(Ordering::SeqCst) == CANCEL => {
                let _ = e;
                map.remove(&name);
                let _ = std::fs::remove_file(dir.join(format!("{name}.part")));
            }
            Err(e) => {
                if let Some(d) = map.get_mut(&name) {
                    if flag.load(Ordering::SeqCst) == PAUSE {
                        d.state = "paused".into();
                    } else {
                        d.state = "error".into();
                        d.error = Some(e);
                    }
                }
            }
        }
    });
    Ok(())
}

fn set(downloads: &Mutex<HashMap<String, Download>>, name: &str, f: impl FnOnce(&mut Download)) {
    if let Ok(mut map) = downloads.lock() {
        if let Some(d) = map.get_mut(name) {
            f(d);
        }
    }
}

async fn fetch(
    downloads: &Mutex<HashMap<String, Download>>,
    dir: &Path,
    name: &str,
    url: &str,
    sha256: Option<&str>,
    flag: &AtomicU8,
) -> Result<(), String> {
    let part = dir.join(format!("{name}.part"));
    let have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    let client = reqwest::Client::new();
    let mut req = client.get(url);
    if have > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
    }
    let mut res = req.send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("Download failed: {}", res.status()));
    }
    // A server that ignores Range starts from the beginning.
    let resumed = res.status() == reqwest::StatusCode::PARTIAL_CONTENT;
    let start = if resumed { have } else { 0 };
    let total = start + res.content_length().unwrap_or(0);
    if let Some(free) = free_space(dir) {
        if total > start && total - start > free {
            return Err("Not enough disk space for this model".into());
        }
    }
    set(downloads, name, |d| {
        d.total = total;
        d.done = start;
    });
    let mut out = std::fs::OpenOptions::new()
        .create(true)
        .append(resumed)
        .write(true)
        .truncate(!resumed)
        .open(&part)
        .map_err(|e| e.to_string())?;
    let mut done = start;
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        if flag.load(Ordering::SeqCst) != RUN {
            return Err("stopped".into());
        }
        out.write_all(&chunk).map_err(|e| e.to_string())?;
        done += chunk.len() as u64;
        set(downloads, name, |d| d.done = done);
    }
    out.flush().map_err(|e| e.to_string())?;
    drop(out);
    if let Some(expected) = sha256.filter(|s| !s.is_empty()) {
        set(downloads, name, |d| d.state = "checking".into());
        let got = hash_file(&part)?;
        if !got.eq_ignore_ascii_case(expected) {
            let _ = std::fs::remove_file(&part);
            return Err("The file did not match its checksum and was removed".into());
        }
    }
    std::fs::rename(&part, dir.join(name)).map_err(|e| e.to_string())
}

pub fn hash_file(path: &Path) -> Result<String, String> {
    let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

fn stop_flag(state: &State<Models>, file: &str, value: u8) -> Result<(), String> {
    let mut map = state.downloads.lock().map_err(|e| e.to_string())?;
    if let Some(d) = map.get(file) {
        if d.state == "running" || d.state == "checking" {
            d.flag.store(value, Ordering::SeqCst);
        } else if value == CANCEL {
            map.remove(file);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn models_pause(state: State<Models>, file: String) -> Result<(), String> {
    stop_flag(&state, &file, PAUSE)
}

#[tauri::command]
pub fn models_cancel(
    app: tauri::AppHandle,
    state: State<Models>,
    file: String,
) -> Result<(), String> {
    let name = safe_name(&file)?;
    stop_flag(&state, name, CANCEL)?;
    let _ = std::fs::remove_file(models_dir(&app)?.join(format!("{name}.part")));
    Ok(())
}

#[tauri::command]
pub fn models_remove(
    app: tauri::AppHandle,
    state: State<Models>,
    file: String,
) -> Result<(), String> {
    let name = safe_name(&file)?;
    for slot in [Slot::Chat, Slot::Search] {
        let mut server = slot.of(&state).lock().map_err(|e| e.to_string())?;
        if server.as_ref().is_some_and(|(f, _)| f == name) {
            if let Some((_, mut child)) = server.take() {
                let _ = child.kill();
            }
        }
    }
    std::fs::remove_file(models_dir(&app)?.join(name)).map_err(|e| e.to_string())
}

/// Copies a GGUF file the writer picks into the models folder.
#[tauri::command]
pub async fn models_add_file(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let Some(picked) = app
        .dialog()
        .file()
        .add_filter("GGUF", &["gguf"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let from = picked.into_path().map_err(|e| e.to_string())?;
    let name = from
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let name = safe_name(&name)?.to_string();
    let to = models_dir(&app)?.join(&name);
    tauri::async_runtime::spawn_blocking(move || std::fs::copy(from, to))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    Ok(Some(name))
}

// ---------------------------------------------------------------- llama.cpp server

/// The bundled `llama-server` (scripts/fetch-llama.mjs), next to the app, else one on the PATH.
fn server_binary(app: &tauri::AppHandle) -> PathBuf {
    let exe = if cfg!(windows) {
        "llama-server.exe"
    } else {
        "llama-server"
    };
    let mut candidates = vec![];
    if let Ok(dir) = app.path().resource_dir() {
        candidates.push(dir.join("llama").join(exe));
    }
    if cfg!(debug_assertions) {
        candidates.push(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("llama")
                .join(exe),
        );
    }
    if let Some(dir) = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
    {
        candidates.push(dir.join(exe));
    }
    candidates
        .into_iter()
        .find(|p| p.is_file())
        .unwrap_or_else(|| PathBuf::from(exe))
}

/// Arguments for llama-server: this computer only, the model's own name as its id.
pub fn server_args(model: &Path, file: &str, context: u32) -> Vec<String> {
    vec![
        "-m".into(),
        model.to_string_lossy().into_owned(),
        "--host".into(),
        "127.0.0.1".into(),
        "--port".into(),
        PORT.to_string(),
        "-c".into(),
        context.to_string(),
        "--alias".into(),
        file.into(),
        "--jinja".into(),
    ]
}

/// Arguments for the search server: embeddings only, the last token's state as the vector (as
/// Qwen3 Embedding is trained), each passage read in one batch.
pub fn search_args(model: &Path, file: &str) -> Vec<String> {
    vec![
        "-m".into(),
        model.to_string_lossy().into_owned(),
        "--host".into(),
        "127.0.0.1".into(),
        "--port".into(),
        SEARCH_PORT.to_string(),
        "-c".into(),
        "8192".into(),
        "-b".into(),
        "2048".into(),
        "-ub".into(),
        "2048".into(),
        "--alias".into(),
        file.into(),
        "--embedding".into(),
        "--pooling".into(),
        "last".into(),
    ]
}

/// The path of an installed model the servers may run: not a speech model.
fn runnable(app: &tauri::AppHandle, file: &str) -> Result<(String, PathBuf), String> {
    let name = safe_name(file)?.to_string();
    if is_speech_model(&name) {
        return Err("A speech model is for dictation, not for writing".into());
    }
    let model = models_dir(app)?.join(&name);
    if !model.is_file() {
        return Err("This model is not installed".into());
    }
    Ok((name, model))
}

#[tauri::command]
pub async fn models_start(app: tauri::AppHandle, file: String, context: u32) -> Result<(), String> {
    let (name, model) = runnable(&app, &file)?;
    let args = server_args(&model, &name, context.clamp(2048, 262_144));
    start(app, Slot::Chat, name, args).await
}

/// Starts the search server with the search model unless it already runs it.
#[tauri::command]
pub async fn models_search_start(app: tauri::AppHandle, file: String) -> Result<(), String> {
    let (name, model) = runnable(&app, &file)?;
    let args = search_args(&model, &name);
    start(app, Slot::Search, name, args).await
}

async fn start(
    app: tauri::AppHandle,
    slot: Slot,
    name: String,
    args: Vec<String>,
) -> Result<(), String> {
    {
        let state = app.state::<Models>();
        let mut server = slot.of(&state).lock().map_err(|e| e.to_string())?;
        if let Some((running, child)) = server.as_mut() {
            if *running == name && child.try_wait().ok().flatten().is_none() {
                return Ok(());
            }
            let _ = child.kill();
        }
        let child = Command::new(server_binary(&app))
            .args(args)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| match e.kind() {
                std::io::ErrorKind::NotFound => {
                    "The model server is missing from this copy of Shiro".to_string()
                }
                _ => format!("Could not start the model server: {e}"),
            })?;
        *server = Some((name, child));
    }
    // Loading a large model takes a while; wait until the server answers.
    let client = reqwest::Client::new();
    for _ in 0..240 {
        if let Ok(r) = client
            .get(format!("http://127.0.0.1:{}/health", slot.port()))
            .send()
            .await
        {
            if r.status().is_success() {
                return Ok(());
            }
        }
        tokio_sleep(Duration::from_millis(500)).await;
        let state = app.state::<Models>();
        let mut server = slot.of(&state).lock().map_err(|e| e.to_string())?;
        if let Some((_, child)) = server.as_mut() {
            if child.try_wait().ok().flatten().is_some() {
                *server = None;
                return Err("The model server stopped while loading the model".into());
            }
        }
    }
    Err("The model server did not start in time".into())
}

async fn tokio_sleep(d: Duration) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

#[tauri::command]
pub fn models_stop(state: State<Models>) -> Result<(), String> {
    if let Some((_, mut child)) = state.server.lock().map_err(|e| e.to_string())?.take() {
        let _ = child.kill();
    }
    Ok(())
}

#[tauri::command]
pub fn models_running(state: State<Models>) -> Result<Option<String>, String> {
    let mut server = state.server.lock().map_err(|e| e.to_string())?;
    if let Some((name, child)) = server.as_mut() {
        if child.try_wait().ok().flatten().is_none() {
            return Ok(Some(name.clone()));
        }
        *server = None;
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn stopping_all_ends_both_servers() {
        let alive = |pid: u32| {
            std::process::Command::new("kill")
                .args(["-0", &pid.to_string()])
                .stderr(Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        };
        let sleeper = || {
            std::process::Command::new("sleep")
                .arg("60")
                .spawn()
                .unwrap()
        };
        let (chat, search) = (sleeper(), sleeper());
        let (a, b) = (chat.id(), search.id());
        let models = Models::default();
        *models.server.lock().unwrap() = Some(("chat.gguf".into(), chat));
        *models.search.lock().unwrap() = Some(("search.gguf".into(), search));
        assert!(alive(a) && alive(b));
        models.stop_all();
        assert!(!alive(a) && !alive(b));
        assert!(models.server.lock().unwrap().is_none());
        assert!(models.search.lock().unwrap().is_none());
    }

    #[test]
    fn model_names_are_plain_gguf_files() {
        assert_eq!(
            safe_name("gemma-4-E4B-it-Q4_K_M.gguf"),
            Ok("gemma-4-E4B-it-Q4_K_M.gguf")
        );
        assert_eq!(safe_name("sub/dir/model.GGUF"), Ok("model.GGUF"));
        assert!(safe_name("../../etc/passwd").is_err());
        assert!(safe_name("a\\..\\b.gguf").is_err());
        assert!(safe_name("notes.txt").is_err());
        assert_eq!(safe_name("ggml-small.bin"), Ok("ggml-small.bin"));
        assert!(safe_name("other.bin").is_err());
    }

    #[test]
    fn downloads_come_from_hugging_face_only() {
        assert!(allowed_url(
            "https://huggingface.co/ggml-org/x/resolve/main/a.gguf"
        ));
        assert!(!allowed_url("http://huggingface.co/x"));
        assert!(!allowed_url("https://example.com/a.gguf"));
    }

    #[test]
    fn the_server_listens_on_this_computer_only() {
        let args = server_args(Path::new("/m/a.gguf"), "a.gguf", 8192);
        let host = args.iter().position(|a| a == "--host").unwrap();
        assert_eq!(args[host + 1], "127.0.0.1");
        assert!(args.contains(&"8737".to_string()));
    }

    #[test]
    fn the_search_server_listens_beside_the_chat_server() {
        let args = search_args(Path::new("/m/q.gguf"), "q.gguf");
        let host = args.iter().position(|a| a == "--host").unwrap();
        assert_eq!(args[host + 1], "127.0.0.1");
        let port = args.iter().position(|a| a == "--port").unwrap();
        assert_eq!(args[port + 1], "8738");
        assert!(args.contains(&"--embedding".to_string()));
        let pooling = args.iter().position(|a| a == "--pooling").unwrap();
        assert_eq!(args[pooling + 1], "last");
    }

    #[test]
    fn hashes_files_as_hex() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("a.gguf");
        std::fs::write(&p, b"abc").unwrap();
        assert_eq!(
            hash_file(&p).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
