//! The vault's file commands, off the main thread.
//!
//! A command that is not `async` runs on the main thread, the one that takes the writer's keys
//! and draws the window. Every write is synced to the disk before it answers (`vault.rs`), which
//! on a Mac is a full flush: about ten milliseconds on a good day and a third of a second on a
//! bad one, four times a second while typing (the recovery copies) and six to ten times in a row
//! at each autosave.
//!
//! So each vault has a worker thread and a queue. A command is put in its vault's queue from the
//! main thread, in the order the page asked, and answered from the worker once the file is on the
//! disk: the page still waits for the sync, the window does not. One queue per vault keeps what
//! the main thread gave for free: two writes of one file land in the order they were asked, and
//! a read asked after a write sees it. Reads go through the queue for that reason.
//!
//! Made `async`, the same commands would each start on a thread of their own choosing, and a
//! recovery copy could land after the one that followed it.

use crate::vault;
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;
use tauri::ipc::{Invoke, InvokeBody, InvokeMessage, InvokeResolver, Response};
use tauri::Manager;

type Job = Box<dyn FnOnce() + Send>;
type Workers = HashMap<String, (Sender<Job>, JoinHandle<()>)>;

/// A worker with nothing to do for this long ends; the next command starts another.
const IDLE: Duration = Duration::from_secs(60);

/// One queue per key (a vault's root), each emptied in order by its own thread.
#[derive(Clone)]
pub struct Queues {
    workers: Arc<Mutex<Workers>>,
    idle: Duration,
}

impl Default for Queues {
    fn default() -> Self {
        Self::new(IDLE)
    }
}

impl Queues {
    fn new(idle: Duration) -> Self {
        Self {
            workers: Arc::default(),
            idle,
        }
    }

    /// Queues a job behind the others of its key and returns at once.
    pub fn submit(&self, key: &str, job: Job) {
        let mut workers = self.workers.lock().unwrap_or_else(|e| e.into_inner());
        // Sent while the map is held: a worker that gives up looks at its queue one last time
        // with the map held too, so no job is ever left with a worker that has gone.
        let job = match workers.get(key) {
            Some((queue, _)) => match queue.send(job) {
                Ok(()) => return,
                // Its thread is gone: another takes over.
                Err(mpsc::SendError(job)) => job,
            },
            None => job,
        };
        let (queue, jobs) = mpsc::channel::<Job>();
        let _ = queue.send(job);
        let (all, idle, name) = (self.workers.clone(), self.idle, key.to_string());
        let thread = std::thread::Builder::new()
            .name("vault-io".into())
            .spawn(move || work(jobs, &all, &name, idle))
            .expect("a thread for the vault's files");
        workers.insert(key.to_string(), (queue, thread));
    }

    /// Runs everything still queued, then ends the workers. For when the app quits: a recovery
    /// copy the page did not wait for is finished, never cut in half.
    pub fn finish(&self) {
        let workers = std::mem::take(&mut *self.workers.lock().unwrap_or_else(|e| e.into_inner()));
        for (_, (queue, thread)) in workers {
            drop(queue);
            let _ = thread.join();
        }
    }
}

fn work(jobs: Receiver<Job>, all: &Mutex<Workers>, key: &str, idle: Duration) {
    loop {
        match jobs.recv_timeout(idle) {
            Ok(job) => run(job),
            Err(RecvTimeoutError::Disconnected) => return,
            Err(RecvTimeoutError::Timeout) => {
                let mut all = all.lock().unwrap_or_else(|e| e.into_inner());
                match jobs.try_recv() {
                    Ok(job) => {
                        drop(all);
                        run(job);
                    }
                    Err(_) => {
                        // Still this worker's entry: `finish` may have taken it already.
                        if all
                            .get(key)
                            .is_some_and(|(_, t)| t.thread().id() == std::thread::current().id())
                        {
                            all.remove(key);
                        }
                        return;
                    }
                }
            }
        }
    }
}

/// A job that panics takes only itself down: the ones queued behind it still run.
fn run(job: Job) {
    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(job));
}

/// The commands that go through a vault's queue.
const COMMANDS: [&str; 9] = [
    "vault_list",
    "vault_read",
    "vault_write",
    "vault_exists",
    "vault_mkdir",
    "vault_rename",
    "vault_remove",
    "vault_read_bytes",
    "vault_write_bytes",
];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Args {
    root_path: String,
    #[serde(default)]
    path: String,
    #[serde(default)]
    dir: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    from: String,
    #[serde(default)]
    to: String,
}

/// The app's command handler, with the vault's file commands taken first: each is queued here, on
/// the main thread, and answered from its vault's worker.
pub fn first(
    rest: impl Fn(Invoke) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke) -> bool + Send + Sync + 'static {
    move |invoke| {
        if !COMMANDS.contains(&invoke.message.command()) {
            return rest(invoke);
        }
        let Invoke {
            message, resolver, ..
        } = invoke;
        let Some(key) = root_of(&message) else {
            resolver.reject("Missing rootPath");
            return true;
        };
        let queues = message.webview_ref().state::<Queues>().inner().clone();
        queues.submit(&key, Box::new(move || answer(&message, resolver)));
        true
    }
}

/// The vault a command is for: an argument, or a header when the body is a file's bytes.
fn root_of(message: &InvokeMessage) -> Option<String> {
    match message.payload() {
        InvokeBody::Json(args) => args.get("rootPath")?.as_str().map(str::to_string),
        InvokeBody::Raw(_) => header(message, "x-root").ok(),
    }
}

fn header(message: &InvokeMessage, name: &str) -> Result<String, String> {
    let raw = message
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .ok_or(format!("Missing {name}"))?;
    crate::percent_decode(raw)
}

