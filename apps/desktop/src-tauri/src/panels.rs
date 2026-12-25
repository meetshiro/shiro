//! Plugin HTML panels and MCP Apps pages (plugins spec section 7.2) on desktop. A page given as
//! `srcdoc` inherits the app's content security policy, which forbids inline scripts, so the
//! page would never run. Each page is served instead from the `shiro-panel` scheme, with a policy
//! of its own: scripts and styles inline, images from data: and blob:, nothing from the network.
//! The frame is still sandboxed by the webview (`sandbox="allow-scripts"`, a unique origin).

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{Manager, State};

pub const SCHEME: &str = "shiro-panel";
/// Pages kept at most: an old one is dropped when a new one would go past it.
const MAX_PAGES: usize = 64;
const MAX_PAGE: usize = 16 * 1024 * 1024;
pub const PANEL_CSP: &str = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:";

#[derive(Default)]
pub struct Pages {
    next: AtomicU64,
    pages: Mutex<HashMap<String, (u64, String)>>,
}

impl Pages {
    fn put(&self, html: String) -> Result<String, String> {
        if html.len() > MAX_PAGE {
            return Err("The page is too large".into());
        }
        let n = self.next.fetch_add(1, Ordering::Relaxed) + 1;
        // Unguessable, so one page cannot load another's.
        let mut bytes = [0u8; 16];
        getrandom(&mut bytes);
        let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        let mut pages = self.pages.lock().map_err(|e| e.to_string())?;
        if pages.len() >= MAX_PAGES {
            if let Some(oldest) = pages
                .iter()
                .min_by_key(|(_, (k, _))| *k)
                .map(|(t, _)| t.clone())
            {
                pages.remove(&oldest);
            }
        }
        pages.insert(token.clone(), (n, html));
        Ok(token)
    }

    fn get(&self, token: &str) -> Option<String> {
        self.pages.lock().ok()?.get(token).map(|(_, h)| h.clone())
    }

    fn drop_page(&self, token: &str) {
        if let Ok(mut p) = self.pages.lock() {
            p.remove(token);
        }
    }
}

/// Random bytes from the system, without another dependency.
fn getrandom(buf: &mut [u8]) {
    use std::io::Read;
    if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
        if f.read_exact(buf).is_ok() {
            return;
        }
    }
    // Windows has no /dev/urandom: hash the time and a counter with sha2.
    use sha2::{Digest, Sha256};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let seed = format!(
        "{:?}{}",
        std::time::SystemTime::now(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    );
    let h = Sha256::digest(seed.as_bytes());
    for (i, b) in buf.iter_mut().enumerate() {
        *b = h[i % h.len()];
    }
}

/// Keeps a page and returns the token its URL ends with.
#[tauri::command]
pub fn panel_page(pages: State<'_, Pages>, html: String) -> Result<String, String> {
    pages.put(html)
}

#[tauri::command]
pub fn panel_release(pages: State<'_, Pages>, token: String) {
    pages.drop_page(&token);
}

/// Answers `shiro-panel://localhost/<token>` with the page and its own policy.
pub fn respond<R: tauri::Runtime>(
    ctx: tauri::UriSchemeContext<'_, R>,
    request: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let token = request.uri().path().trim_start_matches('/');
    let page = ctx.app_handle().state::<Pages>().get(token);
    answer(page)
}

fn answer(page: Option<String>) -> tauri::http::Response<Vec<u8>> {
    match page {
        Some(html) => tauri::http::Response::builder()
            .header("Content-Type", "text/html; charset=utf-8")
            .header("Content-Security-Policy", PANEL_CSP)
            .header("Cache-Control", "no-store")
            .body(html.into_bytes())
            .unwrap_or_default(),
        None => tauri::http::Response::builder()
            .status(404)
            .body(Vec::new())
            .unwrap_or_default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_each_page_once_named_with_its_own_policy() {
        let p = Pages::default();
        let a = p.put("<p>A</p>".into()).unwrap();
        let b = p.put("<p>B</p>".into()).unwrap();
        assert_ne!(a, b);
        assert_eq!(a.len(), 32);
        let r = answer(p.get(&a));
        assert_eq!(r.status(), 200);
        assert_eq!(r.headers()["Content-Security-Policy"], PANEL_CSP);
        assert_eq!(r.body(), b"<p>A</p>");
        p.drop_page(&a);
        assert_eq!(answer(p.get(&a)).status(), 404);
        assert!(p.get(&b).is_some());
    }

    #[test]
    fn keeps_a_bounded_number_of_pages() {
        let p = Pages::default();
        let first = p.put("1".into()).unwrap();
        for i in 0..MAX_PAGES {
            p.put(i.to_string()).unwrap();
        }
        assert!(p.get(&first).is_none());
        assert_eq!(p.pages.lock().unwrap().len(), MAX_PAGES);
    }
}
