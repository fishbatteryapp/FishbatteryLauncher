// FPS sessions and the PC test.
//
// The Cape Bridge mod (Fabric/Quilt) records the frame rate while the player is actually playing
// and writes a summary to the file the launcher names with `-Dfishbattery.fps.out`. When the game
// closes, the launcher reads that summary, adds the settings that change the frame rate (render
// distance, frame limit, VSync, shaders) and keeps the last sessions per instance in
// `data/fps/<instance>.json` for the Performance tab. Nothing here leaves the computer: sharing
// sessions from modpacks is the frontend's job, and only when the player said yes.
//
// "Test this PC" runs a hidden 1.21.1 Fabric instance in a fixed world with fixed settings; its
// average FPS is the PC score that FPS estimates are scaled by.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

/// Sessions kept per instance.
pub const MAX_SESSIONS: usize = 50;
/// Sessions with less play than this are too short to say anything, so they aren't kept.
pub const MIN_ACTIVE_MS: u64 = 60_000;
/// options.txt stores "unlimited" as 260.
pub const UNLIMITED_MAX_FPS: u32 = 260;

pub const PC_TEST_INSTANCE_ID: &str = "fishbattery-pc-test";
pub const PC_TEST_MC_VERSION: &str = "1.21.1";
pub const PC_TEST_WORLD: &str = "Fishbattery PC test";
pub const PC_TEST_WIDTH: u32 = 1280;
pub const PC_TEST_HEIGHT: u32 = 720;
const REFRESH_RATES: [f64; 14] = [60.0, 75.0, 90.0, 100.0, 120.0, 144.0, 165.0, 170.0, 175.0, 180.0, 200.0, 240.0, 280.0, 360.0];

pub fn fps_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("fps")
}

pub fn sessions_path(data_dir: &Path, instance_id: &str) -> PathBuf {
    fps_dir(data_dir).join(format!("{instance_id}.json"))
}

pub fn pc_test_path(data_dir: &Path) -> PathBuf {
    fps_dir(data_dir).join("pc-test.json")
}

