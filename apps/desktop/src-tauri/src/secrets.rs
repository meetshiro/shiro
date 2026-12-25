//! Where Shiro keeps the writer's secrets: provider keys, the session token, connector tokens and
//! the backup passphrase.
//!
//! Four stores, chosen at startup (docs in `choose`):
//! - a plain file (`secrets.json`), when the writer chose it in You › Keys;
//! - a plain file for development builds (`secrets.dev.json`), so `tauri dev` never asks macOS;
//! - on macOS, one keychain item holding every secret as JSON (the bundle), so macOS asks at most
//!   once each time the app's identity changes;
//! - on Windows and Linux, one keyring item per secret, as before.
//!
//! On macOS every keychain call runs with user interaction turned off, except the reads inside
//! `unlock`: that is the only path that can ever show the system's password dialog, and the page
//! explains it first. A locked keychain is an error ("secrets:needs-approval"), never a missing key.
//! Secret values never go into logs or error strings.

use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// The keychain service, as before.
pub const SERVICE: &str = "Shiro";
/// The bundle's account, and the copy written first while it is replaced.
const BUNDLE: &str = "secrets";
const NEXT: &str = "secrets.next";

pub const FILE: &str = "secrets.json";
pub const DEV_FILE: &str = "secrets.dev.json";
pub const CONFIG: &str = "secrets-config.json";
pub const INDEX: &str = "secrets-index.json";
/// Files of this module in the app data folder: never read or written by anything else.
pub const RESERVED: [&str; 4] = [FILE, DEV_FILE, CONFIG, INDEX];

type Map = BTreeMap<String, String>;

// ---------------------------------------------------------------- errors

/// What a keychain call can say.
// Built and tested on every platform; only macOS constructs it outside tests.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum KcError {
    /// macOS would ask (errSecAuthFailed -25293, errSecInteractionNotAllowed -25308).
    NeedsApproval,
    /// The writer pressed Deny (errSecUserCanceled -128).
    Denied,
    /// Anything else, in words that never hold a secret.
    Other(String),
}

/// What a secret command returns on failure, as stable strings for the page (backend.ts).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    NeedsApproval,
    Denied,
    Unavailable(String),
}

impl Error {
    pub fn code(&self) -> String {
        match self {
            Error::NeedsApproval => "secrets:needs-approval".into(),
            Error::Denied => "secrets:denied".into(),
            Error::Unavailable(m) => format!("secrets:unavailable:{m}"),
        }
    }
    fn access(&self) -> Access {
        match self {
            Error::NeedsApproval => Access::NeedsApproval,
            Error::Denied => Access::Denied,
            Error::Unavailable(_) => Access::Unavailable,
        }
    }
}

impl From<KcError> for Error {
    fn from(e: KcError) -> Self {
        match e {
            KcError::NeedsApproval => Error::NeedsApproval,
            KcError::Denied => Error::Denied,
            KcError::Other(m) => Error::Unavailable(m),
        }
    }
}

fn io(what: &str, e: std::io::Error) -> Error {
    // The kind only: a path or a message could in theory echo something it should not.
    Error::Unavailable(format!("{what} ({:?})", e.kind()))
}

// ---------------------------------------------------------------- the keychain, behind a trait

/// The four calls the bundle needs. Only `read` with `allow_prompt` can show a dialog.
pub trait Keychain: Send {
    fn read(&self, account: &str, allow_prompt: bool) -> Result<Option<String>, KcError>;
    /// Adds a new item. Never prompts.
    fn add(&self, account: &str, value: &str) -> Result<(), KcError>;
    /// Deletes an item if it is there. Never prompts.
    fn delete(&self, account: &str) -> Result<(), KcError>;
    /// The accounts of Shiro's items, without their values. Never prompts.
    fn accounts(&self) -> Result<Vec<String>, KcError>;
}

/// One OS item per secret: Windows Credential Manager and the Secret Service, as before.
pub trait Items: Send {
    fn get(&self, name: &str) -> Result<Option<String>, String>;
    fn set(&self, name: &str, value: &str) -> Result<(), String>;
    fn remove(&self, name: &str) -> Result<(), String>;
}

// ---------------------------------------------------------------- shapes for the page

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Access {
    Ok,
    NeedsApproval,
    Denied,
    Unavailable,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Item {
    pub saved: bool,
    pub tail: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Status {
    pub store: &'static str,
    pub access: Access,
    pub items: BTreeMap<String, Item>,
}

/// The last four characters, for keys longer than eight (AiKeys.vue shows them).
pub fn tail_of(value: &str) -> Option<String> {
    let chars: Vec<char> = value.chars().collect();
    (chars.len() > 8).then(|| chars[chars.len() - 4..].iter().collect())
}

/// Names are short keys chosen by the page ("openai", "connector:<id>"), never paths.
fn check(name: &str) -> Result<(), Error> {
    if name.is_empty()
        || name.len() > 256
        || name.chars().any(|c| c.is_control())
        || name == BUNDLE
        || name == NEXT
    {
        return Err(Error::Unavailable("not a secret name".into()));
    }
    Ok(())
}

// ---------------------------------------------------------------- files

/// Writes `bytes` to a temporary file opened owner-only from the start, then moves it in place, so
/// a crash or a full disk leaves the old file whole.
pub fn write_private(file: &Path, bytes: &[u8]) -> Result<(), Error> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| io("folder", e))?;
    }
    let tmp = file.with_extension("json.tmp");
    let result = (|| {
        let mut o = std::fs::OpenOptions::new();
        o.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            o.mode(0o600);
        }
        let mut f = o.open(&tmp).map_err(|e| io("open", e))?;
        // A temporary file left by an older build may carry wider rights: narrow them.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            f.set_permissions(std::fs::Permissions::from_mode(0o600))
                .map_err(|e| io("permissions", e))?;
        }
        f.write_all(bytes).map_err(|e| io("write", e))?;
        f.sync_all().map_err(|e| io("sync", e))?;
        drop(f);
        std::fs::rename(&tmp, file).map_err(|e| io("rename", e))
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

/// A JSON map of secrets in a plain file. A file that cannot be parsed is an error, never empty:
/// writing over it would lose every key.
pub struct FileStore {
    pub path: PathBuf,
}

impl FileStore {
    pub fn load(&self) -> Result<Map, Error> {
        match std::fs::read_to_string(&self.path) {
            Ok(t) => serde_json::from_str(&t)
                .map_err(|_| Error::Unavailable("the secrets file is damaged".into())),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Map::new()),
            Err(e) => Err(io("read", e)),
        }
    }
    pub fn save(&self, m: &Map) -> Result<(), Error> {
        let json = serde_json::to_vec(m).map_err(|_| Error::Unavailable("encode".into()))?;
        write_private(&self.path, &json)
    }
    fn exists(&self) -> bool {
        self.path.exists()
    }
}

/// Which names are saved, with the last four characters of provider keys only. Not secret.
struct Index {
    path: PathBuf,
}

impl Index {
    fn load(&self) -> BTreeMap<String, Option<String>> {
        std::fs::read_to_string(&self.path)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }
    fn save(&self, m: &BTreeMap<String, Option<String>>) {
        if let Ok(json) = serde_json::to_vec(m) {
            // Losing the index loses only tails and the saved marks before an unlock.
            let _ = write_private(&self.path, &json);
        }
    }
    fn update(&self, f: impl FnOnce(&mut BTreeMap<String, Option<String>>)) {
        let mut m = self.load();
        let before = m.clone();
        f(&mut m);
        if m != before {
            self.save(&m);
        }
    }
}

// ---------------------------------------------------------------- the macOS bundle

fn parse(text: &str) -> Result<Map, Error> {
    serde_json::from_str(text)
        .map_err(|_| Error::Unavailable("the keychain item is damaged".into()))
}

/// Every secret in one keychain item (spec section 6.3).
pub struct Bundle {
    kc: Box<dyn Keychain>,
    index: Index,
    /// The bundle as read this launch. Writes refuse without it: replacing means deleting.
    cache: Option<Map>,
    /// Background writes made while the bundle was locked, flushed after the next unlock.
    pending: Map,
    /// Old one-item-per-secret entries not migrated yet, because they could not be read.
    legacy_left: BTreeSet<String>,
    /// Old entries whose delete failed this launch: not tried again until the next.
    legacy_skip: BTreeSet<String>,
}

