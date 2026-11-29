//! One-shot loopback listener for browser sign-in (Google OAuth, RFC 8252).
//!
//! The launcher opens the provider's sign-in page in the user's browser with
//! `redirect_uri=http://127.0.0.1:<port>/callback`. When the user finishes, the browser is
//! redirected to that address with `?code=...&state=...`; this module receives that single
//! request, shows a "you can close this tab" page, and hands the code back to the frontend,
//! which exchanges it with the Fishbattery API (the API holds the PKCE verifier).

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::Serialize;
use tauri::command;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

use crate::error::AppResult;

const CALLBACK_PATH: &str = "/callback";
const MAX_REQUEST_BYTES: usize = 16 * 1024;
const MAX_WAIT_SECS: u64 = 15 * 60;

fn listeners() -> &'static Mutex<HashMap<String, TcpListener>> {
    static LISTENERS: OnceLock<Mutex<HashMap<String, TcpListener>>> = OnceLock::new();
    LISTENERS.get_or_init(|| Mutex::new(HashMap::new()))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackListener {
    pub listener_id: String,
    pub redirect_uri: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackCallback {
    pub code: String,
}

/// What a request to the listener asked for.
#[derive(Debug, PartialEq, Eq)]
enum Callback {
    Code(String),
    /// The provider reported an error (e.g. the user pressed Cancel).
    ProviderError(String),
    /// A callback for some other sign-in attempt (state mismatch).
    WrongState,
    /// Anything else (favicon, stray requests).
    NotCallback,
}

fn parse_request_line(request: &str, expected_state: &str) -> Callback {
    let first_line = request.lines().next().unwrap_or("");
    let mut parts = first_line.split_whitespace();
    let (Some(method), Some(target)) = (parts.next(), parts.next()) else {
        return Callback::NotCallback;
    };
    if method != "GET" {
        return Callback::NotCallback;
    }
    let Ok(url) = url::Url::parse(&format!("http://127.0.0.1{target}")) else {
        return Callback::NotCallback;
    };
    if url.path() != CALLBACK_PATH {
        return Callback::NotCallback;
    }
    let query: HashMap<String, String> = url.query_pairs().into_owned().collect();
    let state = query.get("state").map(String::as_str).unwrap_or("");
    if state != expected_state {
        return Callback::WrongState;
    }
    if let Some(error) = query.get("error").filter(|e| !e.is_empty()) {
        return Callback::ProviderError(error.clone());
    }
    match query.get("code").map(|c| c.trim()).filter(|c| !c.is_empty()) {
        Some(code) => Callback::Code(code.to_string()),
        None => Callback::NotCallback,
    }
}

fn html_page(title: &str, message: &str) -> String {
    let body = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>{title}</title>\
         <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
         <style>body{{margin:0;min-height:100vh;display:grid;place-items:center;\
         font-family:system-ui,sans-serif;background:#0b1622;color:#e6eef7}}\
         main{{max-width:420px;padding:32px;text-align:center}}h1{{font-size:22px}}\
         p{{color:#9fb3c8;line-height:1.5}}</style></head>\
         <body><main><h1>{title}</h1><p>{message}</p></main></body></html>"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\n\
         Cache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

const NOT_FOUND: &str = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";

async fn read_request_head(stream: &mut TcpStream) -> String {
    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    loop {
        let read = match tokio::time::timeout(Duration::from_secs(5), stream.read(&mut chunk)).await {
            Ok(Ok(n)) if n > 0 => n,
            _ => break,
        };
        buf.extend_from_slice(&chunk[..read]);
        if buf.windows(4).any(|w| w == b"\r\n\r\n") || buf.len() >= MAX_REQUEST_BYTES {
            break;
        }
    }
    String::from_utf8_lossy(&buf).into_owned()
}

/// Wait on `listener` until the browser delivers the callback for `expected_state`.
async fn wait_for_code(listener: &TcpListener, expected_state: &str) -> AppResult<String> {
    loop {
        let (mut stream, _) = listener.accept().await.map_err(|e| e.to_string())?;
        let request = read_request_head(&mut stream).await;
        let callback = parse_request_line(&request, expected_state);
        let response = match &callback {
            Callback::Code(_) => html_page(
                "Signed in to Fishbattery",
                "You can close this tab and return to the launcher.",
            ),
            Callback::ProviderError(_) => html_page(
                "Sign-in cancelled",
                "Nothing was changed. You can close this tab and return to the launcher.",
            ),
            Callback::WrongState => html_page(
                "This sign-in link has expired",
                "Start the sign-in again from the launcher.",
            ),
            Callback::NotCallback => NOT_FOUND.to_string(),
        };
        let _ = stream.write_all(response.as_bytes()).await;
        let _ = stream.shutdown().await;
        match callback {
            Callback::Code(code) => return Ok(code),
            Callback::ProviderError(error) => {
                return Err(if error == "access_denied" {
                    "Google sign-in was cancelled.".to_string()
                } else {
                    format!("Google sign-in failed ({error}).")
                })
            }
            Callback::WrongState | Callback::NotCallback => continue,
        }
    }
}

/// Bind a listener on a random loopback port. Call `oauth_loopback_wait` next.
#[command]
pub async fn oauth_loopback_listen() -> AppResult<LoopbackListener> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    // A handle for the frontend, not a secret: the OAuth `state` protects the callback.
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let listener_id = format!("{port}-{nanos}");
    listeners()
        .lock()
        .map_err(|_| "oauth listener lock poisoned".to_string())?
        .insert(listener_id.clone(), listener);
    Ok(LoopbackListener {
        listener_id,
        redirect_uri: format!("http://127.0.0.1:{port}{CALLBACK_PATH}"),
    })
}

/// Wait (up to `timeout_secs`) for the browser to come back with the authorization code.
/// The listener is closed afterwards whatever happens.
#[command]
pub async fn oauth_loopback_wait(
    listener_id: String,
    expected_state: String,
    timeout_secs: Option<u64>,
) -> AppResult<LoopbackCallback> {
    if expected_state.trim().is_empty() {
        return Err("oauth_loopback_wait: missing state".to_string());
    }
    let listener = listeners()
        .lock()
        .map_err(|_| "oauth listener lock poisoned".to_string())?
        .remove(&listener_id)
        .ok_or_else(|| "Sign-in was cancelled.".to_string())?;
    let timeout = Duration::from_secs(timeout_secs.unwrap_or(300).clamp(10, MAX_WAIT_SECS));
    match tokio::time::timeout(timeout, wait_for_code(&listener, &expected_state)).await {
        Ok(Ok(code)) => Ok(LoopbackCallback { code }),
        Ok(Err(err)) => Err(err),
        Err(_) => Err("Google sign-in timed out. Please try again.".to_string()),
    }
}

/// Close a listener that is no longer needed (e.g. the sign-in could not start).
#[command]
pub async fn oauth_loopback_close(listener_id: String) -> AppResult<bool> {
    Ok(listeners()
        .lock()
        .map_err(|_| "oauth listener lock poisoned".to_string())?
        .remove(&listener_id)
        .is_some())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_the_callback() {
        let req = "GET /callback?state=abc&code=4%2F0Ab-xyz&scope=openid HTTP/1.1\r\nHost: x\r\n\r\n";
        assert_eq!(parse_request_line(req, "abc"), Callback::Code("4/0Ab-xyz".into()));
        assert_eq!(parse_request_line(req, "other"), Callback::WrongState);
        let cancelled = "GET /callback?state=abc&error=access_denied HTTP/1.1\r\n\r\n";
        assert_eq!(parse_request_line(cancelled, "abc"), Callback::ProviderError("access_denied".into()));
        assert_eq!(parse_request_line("GET /favicon.ico HTTP/1.1\r\n\r\n", "abc"), Callback::NotCallback);
        assert_eq!(parse_request_line("POST /callback?state=abc&code=x HTTP/1.1\r\n\r\n", "abc"), Callback::NotCallback);
        assert_eq!(parse_request_line("", "abc"), Callback::NotCallback);
        assert_eq!(parse_request_line("GET /callback?state=abc HTTP/1.1\r\n\r\n", "abc"), Callback::NotCallback);
    }

    #[tokio::test]
    async fn receives_the_code_from_a_browser_redirect() {
        let listen = oauth_loopback_listen().await.unwrap();
        assert!(listen.redirect_uri.starts_with("http://127.0.0.1:"));
        let addr = listen.redirect_uri.trim_start_matches("http://").trim_end_matches(CALLBACK_PATH).to_string();
        let waiter = tokio::spawn(oauth_loopback_wait(listen.listener_id.clone(), "s1".into(), Some(10)));

        let send = |path: &'static str| {
            let addr = addr.clone();
            async move {
                let mut s = TcpStream::connect(addr).await.unwrap();
                s.write_all(format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").as_bytes()).await.unwrap();
                let mut out = String::new();
                s.read_to_string(&mut out).await.unwrap();
                out
            }
        };
        // A stray request and a callback for another attempt are ignored.
        assert!(send("/favicon.ico").await.starts_with("HTTP/1.1 404"));
        assert!(send("/callback?state=old&code=nope").await.contains("expired"));
        let page = send("/callback?state=s1&code=the-code").await;
        assert!(page.contains("Signed in to Fishbattery"));
        assert_eq!(waiter.await.unwrap().unwrap().code, "the-code");
        // The listener is gone afterwards.
        assert!(!oauth_loopback_close(listen.listener_id).await.unwrap());
    }

    #[tokio::test]
    async fn cancelling_in_the_browser_is_reported() {
        let listen = oauth_loopback_listen().await.unwrap();
        let addr = listen.redirect_uri.trim_start_matches("http://").trim_end_matches(CALLBACK_PATH).to_string();
        let waiter = tokio::spawn(oauth_loopback_wait(listen.listener_id, "s2".into(), Some(10)));
        let mut s = TcpStream::connect(addr).await.unwrap();
        s.write_all(b"GET /callback?state=s2&error=access_denied HTTP/1.1\r\n\r\n").await.unwrap();
        let err = waiter.await.unwrap().unwrap_err();
        assert!(err.contains("cancelled"), "{err}");
    }

    #[tokio::test]
    async fn a_closed_listener_cannot_be_waited_on() {
        let listen = oauth_loopback_listen().await.unwrap();
        assert!(oauth_loopback_close(listen.listener_id.clone()).await.unwrap());
        assert!(oauth_loopback_wait(listen.listener_id, "s".into(), Some(10)).await.is_err());
    }
}
