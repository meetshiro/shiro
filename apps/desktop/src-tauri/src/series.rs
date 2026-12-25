//! Series and universes on disk. A series is a folder holding its books and the shared World,
//! marked by `.shiro/series.json`; a universe holds series the same way. Rust lets the app reach a
//! series folder only when it holds a project the writer opened, so picking one book never opens
//! the rest of the disk.

use std::fs;
use std::path::{Path, PathBuf};

pub fn is_group(p: &Path) -> bool {
    p.join(".shiro").join("series.json").is_file()
}

/// Series, then universe, that hold this vault: each one a folder marked as a group.
pub fn groups_of(vault: &Path) -> Vec<PathBuf> {
    let mut out = vec![];
    let mut cur = vault.parent();
    while let Some(g) = cur {
        if out.len() == 2 || !is_group(g) {
            break;
        }
        out.push(g.to_path_buf());
        cur = g.parent();
    }
    out
}

/// True when `p` is reachable: a known vault, or a group (or a book or series inside a group)
/// that holds a known vault no more than two levels down.
pub fn allowed(known: &[PathBuf], p: &Path) -> bool {
    if known.iter().any(|k| k == p) {
        return true;
    }
    let holds_known = |g: &Path| {
        known.iter().any(|k| {
            k.strip_prefix(g)
                .map(|rest| rest.components().count() <= 2 && rest.components().count() > 0)
                .unwrap_or(false)
                && groups_of(k).iter().any(|x| x == g)
        })
    };
    if is_group(p) && holds_known(p) {
        return true;
    }
    groups_of(p).iter().any(|g| holds_known(g))
}

pub fn safe_name(name: &str) -> String {
    let s: String = name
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
    if s.is_empty() {
        "Untitled".into()
    } else {
        s
    }
}

pub fn free_dir(parent: &Path, name: &str) -> PathBuf {
    let mut dir = parent.join(name);
    let mut n = 2;
    while dir.exists() {
        dir = parent.join(format!("{name} {n}"));
        n += 1;
    }
    dir
}

/// Turns a standalone book into book 1 of a new series: a folder named after the series is made
/// beside the book, the book moves into it, and the book's World (or Research) becomes the
/// series World, with the custom kinds it uses. Returns the series folder and the book's new
/// path.
pub fn create(book: &Path, name: &str, series_json: &str) -> Result<(PathBuf, PathBuf), String> {
    let parent = book.parent().ok_or("The book has no parent folder")?;
    let group = free_dir(parent, &safe_name(name));
    fs::create_dir_all(group.join(".shiro")).map_err(|e| e.to_string())?;
    let book_name = book.file_name().ok_or("No folder name")?;
    let moved = group.join(book_name);
    fs::rename(book, &moved).map_err(|e| e.to_string())?;
    // The World, Research and the custom kinds they use go up to the series. The rest of the
    // book's `.shiro/` (its settings, ledger, history) stays with the book.
    for shared in ["World", "Research", ".shiro/kinds"] {
        let from = moved.join(shared);
        if from.is_dir() {
            fs::rename(&from, group.join(shared)).map_err(|e| e.to_string())?;
        }
    }
    crate::vault::write(&group, ".shiro/series.json", series_json)?;
    Ok((group, moved))
}

