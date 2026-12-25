//! Import sources and exported files. The writer picks a folder or file to import in a native
//! dialog; only that pick can be read, and only while this run of the app lasts. Exports are
//! written where the writer chooses in a save dialog.

use crate::vault;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::State;
use tauri_plugin_dialog::DialogExt;

/// Picked import sources by token.
#[derive(Default)]
pub struct Picks(pub Mutex<HashMap<String, PathBuf>>);

#[derive(Serialize)]
pub struct Picked {
    pub token: String,
    pub name: String,
    pub files: Vec<String>,
}

/// More files than any book project holds; a pick beyond it is refused rather than read.
const MAX_FILES: usize = 50_000;

/// Every file under `root`, as POSIX paths relative to it. Hidden files are skipped.
/// Hidden names a Shiro project keeps its own files under (its settings and history, a folder's
/// id, the trash's log), read so a Shiro project imports whole. Other hidden files stay out.
const SHIRO_HIDDEN: [&str; 4] = [".shiro", ".folder.json", ".trash", ".log.json"];

pub fn walk(root: &Path) -> Result<Vec<String>, String> {
    let mut out = vec![];
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for item in std::fs::read_dir(&dir).map_err(|e| e.to_string())? {
            let item = item.map_err(|e| e.to_string())?;
            let name = item.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') && !SHIRO_HIDDEN.contains(&name.as_str()) {
                continue;
            }
            let path = item.path();
            if path.is_dir() {
                stack.push(path);
            } else if let Ok(rel) = path.strip_prefix(root) {
                out.push(rel.to_string_lossy().replace('\\', "/"));
                if out.len() > MAX_FILES {
                    return Err("This folder holds too many files to import".into());
                }
            }
        }
    }
    out.sort();
    Ok(out)
}

/// Asks for a folder (a Scrivener project, a Markdown folder) or a file (Word, text).
#[tauri::command]
pub async fn import_pick(
    app: tauri::AppHandle,
    picks: State<'_, Picks>,
    kind: String,
) -> Result<Option<Picked>, String> {
    let dialog = app.dialog().file();
    let picked = if kind == "folder" {
        dialog.blocking_pick_folder()
    } else {
        dialog
            .add_filter(
                "Shiro, Word, Scrivener, Novelcrafter, Markdown, text, Fountain or Final Draft",
                &[
                    "zip", "docx", "scrivx", "md", "markdown", "txt", "fountain", "spmd", "fdx",
                ],
            )
            .blocking_pick_file()
    };
    let Some(picked) = picked else {
        return Ok(None);
    };
    let mut path = picked.into_path().map_err(|e| e.to_string())?;
    // Picking the .scrivx inside a Scrivener project imports the whole project.
    if path.extension().is_some_and(|e| e == "scrivx") {
        if let Some(parent) = path.parent() {
            path = parent.to_path_buf();
        }
    }
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let (root, files) = if path.is_dir() {
        let files = walk(&path)?;
        (path, files)
    } else {
        let parent = path.parent().map(Path::to_path_buf).unwrap_or_default();
        (parent, vec![name.clone()])
    };
    let token = format!("{:x}", rand_token());
    picks
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .insert(token.clone(), root);
    Ok(Some(Picked { token, name, files }))
}

/// Reads one file of a picked source.
#[tauri::command]
pub fn import_read(
    picks: State<'_, Picks>,
    token: String,
    path: String,
) -> Result<tauri::ipc::Response, String> {
    let root = picks
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .get(&token)
        .cloned()
        .ok_or("This import is no longer open")?;
    Ok(tauri::ipc::Response::new(vault::read_bytes(&root, &path)?))
}

/// Forgets a picked source once the import is done.
#[tauri::command]
pub fn import_done(picks: State<'_, Picks>, token: String) -> Result<(), String> {
    picks.0.lock().map_err(|e| e.to_string())?.remove(&token);
    Ok(())
}

/// Saves an exported file where the writer chooses. The body is the raw bytes; the suggested
/// name comes in a header, percent-encoded. Returns the path, or nothing when cancelled.
#[tauri::command]
pub async fn export_save(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<Option<String>, String> {
    let name = request
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .map(crate::percent_decode)
        .transpose()?
        .unwrap_or_else(|| "Export".into());
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("Expected raw bytes".into());
    };
    let ext = Path::new(&name)
        .extension()
        .map(|e| e.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut dialog = app.dialog().file().set_file_name(&name);
    if !ext.is_empty() {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext.as_str()]);
    }
    let Some(picked) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let tmp = path.with_extension(format!("{ext}.shiro-tmp"));
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Saves a folder of text files (a skill) where the writer chooses: they pick the parent folder and
/// the folder is created inside it. File names may not leave the folder. Returns the folder's path,
/// or nothing when cancelled.
#[tauri::command]
pub async fn export_folder(
    app: tauri::AppHandle,
    name: String,
    files: std::collections::BTreeMap<String, String>,
) -> Result<Option<String>, String> {
    let safe =
        |n: &str| !n.is_empty() && !n.contains('/') && !n.contains('\\') && n != "." && n != "..";
    if !safe(&name) || !files.keys().all(|f| safe(f)) {
        return Err("Bad file name".into());
    }
    let Some(picked) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let dir = picked.into_path().map_err(|e| e.to_string())?.join(&name);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for (file, text) in &files {
        std::fs::write(dir.join(file), text).map_err(|e| e.to_string())?;
    }
    Ok(Some(dir.to_string_lossy().into_owned()))
}

fn rand_token() -> u128 {
    use std::time::{SystemTime, UNIX_EPOCH};
    let t = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let addr = &t as *const u128 as usize as u128;
    t ^ (addr << 64) ^ (std::process::id() as u128) << 32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn walks_a_folder_skipping_hidden_files() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("Book.scriv");
        std::fs::create_dir_all(root.join("Files/Data/A")).unwrap();
        std::fs::write(root.join("Book.scrivx"), "<x/>").unwrap();
        std::fs::write(root.join("Files/Data/A/content.rtf"), "{\\rtf1}").unwrap();
        std::fs::write(root.join(".DS_Store"), "").unwrap();
        assert_eq!(
            walk(&root).unwrap(),
            vec![
                "Book.scrivx".to_string(),
                "Files/Data/A/content.rtf".to_string()
            ]
        );
    }

    #[test]
    fn walks_a_shiro_project_keeping_its_own_hidden_files() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("Low Water");
        std::fs::create_dir_all(root.join(".shiro")).unwrap();
        std::fs::create_dir_all(root.join("Manuscript/01 One")).unwrap();
        std::fs::create_dir_all(root.join(".git")).unwrap();
        std::fs::write(root.join(".shiro/project.json"), "{}").unwrap();
        std::fs::write(root.join("Manuscript/01 One/.folder.json"), "{}").unwrap();
        std::fs::write(root.join(".git/HEAD"), "").unwrap();
        std::fs::write(root.join(".DS_Store"), "").unwrap();
        assert_eq!(
            walk(&root).unwrap(),
            vec![
                ".shiro/project.json".to_string(),
                "Manuscript/01 One/.folder.json".to_string()
            ]
        );
    }
}
