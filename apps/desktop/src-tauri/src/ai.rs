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
use std::time::{Duration, Instant};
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
    #[serde(rename = "availableBytes")]
    available_bytes: u64,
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
        available_bytes: sys.available_memory(),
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
    url: String,
    sha256: Option<String>,
    done: u64,
    total: u64,
    state: String,
    waiting: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip)]
    flag: Arc<AtomicU8>,
}

struct Process {
    name: String,
    child: Child,
    context: u32,
    ready: bool,
}

impl Drop for Process {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default)]
struct Server {
    // Serialize starts through readiness, but allow Stop during a slow load.
    starting: tokio::sync::Mutex<()>,
    process: Mutex<Option<Process>>,
}

impl Server {
    fn running(&self) -> Result<Option<(String, u32)>, String> {
        let mut process = self.process.lock().map_err(|e| e.to_string())?;
        if let Some(p) = process.as_mut() {
            if matches!(p.child.try_wait(), Ok(None)) {
                return Ok(p.ready.then(|| (p.name.clone(), p.context)));
            }
            *process = None;
        }
        Ok(None)
    }
}

#[derive(Default)]
pub struct Models {
    downloads: Arc<Transfers>,
    server: Server,
    search: Server,
}

impl Models {
    /// Stops the chat and the search server and waits until each is gone. Called when the app
    /// quits: nothing else ends them then, and a server left behind keeps the model's memory
    /// and answers the next launch on the same port.
    pub fn stop_all(&self) {
        for slot in [&self.server, &self.search] {
            if let Ok(mut process) = slot.process.lock() {
                *process = None;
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
    fn of(self, state: &Models) -> &Server {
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

// A restart always leaves work paused until the writer asks to continue.
// Only identity and length are persisted. The partial's actual length wins.
#[derive(serde::Deserialize, Serialize)]
struct Source {
    url: String,
    sha256: Option<String>,
    total: u64,
}

fn remember(dir: &Path, name: &str, source: &Source) -> std::io::Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(tmp.as_file_mut(), source)?;
    tmp.as_file().sync_all()?;
    tmp.persist(dir.join(format!("{name}.part.json")))
        .map_err(|e| e.error)?;
    Ok(())
}

fn forget(dir: &Path, name: &str) {
    let _ = std::fs::remove_file(dir.join(format!("{name}.part.json")));
}

fn partial_len(dir: &Path, name: &str) -> u64 {
    std::fs::metadata(dir.join(format!("{name}.part")))
        .map(|m| m.len())
        .unwrap_or(0)
}

fn recovered(dir: &Path) -> HashMap<String, Download> {
    let mut map = HashMap::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return map;
    };
    for entry in entries.flatten() {
        let file = entry.file_name();
        let Some(name) = file.to_str().and_then(|s| {
            s.strip_suffix(".part").or_else(|| s.strip_suffix(".part.json"))
        }) else {
            continue;
        };
        if map.contains_key(name)
            || safe_name(name).ok() != Some(name)
            || dir.join(name).exists()
            || !entry.file_type().is_ok_and(|t| t.is_file())
        {
            continue;
        }
        if dir.join(format!("{name}.part")).is_symlink() {
            continue;
        }
        let done = partial_len(dir, name);
        let metadata = dir.join(format!("{name}.part.json"));
        let source = std::fs::File::open(metadata)
            .ok()
            .and_then(|file| serde_json::from_reader::<_, Source>(file.take(16384)).ok())
            .filter(|s| allowed_url(&s.url));
        // Legacy catalogue entries have no sidecar. The UI supplies their known URL.
        let source = source.unwrap_or(Source {
            url: String::new(),
            sha256: None,
            total: 0,
        });
        if done == 0 && source.url.is_empty() {
            continue;
        }
        map.insert(
            name.to_owned(),
            Download {
                file: name.to_owned(),
                url: source.url,
                sha256: source.sha256,
                done,
                total: source.total,
                state: "paused".into(),
                error: None,
                waiting: false,
                flag: Arc::new(AtomicU8::new(PAUSE)),
            },
        );
    }
    map
}

pub fn restore(app: &tauri::AppHandle) {
    if let Ok(dir) = models_dir(app) {
        let state = app.state::<Models>();
        if let Ok(mut map) = state.downloads.lock() {
            *map = recovered(&dir);
        };
    }
}

#[derive(Debug)]
enum TransferError {
    Network(String),
    Space(u64),
    Other(String),
}

impl From<String> for TransferError {
    fn from(message: String) -> Self {
        Self::Other(message)
    }
}

impl From<&str> for TransferError {
    fn from(message: &str) -> Self {
        Self::Other(message.into())
    }
}

impl TransferError {
    fn disk(e: std::io::Error) -> Self {
        if e.kind() == std::io::ErrorKind::StorageFull {
            Self::Space(0)
        } else {
            Self::Other(e.to_string())
        }
    }

    fn message(self) -> String {
        match self {
            Self::Network(message) | Self::Other(message) => message,
            Self::Space(0) => "Disk full. Free space and resume.".into(),
            Self::Space(bytes) => format!(
                "Free at least {} more MiB and resume.",
                bytes.div_ceil(1024 * 1024)
            ),
        }
    }
}

type Transfers = Mutex<HashMap<String, Download>>;

async fn retry_delay(flag: &AtomicU8, seconds: u64) -> Result<(), String> {
    for _ in 0..seconds * 4 {
        check_running(flag)?;
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    check_running(flag)
}

async fn transfer(
    downloads: &Transfers,
    dir: &Path,
    name: &str,
    url: &str,
    sha256: Option<&str>,
    flag: &Arc<AtomicU8>,
) -> Result<(), TransferError> {
    let mut delays = [2, 4, 8, 16, 32, 60].into_iter();
    loop {
        check_running(flag)?;
        crate::health::record("transfer-start", 0);
        match fetch(downloads, dir, name, url, sha256, flag).await {
            Err(TransferError::Network(message)) => {
                let Some(delay) = delays.next() else {
                    return Err(TransferError::Network(message));
                };
                let done = partial_len(dir, name);
                set(downloads, name, |d| {
                    d.done = done;
                    d.waiting = true;
                });
                crate::health::record("transfer-wait", delay);
                retry_delay(flag, delay).await?;
                set(downloads, name, |d| d.waiting = false);
            }
            result => return result,
        }
    }
}

/// Starts or resumes a download in the background; `models_downloads` reports progress.
#[tauri::command]
pub async fn models_download(
    app: tauri::AppHandle,
    state: State<'_, Models>,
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
        if dir.join(&name).exists() {
            return Err("A model with this name is already installed".into());
        }
        if map
            .get(&name)
            .is_some_and(|d| d.state == "running" || d.state == "checking")
        {
            return Ok(());
        }
        if dir.join(format!("{name}.part")).is_symlink() {
            return Err("The partial file is a symbolic link".into());
        }
        let done = partial_len(&dir, &name);
        let total = map.get(&name).map_or(0, |d| d.total);
        if let Some(old) = map.get(&name) {
            if done > 0 && !old.url.is_empty() && (old.url != url || old.sha256 != sha256) {
                return Err("A different download has this name. Cancel it first.".into());
            }
        }
        remember(
            &dir,
            &name,
            &Source {
                url: url.clone(),
                sha256: sha256.clone(),
                total,
            },
        )
        .map_err(|e| TransferError::disk(e).message())?;
        map.insert(
            name.clone(),
            Download {
                file: name.clone(),
                url: url.clone(),
                sha256: sha256.clone(),
                done,
                total,
                state: "running".into(),
                waiting: false,
                error: None,
                flag: flag.clone(),
            },
        );
    }
    let downloads = state.downloads.clone();
    tauri::async_runtime::spawn(async move {
        let result = transfer(&downloads, &dir, &name, &url, sha256.as_deref(), &flag).await;
        let mut map = match downloads.lock() {
            Ok(m) => m,
            Err(_) => return,
        };
        match result {
            Ok(()) => {
                map.remove(&name);
                forget(&dir, &name);
                crate::health::record("transfer-finished", 0);
            }
            Err(_) if flag.load(Ordering::SeqCst) == CANCEL => {
                map.remove(&name);
                let _ = std::fs::remove_file(dir.join(format!("{name}.part")));
                forget(&dir, &name);
                crate::health::record("transfer-cancelled", 0);
            }
            Err(e) => {
                if let Some(d) = map.get_mut(&name) {
                    d.done = partial_len(&dir, &name);
                    d.waiting = false;
                    let paused = flag.load(Ordering::SeqCst) == PAUSE;
                    if paused || matches!(e, TransferError::Space(_)) {
                        d.state = "paused".into();
                        crate::health::record("transfer-paused", 0);
                    } else {
                        d.state = "error".into();
                        crate::health::record("transfer-failed", 0);
                    }
                    if !paused {
                        d.error = Some(e.message());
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

/// A partial response must continue the exact prefix we have and run to EOF.
fn range_total(header: &str, have: u64, length: Option<u64>) -> Option<u64> {
    let (range, size) = header.strip_prefix("bytes ")?.split_once('/')?;
    let (first, last) = range.split_once('-')?;
    let total = size.parse::<u64>().ok()?;
    (have < total
        && first.parse::<u64>().ok()? == have
        && last.parse::<u64>().ok()? == total - 1
        && length.is_none_or(|n| n == total - have))
    .then_some(total)
}

fn check_running(flag: &AtomicU8) -> Result<(), String> {
    if flag.load(Ordering::SeqCst) == RUN {
        Ok(())
    } else {
        Err("stopped".into())
    }
}

/// Check pause and cancel while waiting for the network, even on a stalled connection.
async fn receive<T>(
    request: impl std::future::Future<Output = reqwest::Result<T>>,
    flag: &AtomicU8,
) -> Result<T, TransferError> {
    let mut request = std::pin::pin!(request);
    loop {
        check_running(flag)?;
        if let Ok(result) = tokio::time::timeout(Duration::from_millis(250), &mut request).await {
            return result.map_err(|e| {
                let e = e.without_url();
                if e.is_timeout() || e.is_connect() || e.is_body() || e.is_decode() {
                    TransferError::Network(e.to_string())
                } else {
                    TransferError::Other(e.to_string())
                }
            });
        }
    }
}

fn hash_prefix(path: &Path, flag: &AtomicU8) -> Result<Sha256, String> {
    let mut f = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        check_running(flag)?;
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            return Ok(h);
        }
        h.update(&buf[..n]);
    }
}

fn check_gguf(path: &Path) -> Result<(), String> {
    let mut magic = [0; 4];
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    // Magic, version and the two 64-bit counts must fit even in an empty header.
    if file.metadata().map_err(|e| e.to_string())?.len() < 24
        || file.read_exact(&mut magic).is_err()
        || &magic != b"GGUF"
    {
        return Err("This file is not a GGUF model".into());
    }
    Ok(())
}

async fn fetch(
    downloads: &Mutex<HashMap<String, Download>>,
    dir: &Path,
    name: &str,
    url: &str,
    sha256: Option<&str>,
    flag: &Arc<AtomicU8>,
) -> Result<(), TransferError> {
    let part = dir.join(format!("{name}.part"));
    let have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.get(url);
    if have > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
    }
    let mut res = receive(req.send(), flag).await?;
    if have > 0 && res.status() == reqwest::StatusCode::RANGE_NOT_SATISFIABLE {
        // An outdated or oversized partial must not trap Resume in a loop.
        res = receive(client.get(url).send(), flag).await?;
    }
    save_response(downloads, dir, name, res, sha256, flag, have).await
}

async fn save_response(
    downloads: &Mutex<HashMap<String, Download>>,
    dir: &Path,
    name: &str,
    mut res: reqwest::Response,
    sha256: Option<&str>,
    flag: &Arc<AtomicU8>,
    have: u64,
) -> Result<(), TransferError> {
    let part = dir.join(format!("{name}.part"));
    let (start, total) = match res.status() {
        reqwest::StatusCode::OK => (0, res.content_length().unwrap_or(0)),
        reqwest::StatusCode::PARTIAL_CONTENT => {
            let total = res
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| range_total(v, have, res.content_length()))
                .ok_or("The server returned the wrong part of the model")?;
            (have, total)
        }
        status if status.is_server_error() || matches!(status.as_u16(), 408 | 429) => {
            return Err(TransferError::Network(format!("Download failed: {status}")));
        }
        status => return Err(format!("Download failed: {status}").into()),
    };
    let needed = total.saturating_sub(start);
    if let Some(free) = free_space(dir) {
        if free < needed {
            return Err(TransferError::Space(needed - free));
        }
    }
    let source = {
        let entries = downloads.lock().map_err(|e| e.to_string())?;
        entries.get(name).filter(|d| d.total != total).map(|d| Source {
            url: d.url.clone(),
            sha256: d.sha256.clone(),
            total,
        })
    };
    if let Some(source) = source {
        remember(dir, name, &source).map_err(TransferError::disk)?;
    }
    let expected = sha256.filter(|s| !s.is_empty());
    set(downloads, name, |d| {
        d.total = total;
        d.done = start;
    });
    // Hash new bytes as they arrive. Only a resumed download reads existing bytes,
    // on a blocking worker so large models do not stall the async runtime.
    let mut hash = if expected.is_some() && start > 0 {
        set(downloads, name, |d| d.state = "checking".into());
        let path = part.clone();
        let stop = flag.clone();
        let h = tauri::async_runtime::spawn_blocking(move || hash_prefix(&path, &stop))
            .await
            .map_err(|e| e.to_string())??;
        set(downloads, name, |d| d.state = "running".into());
        h
    } else {
        Sha256::new()
    };
    check_running(flag)?;
    // A server can ignore Range. Keep the original until the whole replacement
    // has been validated, even on a disconnect, pause or checksum failure.
    let replacement = if have > 0 && start == 0 {
        Some(tempfile::NamedTempFile::new_in(dir).map_err(TransferError::disk)?)
    } else {
        None
    };
    let target = replacement.as_ref().map_or(part.as_path(), |tmp| tmp.path());
    let file = std::fs::OpenOptions::new()
        .create(true)
        .append(start > 0)
        .write(true)
        .truncate(start == 0)
        .open(target)
        .map_err(TransferError::disk)?;
    let mut out = std::io::BufWriter::with_capacity(256 * 1024, file);
    let mut done = start;
    let mut reported = start;
    while let Some(chunk) = receive(res.chunk(), flag).await? {
        out.write_all(&chunk).map_err(TransferError::disk)?;
        if expected.is_some() {
            hash.update(&chunk);
        }
        done += chunk.len() as u64;
        if done - reported >= 1024 * 1024 {
            set(downloads, name, |d| d.done = done);
            reported = done;
        }
    }
    out.flush().map_err(TransferError::disk)?;
    drop(out);
    check_running(flag)?;
    if done == 0 || (total != 0 && done != total) {
        return Err(TransferError::Network("Incomplete model download".into()));
    }
    if let Some(expected) = expected {
        if !format!("{:x}", hash.finalize()).eq_ignore_ascii_case(expected) {
            let _ = std::fs::remove_file(target);
            return Err("Checksum mismatch. Resume to retry the download.".into());
        }
    }
    if !is_speech_model(name) {
        if let Err(e) = check_gguf(target) {
            let _ = std::fs::remove_file(target);
            return Err(e.into());
        }
    }
    // Commit under the same lock as Cancel so a stopped transfer cannot install.
    let _map = downloads.lock().map_err(|e| e.to_string())?;
    check_running(flag)?;
    install(target, &dir.join(name))?;
    if replacement.is_some() {
        let _ = std::fs::remove_file(part);
    }
    Ok(())
}

/// Publish a complete file without ever replacing an installed (possibly loaded) model.
fn install(part: &Path, to: &Path) -> Result<(), String> {
    std::fs::hard_link(part, to).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => "A model with this name is already installed".into(),
        _ => e.to_string(),
    })?;
    let _ = std::fs::remove_file(part);
    Ok(())
}

#[tauri::command]
pub fn models_pause(state: State<Models>, file: String) -> Result<(), String> {
    let map = state.downloads.lock().map_err(|e| e.to_string())?;
    if let Some(d) = map.get(&file) {
        d.flag.fetch_max(PAUSE, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
pub fn models_cancel(
    app: tauri::AppHandle,
    state: State<Models>,
    file: String,
) -> Result<(), String> {
    let name = safe_name(&file)?;
    let dir = models_dir(&app)?;
    let part = dir.join(format!("{name}.part"));
    let mut map = state.downloads.lock().map_err(|e| e.to_string())?;
    if let Some(d) = map.get(name) {
        if d.state == "running" || d.state == "checking" {
            // Only the writer deletes the partial while its handle may still be open.
            d.flag.store(CANCEL, Ordering::SeqCst);
            return Ok(());
        }
    }
    map.remove(name);
    let _ = std::fs::remove_file(part);
    forget(&dir, name);
    crate::health::record("transfer-cancelled", 0);
    Ok(())
}

#[tauri::command]
pub async fn models_remove(
    app: tauri::AppHandle,
    state: State<'_, Models>,
    file: String,
) -> Result<(), String> {
    let name = safe_name(&file)?;
    for slot in [Slot::Chat, Slot::Search] {
        let mut server = slot.of(&state).process.lock().map_err(|e| e.to_string())?;
        if server.as_ref().is_some_and(|p| p.name == name) {
            *server = None;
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
    let dir = models_dir(&app)?;
    let to = dir.join(&name);
    tauri::async_runtime::spawn_blocking(move || {
        check_gguf(&from)?;
        if to.exists() {
            return Err("A model with this name is already installed".into());
        }
        let temp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
        std::fs::copy(from, temp.path()).map_err(|e| e.to_string())?;
        temp.persist_noclobber(to).map_err(|e| e.to_string())?;
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| e.to_string())??;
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

/// Reserve less for saved prompts under memory pressure. The active KV window
/// is separate. Sample only at a cold start, after the previous process exits.
fn cache_mib(available: u64, weights: u64) -> u32 {
    let spare = available.saturating_sub(weights) >> 20;
    match spare {
        0..=1024 => 0,
        1025..=2048 => 128,
        2049..=4096 => 256,
        _ => 512,
    }
}

/// Arguments for llama-server: this computer only, the model's own name as its id.
pub fn server_args(model: &Path, file: &str, context: u32, cache: u32) -> Vec<String> {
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
        // Bound saved prompts separately from the active context. The bundled
        // server otherwise allows another 8 GiB even on an 8 GiB laptop.
        "--cache-ram".into(),
        cache.to_string(),
        "--cache-prompt".into(),
        "--kv-unified".into(),
        "--no-webui".into(),
        "--offline".into(),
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
        "--no-webui".into(),
        "--offline".into(),
        "--sleep-idle-seconds".into(),
        "600".into(),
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
pub async fn models_start(
    app: tauri::AppHandle,
    file: String,
    context: u32,
) -> Result<u32, String> {
    start(app, Slot::Chat, file, context.clamp(2048, 262_144)).await
}

/// Starts the search server with the search model unless it already runs it.
#[tauri::command]
pub async fn models_search_start(app: tauri::AppHandle, file: String) -> Result<(), String> {
    start(app, Slot::Search, file, 8192).await.map(|_| ())
}

async fn start(
    app: tauri::AppHandle,
    slot: Slot,
    file: String,
    context: u32,
) -> Result<u32, String> {
    let state = app.state::<Models>();
    let server = slot.of(&state);
    let _starting = server.starting.lock().await;
    let (name, model) = runnable(&app, &file)?;
    if let Some((running, capacity)) = server.running()? {
        if running == name && capacity >= context {
            return Ok(capacity);
        }
    }
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|e| e.to_string())?;
    let port = slot.port();
    {
        let mut process = server.process.lock().map_err(|e| e.to_string())?;
        *process = None;
        // A service already answering on this port must never pass our readiness check.
        let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
        if std::net::TcpStream::connect_timeout(&address, Duration::from_millis(250)).is_ok() {
            return Err(format!(
                "Port {port} is in use. Close the other model server and retry."
            ));
        }
        let args = match slot {
            Slot::Chat => {
                let mut sys = sysinfo::System::new();
                sys.refresh_memory_specifics(sysinfo::MemoryRefreshKind::nothing().with_ram());
                let bytes = model.metadata().map_err(|e| e.to_string())?.len();
                server_args(
                    &model,
                    &name,
                    context,
                    cache_mib(sys.available_memory(), bytes),
                )
            }
            Slot::Search => search_args(&model, &name),
        };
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
        *process = Some(Process {
            name,
            child,
            context,
            ready: false,
        });
    }
    let url = format!("http://127.0.0.1:{port}/health");
    let deadline = Instant::now() + Duration::from_secs(120);
    let mut delay = Duration::from_millis(50);
    loop {
        let ready = client
            .get(&url)
            .send()
            .await
            .is_ok_and(|r| r.status().is_success());
        {
            let mut process = server.process.lock().map_err(|e| e.to_string())?;
            let Some(p) = process.as_mut() else {
                return Err("Model loading stopped".into());
            };
            if !matches!(p.child.try_wait(), Ok(None)) {
                *process = None;
                return Err("The model server stopped while loading the model".into());
            }
            if ready {
                p.ready = true;
                return Ok(context);
            }
            if Instant::now() >= deadline {
                *process = None;
                return Err("The model server did not start in time".into());
            }
        }
        tokio::time::sleep(delay).await;
        delay = (delay * 2).min(Duration::from_millis(500));
    }
}

#[tauri::command]
pub async fn models_stop(state: State<'_, Models>) -> Result<(), String> {
    *state.server.process.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

#[tauri::command]
pub fn models_running(state: State<Models>) -> Result<Option<String>, String> {
    Ok(state.server.running()?.map(|(file, _)| file))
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
        *models.server.process.lock().unwrap() = Some(Process {
            name: "chat.gguf".into(),
            child: chat,
            context: 16384,
            ready: false,
        });
        *models.search.process.lock().unwrap() = Some(Process {
            name: "search.gguf".into(),
            child: search,
            context: 8192,
            ready: false,
        });
        assert_eq!(models.server.running().unwrap(), None);
        models
            .server
            .process
            .lock()
            .unwrap()
            .as_mut()
            .unwrap()
            .ready = true;
        assert_eq!(
            models.server.running().unwrap(),
            Some(("chat.gguf".into(), 16384))
        );
        assert!(alive(a) && alive(b));
        models.stop_all();
        assert!(!alive(a) && !alive(b));
        assert!(models.server.process.lock().unwrap().is_none());
        assert!(models.search.process.lock().unwrap().is_none());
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
        let args = server_args(Path::new("/m/a.gguf"), "a.gguf", 8192, 128);
        let host = args.iter().position(|a| a == "--host").unwrap();
        assert_eq!(args[host + 1], "127.0.0.1");
        assert!(args.contains(&"8737".to_string()));
        assert!(args.windows(2).any(|a| a == ["--cache-ram", "128"]));
        assert!(args.contains(&"--cache-prompt".to_string()));
    }

    #[test]
    fn saved_prompts_use_only_spare_memory() {
        let gb = 1 << 30;
        assert_eq!(cache_mib(2 * gb, 3 * gb), 0);
        assert_eq!(cache_mib(5 * gb, 3 * gb), 128);
        assert_eq!(cache_mib(7 * gb, 3 * gb), 256);
        assert_eq!(cache_mib(16 * gb, 3 * gb), 512);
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

    const MODEL: &[u8] = b"GGUF012345678901234567890123456789";

    fn save(
        dir: &Path,
        body: &'static [u8],
        range: Option<&str>,
        hash: Option<&str>,
        flag: u8,
    ) -> Result<(), String> {
        let mut response = tauri::http::Response::builder();
        if let Some(header) = range {
            response = response.status(206).header("content-range", header);
        }
        let have = dir
            .join("test.gguf.part")
            .metadata()
            .map(|m| m.len())
            .unwrap_or(0);
        tauri::async_runtime::block_on(save_response(
            &Mutex::default(),
            dir,
            "test.gguf",
            response.body(body).unwrap().into(),
            hash,
            &Arc::new(AtomicU8::new(flag)),
            have,
        ))
        .map_err(TransferError::message)
    }

    #[test]
    fn resumed_download_checks_the_prefix_and_new_bytes_before_installing() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("test.gguf.part");
        let model = dir.path().join("test.gguf");
        std::fs::write(&part, &MODEL[..4]).unwrap();
        let hash = format!("{:x}", Sha256::digest(MODEL));
        save(
            dir.path(),
            &MODEL[4..],
            Some("bytes 4-33/34"),
            Some(&hash),
            RUN,
        )
        .unwrap();
        assert_eq!(std::fs::read(model).unwrap(), MODEL);
        assert!(!part.exists());
    }

    #[test]
    fn invalid_ranges_and_cancellation_preserve_the_partial() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("test.gguf.part");
        std::fs::write(&part, &MODEL[..4]).unwrap();
        for range in [
            "bytes 0-29/30",
            "bytes 4-33/35",
            "bytes 4-35/36",
            "bytes */34",
        ] {
            assert!(save(dir.path(), &MODEL[4..], Some(range), None, RUN).is_err());
        }
        assert!(save(dir.path(), MODEL, None, None, CANCEL).is_err());
        assert!(save(
            dir.path(),
            &MODEL[4..],
            Some("bytes 4-33/34"),
            Some("abc"),
            PAUSE
        )
        .is_err());
        assert_eq!(std::fs::read(part).unwrap(), b"GGUF");
        assert!(!dir.path().join("test.gguf").exists());
    }

    #[test]
    fn ignored_range_restarts_cleanly_and_never_overwrites_an_installed_file() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("test.gguf.part");
        let model = dir.path().join("test.gguf");
        std::fs::write(&part, b"wrong prefix").unwrap();
        save(dir.path(), MODEL, None, None, RUN).unwrap();
        assert!(!part.exists());
        std::fs::write(&part, b"replacement").unwrap();
        assert!(install(&part, &model).is_err());
        assert_eq!(std::fs::read(model).unwrap(), MODEL);
    }

    #[test]
    fn neither_a_bad_checksum_nor_an_html_error_page_becomes_a_model() {
        let dir = tempfile::tempdir().unwrap();
        assert!(save(dir.path(), MODEL, None, Some("wrong"), RUN).is_err());
        assert!(save(dir.path(), b"<html>File missing</html>", None, None, RUN).is_err());
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[test]
    fn restart_recovers_legacy_and_custom_downloads_without_starting_them() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path();
        let source = Source {
            url: "https://huggingface.co/org/model/resolve/main/test.gguf".into(),
            sha256: Some(format!("{:x}", Sha256::digest(MODEL))),
            total: MODEL.len() as u64,
        };
        remember(path, "test.gguf", &source).unwrap();
        std::fs::write(path.join("test.gguf.part"), &MODEL[..21]).unwrap();
        std::fs::write(path.join("legacy.gguf.part"), b"GGUF").unwrap();
        std::fs::write(path.join("legacy.gguf.part.json"), b"{").unwrap();
        std::fs::write(path.join("other.part"), b"ignore").unwrap();
        let map = recovered(path);
        assert_eq!(map.len(), 2);
        let d = &map["test.gguf"];
        assert_eq!((d.done, d.total), (21, 34));
        assert_eq!(d.url, source.url);
        assert_eq!(d.sha256, source.sha256);
        assert_eq!(d.state, "paused");
        assert!(map["legacy.gguf"].url.is_empty());
        std::fs::write(path.join("test.gguf"), MODEL).unwrap();
        assert!(!recovered(path).contains_key("test.gguf"));
    }

    #[test]
    fn full_response_failing_validation_keeps_the_previous_prefix() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("test.gguf.part");
        std::fs::write(&part, &MODEL[..12]).unwrap();
        assert!(save(dir.path(), MODEL, None, Some("bad"), RUN).is_err());
        assert_eq!(std::fs::read(&part).unwrap(), &MODEL[..12]);
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn disconnect_at_63_percent_retries_only_the_remaining_bytes() {
        use std::io::{BufRead, BufReader};
        use std::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/model", listener.local_addr().unwrap());
        let mut bytes = [b'x'; 100];
        bytes[..4].copy_from_slice(b"GGUF");
        let server = std::thread::spawn(move || {
            for attempt in 0..2 {
                let (mut stream, _) = listener.accept().unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
                let headers: Vec<_> = BufReader::new(&stream)
                    .lines()
                    .map_while(Result::ok)
                    .take_while(|l| !l.is_empty())
                    .map(|l| l.to_ascii_lowercase())
                    .collect();
                if attempt == 0 {
                    stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\nConnection: close\r\n\r\n").unwrap();
                    stream.write_all(&bytes[..63]).unwrap();
                } else {
                    assert!(headers.iter().any(|l| l == "range: bytes=63-"));
                    stream.write_all(b"HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 63-99/100\r\nContent-Length: 37\r\nConnection: close\r\n\r\n").unwrap();
                    stream.write_all(&bytes[63..]).unwrap();
                }
            }
        });
        let dir = tempfile::tempdir().unwrap();
        let hash = format!("{:x}", Sha256::digest(bytes));
        tauri::async_runtime::block_on(async {
            tokio::time::timeout(
                Duration::from_secs(15),
                transfer(
                    &Mutex::default(),
                    dir.path(),
                    "test.gguf",
                    &url,
                    Some(&hash),
                    &Arc::new(AtomicU8::new(RUN)),
                ),
            )
            .await
            .unwrap()
            .unwrap();
        });
        server.join().unwrap();
        assert_eq!(std::fs::read(dir.path().join("test.gguf")).unwrap(), bytes);
    }

    #[test]
    fn repeated_pause_and_resume_keep_the_prefix() {
        let dir = tempfile::tempdir().unwrap();
        let part = dir.path().join("test.gguf.part");
        std::fs::write(&part, &MODEL[..21]).unwrap();
        for _ in 0..5 {
            assert!(save(dir.path(), &MODEL[21..], Some("bytes 21-33/34"), None, PAUSE).is_err());
            assert_eq!(std::fs::read(&part).unwrap(), &MODEL[..21]);
        }
        save(dir.path(), &MODEL[21..], Some("bytes 21-33/34"), None, RUN).unwrap();
        assert_eq!(std::fs::read(dir.path().join("test.gguf")).unwrap(), MODEL);
    }

    #[test]
    fn hashes_files_as_hex() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("a.gguf");
        std::fs::write(&p, b"abc").unwrap();
        assert_eq!(
            format!(
                "{:x}",
                hash_prefix(&p, &AtomicU8::new(RUN)).unwrap().finalize()
            ),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }
}
