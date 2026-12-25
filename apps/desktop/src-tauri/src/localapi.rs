//! The local MCP server and HTTP API (spec section 13). Off by default; when the writer turns it
//! on it listens on this computer only (127.0.0.1) and answers only the clients the writer
//! connected in Settings, each with its own token. The webview answers every request, with the
//! same MCP server the CLI runs, over the open project: this file listens, checks and forwards.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub const DEFAULT_PORT: u16 = 7341;
const MAX_HEAD: usize = 16 * 1024;
const MAX_BODY: usize = 8 * 1024 * 1024;
const ANSWER_WITHIN: Duration = Duration::from_secs(120);

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Client {
    pub id: String,
    pub name: String,
    /// How far the agent may go with the book: "edit" (the default, Edits and suggests: its
    /// changes land, History keeps them, and it suggests one when it chooses to) or "suggest"
    /// (Suggests only: it has no tool that changes the book, and each change waits as a proposal
    /// the writer applies). A `mode` saved before this field is ignored: since 2026-11-14 every
    /// agent edited, and still does.
    #[serde(default = "default_role")]
    pub role: String,
    #[serde(rename = "tokenHash")]
    pub token_hash: String,
    #[serde(rename = "createdAt")]
    pub created_at: String,
    /// Which tool's steps made it ("cursor", "claude-code"…), for its mark in Settings.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    /// When it last sent a request (RFC 3339), so Settings can say it connected.
    #[serde(
        rename = "lastUsedAt",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub last_used_at: Option<String>,
}

/// The roles an agent can have; any other value reads as "edit".
pub const ROLES: [&str; 2] = ["edit", "suggest"];

pub fn default_role() -> String {
    "edit".into()
}

impl Client {
    /// The role as the app reads it: "suggest", or "edit" for anything else.
    pub fn role_name(&self) -> &'static str {
        if self.role == "suggest" {
            "suggest"
        } else {
            "edit"
        }
    }
}

/// The install links Settings › Agents opens: Cursor's and VS Code's own "add this MCP server"
/// links, which ask the writer before installing anything.
pub fn is_agent_install(url: &str) -> bool {
    url.starts_with("cursor://anysphere.cursor-deeplink/mcp/install?")
        || url.starts_with("vscode:mcp/install?")
}

/// How often a client's last use is written to disk; in memory it is always current.
const SAVE_USE_EVERY: i64 = 60;

/// Notes that a client just sent a request. True when the time should also be saved: the first
/// use, or the first in a while.
pub fn touch(config: &mut Config, id: &str, now: chrono::DateTime<chrono::Utc>) -> bool {
    let Some(c) = config.clients.iter_mut().find(|c| c.id == id) else {
        return false;
    };
    let last = c
        .last_used_at
        .as_deref()
        .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok());
    let stale = match last {
        Some(t) => (now - t.with_timezone(&chrono::Utc)).num_seconds() >= SAVE_USE_EVERY,
        None => true,
    };
    c.last_used_at = Some(now.to_rfc3339_opts(chrono::SecondsFormat::Secs, true));
    stale
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Config {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default)]
    pub clients: Vec<Client>,
}

fn default_port() -> u16 {
    DEFAULT_PORT
}

impl Default for Config {
    fn default() -> Self {
        Config {
            enabled: false,
            port: DEFAULT_PORT,
            clients: vec![],
        }
    }
}

