//! Automatic backups of local vaults. Each vault is zipped when it opens, when it closes and every
//! few minutes while it is open, into a folder the writer chooses (an external drive, a Dropbox or
//! Drive folder). A copy is made only when something changed; the newest copies are kept, plus one
//! a day for the month before, so an old mistake can still be undone. Restoring never overwrites
//! a vault: the copy comes back as a new project beside the others.

use crate::{projects, vault};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::io::{Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Copies kept by default, and the minutes between backups of an open vault.
pub const DEFAULT_KEEP: u32 = 20;
pub const DEFAULT_EVERY: u32 = 15;
/// Beyond the newest copies, the last copy of each of this many earlier days is kept.
pub const DAILY: usize = 30;
/// The file in each project's backup folder that says which project it holds.
pub const MARKER: &str = ".shiro-backup.json";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub enabled: bool,
    /// The folder the writer chose; the app's own Backups folder when unset.
    pub folder: Option<String>,
    pub keep: u32,
    /// Minutes between backups while a project is open.
    pub every: u32,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            enabled: true,
            folder: None,
            keep: DEFAULT_KEEP,
            every: DEFAULT_EVERY,
        }
    }
}

/// The last backup of one vault, and the last failure if it came after it.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Status {
    pub at: Option<String>,
    pub file: Option<String>,
    /// `folder` (the backup folder cannot be reached) or `write`, with the system's words.
    pub error: Option<String>,
    pub detail: Option<String>,
    pub error_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fingerprint: Option<String>,
}

pub fn load<T: Default + for<'a> Deserialize<'a>>(file: &Path) -> T {
    fs::read_to_string(file)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

/// Written whole, then moved in place, so a crash never leaves half a file.
pub fn save<T: Serialize>(file: &Path, value: &T) -> Result<(), String> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    let tmp = file.with_extension("json.tmp");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(tmp, file).map_err(|e| e.to_string())
}

/// A failure the settings can explain: a code for the interface and the system's own words.
#[derive(Debug, PartialEq)]
pub struct Failure {
    pub code: &'static str,
    pub detail: String,
}

impl Failure {
    fn write(e: impl ToString) -> Self {
        Failure {
            code: "write",
            detail: e.to_string(),
        }
    }
}

/// True for files a backup leaves out: Shiro's cache, the search index (rebuilt from the text)
/// and temp files, and the system's litter.
fn skipped(rel: &str) -> bool {
    let name = rel.rsplit('/').next().unwrap_or(rel);
    rel == ".shiro/cache"
        || rel.starts_with(".shiro/cache/")
        || rel == ".shiro/index"
        || rel.starts_with(".shiro/index/")
        || name.ends_with(".shiro-tmp")
        || name == ".DS_Store"
        || name == "Thumbs.db"
}

/// Every file of a vault to back up, as sorted POSIX paths, without anything under `exclude`
/// (the backup folder, should the writer have put it inside the vault). Folder links are not
/// followed, so a link back up the tree cannot loop.
pub fn files(root: &Path, exclude: Option<&Path>) -> Result<Vec<String>, String> {
    let mut out = vec![];
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for item in fs::read_dir(&dir).map_err(|e| e.to_string())? {
            let item = item.map_err(|e| e.to_string())?;
            let path = item.path();
            if exclude.is_some_and(|x| path == x) {
                continue;
            }
            let Ok(rel) = path.strip_prefix(root) else {
                continue;
            };
            let rel = rel.to_string_lossy().replace('\\', "/");
            if skipped(&rel) {
                continue;
            }
            let kind = item.file_type().map_err(|e| e.to_string())?;
            if kind.is_dir() {
                stack.push(path);
            } else if kind.is_file() || (kind.is_symlink() && path.is_file()) {
                out.push(rel);
            }
        }
    }
    out.sort();
    Ok(out)
}

/// What a book in a series shares with the series' other books. The series keeps these one
/// folder up from the book (series.rs `create`).
const SHARED: [&str; 3] = ["World", "Research", ".shiro/kinds"];