impl Bundle {
    pub fn new(kc: Box<dyn Keychain>, index: PathBuf) -> Self {
        Bundle {
            kc,
            index: Index { path: index },
            cache: None,
            pending: Map::new(),
            legacy_left: BTreeSet::new(),
            legacy_skip: BTreeSet::new(),
        }
    }

    fn listing(&self) -> Result<Vec<String>, Error> {
        Ok(self.kc.accounts()?)
    }

    fn legacy_of(accounts: &[String]) -> Vec<String> {
        accounts
            .iter()
            .filter(|a| a.as_str() != BUNDLE && a.as_str() != NEXT)
            .cloned()
            .collect()
    }

    /// Reads the bundle (and the old items) if not read yet. Only `unlock` passes `prompt`.
    fn load(&mut self, prompt: bool) -> Result<(), Error> {
        let accounts = self.listing()?;
        let legacy = Self::legacy_of(&accounts);
        // You › Keys shows old items as saved before any unlock.
        self.index.update(|m| {
            for name in &legacy {
                m.entry(name.clone()).or_insert(None);
            }
        });
        if self.cache.is_none() {
            // "secrets.next" is a whole copy written first while replacing: when it is there, a
            // crash came before the replace finished, and it is the newest. It wins whole rather
            // than merged over the bundle, so a key removed in that write does not come back.
            let from = if accounts.iter().any(|a| a == NEXT) {
                Some(NEXT)
            } else if accounts.iter().any(|a| a == BUNDLE) {
                Some(BUNDLE)
            } else {
                None
            };
            let map = match from {
                Some(a) => match self.kc.read(a, prompt)? {
                    Some(t) => parse(&t)?,
                    None => Map::new(),
                },
                None => Map::new(),
            };
            self.cache = Some(map);
        }
        self.load_legacy(&legacy, prompt)?;
        if !self.pending.is_empty() {
            self.flush_pending()?;
        }
        Ok(())
    }

    /// Migrates the old items it can read into the bundle (spec section 6.4).
    fn load_legacy(&mut self, legacy: &[String], prompt: bool) -> Result<(), Error> {
        let mut read = Map::new();
        let mut first_error: Option<Error> = None;
        for name in legacy {
            if self.legacy_skip.contains(name) {
                continue;
            }
            match self.kc.read(name, prompt) {
                Ok(Some(v)) => {
                    read.insert(name.clone(), v);
                }
                Ok(None) => {
                    self.legacy_left.remove(name);
                }
                Err(e) => {
                    self.legacy_left.insert(name.clone());
                    first_error.get_or_insert(e.into());
                }
            }
        }
        if !read.is_empty() {
            let cache = self.cache.clone().unwrap_or_default();
            let mut next = cache.clone();
            for (k, v) in &read {
                // The bundle wins on a name in both.
                next.entry(k.clone()).or_insert_with(|| v.clone());
            }
            self.replace(&next)?;
            // Old items go only once the bundle read back holds what was written.
            let back = self
                .kc
                .read(BUNDLE, false)
                .ok()
                .flatten()
                .map(|t| parse(&t));
            if let Some(Ok(back)) = back {
                if back == next {
                    for name in read.keys() {
                        if self.kc.delete(name).is_ok() {
                            self.legacy_left.remove(name);
                        } else {
                            self.legacy_skip.insert(name.clone());
                            self.legacy_left.remove(name);
                        }
                    }
                }
            }
        }
        // Only an unlock reports what is still locked; a silent read just leaves it for later.
        match first_error {
            Some(e) if prompt => Err(e),
            _ => Ok(()),
        }
    }

    /// Replaces the bundle with `new` (the replace rule). Needs the bundle read this launch.
    fn replace(&mut self, new: &Map) -> Result<(), Error> {
        if self.cache.is_none() {
            return Err(Error::NeedsApproval);
        }
        let json = serde_json::to_string(new).map_err(|_| Error::Unavailable("encode".into()))?;
        let accounts = self.listing()?;
        // A next copy left over was read into the cache at load, so it can go.
        if accounts.iter().any(|a| a == NEXT) {
            self.kc.delete(NEXT)?;
        }
        self.kc.add(NEXT, &json)?;
        if accounts.iter().any(|a| a == BUNDLE) {
            self.kc.delete(BUNDLE)?;
            if self.listing()?.iter().any(|a| a == BUNDLE) {
                return Err(Error::Unavailable("the old keychain item stayed".into()));
            }
        }
        self.kc.add(BUNDLE, &json)?;
        // Non-fatal: the next read finds the same values in both.
        let _ = self.kc.delete(NEXT);
        self.cache = Some(new.clone());
        Ok(())
    }

    fn flush_pending(&mut self) -> Result<(), Error> {
        let mut next = self.cache.clone().unwrap_or_default();
        next.extend(std::mem::take(&mut self.pending));
        let r = self.replace(&next);
        if r.is_err() {
            // Kept for the next try.
            for (k, v) in next {
                if self.cache.as_ref().and_then(|c| c.get(&k)) != Some(&v) {
                    self.pending.insert(k, v);
                }
            }
        }
        r
    }

    fn ensure(&mut self) -> Result<(), Error> {
        if self.cache.is_some() {
            return Ok(());
        }
        self.load(false)
    }

    pub fn get(&mut self, name: &str) -> Result<Option<String>, Error> {
        if let Some(v) = self.pending.get(name) {
            return Ok(Some(v.clone()));
        }
        self.ensure()?;
        if let Some(v) = self.cache.as_ref().and_then(|c| c.get(name)) {
            return Ok(Some(v.clone()));
        }
        if self.legacy_left.contains(name) {
            return Err(Error::NeedsApproval);
        }
        Ok(None)
    }

    pub fn set(
        &mut self,
        name: &str,
        value: &str,
        tail: bool,
        background: bool,
    ) -> Result<(), Error> {
        match self.ensure() {
            Ok(()) => {}
            Err(Error::NeedsApproval | Error::Denied) if background => {
                self.pending.insert(name.into(), value.into());
                self.index_set(name, value, tail);
                return Ok(());
            }
            Err(e) => return Err(e),
        }
        let mut next = self.cache.clone().unwrap_or_default();
        next.insert(name.into(), value.into());
        self.replace(&next)?;
        self.pending.remove(name);
        // An old item of the same name holds a value the writer just replaced.
        if self.legacy_left.remove(name) && self.kc.delete(name).is_err() {
            self.legacy_skip.insert(name.into());
        }
        self.index_set(name, value, tail);
        Ok(())
    }

    pub fn remove(&mut self, name: &str) -> Result<(), Error> {
        self.ensure()?;
        let mut next = self.cache.clone().unwrap_or_default();
        if next.remove(name).is_some() {
            self.replace(&next)?;
        }
        self.pending.remove(name);
        // Or the next migration brings it back.
        if self.listing()?.iter().any(|a| a == name) {
            self.kc.delete(name)?;
        }
        self.legacy_left.remove(name);
        self.legacy_skip.remove(name);
        self.index.update(|m| {
            m.remove(name);
        });
        Ok(())
    }

    fn index_set(&self, name: &str, value: &str, tail: bool) {
        let t = if tail { tail_of(value) } else { None };
        self.index.update(|m| {
            m.insert(name.into(), t);
        });
    }

    /// Reads with the system's dialog allowed, migrates, and replaces the bundle at once so this
    /// build owns it: later launches of the same build read it silently.
    pub fn unlock(&mut self) -> Access {
        let r = (|| {
            if self.cache.is_none() {
                self.load(true)?;
            } else {
                let legacy = Self::legacy_of(&self.listing()?);
                self.load_legacy(&legacy, true)?;
            }
            let mut next = self.cache.clone().unwrap_or_default();
            next.extend(std::mem::take(&mut self.pending));
            // Nothing saved anywhere: no empty item is made.
            let accounts = self.listing()?;
            if next.is_empty() && !accounts.iter().any(|a| a == BUNDLE || a == NEXT) {
                return Ok(());
            }
            self.replace(&next)
        })();
        match r {
            Ok(()) => Access::Ok,
            Err(e) => e.access(),
        }
    }

