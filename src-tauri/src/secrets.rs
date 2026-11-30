//! Account tokens in the operating system's credential store instead of plain JSON files:
//! Windows Credential Manager, the macOS Keychain, or the Secret Service on Linux
//! (GNOME Keyring / KWallet).
//!
//! When no credential store is available (for example a minimal Linux desktop without a
//! Secret Service daemon), callers keep their previous on-disk storage, so signing in never
//! breaks because of this.

use std::sync::atomic::{AtomicBool, Ordering};

#[cfg_attr(test, allow(dead_code))]
const SERVICE: &str = "app.fishbattery.launcher";

/// Set after the first failure so a missing credential store is only reported once.
static UNAVAILABLE_LOGGED: AtomicBool = AtomicBool::new(false);

fn note_unavailable(err: &str) {
    if !UNAVAILABLE_LOGGED.swap(true, Ordering::Relaxed) {
        eprintln!("[secrets] OS credential store unavailable, keeping tokens on disk: {err}");
    }
}

#[cfg(not(test))]
mod backend {
    use super::SERVICE;

    fn entry(key: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, key).map_err(|e| e.to_string())
    }

    // Stored as bytes: Windows limits a credential to 2560 bytes and the string API would
    // store UTF-16, halving the usable length.
    pub fn set(key: &str, value: &str) -> Result<(), String> {
        entry(key)?.set_secret(value.as_bytes()).map_err(|e| e.to_string())
    }

    pub fn get(key: &str) -> Result<Option<String>, String> {
        match entry(key)?.get_secret() {
            Ok(bytes) => String::from_utf8(bytes).map(Some).map_err(|e| e.to_string()),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(err) => Err(err.to_string()),
        }
    }

    pub fn delete(key: &str) -> Result<(), String> {
        match entry(key)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(err) => Err(err.to_string()),
        }
    }
}

/// Tests: an in-memory store that can be switched off to simulate a machine without one.
#[cfg(test)]
pub mod backend {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};

    pub struct TestStore {
        pub items: HashMap<String, String>,
        pub available: bool,
    }

    pub fn store() -> &'static Mutex<TestStore> {
        static STORE: OnceLock<Mutex<TestStore>> = OnceLock::new();
        STORE.get_or_init(|| Mutex::new(TestStore { items: HashMap::new(), available: true }))
    }

    pub fn set(key: &str, value: &str) -> Result<(), String> {
        let mut s = store().lock().unwrap();
        if !s.available {
            return Err("no credential store".into());
        }
        s.items.insert(key.to_string(), value.to_string());
        Ok(())
    }

    pub fn get(key: &str) -> Result<Option<String>, String> {
        let s = store().lock().unwrap();
        if !s.available {
            return Err("no credential store".into());
        }
        Ok(s.items.get(key).cloned())
    }

    pub fn delete(key: &str) -> Result<(), String> {
        let mut s = store().lock().unwrap();
        if !s.available {
            return Err("no credential store".into());
        }
        s.items.remove(key);
        Ok(())
    }
}

/// Store `value` under `key`.
pub fn set(key: &str, value: &str) -> Result<(), String> {
    let result = backend::set(key, value);
    if let Err(err) = &result {
        note_unavailable(err);
    }
    result
}

/// `Ok(None)` when nothing is stored under `key`; `Err` when the store itself failed.
pub fn get(key: &str) -> Result<Option<String>, String> {
    let result = backend::get(key);
    if let Err(err) = &result {
        note_unavailable(err);
    }
    result
}

/// Remove `key`; a missing entry is not an error.
pub fn delete(key: &str) -> Result<(), String> {
    backend::delete(key)
}
