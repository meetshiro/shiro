//! Connectors on this computer (plugins spec section 8): MCP servers the writer runs as a local
//! command, spoken to over stdio, one JSON-RPC message per line. The webview is the MCP client;
//! this file starts the process, passes lines both ways and stops it. Also the loopback address a
//! connector's OAuth sign-in comes back to, since the system browser cannot reach the webview.

use serde::Serialize;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Emitter, State};

/// A line longer than this is dropped: no MCP message should come near it.
const MAX_LINE: usize = 16 * 1024 * 1024;
const SIGN_IN_WITHIN: Duration = Duration::from_secs(300);

struct Proc {
    child: Child,
    stdin: ChildStdin,
}

impl Drop for Proc {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default)]
pub struct Procs {
    next: AtomicU64,
    running: Mutex<HashMap<u64, Proc>>,
}

#[derive(Serialize, Clone)]
struct Line {
    id: u64,
    line: String,
}

#[derive(Serialize, Clone)]
struct Exit {
    id: u64,
}

/// The command as the writer's shell would run it, so `npx` and `uvx` are on the PATH even when
/// the app was opened from the Dock. Arguments are passed as they are, never re-parsed.
fn command(program: &str, args: &[String]) -> Command {
    #[cfg(unix)]
    {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
        command_in(&shell, program, args)
    }
    #[cfg(windows)]
    {
        let mut c = Command::new("cmd");
        c.arg("/C").arg(program).args(args);
        c
    }
}

/// `command` for a given login shell. `exec "$0" "$@"` is POSIX: fish has no `$0` or `$@`, so it
/// hands over to `sh` with its own login PATH. A shell we do not know (csh, nushell) is not asked
/// at all: `sh` runs the command as a login shell itself.
#[cfg(unix)]
fn command_in(shell: &str, program: &str, args: &[String]) -> Command {
    const RUN: &str = "exec \"$0\" \"$@\"";
    const POSIX: [&str; 7] = ["sh", "bash", "zsh", "dash", "ksh", "ash", "mksh"];
    let name = shell.rsplit('/').next().unwrap_or(shell);
    let mut c;
    if name == "fish" {
        c = Command::new(shell);
        c.arg("-l")
            .arg("-c")
            .arg(format!("exec /bin/sh -c '{RUN}' $argv"));
    } else {
        c = Command::new(if POSIX.contains(&name) {
            shell
        } else {
            "/bin/sh"
        });
        c.arg("-lc").arg(RUN);
    }
    c.arg(program).args(args);
    c
}

/// Starts a command and reads its output a line at a time, until it exits.
fn start(
    program: &str,
    args: &[String],
    on_line: impl Fn(String) + Send + 'static,
    on_exit: impl FnOnce() + Send + 'static,
) -> Result<Proc, String> {
    let mut child = command(program, args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Could not start {program}: {e}"))?;
    let stdin = child.stdin.take().ok_or("No input to the command")?;
    let stdout = child.stdout.take().ok_or("No output from the command")?;
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        let mut buf = Vec::new();
        loop {
            buf.clear();
            match reader
                .by_ref()
                .take(MAX_LINE as u64 + 1)
                .read_until(b'\n', &mut buf)
            {
                Ok(0) | Err(_) => break,
                Ok(_) if buf.len() > MAX_LINE => continue,
                Ok(_) => {
                    let line = String::from_utf8_lossy(&buf).trim().to_string();
                    if !line.is_empty() {
                        on_line(line);
                    }
                }
            }
        }
        on_exit();
    });
    Ok(Proc { child, stdin })
}