    pub fn status(&mut self, names: &[String], tails: &[String]) -> Status {
        let access = match self.ensure() {
            Ok(()) if self.legacy_left.is_empty() => Access::Ok,
            Ok(()) => Access::NeedsApproval,
            Err(e) => e.access(),
        };
        let mut index = self.index.load();
        if let Some(cache) = &self.cache {
            // Fill what the index lacks once values are readable; drop names no longer saved.
            for (k, v) in cache {
                let want = tails.contains(k);
                let e = index.entry(k.clone()).or_insert(None);
                if want && e.is_none() {
                    *e = tail_of(v);
                }
                // A caller that names no provider keys is asking about something else.
                if !want && !tails.is_empty() {
                    *e = None;
                }
            }
            let gone: Vec<String> = index
                .keys()
                .filter(|k| {
                    !cache.contains_key(*k)
                        && !self.pending.contains_key(*k)
                        && !self.legacy_left.contains(*k)
                        && !self.legacy_skip.contains(*k)
                })
                .cloned()
                .collect();
            for k in gone {
                index.remove(&k);
            }
            if index != self.index.load() {
                self.index.save(&index);
            }
        }
        let mut items = BTreeMap::new();
        for name in names {
            items.insert(
                name.clone(),
                Item {
                    saved: false,
                    tail: None,
                },
            );
        }
        for (k, t) in &index {
            items.insert(
                k.clone(),
                Item {
                    saved: true,
                    tail: t.clone().filter(|_| tails.contains(k)),
                },
            );
        }
        for k in self.pending.keys().chain(self.legacy_left.iter()) {
            items.entry(k.clone()).or_insert(Item {
                saved: true,
                tail: None,
            });
        }
        Status {
            store: "keychain",
            access,
            items,
        }
    }

    /// Everything, for a move: needs the bundle and every old item readable.
    fn all(&mut self) -> Result<Map, Error> {
        self.ensure()?;
        if !self.legacy_left.is_empty() {
            return Err(Error::NeedsApproval);
        }
        let mut m = self.cache.clone().unwrap_or_default();
        m.extend(self.pending.clone());
        Ok(m)
    }

    /// Takes the bundle away after a move to a file.
    fn clear(&mut self) -> Result<(), Error> {
        let accounts = self.listing()?;
        for a in [NEXT, BUNDLE] {
            if accounts.iter().any(|x| x == a) {
                self.kc.delete(a)?;
            }
        }
        self.cache = Some(Map::new());
        self.pending.clear();
        let _ = std::fs::remove_file(&self.index.path);
        Ok(())
    }

    fn rebuild_index(&self, m: &Map, tails: &[String]) {
        let idx: BTreeMap<String, Option<String>> = m
            .iter()
            .map(|(k, v)| (k.clone(), if tails.contains(k) { tail_of(v) } else { None }))
            .collect();
        self.index.save(&idx);
    }
}

// ---------------------------------------------------------------- one item per secret

pub struct OsItems {
    pub items: Box<dyn Items>,
}

impl OsItems {
    fn get(&self, name: &str) -> Result<Option<String>, Error> {
        self.items.get(name).map_err(Error::Unavailable)
    }
    fn set(&self, name: &str, value: &str) -> Result<(), Error> {
        self.items.set(name, value).map_err(Error::Unavailable)
    }
    fn remove(&self, name: &str) -> Result<(), Error> {
        self.items.remove(name).map_err(Error::Unavailable)
    }
    fn status(&self, names: &[String], tails: &[String]) -> Status {
        let mut access = Access::Ok;
        let mut items = BTreeMap::new();
        for n in names {
            let (saved, tail) = match self.items.get(n) {
                Ok(Some(v)) => (true, if tails.contains(n) { tail_of(&v) } else { None }),
                Ok(None) => (false, None),
                Err(_) => {
                    access = Access::Unavailable;
                    (false, None)
                }
            };
            items.insert(n.clone(), Item { saved, tail });
        }
        Status {
            store: "keychain",
            access,
            items,
        }
    }
}

/// The keyring crate, one item per secret, as Shiro did before the bundle.
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub struct Keyring;

impl Items for Keyring {
    fn get(&self, name: &str) -> Result<Option<String>, String> {
        let entry = keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string())?;
        match entry.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        keyring::Entry::new(SERVICE, name)
            .and_then(|e| e.set_password(value))
            .map_err(|e| e.to_string())
    }
    fn remove(&self, name: &str) -> Result<(), String> {
        let entry = keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string())?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

// ---------------------------------------------------------------- choosing the store

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    DevFile,
    File,
    Keychain,
}

/// First match wins: a debug build without SHIRO_DEV_USE_KEYCHAIN uses its own file; then the
/// writer's choice in `secrets-config.json`; then the OS keychain.
pub fn choose(debug: bool, dev_keychain: bool, config: Option<&str>) -> Kind {
    if debug && !dev_keychain {
        return Kind::DevFile;
    }
    let file = config
        .and_then(|t| serde_json::from_str::<serde_json::Value>(t).ok())
        .and_then(|v| v.get("store").and_then(|s| s.as_str()).map(String::from));
    if file.as_deref() == Some("file") {
        Kind::File
    } else {
        Kind::Keychain
    }
}

pub enum Store {
    File(FileStore, Kind),
    Bundle(Bundle),
    Os(OsItems),
}

/// How a platform reaches its keychain: the bundle on macOS, one item per secret elsewhere.
// One variant per platform: the other is built only by the tests.
#[allow(dead_code)]
pub enum Platform {
    Bundle(Box<dyn Fn() -> Box<dyn Keychain> + Send>),
    Items(Box<dyn Fn() -> Box<dyn Items> + Send>),
}

pub struct Secrets {
    dir: PathBuf,
    /// A development build without SHIRO_DEV_USE_KEYCHAIN: the store cannot be changed.
    dev: bool,
    platform: Platform,
    store: Store,
    /// The keychain while a file is in use: opened by `unlock` before a move back.
    side: Option<Bundle>,
}

impl Secrets {
    pub fn open(dir: PathBuf, debug: bool, dev_keychain: bool, platform: Platform) -> Self {
        let config = std::fs::read_to_string(dir.join(CONFIG)).ok();
        let kind = choose(debug, dev_keychain, config.as_deref());
        let mut s = Secrets {
            dev: debug && !dev_keychain,
            store: Store::File(
                FileStore {
                    path: dir.join(DEV_FILE),
                },
                Kind::DevFile,
            ),
            dir,
            platform,
            side: None,
        };
        s.store = match kind {
            Kind::DevFile => Store::File(
                FileStore {
                    path: s.dir.join(DEV_FILE),
                },
                Kind::DevFile,
            ),
            Kind::File => Store::File(
                FileStore {
                    path: s.dir.join(FILE),
                },
                Kind::File,
            ),
            Kind::Keychain => s.keychain(),
        };
        s
    }

    fn keychain(&self) -> Store {
        match &self.platform {
            Platform::Bundle(make) => Store::Bundle(Bundle::new(make(), self.dir.join(INDEX))),
            Platform::Items(make) => Store::Os(OsItems { items: make() }),
        }
    }

    pub fn kind(&self) -> Kind {
        match &self.store {
            Store::File(_, k) => *k,
            _ => Kind::Keychain,
        }
    }

    pub fn get(&mut self, name: &str) -> Result<Option<String>, Error> {
        check(name)?;
        match &mut self.store {
            Store::File(f, _) => Ok(f.load()?.get(name).cloned()),
            Store::Bundle(b) => b.get(name),
            Store::Os(o) => o.get(name),
        }
    }

    pub fn set(
        &mut self,
        name: &str,
        value: &str,
        tail: bool,
        background: bool,
    ) -> Result<(), Error> {
        check(name)?;
        match &mut self.store {
            Store::File(f, _) => {
                let mut m = f.load()?;
                m.insert(name.into(), value.into());
                f.save(&m)
            }
            Store::Bundle(b) => b.set(name, value, tail, background),
            Store::Os(o) => o.set(name, value),
        }
    }

    pub fn remove(&mut self, name: &str) -> Result<(), Error> {
        check(name)?;
        match &mut self.store {
            Store::File(f, _) => {
                let mut m = f.load()?;
                if m.remove(name).is_some() {
                    f.save(&m)?;
                }
                Ok(())
            }
            Store::Bundle(b) => b.remove(name),
            Store::Os(o) => o.remove(name),
        }
    }

