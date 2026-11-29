// Verified downloads and atomic file writes.
//
// Every file the launcher downloads should go through here:
// - the bytes are checked against the hash (and size) the source publishes, when known;
// - files are written to a temporary sibling and renamed into place, so an interrupted
//   download never leaves a truncated file that later looks "already downloaded".

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;
use sha1::{Digest, Sha1};
use sha2::Sha512;

/// What a file is expected to look like. Every field is optional; unknown values are not checked.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Expected {
    pub sha1: Option<String>,
    pub sha512: Option<String>,
    pub size: Option<u64>,
}

fn normalize_hex(raw: Option<&str>, len: usize) -> Option<String> {
    let value = raw?.trim().to_ascii_lowercase();
    if value.len() == len && value.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(value)
    } else {
        None
    }
}

impl Expected {
    pub fn none() -> Self {
        Self::default()
    }

    pub fn new(sha1: Option<&str>, sha512: Option<&str>, size: Option<u64>) -> Self {
        Self {
            sha1: normalize_hex(sha1, 40),
            sha512: normalize_hex(sha512, 128),
            size: size.filter(|s| *s > 0),
        }
    }

    /// Mojang-style `{ "sha1": "...", "size": 123 }` objects (libraries, client jar, asset index).
    pub fn from_mojang(obj: Option<&Value>) -> Self {
        let Some(obj) = obj else { return Self::none() };
        Self::new(
            obj.get("sha1").and_then(|v| v.as_str()),
            None,
            obj.get("size").and_then(|v| v.as_u64()),
        )
    }

    /// Modrinth file objects: `{ "hashes": { "sha1", "sha512" }, "size" }`, or the flattened
    /// `{ "sha1", "sha512" }` shape the launcher's own resolvers return.
    pub fn from_modrinth(obj: Option<&Value>) -> Self {
        let Some(obj) = obj else { return Self::none() };
        let hashes = obj.get("hashes");
        let pick = |key: &str| {
            hashes
                .and_then(|h| h.get(key))
                .or_else(|| obj.get(key))
                .and_then(|v| v.as_str())
        };
        Self::new(pick("sha1"), pick("sha512"), obj.get("size").and_then(|v| v.as_u64()))
    }

    /// CurseForge file objects: `{ "hashes": [{ "value", "algo": 1 }], "fileLength" }` (algo 1 = SHA-1).
    pub fn from_curseforge(obj: Option<&Value>) -> Self {
        let Some(obj) = obj else { return Self::none() };
        let sha1 = obj
            .get("hashes")
            .and_then(|v| v.as_array())
            .and_then(|list| {
                list.iter()
                    .find(|h| h.get("algo").and_then(|a| a.as_u64()) == Some(1))
                    .and_then(|h| h.get("value"))
                    .and_then(|v| v.as_str())
            });
        Self::new(sha1, None, obj.get("fileLength").and_then(|v| v.as_u64()))
    }

    pub fn has_hash(&self) -> bool {
        self.sha1.is_some() || self.sha512.is_some()
    }
}

struct Hashers {
    sha1: Option<Sha1>,
    sha512: Option<Sha512>,
    len: u64,
}

impl Hashers {
    fn for_expected(exp: &Expected) -> Self {
        // Prefer the stronger hash when both are known; one is enough.
        let use_512 = exp.sha512.is_some();
        Self {
            sha1: if !use_512 && exp.sha1.is_some() { Some(Sha1::new()) } else { None },
            sha512: if use_512 { Some(Sha512::new()) } else { None },
            len: 0,
        }
    }

    fn update(&mut self, data: &[u8]) {
        self.len += data.len() as u64;
        if let Some(h) = self.sha1.as_mut() {
            h.update(data);
        }
        if let Some(h) = self.sha512.as_mut() {
            h.update(data);
        }
    }