/// Where the mod writes this launch's summary.
pub fn recorder_out_path(data_dir: &Path, instance_id: &str, started_at: u64) -> PathBuf {
    fps_dir(data_dir).join("raw").join(format!("{instance_id}-{started_at}.json"))
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct GameOptions {
    pub render_distance: Option<u32>,
    pub max_fps: Option<u32>,
    pub vsync: Option<bool>,
}

pub fn parse_options_txt(raw: &str) -> GameOptions {
    let mut out = GameOptions::default();
    for line in raw.lines() {
        let Some((key, value)) = line.split_once(':') else { continue };
        let value = value.trim();
        match key.trim() {
            "renderDistance" => out.render_distance = value.parse().ok(),
            "maxFps" => out.max_fps = value.parse().ok(),
            "enableVsync" => out.vsync = value.parse().ok(),
            _ => {}
        }
    }
    out
}

/// Whether Iris has a shader pack turned on.
pub fn iris_shaders_enabled(raw: &str) -> bool {
    raw.lines().any(|line| {
        line.split_once('=')
            .map(|(k, v)| k.trim() == "enableShaders" && v.trim() == "true")
            .unwrap_or(false)
    })
}

/// A session that sat at the frame limit shows the limit, not what the game can do.
pub fn is_capped(avg_fps: f64, max_fps: Option<u32>, vsync: bool) -> bool {
    if let Some(limit) = max_fps {
        if limit > 0 && limit < UNLIMITED_MAX_FPS && avg_fps >= f64::from(limit) * 0.9 {
            return true;
        }
    }
    vsync && REFRESH_RATES.iter().any(|hz| (avg_fps - hz).abs() <= hz * 0.04)
}

/// Everything about the instance and its settings that goes with a session.
#[derive(Debug, Default, Clone)]
pub struct SessionContext {
    pub ended_at: u64,
    pub options: GameOptions,
    pub shaders: bool,
    pub memory_mb: u64,
    pub mc_version: String,
    pub loader: String,
    pub pack_source: Option<String>,
    pub pack_project_id: Option<String>,
    pub pack_version_id: Option<String>,
}

impl SessionContext {
    /// Reads the frame-rate settings from the instance folder (options.txt, Iris config).
    pub fn with_game_dir(mut self, game_dir: &Path) -> Self {
        if let Ok(raw) = fs::read_to_string(game_dir.join("options.txt")) {
            self.options = parse_options_txt(&raw);
        }
        self.shaders = fs::read_to_string(game_dir.join("config").join("iris.properties"))
            .map(|raw| iris_shaders_enabled(&raw))
            .unwrap_or(false);
        self
    }
}

fn num(v: &Value, key: &str) -> f64 {
    v.get(key).and_then(|x| x.as_f64()).unwrap_or(0.0)
}

/// Turns the mod's summary into a stored session, or None when there was too little play.
pub fn build_session(recorded: &Value, ctx: &SessionContext) -> Option<Value> {
    let active_ms = num(recorded, "activeMs") as u64;
    let avg_fps = num(recorded, "avgFps");
    if active_ms < MIN_ACTIVE_MS || avg_fps <= 0.0 {
        return None;
    }
    let vsync = ctx.options.vsync.unwrap_or(false);
    Some(json!({
      "startedAt": num(recorded, "startedAt") as u64,
      "endedAt": ctx.ended_at,
      "activeMs": active_ms,
      "avgFps": avg_fps,
      "low1Fps": num(recorded, "low1Fps"),
      "low01Fps": num(recorded, "low01Fps"),
      "peakMemoryMb": num(recorded, "peakMemoryMb") as u64,
      "width": num(recorded, "width") as u64,
      "height": num(recorded, "height") as u64,
      "gpu": recorded.get("gpu").and_then(|v| v.as_str()).unwrap_or(""),
      "renderDistance": ctx.options.render_distance,
      "maxFps": ctx.options.max_fps,
      "vsync": vsync,
      "shaders": ctx.shaders,
      "capped": is_capped(avg_fps, ctx.options.max_fps, vsync),
      "memoryMb": ctx.memory_mb,
      "mcVersion": ctx.mc_version,
      "loader": ctx.loader,
      "packSource": ctx.pack_source,
      "packProjectId": ctx.pack_project_id,
      "packVersionId": ctx.pack_version_id,
      "modVersion": recorded.get("mod").and_then(|v| v.as_str()).unwrap_or(""),
      "shared": false
    }))
}

pub fn read_sessions(path: &Path) -> Vec<Value> {
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<Value>>(&raw).ok())
        .unwrap_or_default()
}

/// Newest first, at most MAX_SESSIONS.
pub fn add_session(sessions: &mut Vec<Value>, session: Value) {
    sessions.insert(0, session);
    sessions.truncate(MAX_SESSIONS);
}

/// The PC test result, or None when the test didn't finish (closed early, crashed).
pub fn build_pc_test_result(recorded: &Value, tested_at: u64) -> Option<Value> {
    if recorded.get("pcTestComplete").and_then(|v| v.as_bool()) != Some(true) {
        return None;
    }
    let avg_fps = num(recorded, "avgFps");
    if avg_fps <= 0.0 {
        return None;
    }
    Some(json!({
      "score": avg_fps.round(),
      "avgFps": avg_fps,
      "low1Fps": num(recorded, "low1Fps"),
      "gpu": recorded.get("gpu").and_then(|v| v.as_str()).unwrap_or(""),
      "testedAt": tested_at,
      "modVersion": recorded.get("mod").and_then(|v| v.as_str()).unwrap_or("")
    }))
}