    pub fn status(&mut self, names: &[String], tails: &[String]) -> Status {
        match &mut self.store {
            Store::File(f, k) => {
                let store = if *k == Kind::DevFile {
                    "dev-file"
                } else {
                    "file"
                };
                match f.load() {
                    Ok(m) => {
                        let mut items: BTreeMap<String, Item> = names
                            .iter()
                            .map(|n| {
                                (
                                    n.clone(),
                                    Item {
                                        saved: false,
                                        tail: None,
                                    },
                                )
                            })
                            .collect();
                        for (k, v) in &m {
                            items.insert(
                                k.clone(),
                                Item {
                                    saved: true,
                                    tail: if tails.contains(k) { tail_of(v) } else { None },
                                },
                            );
                        }
                        Status {
                            store,
                            access: Access::Ok,
                            items,
                        }
                    }
                    Err(_) => Status {
                        store,
                        access: Access::Unavailable,
                        items: BTreeMap::new(),
                    },
                }
            }
            Store::Bundle(b) => b.status(names, tails),
            Store::Os(o) => o.status(names, tails),
        }
    }

    /// The only call that may show the system's dialog.
    pub fn unlock(&mut self) -> Access {
        match &mut self.store {
            Store::Bundle(b) => b.unlock(),
            Store::Os(_) => Access::Ok,
            Store::File(f, _) => {
                if f.load().is_err() {
                    return Access::Unavailable;
                }
                // On a file, the keychain matters only for a move back: open it now.
                if !self.dev {
                    if let Platform::Bundle(make) = &self.platform {
                        let b = self
                            .side
                            .get_or_insert_with(|| Bundle::new(make(), self.dir.join(INDEX)));
                        return b.unlock();
                    }
                }
                Access::Ok
            }
        }
    }

    fn save_config(&self, to: Kind) -> Result<(), Error> {
        let store = if to == Kind::File { "file" } else { "keychain" };
        write_private(
            &self.dir.join(CONFIG),
            serde_json::json!({ "store": store }).to_string().as_bytes(),
        )
    }

    /// Moves every secret to the keychain or to a file (spec section 6.5). Nothing is deleted
    /// before the copy is read back and matches; on any failure the old store stays active.
    pub fn move_to(
        &mut self,
        to: Kind,
        names: &[String],
        tails: &[String],
        fresh: bool,
    ) -> Result<Access, Error> {
        if self.dev {
            return Err(Error::Unavailable(
                "a development build keeps its keys in a file".into(),
            ));
        }
        if to == Kind::DevFile || to == self.kind() {
            return Ok(Access::Ok);
        }
        if to == Kind::File {
            self.move_to_file(names, fresh)
        } else {
            if fresh {
                return Err(Error::Unavailable(
                    "starting empty is only for a file".into(),
                ));
            }
            self.move_to_keychain(names, tails)
        }
    }

    fn move_to_file(&mut self, names: &[String], fresh: bool) -> Result<Access, Error> {
        let target = FileStore {
            path: self.dir.join(FILE),
        };
        if fresh {
            // Never reads or touches the keychain. A file left from before keeps what it holds.
            let mut m = target.load()?;
            if let Store::Bundle(b) = &mut self.store {
                m.extend(std::mem::take(&mut b.pending));
            }
            target.save(&m)?;
            self.save_config(Kind::File)?;
            let old = std::mem::replace(&mut self.store, Store::File(target, Kind::File));
            if let Store::Bundle(b) = old {
                self.side = Some(b);
            }
            return Ok(Access::Ok);
        }
        let source = match &mut self.store {
            Store::Bundle(b) => match b.all() {
                Ok(m) => m,
                Err(e @ Error::Unavailable(_)) => return Err(e),
                Err(e) => return Ok(e.access()),
            },
            Store::Os(o) => {
                let mut m = Map::new();
                for n in names {
                    if let Some(v) = o.get(n)? {
                        m.insert(n.clone(), v);
                    }
                }
                m
            }
            Store::File(..) => return Ok(Access::Ok),
        };
        let existed = target.exists();
        let mut merged = target.load()?;
        merged.extend(source.clone());
        let written = target.save(&merged).and_then(|_| target.load());
        match written {
            Ok(back) if back == merged => {}
            other => {
                if !existed {
                    let _ = std::fs::remove_file(&target.path);
                }
                return Err(other
                    .err()
                    .unwrap_or_else(|| Error::Unavailable("the file read back differs".into())));
            }
        }
        self.save_config(Kind::File)?;
        // The copy is checked: the source can go. A failure here leaves a second copy, no loss.
        match &mut self.store {
            Store::Bundle(b) => {
                let _ = b.clear();
            }
            Store::Os(o) => {
                for n in source.keys() {
                    let _ = o.remove(n);
                }
            }
            Store::File(..) => {}
        }
        self.store = Store::File(target, Kind::File);
        Ok(Access::Ok)
    }

    fn move_to_keychain(&mut self, names: &[String], tails: &[String]) -> Result<Access, Error> {
        let file = match &self.store {
            Store::File(f, _) => FileStore {
                path: f.path.clone(),
            },
            _ => return Ok(Access::Ok),
        };
        let source = file.load()?;
        let _ = names;
        match &self.platform {
            Platform::Bundle(make) => {
                let mut b = self
                    .side
                    .take()
                    .unwrap_or_else(|| Bundle::new(make(), self.dir.join(INDEX)));
                // The keychain may still hold keys from before a fresh start: they need reading,
                // or replacing the bundle would lose them. Unlock opens them first.
                let mut merged = match b.all() {
                    Ok(m) => m,
                    Err(e) => {
                        self.side = Some(b);
                        return match e {
                            Error::Unavailable(_) => Err(e),
                            _ => Ok(e.access()),
                        };
                    }
                };
                // The file's values win; keys only in the keychain stay.
                merged.extend(source.clone());
                if let Err(e) = b.replace(&merged) {
                    self.side = Some(b);
                    return Err(e);
                }
                let back =
                    b.kc.read(BUNDLE, false)
                        .map_err(Error::from)
                        .and_then(|t| parse(&t.unwrap_or_default()));
                if back.as_ref().ok() != Some(&merged) {
                    self.side = Some(b);
                    return Err(back.err().unwrap_or_else(|| {
                        Error::Unavailable("the keychain read back differs".into())
                    }));
                }
                b.rebuild_index(&merged, tails);
                self.save_config(Kind::Keychain)?;
                let _ = std::fs::remove_file(&file.path);
                self.store = Store::Bundle(b);
            }
            Platform::Items(make) => {
                let o = OsItems { items: make() };
                for (k, v) in &source {
                    o.set(k, v)?;
                }
                for (k, v) in &source {
                    if o.get(k)?.as_deref() != Some(v.as_str()) {
                        return Err(Error::Unavailable("the keychain read back differs".into()));
                    }
                }
                self.save_config(Kind::Keychain)?;
                let _ = std::fs::remove_file(&file.path);
                self.store = Store::Os(o);
            }
        }
        Ok(Access::Ok)
    }
}

// ---------------------------------------------------------------- macOS

#[cfg(target_os = "macos")]
mod mac {
    use super::{KcError, Keychain, SERVICE};
    use security_framework::base::Error as SfError;
    use security_framework::item::{ItemClass, ItemSearchOptions, Limit, Reference, SearchResult};
    use security_framework::os::macos::keychain::SecKeychain;

    const NOT_FOUND: i32 = -25300;

    fn map(e: SfError) -> KcError {
        match e.code() {
            -25293 | -25308 => KcError::NeedsApproval,
            -128 => KcError::Denied,
            c => KcError::Other(format!("keychain error {c}")),
        }
    }

    /// The login keychain through Security.framework. Every call but a read with `allow_prompt`
    /// runs with user interaction off, so macOS answers with an error instead of a dialog.
    pub struct MacKeychain;

    fn search(
        kc: &SecKeychain,
        account: Option<&str>,
        refs: bool,
    ) -> Result<Vec<SearchResult>, KcError> {
        let mut o = ItemSearchOptions::new();
        o.class(ItemClass::generic_password())
            .keychains(std::slice::from_ref(kc))
            .service(SERVICE)
            .limit(Limit::All);
        if let Some(a) = account {
            o.account(a);
        }
        if refs {
            o.load_refs(true);
        } else {
            o.load_attributes(true);
        }
        match o.search() {
            Ok(r) => Ok(r),
            Err(e) if e.code() == NOT_FOUND => Ok(vec![]),
            Err(e) => Err(map(e)),
        }
    }