/// The files of a book's series (then of its universe) that the book uses, each with where it
/// lies on disk and its path in the copy: the place it has in a book that is in no series. A copy
/// of a book in a series is then a whole book, with its characters, places and research. A file
/// the book has itself at that path stays the one in the copy.
fn shared_files(
    root: &Path,
    exclude: Option<&Path>,
    own: &[(PathBuf, String)],
) -> Vec<(PathBuf, String)> {
    let mut taken: std::collections::HashSet<String> =
        own.iter().map(|(_, rel)| rel.clone()).collect();
    let mut out = vec![];
    for group in crate::series::groups_of(root) {
        for shared in SHARED {
            let dir = group.join(shared);
            if !dir.is_dir() {
                continue;
            }
            // A folder that cannot be listed is left out of this copy; the book itself is not.
            for rel in files(&dir, exclude).unwrap_or_default() {
                let rel = format!("{shared}/{rel}");
                if taken.insert(rel.clone()) {
                    out.push((group.join(&rel), rel));
                }
            }
        }
    }
    out.sort_by(|a, b| a.1.cmp(&b.1));
    out
}

/// What the vault holds now, as names, sizes and modification times: equal fingerprints mean
/// nothing changed since the last copy. Each file is given as where it lies and its path in the
/// copy.
pub fn fingerprint(files: &[(PathBuf, String)]) -> String {
    let mut h = Sha256::new();
    for (path, f) in files {
        let meta = fs::metadata(path).ok();
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let mtime = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        h.update(f.as_bytes());
        h.update([0]);
        h.update(size.to_le_bytes());
        h.update(mtime.to_le_bytes());
    }
    format!("{:x}", h.finalize())
}

/// The project's own id and title from `.shiro/project.json`; the folder name when it has none.
/// The id stays the same when the vault moves, so its backups stay together.
pub fn project_key(root: &Path) -> (String, String) {
    let leaf = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Project".into());
    let json: serde_json::Value = fs::read_to_string(root.join(".shiro/project.json"))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    let text = |k: &str| {
        json.get(k)
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(str::to_string)
    };
    let id = text("id").unwrap_or_else(|| {
        let mut h = Sha256::new();
        h.update(root.to_string_lossy().as_bytes());
        format!("path-{:x}", h.finalize())
    });
    (id, text("title").unwrap_or(leaf))
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct Marker {
    pub project: String,
    pub title: String,
    /// Where the vault was when it was last backed up.
    pub vault: String,
}

fn read_marker(dir: &Path) -> Option<Marker> {
    serde_json::from_str(&fs::read_to_string(dir.join(MARKER)).ok()?).ok()
}

/// The project folders inside the backup folder, with what each says it holds.
pub fn sets(folder: &Path) -> Vec<(PathBuf, Marker)> {
    let Ok(read) = fs::read_dir(folder) else {
        return vec![];
    };
    let mut out: Vec<(PathBuf, Marker)> = read
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .filter_map(|p| read_marker(&p).map(|m| (p, m)))
        .collect();
    out.sort_by_key(|s| s.1.title.to_lowercase());
    out
}

/// The folder for one project's copies, named after it, made on its first backup. The marker is
/// rewritten each time so the folder follows renames and moves.
pub fn set_dir(folder: &Path, root: &Path) -> Result<(PathBuf, String), Failure> {
    let (id, title) = project_key(root);
    let found = sets(folder).into_iter().find(|(_, m)| m.project == id);
    let dir = match found {
        Some((dir, _)) => dir,
        None => {
            let dir = projects::free_dir(folder, &projects::folder_name(&title));
            fs::create_dir_all(&dir).map_err(Failure::write)?;
            dir
        }
    };
    let marker = Marker {
        project: id,
        title: title.clone(),
        vault: root.to_string_lossy().into_owned(),
    };
    if read_marker(&dir).as_ref() != Some(&marker) {
        let text = serde_json::to_string_pretty(&marker).map_err(Failure::write)?;
        fs::write(dir.join(MARKER), text).map_err(Failure::write)?;
    }
    Ok((dir, projects::folder_name(&title)))
}

/// A time as it goes in a file name: sortable, readable, and legal on every system.
pub fn stamp(t: chrono::DateTime<chrono::Local>) -> String {
    t.format("%Y-%m-%d %H.%M.%S").to_string()
}

/// The stamp at the end of a backup's file name, if it is one of Shiro's.
pub fn parse_stamp(name: &str) -> Option<&str> {
    let base = name.strip_suffix(".zip")?;
    let s = base.get(base.len().checked_sub(19)?..)?;
    let ok = s.char_indices().all(|(i, c)| match i {
        4 | 7 => c == '-',
        10 => c == ' ',
        13 | 16 => c == '.',
        _ => c.is_ascii_digit(),
    });
    ok.then_some(s)
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Copy {
    pub file: String,
    pub stamp: String,
    pub size: u64,
}

/// One project's copies, newest first.
pub fn copies(dir: &Path) -> Vec<Copy> {
    let Ok(read) = fs::read_dir(dir) else {
        return vec![];
    };
    let mut out: Vec<Copy> = read
        .filter_map(Result::ok)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let stamp = parse_stamp(&name)?.to_string();
            let meta = e.metadata().ok().filter(|m| m.is_file())?;
            Some(Copy {
                file: e.path().to_string_lossy().into_owned(),
                stamp,
                size: meta.len(),
            })
        })
        .collect();
    out.sort_by(|a, b| b.stamp.cmp(&a.stamp).then(b.file.cmp(&a.file)));
    out
}

