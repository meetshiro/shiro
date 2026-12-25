//! Web clips (docs: Inbox and research capture, phase 3): gets a page, or a picture or style
//! sheet it needs, on the writer's click. The webview's own fetch is stopped by CORS; this is not.

use std::time::Duration;

/// Files bigger than this are not kept.
const MAX: usize = 25 * 1024 * 1024;

/// The page as one binary answer: four bytes giving the length of a JSON head (`{ url, type }`,
/// where the request ended up and what it is), the head, then the bytes.
#[tauri::command]
pub async fn page_get(url: String) -> Result<tauri::ipc::Response, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|e| e.to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Only web addresses can be clipped.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::limited(8))
        .user_agent(concat!(
            "Mozilla/5.0 (compatible; Shiro/",
            env!("CARGO_PKG_VERSION"),
            "; +https://meetshiro.com)"
        ))
        .build()
        .map_err(|e| e.to_string())?;
    let mut res = client
        .get(parsed)
        .header(
            reqwest::header::ACCEPT,
            "text/html,application/xhtml+xml,*/*;q=0.8",
        )
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(res.status().as_u16().to_string());
    }
    if res.content_length().is_some_and(|n| n as usize > MAX) {
        return Err("too-big".into());
    }
    let end = res.url().to_string();
    let kind = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let mut body: Vec<u8> = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        body.extend_from_slice(&chunk);
        if body.len() > MAX {
            return Err("too-big".into());
        }
    }
    let head = serde_json::to_vec(&serde_json::json!({ "url": end, "type": kind }))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::with_capacity(4 + head.len() + body.len());
    out.extend_from_slice(&(head.len() as u32).to_be_bytes());
    out.extend_from_slice(&head);
    out.extend_from_slice(&body);
    Ok(tauri::ipc::Response::new(out))
}
