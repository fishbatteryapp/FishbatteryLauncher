// Playtime tracking.
//
// When a game session ends, `record_session` adds its length to `data/playtime.json`
// (account-wide totals that survive deleting an instance) and stamps the instance itself
// with `lastPlayedAt`, `playtimeMs` and `playSessions` (used for "Recent" sorting and
// per-instance display, and synced with the rest of the instance record).

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Sessions shorter than this (crash on startup, instant close) still count toward time
/// played but not toward the session count.
pub const MIN_COUNTED_SESSION_MS: u64 = 30_000;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InstancePlaytime {
    pub total_ms: u64,
    pub sessions: u64,
    pub last_played_at: Option<u64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Playtime {
    pub total_ms: u64,
    pub sessions: u64,
    pub last_played_at: Option<u64>,
    #[serde(default)]
    pub instances: BTreeMap<String, InstancePlaytime>,
}

pub fn playtime_path(data_dir: &Path) -> PathBuf {
    data_dir.join("playtime.json")
}

pub fn read(path: &Path) -> Playtime {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Playtime>(&raw).ok())
        .unwrap_or_default()
}

/// Adds one finished session to the totals.
pub fn add_session(pt: &mut Playtime, instance_id: &str, ended_at: u64, duration_ms: u64) {
    if duration_ms == 0 {
        return;
    }
    let counted = duration_ms >= MIN_COUNTED_SESSION_MS;
    pt.total_ms = pt.total_ms.saturating_add(duration_ms);
    pt.last_played_at = Some(ended_at.max(pt.last_played_at.unwrap_or(0)));
    let entry = pt.instances.entry(instance_id.to_string()).or_default();
    entry.total_ms = entry.total_ms.saturating_add(duration_ms);
    entry.last_played_at = Some(ended_at.max(entry.last_played_at.unwrap_or(0)));
    if counted {
        pt.sessions += 1;
        entry.sessions += 1;
    }
}

/// Copies the per-instance numbers onto the matching record in an instances DB value
/// (`{ "instances": [ { "id": ... } ] }`). Returns false if the instance is not found.
pub fn stamp_instance(db: &mut Value, instance_id: &str, stats: &InstancePlaytime) -> bool {
    let Some(list) = db.get_mut("instances").and_then(|v| v.as_array_mut()) else {
        return false;
    };
    for inst in list.iter_mut() {
        if inst.get("id").and_then(|v| v.as_str()) != Some(instance_id) {
            continue;
        }
        let Some(obj) = inst.as_object_mut() else { return false };
        if let Some(at) = stats.last_played_at {
            obj.insert("lastPlayedAt".into(), Value::from(at));
        }
        obj.insert("playtimeMs".into(), Value::from(stats.total_ms));
        obj.insert("playSessions".into(), Value::from(stats.sessions));
        return true;
    }
    false
}

/// Records a finished session: updates playtime.json (atomically) and returns the
/// instance's new totals so the caller can stamp the instance record.
pub fn record_session(
    data_dir: &Path,
    instance_id: &str,
    ended_at: u64,
    duration_ms: u64,
) -> Result<InstancePlaytime, String> {
    let path = playtime_path(data_dir);
    let mut pt = read(&path);
    add_session(&mut pt, instance_id, ended_at, duration_ms);
    let raw = serde_json::to_string_pretty(&pt).map_err(|e| e.to_string())?;
    crate::download::write_atomic(&path, raw.as_bytes())?;
    Ok(pt.instances.get(instance_id).cloned().unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn adds_sessions_per_instance_and_in_total() {
        let mut pt = Playtime::default();
        add_session(&mut pt, "a", 1_000_000, 60 * 60_000);
        add_session(&mut pt, "a", 2_000_000, 30 * 60_000);
        add_session(&mut pt, "b", 1_500_000, 10 * 60_000);
        assert_eq!(pt.total_ms, 100 * 60_000);
        assert_eq!(pt.sessions, 3);
        assert_eq!(pt.last_played_at, Some(2_000_000));
        assert_eq!(pt.instances["a"].total_ms, 90 * 60_000);
        assert_eq!(pt.instances["a"].sessions, 2);
        assert_eq!(pt.instances["b"].last_played_at, Some(1_500_000));
    }

    #[test]
    fn short_sessions_add_time_but_not_a_session() {
        let mut pt = Playtime::default();
        add_session(&mut pt, "a", 10, 5_000);
        assert_eq!(pt.total_ms, 5_000);
        assert_eq!(pt.sessions, 0);
        add_session(&mut pt, "a", 20, 0);
        assert_eq!(pt.total_ms, 5_000);
        assert_eq!(pt.instances["a"].last_played_at, Some(10));
    }

    #[test]
    fn record_session_persists_and_survives_bad_files() {
        let dir = std::env::temp_dir().join(format!("fishbattery-playtime-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        // A corrupt file starts fresh instead of failing.
        fs::write(playtime_path(&dir), b"{ not json").unwrap();
        let a = record_session(&dir, "inst-1", 1_000, 120_000).unwrap();
        assert_eq!(a.total_ms, 120_000);
        let b = record_session(&dir, "inst-1", 2_000, 60_000).unwrap();
        assert_eq!(b.total_ms, 180_000);
        assert_eq!(b.sessions, 2);
        let saved = read(&playtime_path(&dir));
        assert_eq!(saved.total_ms, 180_000);
        assert_eq!(saved.last_played_at, Some(2_000));
    }

    #[test]
    fn stamps_the_matching_instance_only() {
        let mut db = json!({ "instances": [ { "id": "x", "name": "X" }, { "id": "y", "name": "Y" } ] });
        let stats = InstancePlaytime { total_ms: 42, sessions: 1, last_played_at: Some(7) };
        assert!(stamp_instance(&mut db, "y", &stats));
        assert_eq!(db["instances"][1]["playtimeMs"], 42);
        assert_eq!(db["instances"][1]["lastPlayedAt"], 7);
        assert_eq!(db["instances"][1]["name"], "Y");
        assert!(db["instances"][0].get("playtimeMs").is_none());
        assert!(!stamp_instance(&mut db, "missing", &stats));
    }
}