/// Which copies rotation removes, from stamps newest first: all but the `keep` newest, except
/// the newest copy of each of the `daily` days before them.
pub fn to_remove(stamps: &[&str], keep: usize, daily: usize) -> Vec<usize> {
    let keep = keep.max(1);
    let mut days = BTreeSet::new();
    for s in stamps.iter().take(keep) {
        days.insert(&s[..10]);
    }
    let mut kept_days = 0;
    let mut out = vec![];
    for (i, s) in stamps.iter().enumerate().skip(keep) {
        let day = &s[..10];
        if kept_days < daily && days.insert(day) {
            kept_days += 1;
        } else {
            out.push(i);
        }
    }
    out
}

/// Files that are already compressed are stored as they are; text is deflated.
fn compressed(rel: &str) -> bool {
    let ext = rel.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    matches!(
        ext.as_str(),
        "jpg"
            | "jpeg"
            | "png"
            | "gif"
            | "webp"
            | "avif"
            | "heic"
            | "mp3"
            | "m4a"
            | "aac"
            | "ogg"
            | "opus"
            | "mp4"
            | "mov"
            | "webm"
            | "zip"
            | "epub"
            | "docx"
            | "pdf"
            | "gz"
            | "woff2"
    )
}

fn zip_time(path: &Path) -> Option<zip::DateTime> {
    use chrono::{Datelike, Timelike};
    let t: chrono::DateTime<chrono::Local> = fs::metadata(path).ok()?.modified().ok()?.into();
    zip::DateTime::from_date_and_time(
        u16::try_from(t.year()).ok()?,
        t.month() as u8,
        t.day() as u8,
        t.hour() as u8,
        t.minute() as u8,
        t.second() as u8,
    )
    .ok()
}