/// Makes a new, empty book folder inside a series.
pub fn add_book(group: &Path, title: &str) -> Result<PathBuf, String> {
    if !is_group(group) {
        return Err("Not a series folder".into());
    }
    let dir = free_dir(group, &safe_name(title));
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Moves a standalone book into a series, at its end: the book's folder goes inside the series'
/// (a free name beside `folder` on a clash), and its World, Research and custom kinds, already
/// merged into the series' by the app, are dropped. Returns the book's new path.
pub fn join(group: &Path, book: &Path, folder: &str) -> Result<PathBuf, String> {
    if !is_group(group) {
        return Err("Not a series folder".into());
    }
    if !groups_of(book).is_empty() {
        return Err("This book is already in a series".into());
    }
    if group.starts_with(book) {
        return Err("A series cannot go inside one of its books".into());
    }
    let moved = free_dir(group, &safe_name(folder));
    fs::rename(book, &moved).map_err(|e| e.to_string())?;
    for shared in ["World", "Research", ".shiro/kinds"] {
        let dir = moved.join(shared);
        if dir.is_dir() {
            fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
        }
    }
    Ok(moved)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn makes_a_series_around_a_book_and_allows_only_what_it_holds() {
        let dir = tempfile::tempdir().unwrap();
        let book = dir.path().join("Salt and Silence");
        fs::create_dir_all(book.join("World/Characters")).unwrap();
        fs::write(book.join("World/Characters/Mara.md"), "x").unwrap();
        fs::create_dir_all(book.join(".shiro/kinds")).unwrap();
        fs::write(
            book.join(".shiro/kinds/faction.md"),
            "---\nname: Faction\n---\n",
        )
        .unwrap();
        fs::write(book.join(".shiro/project.json"), "{}").unwrap();
        let (group, moved) = create(&book, "The Tide Keepers", "{}").unwrap();
        assert!(is_group(&group));
        assert!(group.join("World/Characters/Mara.md").is_file());
        assert!(!moved.join("World").exists());
        // The custom kinds the World uses go up with it; the book keeps its own settings.
        assert!(group.join(".shiro/kinds/faction.md").is_file());
        assert!(!moved.join(".shiro/kinds").exists());
        assert!(moved.join(".shiro/project.json").is_file());
        assert_eq!(groups_of(&moved), vec![group.clone()]);

        let known = vec![moved.clone()];
        let other = add_book(&group, "Book 3").unwrap();
        assert!(allowed(&known, &moved));
        assert!(allowed(&known, &group));
        assert!(allowed(&known, &other));
        assert!(
            !allowed(&known, dir.path()),
            "the folder around the series stays closed"
        );
        assert!(
            !allowed(&[], &group),
            "a series with no opened book stays closed"
        );
    }

    #[test]
    fn moves_a_book_into_a_series_and_drops_its_merged_world() {
        let dir = tempfile::tempdir().unwrap();
        let first = dir.path().join("Salt and Silence");
        fs::create_dir_all(first.join(".shiro")).unwrap();
        let (group, moved) = create(&first, "The Tide Keepers", "{}").unwrap();
        // A book already in the series, with the folder name the joining one wants.
        fs::create_dir_all(group.join("Low Water")).unwrap();

        let book = dir.path().join("Low Water");
        fs::create_dir_all(book.join("World/Characters")).unwrap();
        fs::write(book.join("World/Characters/Mara.md"), "x").unwrap();
        fs::create_dir_all(book.join(".shiro/kinds")).unwrap();
        fs::write(book.join(".shiro/kinds/ship.md"), "x").unwrap();
        fs::write(book.join(".shiro/project.json"), "{}").unwrap();
        fs::create_dir_all(book.join("Manuscript")).unwrap();
        fs::write(book.join("Manuscript/01 Arrival.md"), "The tide.").unwrap();

        let joined = join(&group, &book, "Low Water").unwrap();
        assert_eq!(joined, group.join("Low Water 2"));
        assert!(!book.exists());
        assert!(joined.join("Manuscript/01 Arrival.md").is_file());
        assert!(joined.join(".shiro/project.json").is_file());
        assert!(!joined.join("World").exists());
        assert!(!joined.join(".shiro/kinds").exists());
        assert!(moved.is_dir(), "the other books stay");
        assert!(group.join("Low Water").is_dir());
        assert_eq!(groups_of(&joined), vec![group.clone()]);
        assert!(allowed(std::slice::from_ref(&joined), &joined));
        assert!(allowed(std::slice::from_ref(&joined), &group));

        assert!(
            join(&group, &joined, "Again").is_err(),
            "a book in a series stays in it"
        );
    }
}