/// The settings the PC test always runs with, laid over the test instance's options.txt.
pub fn pc_test_options(existing: &str) -> String {
    let fixed: [(&str, String); 12] = [
        ("renderDistance", "12".into()),
        ("simulationDistance", "8".into()),
        ("maxFps", UNLIMITED_MAX_FPS.to_string()),
        ("enableVsync", "false".into()),
        ("graphicsMode", "1".into()),
        ("fov", "0.0".into()),
        ("guiScale", "0".into()),
        ("fullscreen", "false".into()),
        ("pauseOnLostFocus", "false".into()),
        ("inactivityFpsLimit", "\"minimized\"".into()),
        ("tutorialStep", "none".into()),
        ("onboardAccessibility", "false".into()),
    ];
    let mut lines: Vec<String> = existing
        .lines()
        .filter(|line| {
            let key = line.split_once(':').map(|(k, _)| k.trim()).unwrap_or("");
            !fixed.iter().any(|(k, _)| *k == key)
        })
        .map(str::to_string)
        .collect();
    for (k, v) in fixed {
        lines.push(format!("{k}:{v}"));
    }
    lines.join("\n") + "\n"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_settings_that_change_fps() {
        let opts = parse_options_txt("version:3955\nrenderDistance:16\nmaxFps:260\nenableVsync:true\nfov:0.0\n");
        assert_eq!(
            opts,
            GameOptions { render_distance: Some(16), max_fps: Some(260), vsync: Some(true) }
        );
        assert_eq!(parse_options_txt(""), GameOptions::default());
        assert!(iris_shaders_enabled("colorSpace=SRGB\nenableShaders=true\n"));
        assert!(!iris_shaders_enabled("enableShaders=false\n"));
    }

    #[test]
    fn capped_sessions_are_marked() {
        assert!(is_capped(118.0, Some(120), false));
        assert!(!is_capped(80.0, Some(120), false));
        assert!(!is_capped(240.0, Some(260), false));
        assert!(is_capped(143.0, Some(260), true));
        assert!(!is_capped(110.0, Some(260), true));
    }

    #[test]
    fn short_sessions_are_not_kept() {
        let ctx = SessionContext { ended_at: 5, ..Default::default() };
        assert!(build_session(&json!({ "activeMs": 30_000, "avgFps": 90.0 }), &ctx).is_none());
        let s = build_session(
            &json!({ "activeMs": 600_000, "avgFps": 90.5, "low1Fps": 40.0, "gpu": "GPU", "mod": "1.6.0" }),
            &SessionContext {
                ended_at: 5,
                options: GameOptions { render_distance: Some(12), max_fps: Some(260), vsync: Some(false) },
                pack_source: Some("modrinth".into()),
                pack_project_id: Some("abc".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(s["avgFps"], 90.5);
        assert_eq!(s["renderDistance"], 12);
        assert_eq!(s["capped"], false);
        assert_eq!(s["packProjectId"], "abc");
        assert_eq!(s["gpu"], "GPU");
    }

    #[test]
    fn keeps_the_newest_sessions() {
        let mut list = vec![];
        for i in 0..(MAX_SESSIONS + 5) {
            add_session(&mut list, json!({ "endedAt": i }));
        }
        assert_eq!(list.len(), MAX_SESSIONS);
        assert_eq!(list[0]["endedAt"], MAX_SESSIONS + 4);
    }

    #[test]
    fn pc_test_needs_a_finished_run() {
        assert!(build_pc_test_result(&json!({ "pcTestComplete": false, "avgFps": 100.0 }), 1).is_none());
        let r = build_pc_test_result(&json!({ "pcTestComplete": true, "avgFps": 143.6 }), 1).unwrap();
        assert_eq!(r["score"], 144.0);
    }

    #[test]
    fn pc_test_options_replace_the_players_settings() {
        let out = pc_test_options("version:3955\nrenderDistance:32\nmaxFps:60\nlang:da_dk\n");
        assert!(out.contains("lang:da_dk"));
        assert!(out.contains("renderDistance:12"));
        assert!(!out.contains("renderDistance:32"));
        assert!(out.contains("maxFps:260"));
        assert!(!out.contains("maxFps:60\n"));
    }
}