    fn check(self, exp: &Expected) -> Result<(), String> {
        if let Some(size) = exp.size {
            if self.len != size {
                return Err(format!("size mismatch (expected {size} bytes, got {})", self.len));
            }
        }
        if let (Some(h), Some(want)) = (self.sha512, exp.sha512.as_ref()) {
            let got = hex(&h.finalize());
            if &got != want {
                return Err(format!("SHA-512 mismatch (expected {want}, got {got})"));
            }
        }
        if let (Some(h), Some(want)) = (self.sha1, exp.sha1.as_ref()) {
            let got = hex(&h.finalize());
            if &got != want {
                return Err(format!("SHA-1 mismatch (expected {want}, got {got})"));
            }
        }
        Ok(())
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
pub fn sha1_hex(bytes: &[u8]) -> String {
    hex(&Sha1::digest(bytes))
}

/// Checks in-memory bytes against what is expected.
pub fn verify_bytes(bytes: &[u8], exp: &Expected) -> Result<(), String> {
    let mut h = Hashers::for_expected(exp);
    h.update(bytes);
    h.check(exp)
}

/// Checks a file on disk. Missing/empty files never match. With nothing to compare,
/// any non-empty file matches (the old "already downloaded" behaviour).
pub fn file_matches(path: &Path, exp: &Expected) -> bool {
    let Ok(meta) = fs::metadata(path) else { return false };
    if !meta.is_file() || meta.len() == 0 {
        return false;
    }
    if let Some(size) = exp.size {
        if meta.len() != size {
            return false;
        }
    }
    if !exp.has_hash() {
        return true;
    }
    let Ok(mut file) = fs::File::open(path) else { return false };
    let mut h = Hashers::for_expected(exp);
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => h.update(&buf[..n]),
            Err(_) => return false,
        }
    }
    h.check(exp).is_ok()
}

/// Like `file_matches`, but only compares the size (cheap). Used for the thousands of
/// small asset objects, whose file name already is their hash and which are hash-checked
/// when downloaded.
pub fn file_matches_size(path: &Path, exp: &Expected) -> bool {
    match fs::metadata(path) {
        Ok(meta) if meta.is_file() && meta.len() > 0 => exp.size.map(|s| s == meta.len()).unwrap_or(true),
        _ => false,
    }
}

fn temp_sibling(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "download".to_string());
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    path.with_file_name(format!(".{name}.{}-{nanos}.part", std::process::id()))
}

/// Writes `bytes` to `path` via a temporary sibling file and a rename, so readers only
/// ever see the old file or the complete new one.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = temp_sibling(path);
    let result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if let Err(err) = result {
        let _ = fs::remove_file(&tmp);
        return Err(err.to_string());
    }
    Ok(())
}

/// Verifies `bytes`, then writes them atomically. Nothing is written on a mismatch.
pub fn write_verified(path: &Path, bytes: &[u8], exp: &Expected) -> Result<(), String> {
    verify_bytes(bytes, exp).map_err(|e| format!("downloaded file failed verification: {e}"))?;
    write_atomic(path, bytes)
}

/// Downloads from the first URL that yields a file matching `exp`, streaming to a temporary
/// sibling of `target` and renaming it into place only after it verifies.
pub async fn download_verified(
    client: &reqwest::Client,
    urls: &[String],
    target: &Path,
    exp: &Expected,
    user_agent: &str,
) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut last_err = "no download URL".to_string();
    for url in urls {
        let tmp = temp_sibling(target);
        match download_one(client, url, &tmp, exp, user_agent).await {
            Ok(()) => {
                if let Err(err) = fs::rename(&tmp, target) {
                    let _ = fs::remove_file(&tmp);
                    return Err(err.to_string());
                }
                return Ok(());
            }
            Err(err) => {
                let _ = fs::remove_file(&tmp);
                last_err = format!("{url}: {err}");
            }
        }
    }
    Err(last_err)
}