/// Runs one command and answers the page. On the vault's worker thread.
fn answer(message: &InvokeMessage, resolver: InvokeResolver) {
    let app = message.webview_ref().app_handle().clone();
    let root = |path: &str| crate::root(&app, path);
    // A file's bytes: the body is the bytes, the root and path come in headers, percent-encoded.
    if message.command() == "vault_write_bytes" {
        let done = (|| {
            let InvokeBody::Raw(data) = message.payload() else {
                return Err("Expected raw bytes".to_string());
            };
            vault::write_bytes(
                &root(&header(message, "x-root")?)?,
                &header(message, "x-path")?,
                data,
            )
        })();
        return respond(resolver, done);
    }
    let args = match message.payload() {
        InvokeBody::Json(v) => Args::deserialize(v).map_err(|e| e.to_string()),
        InvokeBody::Raw(_) => Err("Expected arguments".to_string()),
    };
    let a = match args {
        Ok(a) => a,
        Err(e) => return resolver.reject(e),
    };
    let base = match root(&a.root_path) {
        Ok(b) => b,
        Err(e) => return resolver.reject(e),
    };
    match message.command() {
        "vault_list" => respond(resolver, vault::list(&base, &a.dir)),
        "vault_read" => respond(resolver, vault::read(&base, &a.path)),
        "vault_write" => respond(resolver, vault::write(&base, &a.path, &a.text)),
        "vault_exists" => respond(resolver, vault::exists(&base, &a.path)),
        "vault_mkdir" => respond(resolver, vault::mkdir(&base, &a.path)),
        "vault_rename" => respond(resolver, vault::rename(&base, &a.from, &a.to)),
        "vault_remove" => respond(resolver, vault::remove(&base, &a.path)),
        // Raw bytes, for media: sent as a binary response, not JSON.
        "vault_read_bytes" => respond(
            resolver,
            vault::read_bytes(&base, &a.path).map(Response::new),
        ),
        other => resolver.reject(format!("Unknown command {other}")),
    }
}

fn respond<T: tauri::ipc::IpcResponse>(resolver: InvokeResolver, result: Result<T, String>) {
    match result {
        Ok(v) => resolver.resolve(v),
        Err(e) => resolver.reject(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::Instant;

    fn log() -> (Arc<Mutex<Vec<u32>>>, impl Fn(u32, u64) -> Job) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let s = seen.clone();
        (seen, move |n, ms| {
            let s = s.clone();
            Box::new(move || {
                std::thread::sleep(Duration::from_millis(ms));
                s.lock().unwrap().push(n);
            })
        })
    }

    #[test]
    fn one_vaults_jobs_run_in_the_order_given() {
        let q = Queues::default();
        let (seen, job) = log();
        // The first is the slowest: run each on a thread of its own and it would land last.
        for n in 0..20 {
            q.submit("a", job(n, if n == 0 { 40 } else { 0 }));
        }
        q.finish();
        assert_eq!(*seen.lock().unwrap(), (0..20).collect::<Vec<_>>());
    }

    #[test]
    fn the_caller_never_waits_for_the_disk() {
        let q = Queues::default();
        let (seen, job) = log();
        let t = Instant::now();
        for n in 0..5 {
            q.submit("a", job(n, 60));
        }
        assert!(t.elapsed() < Duration::from_millis(50), "{:?}", t.elapsed());
        assert!(seen.lock().unwrap().len() < 5);
        q.finish();
        assert_eq!(seen.lock().unwrap().len(), 5);
    }

    #[test]
    fn a_slow_vault_does_not_hold_another() {
        let q = Queues::default();
        let (seen, job) = log();
        q.submit("slow", job(1, 300));
        q.submit("quick", job(2, 0));
        let t = Instant::now();
        while seen.lock().unwrap().is_empty() && t.elapsed() < Duration::from_secs(2) {
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(*seen.lock().unwrap(), vec![2]);
        q.finish();
        assert_eq!(*seen.lock().unwrap(), vec![2, 1]);
    }

    #[test]
    fn an_idle_worker_ends_and_the_next_job_starts_another() {
        let q = Queues::new(Duration::from_millis(30));
        let (seen, job) = log();
        q.submit("a", job(1, 0));
        let t = Instant::now();
        while !q.workers.lock().unwrap().is_empty() && t.elapsed() < Duration::from_secs(2) {
            std::thread::sleep(Duration::from_millis(5));
        }
        assert!(q.workers.lock().unwrap().is_empty());
        q.submit("a", job(2, 0));
        q.finish();
        assert_eq!(*seen.lock().unwrap(), vec![1, 2]);
    }

    #[test]
    fn no_job_is_lost_as_workers_come_and_go() {
        // Jobs arrive just as the worker gives up: each one still runs, once.
        let q = Queues::new(Duration::from_millis(1));
        let ran = Arc::new(AtomicUsize::new(0));
        for i in 0..300 {
            let ran = ran.clone();
            q.submit(
                "a",
                Box::new(move || {
                    ran.fetch_add(1, Ordering::SeqCst);
                }),
            );
            if i % 3 == 0 {
                std::thread::sleep(Duration::from_millis(1));
            }
        }
        q.finish();
        assert_eq!(ran.load(Ordering::SeqCst), 300);
    }

    #[test]
    fn a_job_that_panics_does_not_stop_the_vault() {
        let q = Queues::default();
        let (seen, job) = log();
        q.submit("a", Box::new(|| panic!("a job that fails")));
        std::thread::sleep(Duration::from_millis(50));
        q.submit("a", job(1, 0));
        q.finish();
        assert_eq!(*seen.lock().unwrap(), vec![1]);
    }
}