/// Zips `files` (where each lies, and its path in the archive) under the folder `top`, the layout
/// Export as .zip uses. The archive is written beside `dest` under a temp name, flushed to disk,
/// read back, then moved in place.
pub fn write_zip(files: &[(PathBuf, String)], top: &str, dest: &Path) -> Result<u64, String> {
    use zip::write::SimpleFileOptions;
    use zip::CompressionMethod;
    let dir = dest.parent().ok_or("No folder")?;
    let name = dest.file_name().ok_or("No file name")?.to_string_lossy();
    let tmp = dir.join(format!(".{name}.shiro-tmp"));
    let result = (|| {
        let file = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        let mut zip = zip::ZipWriter::new(std::io::BufWriter::new(file));
        let mut buf = Vec::new();
        for (path, rel) in files {
            buf.clear();
            // A file removed since the list was made is simply not in this copy.
            let Ok(mut f) = fs::File::open(path) else {
                continue;
            };
            f.read_to_end(&mut buf).map_err(|e| format!("{rel}: {e}"))?;
            let mut opts = SimpleFileOptions::default()
                .compression_method(if compressed(rel) {
                    CompressionMethod::Stored
                } else {
                    CompressionMethod::Deflated
                })
                .large_file(buf.len() as u64 >= u32::MAX as u64);
            if let Some(t) = zip_time(path) {
                opts = opts.last_modified_time(t);
            }
            zip.start_file(format!("{top}/{rel}"), opts)
                .map_err(|e| e.to_string())?;
            zip.write_all(&buf).map_err(|e| e.to_string())?;
        }
        let file = zip
            .finish()
            .map_err(|e| e.to_string())?
            .into_inner()
            .map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        drop(file);
        // Read back: an archive that does not open is never kept in place of a good one.
        let check = zip::ZipArchive::new(fs::File::open(&tmp).map_err(|e| e.to_string())?)
            .map_err(|e| format!("The backup did not read back: {e}"))?;
        if check.len() > files.len() {
            return Err("The backup did not read back".into());
        }
        fs::rename(&tmp, dest).map_err(|e| e.to_string())?;
        Ok(fs::metadata(dest).map(|m| m.len()).unwrap_or(0))
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

#[derive(Debug, PartialEq)]
pub enum Outcome {
    /// A new copy, with its fingerprint.
    Made { file: String, fingerprint: String },
    /// Nothing changed since the last copy, which is still there.
    Unchanged,
}

/// Backs up one vault into `folder` unless it is unchanged since `last` (the previous copy's file
/// and fingerprint), then rotates that project's copies.
pub fn run(
    root: &Path,
    folder: &Path,
    keep: u32,
    last: Option<(&str, &str)>,
    now: chrono::DateTime<chrono::Local>,
) -> Result<Outcome, Failure> {
    if !folder.is_dir() {
        return Err(Failure {
            code: "folder",
            detail: folder.to_string_lossy().into_owned(),
        });
    }
    if !root.is_dir() {
        return Err(Failure::write("The project folder is missing"));
    }
    let mut list: Vec<(PathBuf, String)> = files(root, Some(folder))
        .map_err(Failure::write)?
        .into_iter()
        .map(|rel| (root.join(&rel), rel))
        .collect();
    let shared = shared_files(root, Some(folder), &list);
    list.extend(shared);
    let print = fingerprint(&list);
    if let Some((file, before)) = last {
        if before == print && Path::new(file).is_file() {
            return Ok(Outcome::Unchanged);
        }
    }
    let (dir, name) = set_dir(folder, root)?;
    let top = root
        .file_name()
        .map(|n| projects::folder_name(&n.to_string_lossy()))
        .unwrap_or_else(|| name.clone());
    // A copy made in the same second as another takes the next free second, so its name still
    // carries a stamp rotation can read.
    let mut at = now;
    let mut dest = dir.join(format!("{name} {}.zip", stamp(at)));
    while dest.exists() {
        at += chrono::Duration::seconds(1);
        dest = dir.join(format!("{name} {}.zip", stamp(at)));
    }
    write_zip(&list, &top, &dest).map_err(Failure::write)?;
    rotate(&dir, keep);
    Ok(Outcome::Made {
        file: dest.to_string_lossy().into_owned(),
        fingerprint: print,
    })
}

/// Removes the copies rotation no longer keeps. Only Shiro's own zips are ever touched.
pub fn rotate(dir: &Path, keep: u32) {
    let all = copies(dir);
    let stamps: Vec<&str> = all.iter().map(|c| c.stamp.as_str()).collect();
    for i in to_remove(&stamps, keep as usize, DAILY) {
        let _ = fs::remove_file(&all[i].file);
    }
}

/// The single folder every entry of an archive sits in, if there is one.
fn top_folder<R: Read + Seek>(zip: &mut zip::ZipArchive<R>) -> Option<String> {
    let mut top: Option<String> = None;
    for i in 0..zip.len() {
        let entry = zip.by_index(i).ok()?;
        let path = entry.enclosed_name()?;
        let mut parts = path.components();
        let first = parts.next()?.as_os_str().to_string_lossy().into_owned();
        if parts.next().is_none() && !entry.is_dir() {
            return None;
        }
        match &top {
            Some(t) if *t != first => return None,
            Some(_) => {}
            None => top = Some(first),
        }
    }
    top
}

/// Unpacks a backup as a new project folder in `parent`, named after the project and the copy's
/// time. Files are unpacked into a temp folder first, so a failed restore leaves nothing behind.
/// Paths that would leave the folder are refused.
pub fn restore<R: Read + Seek>(reader: R, name: &str, parent: &Path) -> Result<PathBuf, String> {
    let mut zip = zip::ZipArchive::new(reader).map_err(|e| format!("Not a zip file: {e}"))?;
    let top = top_folder(&mut zip);
    let base = projects::folder_name(top.as_deref().unwrap_or(name));
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let tmp = projects::free_dir(parent, &format!(".{base}.shiro-tmp"));
    let result = (|| {
        fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
        for i in 0..zip.len() {
            let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
            let Some(path) = entry.enclosed_name() else {
                let name = entry.name().unwrap_or_default();
                return Err(format!("Unsafe path in the backup: {name}"));
            };
            let rel = match &top {
                Some(_) => path.components().skip(1).collect::<PathBuf>(),
                None => path,
            };
            let rel = rel.to_string_lossy().replace('\\', "/");
            if rel.is_empty() {
                continue;
            }
            if entry.is_dir() {
                vault::mkdir(&tmp, &rel)?;
                continue;
            }
            // Not sized from the archive, which can claim any size.
            let mut data = Vec::new();
            entry.read_to_end(&mut data).map_err(|e| e.to_string())?;
            vault::write_bytes(&tmp, &rel, &data)?;
        }
        let when = chrono::Local::now().format("%Y-%m-%d %H.%M");
        let dest = projects::free_dir(parent, &format!("{base} restored {when}"));
        fs::rename(&tmp, &dest).map_err(|e| e.to_string())?;
        Ok(dest)
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&tmp);
    }
    result
}

/// The backups a settings page lists: each project's folder and its copies, newest first.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Set {
    pub project: String,
    pub title: String,
    pub vault: String,
    pub copies: Vec<Copy>,
}

pub fn list(folder: &Path) -> Vec<Set> {
    sets(folder)
        .into_iter()
        .map(|(dir, m)| Set {
            project: m.project,
            title: m.title,
            vault: m.vault,
            copies: copies(&dir),
        })
        .filter(|s| !s.copies.is_empty())
        .collect()
}

/// True when `file` is a copy inside the backup folder, so only backups can be read or restored.
pub fn is_copy(folder: &Path, file: &Path) -> bool {
    let (Ok(folder), Ok(file)) = (folder.canonicalize(), file.canonicalize()) else {
        return false;
    };
    file.starts_with(&folder)
        && file
            .file_name()
            .is_some_and(|n| parse_stamp(&n.to_string_lossy()).is_some())
}

/// Status by vault path, kept between runs of the app.
pub type Statuses = HashMap<String, Status>;

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn at(h: u32, m: u32) -> chrono::DateTime<chrono::Local> {
        chrono::Local
            .with_ymd_and_hms(2026, 10, 30, h, m, 0)
            .unwrap()
    }

    fn vault_at(dir: &Path) -> PathBuf {
        let root = dir.join("The Tide");
        vault::write(
            &root,
            ".shiro/project.json",
            r#"{"id":"p1","title":"The Tide"}"#,
        )
        .unwrap();
        vault::write(&root, "Manuscript/01 Arrival.md", "It rained.").unwrap();
        vault::write(&root, ".shiro/cache/summary.json", "{}").unwrap();
        vault::write_bytes(&root, "Media/map.png", &[0x89, b'P', b'N', b'G']).unwrap();
        root
    }

    /// The cases `shiro backup` checks itself against too, so both rotate, name and skip alike.
    #[test]
    fn follows_the_shared_rules() {
        let f: serde_json::Value = serde_json::from_str(include_str!(
            "../../../../packages/core/test/fixtures/backups.json"
        ))
        .unwrap();
        let strs = |v: &serde_json::Value| -> Vec<String> {
            v.as_array()
                .unwrap()
                .iter()
                .map(|x| x.as_str().unwrap().to_string())
                .collect()
        };
        for r in f["rotation"].as_array().unwrap() {
            let stamps = strs(&r["stamps"]);
            let stamps: Vec<&str> = stamps.iter().map(String::as_str).collect();
            for c in r["cases"].as_array().unwrap() {
                let want: Vec<usize> = c["remove"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|x| x.as_u64().unwrap() as usize)
                    .collect();
                let keep = c["keep"].as_u64().unwrap() as usize;
                let daily = c["daily"].as_u64().unwrap() as usize;
                assert_eq!(to_remove(&stamps, keep, daily), want, "{c}");
            }
        }
        for s in f["stamps"].as_array().unwrap() {
            let name = s["name"].as_str().unwrap();
            assert_eq!(parse_stamp(name), s["stamp"].as_str(), "{name}");
        }
        for n in f["folderNames"].as_array().unwrap() {
            let title = n["title"].as_str().unwrap();
            assert_eq!(projects::folder_name(title), n["folder"].as_str().unwrap());
        }
        for k in f["skipped"].as_array().unwrap() {
            let path = k["path"].as_str().unwrap();
            assert_eq!(skipped(path), k["skip"].as_bool().unwrap(), "{path}");
        }
    }

    #[test]
    fn backs_up_skips_unchanged_and_rotates() {
        let dir = tempfile::tempdir().unwrap();
        let root = vault_at(dir.path());
        let folder = dir.path().join("Backups");
        fs::create_dir(&folder).unwrap();

        let Outcome::Made { file, fingerprint } = run(&root, &folder, 2, None, at(9, 0)).unwrap()
        else {
            panic!("expected a copy")
        };
        assert!(file.ends_with("The Tide 2026-10-30 09.00.00.zip"));
        assert_eq!(
            run(&root, &folder, 2, Some((&file, &fingerprint)), at(9, 15)).unwrap(),
            Outcome::Unchanged
        );

        let mut zip = zip::ZipArchive::new(fs::File::open(&file).unwrap()).unwrap();
        let mut names: Vec<String> = (0..zip.len())
            .map(|i| zip.by_index(i).unwrap().name().unwrap().to_string())
            .collect();
        names.sort();
        assert_eq!(
            names,
            vec![
                "The Tide/.shiro/project.json",
                "The Tide/Manuscript/01 Arrival.md",
                "The Tide/Media/map.png",
            ],
            "the cache is left out, .shiro is kept"
        );

        for (i, m) in [(10, 0), (11, 0), (12, 0)].into_iter().enumerate() {
            vault::write(&root, "Manuscript/01 Arrival.md", &format!("Draft {i}")).unwrap();
            run(&root, &folder, 2, None, at(m.0, m.1)).unwrap();
        }
        let set = list(&folder);
        assert_eq!(set.len(), 1);
        assert_eq!(set[0].project, "p1");
        assert_eq!(set[0].title, "The Tide");
        assert_eq!(
            set[0]
                .copies
                .iter()
                .map(|c| c.stamp.as_str())
                .collect::<Vec<_>>(),
            vec!["2026-10-30 12.00.00", "2026-10-30 11.00.00"],
            "two kept, all on the same day"
        );
        assert!(is_copy(&folder, Path::new(&set[0].copies[0].file)));
        assert!(!is_copy(&folder, &root.join("Manuscript/01 Arrival.md")));
    }

    #[test]
    fn a_book_in_a_series_is_copied_with_the_series_world_and_research() {
        let dir = tempfile::tempdir().unwrap();
        let book = vault_at(dir.path());
        vault::write(&book, "World/Characters/Mara.md", "A keeper of the light.").unwrap();
        vault::write(&book, "Research/Tides.md", "Twice a day.").unwrap();
        vault::write(&book, ".shiro/kinds/ship.json", "{}").unwrap();
        // The book becomes the first of a series: its World, Research and kinds go up a folder.
        let (group, book) = crate::series::create(&book, "The Saga", "{}").unwrap();
        assert!(group.join("World/Characters/Mara.md").is_file());
        assert!(!book.join("World").exists());
        let folder = dir.path().join("Backups");
        fs::create_dir(&folder).unwrap();

        let Outcome::Made { file, fingerprint } = run(&book, &folder, 2, None, at(9, 0)).unwrap()
        else {
            panic!("expected a copy")
        };
        let mut zip = zip::ZipArchive::new(fs::File::open(&file).unwrap()).unwrap();
        let mut names: Vec<String> = (0..zip.len())
            .map(|i| zip.by_index(i).unwrap().name().unwrap().to_string())
            .collect();
        names.sort();
        assert_eq!(
            names,
            vec![
                "The Tide/.shiro/kinds/ship.json",
                "The Tide/.shiro/project.json",
                "The Tide/Manuscript/01 Arrival.md",
                "The Tide/Media/map.png",
                "The Tide/Research/Tides.md",
                "The Tide/World/Characters/Mara.md",
            ],
            "what the series holds for the book is in the book's copy"
        );
        drop(zip);

        // Restored, it is a whole book.
        let back = restore(fs::File::open(&file).unwrap(), "The Tide", dir.path()).unwrap();
        assert_eq!(
            vault::read(&back, "World/Characters/Mara.md").unwrap(),
            "A keeper of the light."
        );

        // A character changed in the series is a change to copy.
        assert_eq!(
            run(&book, &folder, 2, Some((&file, &fingerprint)), at(9, 15)).unwrap(),
            Outcome::Unchanged
        );
        vault::write(&group, "World/Characters/Mara.md", "She never sleeps.").unwrap();
        assert!(matches!(
            run(&book, &folder, 2, Some((&file, &fingerprint)), at(9, 30)).unwrap(),
            Outcome::Made { .. }
        ));
    }

    #[test]
    fn follows_a_moved_project_and_separates_namesakes() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("Backups");
        fs::create_dir(&folder).unwrap();
        let a = vault_at(&dir.path().join("a"));
        let b = vault_at(&dir.path().join("b"));
        vault::write(
            &b,
            ".shiro/project.json",
            r#"{"id":"p2","title":"The Tide"}"#,
        )
        .unwrap();
        run(&a, &folder, 5, None, at(9, 0)).unwrap();
        run(&b, &folder, 5, None, at(9, 0)).unwrap();
        let moved = dir.path().join("Series/The Tide");
        fs::create_dir_all(moved.parent().unwrap()).unwrap();
        fs::rename(&a, &moved).unwrap();
        run(&moved, &folder, 5, None, at(10, 0)).unwrap();
        let sets = list(&folder);
        assert_eq!(sets.len(), 2);
        let p1 = sets.iter().find(|s| s.project == "p1").unwrap();
        assert_eq!(p1.copies.len(), 2);
        assert_eq!(p1.vault, moved.to_string_lossy());
    }

    #[test]
    fn a_second_copy_in_the_same_second_takes_the_next() {
        let dir = tempfile::tempdir().unwrap();
        let root = vault_at(dir.path());
        let folder = dir.path().join("Backups");
        fs::create_dir(&folder).unwrap();
        run(&root, &folder, 5, None, at(9, 0)).unwrap();
        vault::write(&root, "Manuscript/01 Arrival.md", "Again").unwrap();
        let Outcome::Made { file, .. } = run(&root, &folder, 5, None, at(9, 0)).unwrap() else {
            panic!("expected a copy")
        };
        assert!(file.ends_with("The Tide 2026-10-30 09.00.01.zip"));
        assert_eq!(list(&folder)[0].copies.len(), 2);
    }

    #[test]
    fn a_missing_folder_is_reported_not_made() {
        let dir = tempfile::tempdir().unwrap();
        let root = vault_at(dir.path());
        let gone = dir.path().join("Unplugged drive");
        let err = run(&root, &gone, 5, None, at(9, 0)).unwrap_err();
        assert_eq!(err.code, "folder");
        assert!(
            !gone.exists(),
            "a missing drive is never created on this disk"
        );
    }

    #[test]
    fn never_backs_up_into_itself() {
        let dir = tempfile::tempdir().unwrap();
        let root = vault_at(dir.path());
        let inside = root.join("Backups");
        fs::create_dir(&inside).unwrap();
        run(&root, &inside, 5, None, at(9, 0)).unwrap();
        vault::write(&root, "Manuscript/01 Arrival.md", "Again").unwrap();
        let Outcome::Made { file, .. } = run(&root, &inside, 5, None, at(9, 30)).unwrap() else {
            panic!("expected a copy")
        };
        let zip = zip::ZipArchive::new(fs::File::open(file).unwrap()).unwrap();
        assert_eq!(zip.len(), 3);
    }

    #[test]
    fn restores_as_a_new_project() {
        let dir = tempfile::tempdir().unwrap();
        let root = vault_at(dir.path());
        let folder = dir.path().join("Backups");
        fs::create_dir(&folder).unwrap();
        let Outcome::Made { file, .. } = run(&root, &folder, 5, None, at(9, 0)).unwrap() else {
            panic!("expected a copy")
        };
        let parent = dir.path().join("Projects");
        let back = restore(fs::File::open(&file).unwrap(), "x", &parent).unwrap();
        assert!(back
            .file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("The Tide restored "));
        assert_eq!(
            vault::read(&back, "Manuscript/01 Arrival.md").unwrap(),
            "It rained."
        );
        assert_eq!(
            vault::read_bytes(&back, "Media/map.png").unwrap(),
            vec![0x89, b'P', b'N', b'G']
        );
        let again = restore(fs::File::open(&file).unwrap(), "x", &parent).unwrap();
        assert_ne!(back, again, "a second restore never lands on the first");
        assert_eq!(
            fs::read_dir(&parent).unwrap().count(),
            2,
            "no temp folder left"
        );
    }

    #[test]
    fn refuses_archives_that_leave_the_folder() {
        use zip::write::SimpleFileOptions;
        let mut buf = std::io::Cursor::new(Vec::new());
        {
            let mut z = zip::ZipWriter::new(&mut buf);
            z.start_file("../evil.md", SimpleFileOptions::default())
                .unwrap();
            z.write_all(b"x").unwrap();
            z.finish().unwrap();
        }
        let dir = tempfile::tempdir().unwrap();
        buf.set_position(0);
        assert!(restore(buf, "Evil", dir.path()).is_err());
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
        assert!(!dir.path().parent().unwrap().join("evil.md").exists());
    }

    #[test]
    fn restores_a_zip_without_a_top_folder() {
        use zip::write::SimpleFileOptions;
        let mut buf = std::io::Cursor::new(Vec::new());
        {
            let mut z = zip::ZipWriter::new(&mut buf);
            z.start_file("Manuscript/01.md", SimpleFileOptions::default())
                .unwrap();
            z.write_all(b"one").unwrap();
            z.start_file("notes.md", SimpleFileOptions::default())
                .unwrap();
            z.write_all(b"two").unwrap();
            z.finish().unwrap();
        }
        let dir = tempfile::tempdir().unwrap();
        buf.set_position(0);
        let back = restore(buf, "Loose", dir.path()).unwrap();
        assert!(back
            .file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("Loose restored "));
        assert_eq!(vault::read(&back, "notes.md").unwrap(), "two");
    }
}