async fn download_one(
    client: &reqwest::Client,
    url: &str,
    tmp: &Path,
    exp: &Expected,
    user_agent: &str,
) -> Result<(), String> {
    let mut response = client
        .get(url)
        .header("user-agent", user_agent)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    let mut file = fs::File::create(tmp).map_err(|e| e.to_string())?;
    let mut h = Hashers::for_expected(exp);
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        h.update(&chunk);
        file.write_all(&chunk).map_err(|e| e.to_string())?;
    }
    file.sync_all().map_err(|e| e.to_string())?;
    drop(file);
    if h.len == 0 {
        return Err("empty response".to_string());
    }
    h.check(exp)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join("fishbattery-download-tests")
            .join(format!("{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    // Known vectors for "hello".
    const HELLO_SHA1: &str = "aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d";
    const HELLO_SHA512: &str = "9b71d224bd62f3785d96d46ad3ea3d73319bfbc2890caadae2dff72519673ca72323c3d99ba5c11d7c7acc6e14b8c5da0c4663475c2e5c3adef46f73bcdec043";

    #[test]
    fn verifies_hashes_and_size() {
        assert!(verify_bytes(b"hello", &Expected::new(Some(HELLO_SHA1), None, Some(5))).is_ok());
        assert!(verify_bytes(b"hello", &Expected::new(None, Some(HELLO_SHA512), None)).is_ok());
        assert!(verify_bytes(b"hellO", &Expected::new(Some(HELLO_SHA1), None, None)).is_err());
        assert!(verify_bytes(b"hell", &Expected::new(None, None, Some(5))).is_err());
        // Upper-case hashes from metadata are accepted.
        assert!(verify_bytes(b"hello", &Expected::new(Some(&HELLO_SHA1.to_uppercase()), None, None)).is_ok());
        // SHA-512 wins when both are given; a bogus SHA-1 alongside a correct SHA-512 is ignored.
        assert!(verify_bytes(b"hello", &Expected::new(Some(&"0".repeat(40)), Some(HELLO_SHA512), None)).is_ok());
        // Garbage hash strings are treated as unknown, not as a guaranteed failure.
        assert!(verify_bytes(b"hello", &Expected::new(Some("not-a-hash"), None, None)).is_ok());
        assert_eq!(sha1_hex(b"hello"), HELLO_SHA1);
    }

    #[test]
    fn parses_source_metadata() {
        let mojang = json!({ "sha1": HELLO_SHA1, "size": 5, "url": "https://x" });
        assert_eq!(Expected::from_mojang(Some(&mojang)), Expected::new(Some(HELLO_SHA1), None, Some(5)));
        let modrinth = json!({ "hashes": { "sha1": HELLO_SHA1, "sha512": HELLO_SHA512 }, "size": 5 });
        assert_eq!(
            Expected::from_modrinth(Some(&modrinth)),
            Expected::new(Some(HELLO_SHA1), Some(HELLO_SHA512), Some(5))
        );
        let flat = json!({ "sha1": HELLO_SHA1, "sha512": null });
        assert_eq!(Expected::from_modrinth(Some(&flat)), Expected::new(Some(HELLO_SHA1), None, None));
        let cf = json!({ "hashes": [{ "value": "ffff", "algo": 2 }, { "value": HELLO_SHA1, "algo": 1 }], "fileLength": 5 });
        assert_eq!(Expected::from_curseforge(Some(&cf)), Expected::new(Some(HELLO_SHA1), None, Some(5)));
        assert!(!Expected::from_mojang(None).has_hash());
    }

    #[test]
    fn file_checks_detect_truncated_and_corrupt_files() {
        let dir = scratch("files");
        let good = dir.join("good.jar");
        fs::write(&good, b"hello").unwrap();
        let truncated = dir.join("trunc.jar");
        fs::write(&truncated, b"hel").unwrap();
        let corrupt = dir.join("corrupt.jar");
        fs::write(&corrupt, b"jello").unwrap();
        let empty = dir.join("empty.jar");
        fs::write(&empty, b"").unwrap();
        let exp = Expected::new(Some(HELLO_SHA1), None, Some(5));

        assert!(file_matches(&good, &exp));
        assert!(!file_matches(&truncated, &exp));
        assert!(!file_matches(&corrupt, &exp));
        assert!(!file_matches(&empty, &exp));
        assert!(!file_matches(&dir.join("missing.jar"), &exp));
        // Nothing known: any non-empty file is accepted.
        assert!(file_matches(&corrupt, &Expected::none()));
        // Size-only check catches truncation but (by design) not same-size corruption.
        assert!(!file_matches_size(&truncated, &exp));
        assert!(file_matches_size(&corrupt, &exp));
    }

    #[test]
    fn verified_write_never_leaves_bad_or_partial_files() {
        let dir = scratch("write");
        let target = dir.join("mod.jar");
        fs::write(&target, b"old good copy").unwrap();
        let err = write_verified(&target, b"tampered", &Expected::new(Some(HELLO_SHA1), None, None)).unwrap_err();
        assert!(err.contains("SHA-1 mismatch"), "{err}");
        assert_eq!(fs::read(&target).unwrap(), b"old good copy");
        write_verified(&target, b"hello", &Expected::new(Some(HELLO_SHA1), None, None)).unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"hello");
        let leftovers: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
            .filter(|n| n.ends_with(".part"))
            .collect();
        assert!(leftovers.is_empty(), "temp files left behind: {leftovers:?}");
    }

    // A tiny HTTP server: /good -> "hello", /bad -> "jello", /short -> promises 5 bytes, sends 3.
    fn serve() -> String {
        use std::io::{BufRead, BufReader};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let mut line = String::new();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                if reader.read_line(&mut line).is_err() {
                    continue;
                }
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).unwrap_or(0) == 0 || h == "\r\n" {
                        break;
                    }
                }
                let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
                let (status, len, body): (&str, usize, &[u8]) = match path.as_str() {
                    "/good" => ("200 OK", 5, b"hello"),
                    "/bad" => ("200 OK", 5, b"jello"),
                    "/short" => ("200 OK", 5, b"hel"),
                    _ => ("404 Not Found", 0, b""),
                };
                let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Length: {len}\r\nConnection: close\r\n\r\n");
                let _ = stream.write_all(body);
            }
        });
        format!("http://{addr}")
    }

    fn part_files(dir: &Path) -> Vec<String> {
        fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
            .filter(|n| n.ends_with(".part"))
            .collect()
    }

    #[tokio::test]
    async fn download_falls_back_to_a_mirror_with_the_right_file() {
        let base = serve();
        let dir = scratch("dl-fallback");
        let target = dir.join("lib.jar");
        let client = reqwest::Client::new();
        let exp = Expected::new(Some(HELLO_SHA1), None, Some(5));
        let urls = vec![format!("{base}/missing"), format!("{base}/bad"), format!("{base}/good")];
        download_verified(&client, &urls, &target, &exp, "test").await.unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"hello");
        assert!(part_files(&dir).is_empty());
    }

    #[tokio::test]
    async fn bad_or_truncated_downloads_never_replace_the_file() {
        let base = serve();
        let dir = scratch("dl-bad");
        let target = dir.join("lib.jar");
        fs::write(&target, b"previous").unwrap();
        let client = reqwest::Client::new();
        let exp = Expected::new(Some(HELLO_SHA1), None, Some(5));
        let err = download_verified(&client, &[format!("{base}/bad")], &target, &exp, "test")
            .await
            .unwrap_err();
        assert!(err.contains("mismatch"), "{err}");
        let err = download_verified(&client, &[format!("{base}/short")], &target, &exp, "test")
            .await
            .unwrap_err();
        assert!(!err.is_empty());
        assert_eq!(fs::read(&target).unwrap(), b"previous");
        assert!(part_files(&dir).is_empty(), "{:?}", part_files(&dir));
        // A missing target stays missing.
        let fresh = dir.join("fresh.jar");
        assert!(download_verified(&client, &[format!("{base}/bad")], &fresh, &exp, "test").await.is_err());
        assert!(!fresh.exists());
    }
}