/// Writes one JSON-RPC message as one line.
fn send_line(p: &mut Proc, line: &str) -> Result<(), String> {
    let one = line.replace('\n', " ");
    p.stdin
        .write_all(format!("{one}\n").as_bytes())
        .and_then(|_| p.stdin.flush())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn mcp_spawn(
    app: tauri::AppHandle,
    procs: State<'_, Procs>,
    command_line: String,
    args: Vec<String>,
) -> Result<u64, String> {
    if command_line.trim().is_empty() {
        return Err("No command".into());
    }
    let id = procs.next.fetch_add(1, Ordering::Relaxed) + 1;
    let lines = app.clone();
    let p = start(
        command_line.trim(),
        &args,
        move |line| {
            let _ = lines.emit("mcp-line", Line { id, line });
        },
        move || {
            let _ = app.emit("mcp-exit", Exit { id });
        },
    )?;
    procs
        .running
        .lock()
        .map_err(|e| e.to_string())?
        .insert(id, p);
    Ok(id)
}

#[tauri::command]
pub fn mcp_send(procs: State<'_, Procs>, id: u64, line: String) -> Result<(), String> {
    let mut running = procs.running.lock().map_err(|e| e.to_string())?;
    let p = running.get_mut(&id).ok_or("The connector stopped")?;
    send_line(p, &line)
}

#[tauri::command]
pub fn mcp_kill(procs: State<'_, Procs>, id: u64) -> Result<(), String> {
    procs.running.lock().map_err(|e| e.to_string())?.remove(&id);
    Ok(())
}

#[derive(Serialize, Clone)]
struct Callback {
    port: u16,
    query: HashMap<String, String>,
}

/// Decodes `%xx` and `+` in a query string value.
fn decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                match u8::from_str_radix(hex, 16) {
                    Ok(b) => {
                        out.push(b);
                        i += 2;
                    }
                    Err(_) => out.push(b'%'),
                }
            }
            b => out.push(b),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn parse_query(target: &str) -> HashMap<String, String> {
    let q = target.split_once('?').map(|(_, q)| q).unwrap_or("");
    q.split('&')
        .filter(|p| !p.is_empty())
        .map(|p| {
            let (k, v) = p.split_once('=').unwrap_or((p, ""));
            (decode(k), decode(v))
        })
        .collect()
}

/// Listens on 127.0.0.1 for one sign-in redirect, answers the browser, and hands the query to the
/// webview as an `oauth-callback` event. Returns the port for the redirect address.
#[tauri::command]
pub fn oauth_listen(app: tauri::AppHandle) -> Result<u16, String> {
    listen_once(move |port, query| {
        let _ = app.emit("oauth-callback", Callback { port, query });
    })
}

/// Waits on 127.0.0.1 for one request to `/callback`, answers the browser, and hands over the
/// query. Returns the port. Gives up after five minutes.
fn listen_once(
    on_query: impl FnOnce(u16, HashMap<String, String>) + Send + 'static,
) -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let start = Instant::now();
        while start.elapsed() < SIGN_IN_WITHIN {
            let Ok((mut stream, _)) = listener.accept() else {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            };
            let _ = stream.set_nonblocking(false);
            let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
            let mut first = String::new();
            let _ = BufReader::new(&stream).read_line(&mut first);
            let target = first.split_whitespace().nth(1).unwrap_or("/");
            // Browsers also ask for a favicon: only the redirect itself counts.
            if !target.starts_with("/callback") {
                let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
                continue;
            }
            let body = "<!doctype html><meta charset=utf-8><title>Shiro</title><body style=\"font:16px system-ui;padding:48px\">Signed in. You can close this tab and go back to Shiro.</body>";
            let _ = stream.write_all(
                format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .as_bytes(),
            );
            on_query(port, parse_query(target));
            return;
        }
    });
    Ok(port)
}