    impl Keychain for MacKeychain {
        fn read(&self, account: &str, allow_prompt: bool) -> Result<Option<String>, KcError> {
            let kc = SecKeychain::default().map_err(map)?;
            let _lock = if allow_prompt {
                None
            } else {
                Some(SecKeychain::disable_user_interaction().map_err(map)?)
            };
            match kc.find_generic_password(SERVICE, account) {
                Ok((pw, _)) => String::from_utf8(pw.as_ref().to_vec())
                    .map(Some)
                    .map_err(|_| KcError::Other("not text".into())),
                Err(e) if e.code() == NOT_FOUND => Ok(None),
                Err(e) => Err(map(e)),
            }
        }

        fn add(&self, account: &str, value: &str) -> Result<(), KcError> {
            let kc = SecKeychain::default().map_err(map)?;
            let _lock = SecKeychain::disable_user_interaction().map_err(map)?;
            kc.add_generic_password(SERVICE, account, value.as_bytes())
                .map_err(map)
        }

        fn delete(&self, account: &str) -> Result<(), KcError> {
            let kc = SecKeychain::default().map_err(map)?;
            let _lock = SecKeychain::disable_user_interaction().map_err(map)?;
            for r in search(&kc, Some(account), true)? {
                if let SearchResult::Ref(Reference::KeychainItem(i)) = r {
                    i.delete();
                }
            }
            // SecKeychainItemDelete says nothing: look again.
            if search(&kc, Some(account), false)?.is_empty() {
                Ok(())
            } else {
                Err(KcError::Other("the item could not be deleted".into()))
            }
        }

        fn accounts(&self) -> Result<Vec<String>, KcError> {
            let kc = SecKeychain::default().map_err(map)?;
            let _lock = SecKeychain::disable_user_interaction().map_err(map)?;
            Ok(search(&kc, None, false)?
                .iter()
                .filter_map(|r| r.simplify_dict())
                .filter_map(|d| d.get("acct").cloned())
                .collect())
        }
    }
}

// ---------------------------------------------------------------- Tauri

/// The one lock every secret call goes through: on macOS, turning user interaction off is
/// process-wide, so no two keychain calls may overlap.
pub struct SecretsState(pub Arc<Mutex<Secrets>>);

pub fn init(dir: PathBuf) -> SecretsState {
    let debug = cfg!(debug_assertions);
    let dev_keychain = std::env::var_os("SHIRO_DEV_USE_KEYCHAIN").is_some_and(|v| !v.is_empty());
    #[cfg(target_os = "macos")]
    let platform = Platform::Bundle(Box::new(|| Box::new(mac::MacKeychain)));
    #[cfg(not(target_os = "macos"))]
    let platform = Platform::Items(Box::new(|| Box::new(Keyring)));
    SecretsState(Arc::new(Mutex::new(Secrets::open(
        dir,
        debug,
        dev_keychain,
        platform,
    ))))
}

/// Runs `f` off the main thread, so the window stays alive behind a system dialog.
async fn with<T: Send + 'static>(
    state: tauri::State<'_, SecretsState>,
    f: impl FnOnce(&mut Secrets) -> Result<T, Error> + Send + 'static,
) -> Result<T, String> {
    let s = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut g = s
            .lock()
            .map_err(|_| Error::Unavailable("busy".into()).code())?;
        f(&mut g).map_err(|e| e.code())
    })
    .await
    .map_err(|_| Error::Unavailable("stopped".into()).code())?
}

#[tauri::command]
pub async fn secret_get(
    state: tauri::State<'_, SecretsState>,
    name: String,
) -> Result<Option<String>, String> {
    with(state, move |s| s.get(&name)).await
}

#[tauri::command]
pub async fn secret_set(
    state: tauri::State<'_, SecretsState>,
    name: String,
    value: String,
    tail: Option<bool>,
    background: Option<bool>,
) -> Result<(), String> {
    with(state, move |s| {
        s.set(
            &name,
            &value,
            tail.unwrap_or(false),
            background.unwrap_or(false),
        )
    })
    .await
}

#[tauri::command]
pub async fn secret_remove(
    state: tauri::State<'_, SecretsState>,
    name: String,
) -> Result<(), String> {
    with(state, move |s| s.remove(&name)).await
}

#[tauri::command]
pub async fn secret_status(
    state: tauri::State<'_, SecretsState>,
    names: Vec<String>,
    tails: Vec<String>,
) -> Result<Status, String> {
    with(state, move |s| Ok(s.status(&names, &tails))).await
}

#[tauri::command]
pub async fn secret_unlock(state: tauri::State<'_, SecretsState>) -> Result<Access, String> {
    with(state, |s| Ok(s.unlock())).await
}

#[tauri::command]
pub async fn secret_move(
    state: tauri::State<'_, SecretsState>,
    to: String,
    names: Vec<String>,
    tails: Option<Vec<String>>,
    fresh: Option<bool>,
) -> Result<Access, String> {
    let to = match to.as_str() {
        "file" => Kind::File,
        "keychain" => Kind::Keychain,
        _ => return Err(Error::Unavailable("unknown store".into()).code()),
    };
    with(state, move |s| {
        s.move_to(
            to,
            &names,
            &tails.unwrap_or_default(),
            fresh.unwrap_or(false),
        )
    })
    .await
}