pub fn load(path: &Path) -> Config {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save(path: &Path, c: &Config) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec_pretty(c).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

/// Tokens are kept only as hashes; the writer sees a token once, when they connect a client.
pub fn hash(token: &str) -> String {
    Sha256::digest(token.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

#[derive(Debug, PartialEq)]
pub struct Request {
    pub method: String,
    pub path: String,
    pub headers: HashMap<String, String>,
    pub body: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Response {
    pub status: u16,
    #[serde(rename = "contentType")]
    pub content_type: String,
    pub body: String,
}

impl Response {
    fn error(status: u16, message: &str) -> Self {
        Response {
            status,
            content_type: "application/json".into(),
            body: serde_json::json!({ "error": message }).to_string(),
        }
    }
}

/// What the webview gets: which client asked, and the request without its token.
#[derive(Serialize, Clone, Debug)]
pub struct Forward {
    pub id: u64,
    pub client: ForwardClient,
    /// "mcp" or "api".
    pub kind: String,
    pub method: String,
    pub path: String,
    pub headers: HashMap<String, String>,
    pub body: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct ForwardClient {
    pub id: String,
    pub name: String,
    /// "edit" or "suggest": the host the webview builds for it has no tool that changes the
    /// book when it suggests only.
    pub role: String,
}

pub fn read_request(stream: &mut impl Read) -> Result<Request, Response> {
    let mut reader = BufReader::new(stream);
    let mut head = 0usize;
    let mut line = String::new();
    let bad = |m: &str| Response::error(400, m);
    reader
        .read_line(&mut line)
        .map_err(|_| bad("Unreadable request"))?;
    head += line.len();
    let mut parts = line.split_whitespace();
    let method = parts.next().ok_or_else(|| bad("No method"))?.to_string();
    let path = parts.next().ok_or_else(|| bad("No path"))?.to_string();
    let mut headers = HashMap::new();
    loop {
        line.clear();
        let n = reader
            .read_line(&mut line)
            .map_err(|_| bad("Unreadable headers"))?;
        head += n;
        if head > MAX_HEAD {
            return Err(Response::error(431, "Headers too large"));
        }
        let l = line.trim_end_matches(['\r', '\n']);
        if n == 0 || l.is_empty() {
            break;
        }
        if let Some((k, v)) = l.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }
    if headers.contains_key("transfer-encoding") {
        return Err(Response::error(411, "Send a Content-Length"));
    }
    let len: usize = headers
        .get("content-length")
        .map(|v| v.parse().map_err(|_| bad("Bad Content-Length")))
        .transpose()?
        .unwrap_or(0);
    if len > MAX_BODY {
        return Err(Response::error(413, "Request too large"));
    }
    let mut body = vec![0; len];
    reader
        .read_exact(&mut body)
        .map_err(|_| bad("Body shorter than Content-Length"))?;
    Ok(Request {
        method,
        path,
        headers,
        body,
    })
}

fn local_host(value: &str, port: u16) -> bool {
    ["127.0.0.1", "localhost", "[::1]"]
        .iter()
        .any(|h| value == *h || value == format!("{h}:{port}"))
}

/// Checks a request and finds its client. Host and Origin must be this computer, so a web page
/// cannot reach the server through DNS rebinding; the token says which connected client it is.
pub fn check<'a>(
    req: &Request,
    config: &'a Config,
) -> Result<(&'a Client, String, String), Response> {
    let host = req.headers.get("host").map(String::as_str).unwrap_or("");
    if !local_host(host, config.port) {
        return Err(Response::error(403, "Only this computer can connect"));
    }
    if let Some(origin) = req.headers.get("origin") {
        let o = origin
            .strip_prefix("http://")
            .or_else(|| origin.strip_prefix("https://"))
            .unwrap_or("");
        if !local_host(o, config.port) && o.split(':').next() != Some("localhost") {
            return Err(Response::error(403, "Web pages cannot connect"));
        }
    }
    let path = req.path.split('?').next().unwrap_or("");
    let (kind, rest, from_path) = if path == "/mcp" {
        ("mcp", String::new(), None)
    } else if let Some(t) = path.strip_prefix("/mcp/") {
        ("mcp", String::new(), Some(t.to_string()))
    } else if let Some(r) = path.strip_prefix("/api/v1") {
        ("api", r.to_string(), None)
    } else {
        return Err(Response::error(404, "Not found"));
    };
    let token = req
        .headers
        .get("authorization")
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(str::to_string)
        .or(from_path)
        .ok_or_else(|| Response::error(401, "Connect this client in Shiro's settings"))?;
    let h = hash(token.trim());
    let client = config
        .clients
        .iter()
        .find(|c| c.token_hash == h)
        .ok_or_else(|| Response::error(401, "This client is not connected"))?;
    Ok((client, kind.to_string(), rest))
}

pub fn write_response(stream: &mut impl Write, r: &Response) -> std::io::Result<()> {
    let reason = match r.status {
        200 => "OK",
        202 => "Accepted",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        411 => "Length Required",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        503 => "Service Unavailable",
        504 => "Gateway Timeout",
        _ => "Response",
    };
    write!(
        stream,
        "HTTP/1.1 {} {reason}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        r.status,
        r.content_type,
        r.body.len()
    )?;
    stream.write_all(r.body.as_bytes())?;
    stream.flush()
}

/// Requests waiting for the webview's answer, by id.
#[derive(Default)]
pub struct Pending {
    next: AtomicU64,
    waiting: Mutex<HashMap<u64, mpsc::Sender<Response>>>,
}

impl Pending {
    pub fn answer(&self, id: u64, r: Response) {
        if let Some(tx) = self.waiting.lock().ok().and_then(|mut w| w.remove(&id)) {
            let _ = tx.send(r);
        }
    }
}

pub type Emit = Arc<dyn Fn(Forward) -> bool + Send + Sync>;

fn serve(
    mut stream: TcpStream,
    config: &Mutex<Config>,
    pending: &Pending,
    emit: &Emit,
    save_to: Option<&Path>,
) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(30)))?;
    let r = match read_request(&mut stream) {
        Err(r) => r,
        Ok(req) => {
            let checked = {
                let mut c = config.lock().map_err(|_| std::io::Error::other("config"))?;
                let checked = check(&req, &c).map(|(client, kind, rest)| {
                    (
                        ForwardClient {
                            id: client.id.clone(),
                            name: client.name.clone(),
                            role: client.role_name().into(),
                        },
                        kind,
                        rest,
                    )
                });
                if let Ok((client, _, _)) = &checked {
                    if touch(&mut c, &client.id, chrono::Utc::now()) {
                        if let Some(p) = save_to {
                            let _ = save(p, &c);
                        }
                    }
                }
                checked
            };
            match checked {
                Err(r) => r,
                Ok((client, kind, rest)) => {
                    let id = pending.next.fetch_add(1, Ordering::Relaxed);
                    let (tx, rx) = mpsc::channel();
                    if let Ok(mut w) = pending.waiting.lock() {
                        w.insert(id, tx);
                    }
                    let keep = [
                        "content-type",
                        "accept",
                        "mcp-protocol-version",
                        "mcp-session-id",
                        "last-event-id",
                    ];
                    let headers = req
                        .headers
                        .iter()
                        .filter(|(k, _)| keep.contains(&k.as_str()))
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect();
                    let sent = emit(Forward {
                        id,
                        client,
                        kind: kind.clone(),
                        method: req.method.clone(),
                        path: if kind == "mcp" { "/mcp".into() } else { rest },
                        headers,
                        body: String::from_utf8_lossy(&req.body).into_owned(),
                    });
                    let r = if sent {
                        rx.recv_timeout(ANSWER_WITHIN).unwrap_or_else(|_| {
                            Response::error(504, "Shiro did not answer in time")
                        })
                    } else {
                        Response::error(503, "Open Shiro to connect")
                    };
                    if let Ok(mut w) = pending.waiting.lock() {
                        w.remove(&id);
                    }
                    r
                }
            }
        }
    };
    write_response(&mut stream, &r)?;
    let _ = stream.shutdown(Shutdown::Both);
    Ok(())
}

/// A running server; dropping it does not stop it, `stop` does.
pub struct Server {
    pub port: u16,
    stop: Arc<AtomicBool>,
}

impl Server {
    pub fn start(
        port: u16,
        config: Arc<Mutex<Config>>,
        pending: Arc<Pending>,
        emit: Emit,
        save_to: Option<std::path::PathBuf>,
    ) -> Result<Server, String> {
        let listener = TcpListener::bind(("127.0.0.1", port))
            .map_err(|e| format!("Port {port} is in use or not allowed: {e}"))?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                if flag.load(Ordering::Relaxed) {
                    break;
                }
                let Ok(stream) = stream else { continue };
                let (config, pending, emit) = (config.clone(), pending.clone(), emit.clone());
                let save_to = save_to.clone();
                std::thread::spawn(move || {
                    let _ = serve(stream, &config, &pending, &emit, save_to.as_deref());
                });
            }
        });
        Ok(Server { port, stop })
    }

    pub fn stop(&self) {
        self.stop.store(true, Ordering::Relaxed);
        // Wakes the accept loop so it sees the flag.
        let _ = TcpStream::connect(("127.0.0.1", self.port));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> Config {
        Config {
            enabled: true,
            port: 7341,
            clients: vec![Client {
                id: "c1".into(),
                name: "Cursor".into(),
                role: "edit".into(),
                token_hash: hash("secret"),
                created_at: "2026-10-28T00:00:00Z".into(),
                tool: Some("cursor".into()),
                last_used_at: None,
            }],
        }
    }

    fn req(raw: &str) -> Request {
        read_request(&mut raw.as_bytes()).unwrap()
    }

    #[test]
    fn reads_a_request_with_its_body() {
        let r = req("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:7341\r\nContent-Length: 2\r\n\r\n{}");
        assert_eq!(r.method, "POST");
        assert_eq!(r.path, "/mcp");
        assert_eq!(r.headers["host"], "127.0.0.1:7341");
        assert_eq!(r.body, b"{}");
    }

    #[test]
    fn refuses_chunked_and_oversized_bodies() {
        let e = read_request(
            &mut "POST /mcp HTTP/1.1\r\nTransfer-Encoding: chunked\r\n\r\n".as_bytes(),
        )
        .unwrap_err();
        assert_eq!(e.status, 411);
        let e =
            read_request(&mut "POST /mcp HTTP/1.1\r\nContent-Length: 99999999\r\n\r\n".as_bytes())
                .unwrap_err();
        assert_eq!(e.status, 413);
    }

    #[test]
    fn finds_the_client_by_token_in_the_header_or_the_path() {
        let c = config();
        let r = req(
            "POST /mcp HTTP/1.1\r\nHost: localhost:7341\r\nAuthorization: Bearer secret\r\n\r\n",
        );
        let (client, kind, _) = check(&r, &c).unwrap();
        assert_eq!((client.name.as_str(), kind.as_str()), ("Cursor", "mcp"));
        let r = req("POST /mcp/secret HTTP/1.1\r\nHost: 127.0.0.1:7341\r\n\r\n");
        assert_eq!(check(&r, &c).unwrap().0.id, "c1");
        let r = req("GET /api/v1/outline HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer secret\r\n\r\n");
        let (_, kind, rest) = check(&r, &c).unwrap();
        assert_eq!((kind.as_str(), rest.as_str()), ("api", "/outline"));
    }

    #[test]
    fn refuses_unknown_tokens_other_hosts_and_web_pages() {
        let c = config();
        let r =
            req("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:7341\r\nAuthorization: Bearer nope\r\n\r\n");
        assert_eq!(check(&r, &c).unwrap_err().status, 401);
        let r = req("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:7341\r\n\r\n");
        assert_eq!(check(&r, &c).unwrap_err().status, 401);
        let r = req(
            "POST /mcp HTTP/1.1\r\nHost: evil.example:7341\r\nAuthorization: Bearer secret\r\n\r\n",
        );
        assert_eq!(check(&r, &c).unwrap_err().status, 403);
        let r = req("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:7341\r\nOrigin: https://evil.example\r\nAuthorization: Bearer secret\r\n\r\n");
        assert_eq!(check(&r, &c).unwrap_err().status, 403);
        let r = req("GET /other HTTP/1.1\r\nHost: 127.0.0.1:7341\r\n\r\n");
        assert_eq!(check(&r, &c).unwrap_err().status, 404);
    }

    #[test]
    fn forwards_to_the_webview_and_returns_its_answer() {
        let config = Arc::new(Mutex::new(config()));
        let pending = Arc::new(Pending::default());
        let p = pending.clone();
        let emit: Emit = Arc::new(move |f: Forward| {
            assert_eq!(f.client.name, "Cursor");
            assert_eq!(f.body, "{\"x\":1}");
            let p = p.clone();
            std::thread::spawn(move || {
                p.answer(
                    f.id,
                    Response {
                        status: 200,
                        content_type: "application/json".into(),
                        body: "{\"ok\":true}".into(),
                    },
                )
            });
            true
        });
        let server = Server::start(0, config.clone(), pending, emit, None).unwrap();
        config.lock().unwrap().port = server.port;
        let mut s = TcpStream::connect(("127.0.0.1", server.port)).unwrap();
        write!(
            s,
            "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer secret\r\nContent-Length: 7\r\n\r\n{{\"x\":1}}",
            server.port
        )
        .unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        assert!(out.starts_with("HTTP/1.1 200 OK"));
        assert!(out.ends_with("{\"ok\":true}"));
        assert!(config.lock().unwrap().clients[0].last_used_at.is_some());
        server.stop();
    }

    #[test]
    fn opens_only_the_install_links_of_known_tools() {
        assert!(is_agent_install(
            "cursor://anysphere.cursor-deeplink/mcp/install?name=shiro&config=e30="
        ));
        assert!(is_agent_install("vscode:mcp/install?%7B%7D"));
        assert!(!is_agent_install(
            "cursor://anysphere.cursor-deeplink/other"
        ));
        assert!(!is_agent_install("file:///etc/passwd"));
        assert!(!is_agent_install("https://example.com"));
    }

    #[test]
    fn notes_each_use_and_saves_it_once_a_minute() {
        let mut c = config();
        let t = |s: &str| {
            chrono::DateTime::parse_from_rfc3339(s)
                .unwrap()
                .with_timezone(&chrono::Utc)
        };
        assert!(touch(&mut c, "c1", t("2026-11-05T10:00:00Z")));
        assert_eq!(
            c.clients[0].last_used_at.as_deref(),
            Some("2026-11-05T10:00:00Z")
        );
        assert!(!touch(&mut c, "c1", t("2026-11-05T10:00:30Z")));
        assert_eq!(
            c.clients[0].last_used_at.as_deref(),
            Some("2026-11-05T10:00:30Z")
        );
        assert!(touch(&mut c, "c1", t("2026-11-05T10:01:30Z")));
        assert!(!touch(&mut c, "nobody", t("2026-11-05T10:02:00Z")));
    }

    #[test]
    fn keeps_the_config_on_disk() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("local-api.json");
        assert!(!load(&path).enabled);
        save(&path, &config()).unwrap();
        assert_eq!(load(&path).clients, config().clients);
        let mut suggesting = config();
        suggesting.clients[0].role = "suggest".into();
        save(&path, &suggesting).unwrap();
        assert_eq!(load(&path).clients[0].role, "suggest");
    }

    #[test]
    fn loads_a_config_saved_with_the_old_mode_as_editing() {
        // Saved before agents had a role: "manual" was the default, and was ignored from
        // 2026-11-14, when every agent started to edit. Nothing is lost, and each still edits.
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("local-api.json");
        let old = r#"{
          "enabled": true,
          "port": 7342,
          "clients": [
            { "id": "c1", "name": "Cursor", "mode": "manual", "tokenHash": "abc",
              "createdAt": "2026-10-28T00:00:00Z", "tool": "cursor" },
            { "id": "c2", "name": "Claude Code", "mode": "auto", "tokenHash": "def",
              "createdAt": "2026-10-29T00:00:00Z", "lastUsedAt": "2026-11-01T00:00:00Z" }
          ]
        }"#;
        std::fs::write(&path, old).unwrap();
        let c = load(&path);
        assert!(c.enabled);
        assert_eq!(c.port, 7342);
        assert_eq!(c.clients.len(), 2);
        assert_eq!(c.clients[0].name, "Cursor");
        assert_eq!(c.clients[0].token_hash, "abc");
        assert!(c.clients.iter().all(|x| x.role == "edit"));
        // Saved again, it has the role and no mode.
        save(&path, &c).unwrap();
        let again = std::fs::read_to_string(&path).unwrap();
        assert!(again.contains("\"role\": \"edit\""));
        assert!(!again.contains("\"mode\""));
    }
}