/// Opens a connector's sign-in page in the writer's browser. Https pages only.
#[tauri::command]
pub fn open_auth_page(url: String) -> Result<(), String> {
    if !url.starts_with("https://") || url.chars().any(|c| c.is_whitespace() || c == '"') {
        return Err("Only https pages open from here".into());
    }
    #[cfg(target_os = "macos")]
    let r = Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let r = Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", &url])
        .spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = Command::new("xdg-open").arg(&url).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_redirect_query() {
        let q = parse_query("/callback?code=a%2Fb+c&state=xyz&empty=");
        assert_eq!(q.get("code").map(String::as_str), Some("a/b c"));
        assert_eq!(q.get("state").map(String::as_str), Some("xyz"));
        assert_eq!(q.get("empty").map(String::as_str), Some(""));
        assert_eq!(decode("100%"), "100%");
    }

    #[test]
    fn hands_over_the_sign_in_redirect_from_a_real_browser_request() {
        use std::net::TcpStream;
        use std::sync::mpsc;
        let (tx, rx) = mpsc::channel();
        let port = listen_once(move |p, q| tx.send((p, q)).unwrap()).unwrap();
        // A favicon request first, as browsers make; it is not the redirect.
        let mut fav = TcpStream::connect(("127.0.0.1", port)).unwrap();
        fav.write_all(b"GET /favicon.ico HTTP/1.1\r\nHost: x\r\n\r\n")
            .unwrap();
        let mut ans = String::new();
        fav.read_to_string(&mut ans).unwrap();
        assert!(ans.starts_with("HTTP/1.1 404"));
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.write_all(b"GET /callback?code=c%2F1&state=s1 HTTP/1.1\r\nHost: x\r\n\r\n")
            .unwrap();
        let mut page = String::new();
        s.read_to_string(&mut page).unwrap();
        assert!(page.starts_with("HTTP/1.1 200"));
        assert!(page.contains("Signed in"));
        let (p, q) = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        assert_eq!(p, port);
        assert_eq!(q.get("code").map(String::as_str), Some("c/1"));
        assert_eq!(q.get("state").map(String::as_str), Some("s1"));
    }

    /// The desktop path end to end against a real MCP server: Shiro's own, from the CLI, started
    /// through the login shell, spoken to in JSON-RPC lines.
    #[cfg(unix)]
    #[test]
    fn talks_to_a_real_mcp_server_over_stdio() {
        use std::sync::mpsc;
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
        // The built CLI (`pnpm --filter shiro build`), run by node from the login shell's PATH.
        let cli = root.join("apps/cli/dist/cli.js");
        if !cli.exists() {
            eprintln!("skipped: build the CLI first (pnpm --filter shiro build)");
            return;
        }
        let dir = tempfile::tempdir().unwrap();
        let project = dir.path().join("Salt");
        std::fs::create_dir_all(project.join("Manuscript")).unwrap();
        std::fs::write(
            project.join("Manuscript/01 Scene.md"),
            "The tide went out.\n",
        )
        .unwrap();
        let (tx, rx) = mpsc::channel::<String>();
        let (done_tx, done_rx) = mpsc::channel::<()>();
        let mut p = start(
            "node",
            &[
                cli.to_str().unwrap().to_string(),
                "mcp".into(),
                project.to_str().unwrap().to_string(),
            ],
            move |l| {
                let _ = tx.send(l);
            },
            move || {
                let _ = done_tx.send(());
            },
        )
        .unwrap();
        let wait = |id: u32| -> String {
            loop {
                let l = rx.recv_timeout(Duration::from_secs(60)).expect("an answer");
                if l.contains(&format!("\"id\":{id}")) {
                    return l;
                }
            }
        };
        send_line(&mut p, r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"Shiro","version":"1"}}}"#).unwrap();
        assert!(wait(1).contains("\"name\":\"shiro\""));
        send_line(
            &mut p,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
        )
        .unwrap();
        send_line(
            &mut p,
            r#"{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}"#,
        )
        .unwrap();
        assert!(wait(2).contains("\"name\":\"read\""));
        send_line(&mut p, r#"{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"read","arguments":{"what":"outline"}}}"#).unwrap();
        assert!(wait(3).contains("Scene"));
        // Stopping the connector stops the process.
        drop(p);
        done_rx
            .recv_timeout(Duration::from_secs(10))
            .expect("the process ends");
    }

    #[cfg(unix)]
    #[test]
    fn runs_a_command_with_its_arguments_untouched() {
        let out = command("printf", &["%s|".into(), "a b".into(), "$HOME".into()])
            .output()
            .expect("runs");
        assert_eq!(String::from_utf8_lossy(&out.stdout), "a b|$HOME|");
    }

    /// What a command sees when the writer's login shell is `shell`.
    #[cfg(unix)]
    fn seen_through(shell: &str) -> String {
        let args: Vec<String> = ["%s|", "a b", "$HOME", "c&d", "it's"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        let out = command_in(shell, "printf", &args).output().expect("runs");
        String::from_utf8_lossy(&out.stdout).into_owned()
    }

    #[cfg(unix)]
    #[test]
    fn runs_a_command_whatever_the_login_shell() {
        let want = "a b|$HOME|c&d|it's|";
        assert_eq!(seen_through("/bin/sh"), want);
        // A shell that is not POSIX is not asked to run POSIX: `false` stands for csh or nushell,
        // which would fail on `exec "$0" "$@"` as it does.
        assert_eq!(seen_through("/usr/bin/false"), want);
        // fish, where it is installed.
        for fish in [
            "/usr/bin/fish",
            "/opt/homebrew/bin/fish",
            "/usr/local/bin/fish",
        ] {
            if std::path::Path::new(fish).exists() {
                assert_eq!(seen_through(fish), want);
            }
        }
    }
}