// ---------------------------------------------------------------- tests

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc as SArc;

    /// One keychain item as the fake keeps it: its value and whether this build may read it
    /// without asking (it created the item, or the writer allowed it).
    #[derive(Clone)]
    struct FakeItem {
        value: String,
        approved: bool,
    }

    #[derive(Default)]
    struct FakeState {
        items: BTreeMap<String, FakeItem>,
        /// Every call, in order: "read secrets prompt", "add secrets.next", "delete secrets"...
        log: Vec<String>,
        /// The writer's answer to a dialog: approve, or deny.
        deny: bool,
        /// Fails the call whose log line equals this, once.
        fail_at: Option<String>,
        /// A read-back that returns something else (a corrupted write).
        garble_reads: bool,
        /// Unreadable even with a prompt (the keychain is broken for this item).
        broken: BTreeSet<String>,
    }

    #[derive(Clone, Default)]
    struct Fake(SArc<Mutex<FakeState>>);

    impl Fake {
        fn with_item(self, account: &str, value: &str, approved: bool) -> Self {
            self.0.lock().unwrap().items.insert(
                account.into(),
                FakeItem {
                    value: value.into(),
                    approved,
                },
            );
            self
        }
        fn log(&self) -> Vec<String> {
            self.0.lock().unwrap().log.clone()
        }
        fn clear_log(&self) {
            self.0.lock().unwrap().log.clear();
        }
        fn value(&self, account: &str) -> Option<String> {
            self.0
                .lock()
                .unwrap()
                .items
                .get(account)
                .map(|i| i.value.clone())
        }
        fn accounts(&self) -> Vec<String> {
            self.0.lock().unwrap().items.keys().cloned().collect()
        }
        /// The app was rebuilt: nothing it made before may be read without asking.
        fn rebuild(&self) {
            for i in self.0.lock().unwrap().items.values_mut() {
                i.approved = false;
            }
        }
        fn fail_at(&self, line: &str) {
            self.0.lock().unwrap().fail_at = Some(line.into());
        }
        fn bundle(&self) -> Map {
            parse(&self.value(BUNDLE).unwrap()).unwrap()
        }
        fn prompts(&self) -> usize {
            self.log().iter().filter(|l| l.ends_with(" prompt")).count()
        }
    }

    impl Keychain for Fake {
        fn read(&self, account: &str, allow_prompt: bool) -> Result<Option<String>, KcError> {
            let mut s = self.0.lock().unwrap();
            let line = format!(
                "read {account}{}",
                if allow_prompt { " prompt" } else { "" }
            );
            s.log.push(line.clone());
            if s.fail_at.as_deref() == Some(&line) {
                s.fail_at = None;
                return Err(KcError::Other("fake failure".into()));
            }
            let deny = s.deny;
            let garble = s.garble_reads;
            let broken = s.broken.contains(account);
            let Some(item) = s.items.get_mut(account) else {
                return Ok(None);
            };
            if broken {
                return Err(KcError::Other("broken".into()));
            }
            if !item.approved {
                if !allow_prompt {
                    return Err(KcError::NeedsApproval);
                }
                if deny {
                    return Err(KcError::Denied);
                }
                item.approved = true;
            }
            if garble && account == BUNDLE {
                return Ok(Some("{}".into()));
            }
            Ok(Some(item.value.clone()))
        }
        fn add(&self, account: &str, value: &str) -> Result<(), KcError> {
            let mut s = self.0.lock().unwrap();
            let line = format!("add {account}");
            s.log.push(line.clone());
            if s.fail_at.as_deref() == Some(&line) {
                s.fail_at = None;
                return Err(KcError::Other("fake failure".into()));
            }
            if s.items.contains_key(account) {
                return Err(KcError::Other("duplicate".into()));
            }
            s.items.insert(
                account.into(),
                FakeItem {
                    value: value.into(),
                    approved: true,
                },
            );
            Ok(())
        }
        fn delete(&self, account: &str) -> Result<(), KcError> {
            let mut s = self.0.lock().unwrap();
            let line = format!("delete {account}");
            s.log.push(line.clone());
            if s.fail_at.as_deref() == Some(&line) {
                s.fail_at = None;
                return Err(KcError::Other("fake failure".into()));
            }
            s.items.remove(account);
            Ok(())
        }
        fn accounts(&self) -> Result<Vec<String>, KcError> {
            let mut s = self.0.lock().unwrap();
            s.log.push("accounts".into());
            Ok(s.items.keys().cloned().collect())
        }
    }

    #[derive(Clone, Default)]
    struct FakeItems(SArc<Mutex<Map>>);
    impl Items for FakeItems {
        fn get(&self, name: &str) -> Result<Option<String>, String> {
            Ok(self.0.lock().unwrap().get(name).cloned())
        }
        fn set(&self, name: &str, value: &str) -> Result<(), String> {
            self.0.lock().unwrap().insert(name.into(), value.into());
            Ok(())
        }
        fn remove(&self, name: &str) -> Result<(), String> {
            self.0.lock().unwrap().remove(name);
            Ok(())
        }
    }

    fn json(pairs: &[(&str, &str)]) -> String {
        serde_json::to_string(
            &pairs
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect::<Map>(),
        )
        .unwrap()
    }

    fn mac(dir: &Path, kc: &Fake) -> Secrets {
        let k = kc.clone();
        Secrets::open(
            dir.to_path_buf(),
            false,
            false,
            Platform::Bundle(Box::new(move || Box::new(k.clone()))),
        )
    }

    fn strs(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    /// No call outside `unlock` ever passes allow_prompt = true.
    fn no_prompt_outside_unlock(kc: &Fake) {
        assert_eq!(kc.prompts(), 0, "a call other than unlock could prompt");
    }

    // -------------------------------------------------- the dangerous line first

    #[test]
    fn a_write_never_replaces_a_bundle_it_could_not_read() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(BUNDLE, &json(&[("openai", "sk-old-1234567")]), false);
        let mut s = mac(dir.path(), &kc);
        assert_eq!(
            s.set("anthropic", "sk-ant-123456789", true, false),
            Err(Error::NeedsApproval)
        );
        assert_eq!(s.remove("openai"), Err(Error::NeedsApproval));
        assert!(!kc
            .log()
            .iter()
            .any(|l| l.starts_with("delete") || l.starts_with("add")));
        assert_eq!(kc.bundle().get("openai").unwrap(), "sk-old-1234567");
        no_prompt_outside_unlock(&kc);
    }

    #[test]
    fn get_on_an_unapproved_item_needs_approval_without_prompting() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(BUNDLE, &json(&[("openai", "sk-1")]), false);
        let mut s = mac(dir.path(), &kc);
        assert_eq!(s.get("openai"), Err(Error::NeedsApproval));
        assert_eq!(
            s.get("openai").unwrap_err().code(),
            "secrets:needs-approval"
        );
        let st = s.status(&strs(&["openai"]), &strs(&["openai"]));
        assert_eq!(st.access, Access::NeedsApproval);
        no_prompt_outside_unlock(&kc);
    }

    #[test]
    fn a_first_key_needs_no_approval() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("openai", "sk-abcdefghijkl", true, false).unwrap();
        assert_eq!(s.get("openai").unwrap().as_deref(), Some("sk-abcdefghijkl"));
        assert_eq!(kc.accounts(), vec![BUNDLE.to_string()]);
        no_prompt_outside_unlock(&kc);
    }

    #[test]
    fn background_writes_wait_in_memory_until_an_unlock() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(BUNDLE, &json(&[("openai", "sk-1")]), false);
        let mut s = mac(dir.path(), &kc);
        s.set("connector:a", "{\"access\":\"t2\"}", false, true)
            .unwrap();
        assert_eq!(
            s.get("connector:a").unwrap().as_deref(),
            Some("{\"access\":\"t2\"}")
        );
        assert!(!kc
            .log()
            .iter()
            .any(|l| l.starts_with("delete") || l.starts_with("add")));
        no_prompt_outside_unlock(&kc);
        assert_eq!(s.unlock(), Access::Ok);
        let b = kc.bundle();
        assert_eq!(b.get("openai").unwrap(), "sk-1");
        assert_eq!(b.get("connector:a").unwrap(), "{\"access\":\"t2\"}");
    }

    #[test]
    fn unlock_reads_then_replaces_so_this_build_owns_the_item() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(BUNDLE, &json(&[("openai", "sk-1")]), false);
        let mut s = mac(dir.path(), &kc);
        assert_eq!(s.unlock(), Access::Ok);
        assert_eq!(kc.prompts(), 1);
        let log = kc.log();
        let at = log.iter().position(|l| l == "read secrets prompt").unwrap();
        assert!(log[at..].iter().any(|l| l == "add secrets.next"));
        assert!(log[at..].iter().any(|l| l == "delete secrets"));
        assert!(log[at..].iter().any(|l| l == "add secrets"));
        kc.clear_log();
        assert_eq!(s.get("openai").unwrap().as_deref(), Some("sk-1"));
        assert!(kc.log().is_empty(), "served from the cache");
        // The next launch of the same build reads silently.
        let mut again = mac(dir.path(), &kc);
        assert_eq!(again.get("openai").unwrap().as_deref(), Some("sk-1"));
        assert_eq!(kc.prompts(), 0);
    }

    #[test]
    fn unlock_with_nothing_saved_makes_no_item() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        assert_eq!(s.unlock(), Access::Ok);
        assert!(kc.accounts().is_empty());
    }

    #[test]
    fn deny_returns_denied_and_deletes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(BUNDLE, &json(&[("openai", "sk-1")]), false);
        kc.0.lock().unwrap().deny = true;
        let mut s = mac(dir.path(), &kc);
        assert_eq!(s.unlock(), Access::Denied);
        assert!(!kc
            .log()
            .iter()
            .any(|l| l.starts_with("delete") || l.starts_with("add")));
        assert_eq!(kc.bundle().get("openai").unwrap(), "sk-1");
        assert_eq!(s.get("openai"), Err(Error::NeedsApproval));
        assert_eq!(Error::Denied.code(), "secrets:denied");
    }

    #[test]
    fn a_crash_at_any_step_of_a_replace_loses_nothing() {
        for step in [
            "add secrets.next",
            "delete secrets",
            "add secrets",
            "delete secrets.next",
        ] {
            let dir = tempfile::tempdir().unwrap();
            let kc = Fake::default();
            let mut s = mac(dir.path(), &kc);
            s.set("openai", "sk-1", true, false).unwrap();
            kc.fail_at(step);
            let r = s.set("anthropic", "sk-2", true, false);
            // The next launch, after a rebuild: unlock, then read.
            kc.rebuild();
            let mut next = mac(dir.path(), &kc);
            assert_eq!(next.unlock(), Access::Ok, "{step}");
            assert_eq!(
                next.get("openai").unwrap().as_deref(),
                Some("sk-1"),
                "{step}"
            );
            let anthropic = next.get("anthropic").unwrap();
            if r.is_ok() {
                assert_eq!(anthropic.as_deref(), Some("sk-2"), "{step}");
            }
            assert!(
                anthropic.is_none() || anthropic.as_deref() == Some("sk-2"),
                "{step}"
            );
            // And the keychain is back to one item.
            assert_eq!(kc.accounts(), vec![BUNDLE.to_string()], "{step}");
        }
    }

    #[test]
    fn a_crash_mid_replace_does_not_bring_a_removed_key_back() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("openai", "sk-1", true, false).unwrap();
        s.set("brave", "b-1", false, false).unwrap();
        kc.fail_at("delete secrets");
        assert!(s.remove("brave").is_err());
        kc.rebuild();
        let mut next = mac(dir.path(), &kc);
        assert_eq!(next.unlock(), Access::Ok);
        assert_eq!(next.get("brave").unwrap(), None);
        assert_eq!(next.get("openai").unwrap().as_deref(), Some("sk-1"));
    }

    #[test]
    fn tails_are_kept_for_provider_keys_only() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("openai", "sk-abcdefgh1234", true, false).unwrap();
        s.set("openrouter", "short", true, false).unwrap();
        s.set("shiro.session", "tok-abcdefgwxyz", false, false)
            .unwrap();
        s.set("shiro.backupPassphrase", "a long secret qqqq", false, false)
            .unwrap();
        let text = std::fs::read_to_string(dir.path().join(INDEX)).unwrap();
        let idx: BTreeMap<String, Option<String>> = serde_json::from_str(&text).unwrap();
        assert_eq!(idx["openai"].as_deref(), Some("1234"));
        assert_eq!(idx["openrouter"], None);
        assert_eq!(idx["shiro.session"], None);
        assert_eq!(idx["shiro.backupPassphrase"], None);
        assert!(!text.contains("wxyz") && !text.contains("qqqq"));
        // A later launch, locked: saved marks and tails come from the index.
        kc.rebuild();
        let mut next = mac(dir.path(), &kc);
        let st = next.status(
            &strs(&["openai", "anthropic"]),
            &strs(&["openai", "anthropic"]),
        );
        assert_eq!(st.access, Access::NeedsApproval);
        assert_eq!(
            st.items["openai"],
            Item {
                saved: true,
                tail: Some("1234".into())
            }
        );
        assert!(!st.items["anthropic"].saved);
        assert!(st.items["shiro.session"].saved);
        assert_eq!(st.items["shiro.session"].tail, None);
        no_prompt_outside_unlock(&kc);
    }

    #[test]
    fn a_status_about_other_names_leaves_the_tails_alone() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("anthropic", "sk-ant-1234567890", true, false)
            .unwrap();
        // Backups ask about their passphrase alone, with no provider keys in `tails`.
        s.status(&strs(&["shiro.backupPassphrase"]), &[]);
        let text = std::fs::read_to_string(dir.path().join(INDEX)).unwrap();
        let idx: BTreeMap<String, Option<String>> = serde_json::from_str(&text).unwrap();
        assert_eq!(idx["anthropic"].as_deref(), Some("7890"));
    }

    #[test]
    fn status_fills_a_missing_tail_once_readable() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(
            BUNDLE,
            &json(&[
                ("openai", "sk-abcdefgh9876"),
                ("shiro.session", "tok-123456789"),
            ]),
            true,
        );
        let mut s = mac(dir.path(), &kc);
        let st = s.status(&strs(&["openai"]), &strs(&["openai"]));
        assert_eq!(st.access, Access::Ok);
        assert_eq!(st.items["openai"].tail.as_deref(), Some("9876"));
        assert_eq!(st.items["shiro.session"].tail, None);
        let text = std::fs::read_to_string(dir.path().join(INDEX)).unwrap();
        assert!(text.contains("9876") && !text.contains("6789"));
    }

    #[test]
    fn migration_merges_old_items_and_the_bundle_wins() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default()
            .with_item(BUNDLE, &json(&[("openai", "sk-bundle")]), false)
            .with_item("openai", "sk-legacy", false)
            .with_item("anthropic", "sk-ant", false);
        let mut s = mac(dir.path(), &kc);
        // Before any unlock, You › Keys sees the old items as saved.
        let st = s.status(&strs(&["anthropic"]), &[]);
        assert!(st.items["anthropic"].saved);
        assert_eq!(s.unlock(), Access::Ok);
        let b = kc.bundle();
        assert_eq!(b["openai"], "sk-bundle");
        assert_eq!(b["anthropic"], "sk-ant");
        assert_eq!(kc.accounts(), vec![BUNDLE.to_string()]);
    }

    #[test]
    fn migration_runs_silently_when_the_old_items_are_readable() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item("openai", "sk-legacy", true);
        let mut s = mac(dir.path(), &kc);
        assert_eq!(s.get("openai").unwrap().as_deref(), Some("sk-legacy"));
        assert_eq!(kc.accounts(), vec![BUNDLE.to_string()]);
        no_prompt_outside_unlock(&kc);
    }

    #[test]
    fn migration_deletes_nothing_when_the_read_back_differs() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item("openai", "sk-legacy", true);
        kc.0.lock().unwrap().garble_reads = true;
        let mut s = mac(dir.path(), &kc);
        let _ = s.get("openai");
        assert_eq!(kc.value("openai").as_deref(), Some("sk-legacy"));
        assert!(!kc.log().iter().any(|l| l == "delete openai"));
    }

    #[test]
    fn an_unreadable_old_item_stays_and_is_not_lost() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default()
            .with_item("openai", "sk-legacy", true)
            .with_item("anthropic", "sk-ant", false);
        let mut s = mac(dir.path(), &kc);
        assert_eq!(s.get("openai").unwrap().as_deref(), Some("sk-legacy"));
        // Locked, not missing.
        assert_eq!(s.get("anthropic"), Err(Error::NeedsApproval));
        assert_eq!(kc.value("anthropic").as_deref(), Some("sk-ant"));
        assert_eq!(
            s.status(&strs(&["anthropic"]), &[]).access,
            Access::NeedsApproval
        );
        no_prompt_outside_unlock(&kc);
        assert_eq!(s.unlock(), Access::Ok);
        assert_eq!(s.get("anthropic").unwrap().as_deref(), Some("sk-ant"));
        assert_eq!(kc.accounts(), vec![BUNDLE.to_string()]);
    }

    #[test]
    fn a_broken_old_item_is_left_alone() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item("anthropic", "sk-ant", false);
        kc.0.lock().unwrap().broken.insert("anthropic".into());
        let mut s = mac(dir.path(), &kc);
        assert!(matches!(s.unlock(), Access::Unavailable));
        assert_eq!(kc.value("anthropic").as_deref(), Some("sk-ant"));
    }

    #[test]
    fn a_failed_old_item_delete_is_not_retried_this_launch() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item("openai", "sk-legacy", true);
        kc.fail_at("delete openai");
        let mut s = mac(dir.path(), &kc);
        assert_eq!(s.get("openai").unwrap().as_deref(), Some("sk-legacy"));
        assert_eq!(kc.value("openai").as_deref(), Some("sk-legacy"));
        kc.clear_log();
        assert_eq!(s.unlock(), Access::Ok);
        s.set("brave", "b", false, false).unwrap();
        s.status(&[], &[]);
        assert!(!kc
            .log()
            .iter()
            .any(|l| l.starts_with("read openai") || l == "delete openai"));
        // The next launch tries again.
        let mut next = mac(dir.path(), &kc);
        next.get("openai").unwrap();
        assert_eq!(kc.value("openai"), None);
    }

    #[test]
    fn remove_also_removes_a_leftover_old_item() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default()
            .with_item(BUNDLE, &json(&[("openai", "sk-1")]), true)
            .with_item("openai", "sk-legacy", false);
        let mut s = mac(dir.path(), &kc);
        s.remove("openai").unwrap();
        assert_eq!(kc.accounts(), vec![BUNDLE.to_string()]);
        assert_eq!(s.get("openai").unwrap(), None);
        let mut next = mac(dir.path(), &kc);
        assert_eq!(next.get("openai").unwrap(), None);
        assert!(!next.status(&strs(&["openai"]), &[]).items["openai"].saved);
    }

    // -------------------------------------------------- choosing

    #[test]
    fn store_selection() {
        assert_eq!(
            choose(true, false, Some(r#"{"store":"file"}"#)),
            Kind::DevFile
        );
        assert_eq!(choose(true, true, None), Kind::Keychain);
        assert_eq!(choose(true, true, Some(r#"{"store":"file"}"#)), Kind::File);
        assert_eq!(
            choose(false, false, Some(r#"{"store":"file"}"#)),
            Kind::File
        );
        assert_eq!(
            choose(false, false, Some(r#"{"store":"keychain"}"#)),
            Kind::Keychain
        );
        assert_eq!(choose(false, false, Some("not json")), Kind::Keychain);
        assert_eq!(choose(false, false, None), Kind::Keychain);
    }

    #[test]
    fn a_dev_build_uses_its_own_file_and_cannot_move() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item("openai", "sk-legacy", false);
        let k = kc.clone();
        let mut s = Secrets::open(
            dir.path().into(),
            true,
            false,
            Platform::Bundle(Box::new(move || Box::new(k.clone()))),
        );
        assert_eq!(s.kind(), Kind::DevFile);
        assert_eq!(s.get("openai").unwrap(), None);
        s.set("openai", "sk-dev", true, false).unwrap();
        assert!(dir.path().join(DEV_FILE).exists());
        assert_eq!(s.status(&[], &[]).store, "dev-file");
        assert_eq!(s.unlock(), Access::Ok);
        assert!(s.move_to(Kind::File, &[], &[], false).is_err());
        assert!(kc.log().is_empty(), "never touched the keychain");
    }

    // -------------------------------------------------- the file

    #[test]
    fn file_round_trip_owner_only_and_a_failed_write_keeps_the_old_file() {
        let dir = tempfile::tempdir().unwrap();
        let f = FileStore {
            path: dir.path().join(FILE),
        };
        let mut m = Map::new();
        m.insert("openai".into(), "sk-1".into());
        f.save(&m).unwrap();
        assert_eq!(f.load().unwrap(), m);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&f.path).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        // The temporary file cannot be made: the write fails, the old file stays whole.
        std::fs::create_dir(f.path.with_extension("json.tmp")).unwrap();
        let mut other = m.clone();
        other.insert("brave".into(), "b".into());
        assert!(f.save(&other).is_err());
        assert_eq!(f.load().unwrap(), m);
    }

    #[test]
    fn a_damaged_file_is_an_error_not_empty() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(FILE), "{not json").unwrap();
        std::fs::write(dir.path().join(CONFIG), r#"{"store":"file"}"#).unwrap();
        let mut s = mac(dir.path(), &Fake::default());
        assert!(matches!(s.get("openai"), Err(Error::Unavailable(_))));
        assert!(s.set("openai", "x", true, false).is_err());
        assert_eq!(
            std::fs::read_to_string(dir.path().join(FILE)).unwrap(),
            "{not json"
        );
    }

    #[test]
    fn errors_never_hold_a_value() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(FILE), "sk-secret-value{").unwrap();
        std::fs::write(dir.path().join(CONFIG), r#"{"store":"file"}"#).unwrap();
        let mut s = mac(dir.path(), &Fake::default());
        let e = s.get("openai").unwrap_err().code();
        assert!(!e.contains("sk-secret"));
    }

    // -------------------------------------------------- moving

    #[test]
    fn move_to_a_file_and_back() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("openai", "sk-abcdefgh1234", true, false).unwrap();
        s.set("shiro.session", "tok", false, false).unwrap();
        let names = strs(&["openai", "shiro.session"]);
        let tails = strs(&["openai"]);
        assert_eq!(
            s.move_to(Kind::File, &names, &tails, false).unwrap(),
            Access::Ok
        );
        assert_eq!(s.kind(), Kind::File);
        assert!(kc.accounts().is_empty());
        assert_eq!(s.get("openai").unwrap().as_deref(), Some("sk-abcdefgh1234"));
        assert_eq!(s.status(&[], &[]).store, "file");
        // A new launch stays on the file.
        let mut again = mac(dir.path(), &kc);
        assert_eq!(again.kind(), Kind::File);
        assert_eq!(
            again
                .move_to(Kind::Keychain, &names, &tails, false)
                .unwrap(),
            Access::Ok
        );
        assert!(!dir.path().join(FILE).exists());
        assert_eq!(kc.bundle()["shiro.session"], "tok");
        let st = again.status(&names, &tails);
        assert_eq!(st.store, "keychain");
        assert_eq!(st.items["openai"].tail.as_deref(), Some("1234"));
        assert_eq!(mac(dir.path(), &kc).kind(), Kind::Keychain);
        no_prompt_outside_unlock(&kc);
    }

    #[test]
    fn a_move_from_a_locked_keychain_needs_approval_and_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(BUNDLE, &json(&[("openai", "sk-1")]), false);
        let mut s = mac(dir.path(), &kc);
        assert_eq!(
            s.move_to(Kind::File, &strs(&["openai"]), &[], false)
                .unwrap(),
            Access::NeedsApproval
        );
        assert_eq!(s.kind(), Kind::Keychain);
        assert!(!dir.path().join(FILE).exists());
        assert!(!dir.path().join(CONFIG).exists());
        assert_eq!(kc.bundle()["openai"], "sk-1");
    }

    #[test]
    fn a_failure_while_moving_keeps_the_old_store() {
        // To a file: the file cannot be written.
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("openai", "sk-1", true, false).unwrap();
        std::fs::create_dir(dir.path().join(FILE).with_extension("json.tmp")).unwrap();
        assert!(s.move_to(Kind::File, &[], &[], false).is_err());
        assert_eq!(s.kind(), Kind::Keychain);
        assert_eq!(kc.bundle()["openai"], "sk-1");
        assert!(!dir.path().join(CONFIG).exists());
        assert_eq!(mac(dir.path(), &kc).kind(), Kind::Keychain);

        // To the keychain: the bundle cannot be added.
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(CONFIG), r#"{"store":"file"}"#).unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("openai", "sk-1", true, false).unwrap();
        kc.fail_at("add secrets");
        assert!(s.move_to(Kind::Keychain, &[], &[], false).is_err());
        assert_eq!(s.kind(), Kind::File);
        assert_eq!(s.get("openai").unwrap().as_deref(), Some("sk-1"));
        assert_eq!(mac(dir.path(), &kc).kind(), Kind::File);

        // To the keychain: the read-back differs.
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(CONFIG), r#"{"store":"file"}"#).unwrap();
        let kc = Fake::default();
        let mut s = mac(dir.path(), &kc);
        s.set("openai", "sk-1", true, false).unwrap();
        kc.0.lock().unwrap().garble_reads = true;
        assert!(s.move_to(Kind::Keychain, &[], &[], false).is_err());
        assert_eq!(s.kind(), Kind::File);
        assert!(dir.path().join(FILE).exists());
    }

    #[test]
    fn a_fresh_file_never_touches_the_keychain_and_moving_back_merges() {
        let dir = tempfile::tempdir().unwrap();
        let kc = Fake::default().with_item(
            BUNDLE,
            &json(&[("openai", "sk-old"), ("anthropic", "sk-ant")]),
            false,
        );
        let mut s = mac(dir.path(), &kc);
        kc.clear_log();
        assert_eq!(
            s.move_to(Kind::File, &strs(&["openai"]), &[], true)
                .unwrap(),
            Access::Ok
        );
        assert!(kc.log().is_empty(), "the keychain was not touched");
        assert_eq!(s.kind(), Kind::File);
        assert_eq!(s.get("openai").unwrap(), None);
        s.set("openai", "sk-new", true, false).unwrap();
        // Back to the keychain: it still holds keys, so it must be opened first.
        assert_eq!(
            s.move_to(Kind::Keychain, &[], &[], false).unwrap(),
            Access::NeedsApproval
        );
        assert_eq!(s.kind(), Kind::File);
        no_prompt_outside_unlock(&kc);
        assert_eq!(s.unlock(), Access::Ok);
        assert_eq!(
            s.move_to(Kind::Keychain, &[], &[], false).unwrap(),
            Access::Ok
        );
        let b = kc.bundle();
        assert_eq!(b["openai"], "sk-new", "the file wins");
        assert_eq!(b["anthropic"], "sk-ant", "keychain-only names stay");
        assert!(!dir.path().join(FILE).exists());
    }

    #[test]
    fn moves_on_windows_and_linux_use_one_item_per_secret() {
        let dir = tempfile::tempdir().unwrap();
        let items = FakeItems::default();
        let i = items.clone();
        let mut s = Secrets::open(
            dir.path().into(),
            false,
            false,
            Platform::Items(Box::new(move || Box::new(i.clone()))),
        );
        s.set("openai", "sk-abcdefgh1234", true, false).unwrap();
        let st = s.status(&strs(&["openai", "brave"]), &strs(&["openai"]));
        assert_eq!(st.store, "keychain");
        assert_eq!(st.items["openai"].tail.as_deref(), Some("1234"));
        assert!(!st.items["brave"].saved);
        let names = strs(&["openai", "brave"]);
        s.move_to(Kind::File, &names, &[], false).unwrap();
        assert!(items.0.lock().unwrap().is_empty());
        s.move_to(Kind::Keychain, &names, &[], false).unwrap();
        assert_eq!(items.0.lock().unwrap()["openai"], "sk-abcdefgh1234");
        assert!(!dir.path().join(FILE).exists());
    }
}
