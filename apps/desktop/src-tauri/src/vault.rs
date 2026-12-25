//! Vault file access for the desktop app. Every path is relative to a vault root the writer
//! opened or created, and may not leave it. Writes are atomic: temp file, fsync, rename.

use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::UNIX_EPOCH;

#[derive(Debug, Serialize, PartialEq)]
pub struct Entry {
    pub name: String,
    pub kind: &'static str,
    pub mtime: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
}

/// Joins `rel` onto `root`, refusing absolute paths and any `..` that would leave the vault.
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel);
    let mut out = root.to_path_buf();
    for c in rel_path.components() {
        match c {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            _ => return Err(format!("Path leaves the vault: {rel}")),
        }
    }
    Ok(out)
}

pub fn list(root: &Path, dir: &str) -> Result<Vec<Entry>, String> {
    let path = resolve(root, dir)?;
    let read = match fs::read_dir(&path) {
        Ok(r) => r,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.to_string()),
    };
    let mut entries = vec![];
    for item in read {
        let item = item.map_err(|e| e.to_string())?;
        let meta = item.metadata().map_err(|e| e.to_string())?;
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        entries.push(Entry {
            name: item.file_name().to_string_lossy().into_owned(),
            kind: if meta.is_dir() { "dir" } else { "file" },
            mtime,
            size: if meta.is_dir() {
                None
            } else {
                Some(meta.len())
            },
        });
    }
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(entries)
}

pub fn read(root: &Path, rel: &str) -> Result<String, String> {
    fs::read_to_string(resolve(root, rel)?).map_err(|e| format!("{rel}: {e}"))
}

pub fn read_bytes(root: &Path, rel: &str) -> Result<Vec<u8>, String> {
    fs::read(resolve(root, rel)?).map_err(|e| format!("{rel}: {e}"))
}

/// Writes atomically: a crash leaves either the old file or the new one, never half of it.
pub fn write(root: &Path, rel: &str, text: &str) -> Result<(), String> {
    write_bytes(root, rel, text.as_bytes())
}

pub fn write_bytes(root: &Path, rel: &str, data: &[u8]) -> Result<(), String> {
    let mut path = resolve(root, rel)?;
    // A file the writer linked into the vault: the file it points to is written, not the link
    // replaced by a copy that would leave the original behind.
    if fs::symlink_metadata(&path).is_ok_and(|m| m.file_type().is_symlink()) {
        if let Ok(target) = fs::canonicalize(&path) {
            path = target;
        }
    }
    let dir = path.parent().ok_or("No parent directory")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let name = path.file_name().ok_or("No file name")?.to_string_lossy();
    // Its own temp file per write: two writers of the same file (two windows, the CLI) never
    // write into one temp file together.
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = dir.join(format!(".{name}.{}-{seq}.shiro-tmp", std::process::id()));
    let written = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
        fs::rename(&tmp, &path)
    })();
    if let Err(e) = written {
        // Disk full or no permission: the file stays as it was, and no temp file is left.
        let _ = fs::remove_file(&tmp);
        return Err(format!("{rel}: {e}"));
    }
    // The rename itself is kept through a power cut once the folder is synced too. Only for the
    // writer's own files: Shiro's caches are written several times a second while typing.
    if !rel.starts_with(".shiro/") {
        if let Ok(d) = fs::File::open(dir) {
            let _ = d.sync_all();
        }
    }
    Ok(())
}

pub fn exists(root: &Path, rel: &str) -> Result<bool, String> {
    Ok(resolve(root, rel)?.exists())
}

pub fn mkdir(root: &Path, rel: &str) -> Result<(), String> {
    fs::create_dir_all(resolve(root, rel)?).map_err(|e| e.to_string())
}

/// Renames or moves a file or folder. Never over something already there, which the system
/// rename would erase without a word.
pub fn rename(root: &Path, from: &str, to: &str) -> Result<(), String> {
    let from_path = resolve(root, from)?;
    let to_path = resolve(root, to)?;
    if fs::symlink_metadata(&to_path).is_ok() && !same_file(&from_path, &to_path) {
        return Err(format!("Already exists: {to}"));
    }
    if let Some(parent) = to_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(from_path, to_path).map_err(|e| e.to_string())
}

/// The same file under two names, as a change of case only is on macOS and Windows.
fn same_file(a: &Path, b: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        match (fs::symlink_metadata(a), fs::symlink_metadata(b)) {
            (Ok(x), Ok(y)) => x.dev() == y.dev() && x.ino() == y.ino(),
            _ => false,
        }
    }
    #[cfg(not(unix))]
    {
        match (fs::canonicalize(a), fs::canonicalize(b)) {
            (Ok(x), Ok(y)) => {
                x.to_string_lossy().to_lowercase() == y.to_string_lossy().to_lowercase()
            }
            _ => false,
        }
    }
}

pub fn remove(root: &Path, rel: &str) -> Result<(), String> {
    let path = resolve(root, rel)?;
    if path == root {
        return Err("Refusing to remove the vault itself".into());
    }
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| e.to_string())
    } else if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_paths_outside_the_vault() {
        let root = Path::new("/vault");
        assert!(resolve(root, "../etc/passwd").is_err());
        assert!(resolve(root, "/etc/passwd").is_err());
        assert!(resolve(root, "Manuscript/../../x").is_err());
        assert_eq!(
            resolve(root, "Manuscript/01 A.md").unwrap(),
            Path::new("/vault/Manuscript/01 A.md")
        );
    }

    #[test]
    fn writes_atomically_and_lists() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        write(root, "Manuscript/01 A.md", "one").unwrap();
        write(root, "Manuscript/01 A.md", "two").unwrap();
        assert_eq!(read(root, "Manuscript/01 A.md").unwrap(), "two");
        let entries = list(root, "Manuscript").unwrap();
        assert_eq!(entries.len(), 1, "no temp file is left behind");
        assert_eq!(entries[0].name, "01 A.md");
        assert_eq!(list(root, "Missing").unwrap(), vec![]);
    }

    #[test]
    fn renames_and_removes() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        write(root, "a/x.md", "x").unwrap();
        rename(root, "a", "b/c").unwrap();
        assert!(exists(root, "b/c/x.md").unwrap());
        remove(root, "b").unwrap();
        assert!(!exists(root, "b").unwrap());
        assert!(remove(root, "").is_err());
    }

    #[test]
    fn never_renames_over_a_file() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        write(root, ".trash/x.md", "trashed before").unwrap();
        write(root, "x.md", "trashed now").unwrap();
        assert!(rename(root, "x.md", ".trash/x.md").is_err());
        assert_eq!(read(root, ".trash/x.md").unwrap(), "trashed before");
        assert_eq!(read(root, "x.md").unwrap(), "trashed now");
    }

    #[cfg(unix)]
    #[test]
    fn writes_through_a_link_to_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let target = outside.path().join("real.md");
        fs::write(&target, "old").unwrap();
        std::os::unix::fs::symlink(&target, dir.path().join("linked.md")).unwrap();
        write(dir.path(), "linked.md", "new").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "new");
        assert!(fs::symlink_metadata(dir.path().join("linked.md"))
            .unwrap()
            .file_type()
            .is_symlink());
    }
}
