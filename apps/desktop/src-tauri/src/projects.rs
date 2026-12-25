//! The list of vaults this computer knows about, kept in the app's data folder. Only folders
//! listed here can be read or written by the vault commands.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct KnownVault {
    pub path: String,
    #[serde(rename = "openedAt")]
    pub opened_at: String,
}

pub fn load(file: &Path) -> Vec<KnownVault> {
    fs::read_to_string(file)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

pub fn save(file: &Path, list: &[KnownVault]) -> Result<(), String> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    let tmp = file.with_extension("json.tmp");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(tmp, file).map_err(|e| e.to_string())
}

pub fn add(list: &mut Vec<KnownVault>, path: &str, now: &str) {
    list.retain(|v| v.path != path);
    list.insert(
        0,
        KnownVault {
            path: path.to_string(),
            opened_at: now.to_string(),
        },
    );
}

pub fn is_known(list: &[KnownVault], root: &str) -> bool {
    let want = Path::new(root);
    list.iter().any(|v| Path::new(&v.path) == want)
}

/// A project title made safe as a folder name.
pub fn folder_name(title: &str) -> String {
    let safe: String = title
        .chars()
        .map(|c| {
            if "\\/:*?\"<>|".contains(c) || c.is_control() {
                ' '
            } else {
                c
            }
        })
        .collect::<String>()
        .trim()
        .trim_start_matches('.')
        .to_string();
    if safe.is_empty() {
        "Untitled".to_string()
    } else {
        safe
    }
}

/// The first folder for `name` in `parent` that does not exist yet: "Name", then "Name 2"…
pub fn free_dir(parent: &Path, name: &str) -> PathBuf {
    let mut dir = parent.join(name);
    let mut n = 2;
    while dir.exists() {
        dir = parent.join(format!("{name} {n}"));
        n += 1;
    }
    dir
}

/// A path as the writer reads it, with their home folder shortened to `~`.
pub fn display(path: &Path, home: Option<&Path>) -> String {
    match home.and_then(|h| path.strip_prefix(h).ok()) {
        Some(rest) if rest.as_os_str().is_empty() => "~".to_string(),
        Some(rest) => format!("~{}{}", std::path::MAIN_SEPARATOR, rest.display()),
        None => path.display().to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adds_most_recent_first_without_duplicates() {
        let mut l = vec![];
        add(&mut l, "/a", "1");
        add(&mut l, "/b", "2");
        add(&mut l, "/a", "3");
        assert_eq!(
            l.iter().map(|v| v.path.as_str()).collect::<Vec<_>>(),
            vec!["/a", "/b"]
        );
        assert!(is_known(&l, "/b"));
        assert!(!is_known(&l, "/c"));
    }

    #[test]
    fn saves_and_loads() {
        let dir = tempfile::tempdir().unwrap();
        let f = dir.path().join("projects.json");
        assert!(load(&f).is_empty());
        let mut l = vec![];
        add(&mut l, "/a", "1");
        save(&f, &l).unwrap();
        assert_eq!(load(&f), l);
    }

    #[test]
    fn makes_titles_safe_folder_names() {
        assert_eq!(folder_name("Act 1: The tide"), "Act 1  The tide");
        assert_eq!(folder_name(" .hidden"), "hidden");
        assert_eq!(folder_name("///"), "Untitled");
    }

    #[test]
    fn numbers_taken_folders() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(free_dir(dir.path(), "Test"), dir.path().join("Test"));
        fs::create_dir(dir.path().join("Test")).unwrap();
        fs::create_dir(dir.path().join("Test 2")).unwrap();
        assert_eq!(free_dir(dir.path(), "Test"), dir.path().join("Test 3"));
    }

    #[test]
    fn shortens_the_home_folder() {
        let home = Path::new("/Users/ana");
        let sep = std::path::MAIN_SEPARATOR;
        assert_eq!(
            display(&home.join("Documents"), Some(home)),
            format!("~{sep}Documents")
        );
        assert_eq!(display(Path::new("/Volumes/X"), Some(home)), "/Volumes/X");
        assert_eq!(display(Path::new("/Volumes/X"), None), "/Volumes/X");
    }
}
