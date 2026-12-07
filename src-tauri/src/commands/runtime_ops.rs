use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use futures_util::{StreamExt, TryStreamExt};
use http_body::Frame;
use http_body_util::StreamBody;
use rfd::FileDialog;
use rusqlite::Connection;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::command;
use tauri::Manager;
use tokio::fs::File as TokioFile;
use tokio_util::io::ReaderStream;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::download::{self, Expected};
use crate::error::{into_error, AppResult};

const ICON_EXTS: [&str; 8] = [
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".avif",
];
const MODRINTH_USER_AGENT: &str = crate::LAUNCHER_USER_AGENT;
const MOD_CATALOG: [(&str, &str, bool, &str); 61] = [
    ("fabric-api", "Fabric API", false, "P7dR8mSH"),
    ("sodium", "Sodium", false, "AANobbMI"),
    ("lithium", "Lithium", false, "gvQqBUqZ"),
    ("ferrite-core", "FerriteCore", false, "uXXizFIs"),
    ("indium", "Indium", false, "Orvt0mRa"),
    ("immediatelyfast", "ImmediatelyFast", false, "5ZwdcRci"),
    ("entityculling", "EntityCulling", false, "NNAgCjsB"),
    ("modernfix", "ModernFix", false, "nmDcB62a"),
    ("noisium", "Noisium", false, "KuNKN7d2"),
    ("c2me", "C2ME", false, "VSNURh3q"),
    ("starlight", "Starlight", false, "H8CaAYZC"),
    ("sodium-extra", "Sodium Extra", false, "PtjYWJkn"),
    (
        "reeses-sodium-options",
        "Reese's Sodium Options",
        false,
        "Bh37bMuy",
    ),
    ("dynamic-fps", "Dynamic FPS", false, "LQ3K71Q1"),
    ("distanthorizons", "Distant Horizons", false, "uCdwusMi"),
    ("mod-menu", "Mod Menu", true, "mOgUt4GM"),
    ("iris", "Iris Shaders", false, "YL57xq9U"),
    ("emf", "Entity Model Features", false, "4I1XuqiY"),
    (
        "pvp-essentials-refined",
        "PVP essentials Refined",
        false,
        "DlA1yH1r",
    ),
    ("no-chat-reports", "No Chat Reports", false, "qQyHxfxd"),
    ("totemcounter", "Totem Counter", false, "T9R7YTnA"),
    ("potioncounter", "Potion Counter", false, "JzdjByS4"),
    ("wi-zoom", "WI Zoom", false, "o7DitHWP"),
    ("zoomify", "Zoomify", false, "w7ThoJFB"),
    (
        "better-ping-display-fabric",
        "Better Ping Display [Fabric]",
        false,
        "MS1ZMyR7",
    ),
    ("health-indicators", "Health Indicators", false, "htkVd6dQ"),
    (
        "status-effect-timer",
        "Status Effect Timer",
        false,
        "T9FDHbY5",
    ),
    ("fast-ip-ping", "Fast IP Ping", false, "9mtu0sUO"),
    ("betterhurtcam", "BetterHurtCam", false, "o4y0N2hu"),
    ("moreculling", "More Culling", false, "51shyZVL"),
    ("rrls", "Remove Reloading Screen", false, "ZP7xHXtw"),
    (
        "sodium-dynamic-lights",
        "Sodium Dynamic Lights",
        false,
        "PxQSWIcD",
    ),
    ("scalablelux", "ScalableLux", false, "Ps1zyz6x"),
    ("healthindicator", "HealthIndicator", false, "gVFdvNDw"),
    ("badoptimizations", "BadOptimizations", false, "g96Z4WVZ"),
    ("fastquit", "FastQuit", false, "x1hIzbuY"),
    (
        "better-block-entities",
        "Better Block Entities",
        false,
        "ONZm0H7Y",
    ),
    ("saturn", "Saturn", false, "2eT495vq"),
    ("lambdynamiclights", "LambDynamicLights", false, "yBW8D80W"),
    (
        "enhanced-block-entities",
        "Enhanced Block Entities",
        false,
        "OVuFYfre",
    ),
    ("cull-leaves", "Cull Leaves", false, "GNxdLCoP"),
    ("fastquit-forge", "FastQuit-Forge", false, "itFaO2Tg"),
    ("polypatcher", "PolyPatcher", false, "YknNc5nN"),
    ("polysprint", "PolySprint", false, "i9xRThb3"),
    (
        "phosphor-legacy-forge",
        "Phosphor Legacy Forge",
        false,
        "oCBQFmrZ",
    ),
    ("hytils-reborn", "Hytils Reborn", false, "nF6YaBfO"),
    ("effecttimerplus", "Effect Timer Plus", false, "JIUF2Wb5"),
    ("rebind-quick-swap", "Rebind Quick Swap", false, "pNImAg8S"),
    ("shulkerboxtooltip", "ShulkerBoxTooltip", false, "2M01OLQq"),
    ("etf", "Entity Texture Features", false, "BVzZfTc1"),
    ("embeddium", "Embeddium", false, "sk9rgfiA"),
    ("oculus", "Oculus", false, "GchcoXML"),
    ("canary", "Canary", false, "qa2H4BS9"),
    ("memoryleakfix", "Memory Leak Fix", false, "NRjRiSSD"),
    ("clumps", "Clumps", false, "Wnxd13zP"),
    (
        "embeddium-extra",
        "Embeddium (Rubidium) Extra",
        false,
        "oY2B1pjg",
    ),
    ("xaeros-minimap", "Xaero's Minimap", false, "1bokaNcj"),
    ("xaeros-world-map", "Xaero's World Map", false, "NcUtCpym"),
    ("appleskin", "AppleSkin", false, "EsAfCjCV"),
    ("toggle-sprint", "Toggle Sprint", false, "gQ6IIk5e"),
    ("fps-reducer", "FPS Reducer", false, "iZ10HXDj"),
];
const PACK_CATALOG: [(&str, &str, &str, bool, &str); 9] = [
    (
        "fresh-animations",
        "Fresh Animations",
        "resourcepack",
        false,
        "50dA9Sha",
    ),
    ("f8thful", "F8thful", "resourcepack", false, "ZrW0og1b"),
    (
        "better-leaves",
        "Better Leaves",
        "resourcepack",
        false,
        "uvpymuxq",
    ),
    (
        "fast-better-grass",
        "Fast Better Grass",
        "resourcepack",
        false,
        "dspVZXKP",
    ),
    (
        "dramatic-skys",
        "Dramatic Skys",
        "resourcepack",
        false,
        "2YyNMled",
    ),
    (
        "xalis-enchanted-books",
        "Xali's Enchanted Books",
        "resourcepack",
        false,
        "ZpBKASR2",
    ),
    (
        "complementary-reimagined",
        "Complementary Reimagined",
        "shaderpack",
        false,
        "HVnmMxH1",
    ),
    (
        "complementary-unbound",
        "Complementary Unbound",
        "shaderpack",
        false,
        "R6NEzAwj",
    ),
    (
        "photon-shader",
        "Photon Shader",
        "shaderpack",
        false,
        "lLqFfGNs",
    ),
];

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub(crate) fn normalize_fabric_loader_version(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    trimmed
        .split_once('-')
        .map(|(head, _)| head.trim().to_string())
        .filter(|head| !head.is_empty())
        .unwrap_or_else(|| trimmed.to_string())
}

fn app_data_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    app.path().app_data_dir().map_err(into_error)
}

fn instances_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("instances"))
}

fn db_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(instances_root(app)?.join("_instances.json"))
}

fn validate_id(id: &str) -> AppResult<String> {
    let trimmed = id.trim();
    if trimmed.is_empty() {
        return Err("instances: id missing".to_string());
    }
    if trimmed.len() > 128 {
        return Err("instances: id too long".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return Err("instances: id contains unsupported characters".to_string());
    }
    Ok(trimmed.to_string())
}

fn safe_read_db(path: &Path) -> Value {
    let fallback = json!({
      "activeInstanceId": Value::Null,
      "instances": [],
      "updatedAt": now_ms(),
    });
    match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str::<Value>(&raw).unwrap_or(fallback),
        Err(_) => fallback,
    }
}

fn normalize_db(mut db: Value) -> Value {
    if !db.is_object() {
        db = json!({});
    }
    if !db.get("instances").map(|v| v.is_array()).unwrap_or(false) {
        db["instances"] = json!([]);
    }
    if !db
        .get("activeInstanceId")
        .map(|v| v.is_string() || v.is_null())
        .unwrap_or(false)
    {
        db["activeInstanceId"] = Value::Null;
    }
    if !db.get("updatedAt").map(|v| v.is_number()).unwrap_or(false) {
        db["updatedAt"] = json!(now_ms());
    }
    if let Some(items) = db.get_mut("instances").and_then(|v| v.as_array_mut()) {
        for item in items {
            if !item.is_object() {
                continue;
            }
            if item.get("syncEnabled").is_none() {
                item["syncEnabled"] = json!(true);
            } else {
                item["syncEnabled"] = json!(item
                    .get("syncEnabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true));
            }
        }
    }
    db
}

fn read_db(app: &tauri::AppHandle) -> AppResult<Value> {
    let path = db_path(app)?;
    Ok(normalize_db(safe_read_db(&path)))
}

fn write_db(app: &tauri::AppHandle, db: &Value) -> AppResult<()> {
    let path = db_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(into_error)?;
    }
    let raw = serde_json::to_string_pretty(db).map_err(into_error)?;
    // Write via temp file + rename so a crash never leaves a half-written file.
    crate::download::write_atomic(&path, raw.as_bytes())?;
    Ok(())
}

fn syncable_instance_entries(db: &Value) -> Vec<Value> {
    db.get("instances")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|item| item.is_object())
        .filter(|item| {
            item.get("syncEnabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(true)
        })
        .collect::<Vec<_>>()
}

// Remembers that a synced instance was deleted here, so cloud sync removes it on other
// devices instead of bringing it back.
fn record_instance_tombstone(db: &mut Value, id: &str, at: u64) {
    if !db.get("deletedInstances").map(|v| v.is_object()).unwrap_or(false) {
        db["deletedInstances"] = json!({});
    }
    db["deletedInstances"][id] = json!(at);
}

#[command]
pub fn instances_sync_export(app: tauri::AppHandle) -> AppResult<Value> {
    let db = read_db(&app)?;
    let sync_instances = syncable_instance_entries(&db);

    let mut mods_state = serde_json::Map::<String, Value>::new();
    let mut packs_state = serde_json::Map::<String, Value>::new();

    for inst in &sync_instances {
        let Some(id) = inst.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        mods_state.insert(
            id.to_string(),
            read_json_file(
                &mods_state_path(&app, id)?,
                json!({ "enabled": {}, "resolved": {} }),
            ),
        );
        packs_state.insert(
            id.to_string(),
            read_json_file(
                &packs_state_path(&app, id)?,
                json!({ "enabled": {}, "resolved": {} }),
            ),
        );
    }

    let active_instance_id = db
        .get("activeInstanceId")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|id| {
            sync_instances
                .iter()
                .any(|inst| inst.get("id").and_then(|v| v.as_str()) == Some(id.as_str()))
        });

    Ok(json!({
      "activeInstanceId": active_instance_id,
      "instances": sync_instances,
      "modsStateByInstance": mods_state,
      "packsStateByInstance": packs_state,
      "deletedInstances": db.get("deletedInstances").cloned().unwrap_or_else(|| json!({})),
      "updatedAt": db.get("updatedAt").cloned().unwrap_or_else(|| json!(now_ms()))
    }))
}

#[command]
pub fn instances_sync_import(app: tauri::AppHandle, payload: Value) -> AppResult<Value> {
    let mut current = read_db(&app)?;
    let local_unsynced = current
        .get("instances")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|item| item.is_object())
        .filter(|item| {
            !item
                .get("syncEnabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(true)
        })
        .collect::<Vec<_>>();

    let remote_instances = payload
        .get("instances")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|item| item.is_object())
        .map(|mut item| {
            item["syncEnabled"] = json!(item
                .get("syncEnabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(true));
            item
        })
        .collect::<Vec<_>>();

    let remote_ids = remote_instances
        .iter()
        .filter_map(|item| {
            item.get("id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        })
        .collect::<HashSet<_>>();

    let mut combined = remote_instances;
    combined.extend(local_unsynced);
    current["instances"] = Value::Array(combined);

    let requested_active = payload
        .get("activeInstanceId")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let local_active = current
        .get("activeInstanceId")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let combined_ids = current
        .get("instances")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|item| {
            item.get("id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        })
        .collect::<HashSet<_>>();

    let next_active = requested_active
        .filter(|id| combined_ids.contains(id))
        .or_else(|| local_active.filter(|id| combined_ids.contains(id)))
        .or_else(|| combined_ids.iter().next().cloned());
    current["activeInstanceId"] = next_active.map(Value::String).unwrap_or(Value::Null);
    if let Some(tombstones) = payload.get("deletedInstances").filter(|v| v.is_object()) {
        current["deletedInstances"] = tombstones.clone();
    }
    current["updatedAt"] = json!(payload
        .get("updatedAt")
        .and_then(|v| v.as_u64())
        .unwrap_or_else(now_ms));
    current = normalize_db(current);
    write_db(&app, &current)?;

    let mods_by_instance = payload
        .get("modsStateByInstance")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let packs_by_instance = payload
        .get("packsStateByInstance")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    for id in &remote_ids {
        if let Some(value) = mods_by_instance.get(id) {
            write_json_file(&mods_state_path(&app, id)?, value)?;
        }
        if let Some(value) = packs_by_instance.get(id) {
            write_json_file(&packs_state_path(&app, id)?, value)?;
        }
    }

    Ok(current)
}

fn instance_dir(app: &tauri::AppHandle, id: &str) -> AppResult<PathBuf> {
    let safe = validate_id(id)?;
    Ok(instances_root(app)?.join(safe))
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> AppResult<()> {
    fs::create_dir_all(dst).map_err(into_error)?;
    for entry in fs::read_dir(src).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let from = entry.path();
        let to = dst.join(entry.file_name());
        if from.is_dir() {
            copy_dir_recursive(&from, &to)?;
        } else {
            fs::copy(&from, &to).map_err(into_error)?;
        }
    }
    Ok(())
}

#[derive(Clone, Debug)]
struct ExternalProfileMeta {
    name: String,
    mc_version: Option<String>,
    loader: String,
    loader_version: Option<String>,
    icon_path: Option<PathBuf>,
    content_root: PathBuf,
}

fn roaming_root() -> Option<PathBuf> {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .or_else(|| dirs_home_dir().map(|home| home.join("AppData").join("Roaming")))
}

fn dirs_home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(PathBuf::from))
}

// Where each OS keeps per-user app data: %APPDATA% on Windows, ~/Library/Application Support on
// macOS, $XDG_DATA_HOME (or ~/.local/share) on Linux.
fn app_data_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if cfg!(target_os = "windows") {
        roots.extend(roaming_root());
    } else if cfg!(target_os = "macos") {
        roots.extend(dirs_home_dir().map(|home| home.join("Library").join("Application Support")));
    } else {
        roots.extend(
            std::env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .filter(|p| p.is_absolute()),
        );
        roots.extend(dirs_home_dir().map(|home| home.join(".local").join("share")));
    }
    roots
}

// Data folders of the launchers we can import from, most likely first.
fn external_launcher_dirs(source: &str) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    match source {
        "curseforge" => {
            if let Some(home) = dirs_home_dir() {
                dirs.push(home.join("curseforge").join("minecraft"));
                dirs.push(home.join("Documents").join("curseforge").join("minecraft"));
            }
        }
        "modrinth" => {
            for root in app_data_roots() {
                dirs.push(root.join("ModrinthApp"));
            }
        }
        "prism" => {
            for root in app_data_roots() {
                dirs.push(root.join("PrismLauncher"));
            }
            if cfg!(target_os = "linux") {
                if let Some(home) = dirs_home_dir() {
                    // Flatpak install.
                    dirs.push(
                        home.join(".var")
                            .join("app")
                            .join("org.prismlauncher.PrismLauncher")
                            .join("data")
                            .join("PrismLauncher"),
                    );
                }
            }
        }
        _ => {}
    }
    dirs
}

// Prism keeps instances in "instances" unless prismlauncher.cfg sets InstanceDir.
fn prism_instances_dir(launcher_dir: &Path) -> PathBuf {
    let configured = fs::read_to_string(launcher_dir.join("prismlauncher.cfg"))
        .ok()
        .and_then(|text| ini_value(&text, "InstanceDir"))
        .filter(|v| !v.is_empty());
    match configured {
        Some(dir) => {
            let path = PathBuf::from(&dir);
            if path.is_absolute() {
                path
            } else {
                launcher_dir.join(path)
            }
        }
        None => launcher_dir.join("instances"),
    }
}

fn profiles_dir_for(source: &str, launcher_dir: &Path) -> PathBuf {
    match source {
        "curseforge" => launcher_dir.join("Instances"),
        "modrinth" => launcher_dir.join("profiles"),
        "prism" => prism_instances_dir(launcher_dir),
        _ => launcher_dir.to_path_buf(),
    }
}

// The first profiles folder that exists, or else the most likely one (shown as "not found").
fn external_profiles_root(source: &str) -> Option<PathBuf> {
    let candidates: Vec<PathBuf> = external_launcher_dirs(source)
        .iter()
        .map(|dir| profiles_dir_for(source, dir))
        .collect();
    candidates
        .iter()
        .find(|p| p.is_dir())
        .cloned()
        .or_else(|| candidates.first().cloned())
}

fn modrinth_app_db_path() -> Option<PathBuf> {
    external_launcher_dirs("modrinth")
        .into_iter()
        .map(|dir| dir.join("app.db"))
        .find(|p| p.exists())
}

// Reads `key=value` from a Qt-style INI file (Prism's instance.cfg / prismlauncher.cfg).
fn ini_value(text: &str, key: &str) -> Option<String> {
    for line in text.lines() {
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        if k.trim() == key {
            let v = v.trim();
            let v = v
                .strip_prefix('"')
                .and_then(|x| x.strip_suffix('"'))
                .unwrap_or(v);
            return Some(v.to_string());
        }
    }
    None
}

// Prism Launcher / MultiMC instance: instance.cfg (name, icon) + mmc-pack.json (components).
fn parse_prism_profile_meta(dir: &Path, fallback_name: &str) -> ExternalProfileMeta {
    let cfg = fs::read_to_string(dir.join("instance.cfg")).unwrap_or_default();
    let name = ini_value(&cfg, "name")
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| fallback_name.to_string());

    let mut mc_version: Option<String> = None;
    let mut loader = "vanilla".to_string();
    let mut loader_version: Option<String> = None;
    if let Ok(raw) = fs::read_to_string(dir.join("mmc-pack.json")) {
        if let Ok(pack) = serde_json::from_str::<Value>(&raw) {
            for component in pack
                .get("components")
                .and_then(|v| v.as_array())
                .into_iter()
                .flatten()
            {
                let uid = component.get("uid").and_then(|v| v.as_str()).unwrap_or("");
                let version = component
                    .get("version")
                    .or_else(|| component.get("cachedVersion"))
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|v| !v.is_empty())
                    .map(str::to_string);
                let kind = match uid {
                    "net.minecraft" => {
                        mc_version = version;
                        continue;
                    }
                    "net.fabricmc.fabric-loader" => "fabric",
                    "org.quiltmc.quilt-loader" => "quilt",
                    "net.minecraftforge" => "forge",
                    "net.neoforged" => "neoforge",
                    _ => continue,
                };
                loader = kind.to_string();
                loader_version = version;
            }
        }
    }
    // Prism stores the bare Forge version ("47.2.0"); Forge's maven uses "<mc>-<forge>".
    if loader == "forge" {
        if let (Some(mc), Some(v)) = (mc_version.as_ref(), loader_version.as_ref()) {
            if !v.contains('-') {
                loader_version = Some(format!("{mc}-{v}"));
            }
        }
    }

    // Custom icons live in the launcher's icons folder, named by iconKey; built-in keys have no file.
    let icon_path = ini_value(&cfg, "iconKey")
        .filter(|key| !key.is_empty() && !key.contains(['/', '\\']) && key != "default")
        .and_then(|key| {
            let icons = dir.parent()?.parent()?.join("icons");
            ["", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico"]
                .iter()
                .map(|ext| icons.join(format!("{key}{ext}")))
                .find(|p| p.is_file())
        });

    let content_root = [".minecraft", "minecraft"]
        .iter()
        .map(|sub| dir.join(sub))
        .find(|p| p.is_dir())
        .unwrap_or_else(|| dir.join(".minecraft"));

    ExternalProfileMeta {
        name,
        mc_version,
        loader,
        loader_version,
        icon_path,
        content_root,
    }
}

fn parse_loader_from_text(raw: &str) -> (String, Option<String>) {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return ("vanilla".to_string(), None);
    }
    let pick_version = |prefixes: &[&str]| -> Option<String> {
        for prefix in prefixes {
            if let Some(rest) = lower.strip_prefix(prefix) {
                let trimmed = rest.trim_matches(['-', ' ', '_']);
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            }
        }
        None
    };
    if lower.contains("fabric") {
        return (
            "fabric".to_string(),
            pick_version(&["fabric-loader", "fabric loader", "fabric"]),
        );
    }
    if lower.contains("quilt") {
        return (
            "quilt".to_string(),
            pick_version(&["quilt-loader", "quilt loader", "quilt"]),
        );
    }
    if lower.contains("neoforge") || lower.contains("neo forge") {
        return (
            "neoforge".to_string(),
            pick_version(&["neoforge", "neo forge"]),
        );
    }
    if lower.contains("forge") {
        return ("forge".to_string(), pick_version(&["forge"]));
    }
    ("vanilla".to_string(), None)
}

fn find_existing_file_case_insensitive(root: &Path, names: &[&str]) -> Option<PathBuf> {
    let entries = fs::read_dir(root).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if names
            .iter()
            .any(|candidate| file_name == candidate.to_ascii_lowercase())
        {
            return Some(path);
        }
    }
    None
}

#[derive(Debug, Default)]
struct ModrinthDbProfile {
    name: Option<String>,
    game_version: Option<String>,
    loader: Option<String>,
    loader_version: Option<String>,
    icon_path: Option<String>,
    path: String,
}

// Rows from the Modrinth App's app.db. Since mid-2026 the app keeps instances in `instances`, with
// the game version and loader on the applied row of `instance_content_sets`; older versions had a
// single `profiles` table. Opened read-only so a running Modrinth App is never disturbed.
const MODRINTH_DB_QUERIES: [&str; 2] = [
    "SELECT i.name, c.game_version, c.loader, c.loader_version, i.icon_path, i.path
     FROM instances i LEFT JOIN instance_content_sets c ON c.id = i.applied_content_set_id",
    "SELECT name, game_version, mod_loader, mod_loader_version, icon_path, path FROM profiles",
];

fn modrinth_db_rows_from(conn: &Connection) -> Vec<ModrinthDbProfile> {
    let text = |row: &rusqlite::Row, i: usize| -> Option<String> {
        row.get::<_, Option<String>>(i)
            .ok()
            .flatten()
            .map(|s| s.trim().to_string())
    };
    for sql in MODRINTH_DB_QUERIES {
        let Ok(mut stmt) = conn.prepare(sql) else {
            continue;
        };
        let Ok(rows) = stmt.query_map([], |row| {
            Ok(ModrinthDbProfile {
                name: text(row, 0),
                game_version: text(row, 1),
                loader: text(row, 2),
                loader_version: text(row, 3),
                icon_path: text(row, 4),
                path: text(row, 5).unwrap_or_default(),
            })
        }) else {
            continue;
        };
        return rows.flatten().filter(|r| !r.path.is_empty()).collect();
    }
    Vec::new()
}

fn modrinth_app_db_rows() -> Vec<ModrinthDbProfile> {
    let Some(db_path) = modrinth_app_db_path() else {
        return Vec::new();
    };
    match Connection::open_with_flags(
        db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX,
    ) {
        Ok(conn) => modrinth_db_rows_from(&conn),
        Err(_) => Vec::new(),
    }
}

fn parse_modrinth_profile_meta(dir: &Path, fallback_name: &str) -> ExternalProfileMeta {
    let mut name = fallback_name.to_string();
    let mut mc_version: Option<String> = None;
    let mut loader = "vanilla".to_string();
    let mut loader_version: Option<String> = None;
    let folder_name = dir
        .file_name()
        .map(|v| v.to_string_lossy().to_string())
        .unwrap_or_else(|| fallback_name.to_string());
    let normalized_dir = dir
        .canonicalize()
        .unwrap_or_else(|_| dir.to_path_buf())
        .to_string_lossy()
        .replace('\\', "/")
        .to_ascii_lowercase();

    for row in modrinth_app_db_rows() {
        let db_path = row.path.replace('\\', "/").to_ascii_lowercase();
        let db_folder_name = Path::new(&row.path)
            .file_name()
            .map(|v| v.to_string_lossy().to_string())
            .unwrap_or_else(|| row.path.clone());
        let matches_profile = db_path == normalized_dir
            || db_path == folder_name.to_ascii_lowercase()
            || db_folder_name.eq_ignore_ascii_case(&folder_name);
        if !matches_profile {
            continue;
        }
        if let Some(v) = row.name.filter(|s| !s.is_empty()) {
            name = v;
        }
        mc_version = row.game_version.filter(|s| !s.is_empty()).or(mc_version);
        if let Some(loader_raw) = row.loader.as_deref() {
            let (parsed_loader, parsed_loader_version) = parse_loader_from_text(loader_raw);
            loader = parsed_loader;
            loader_version = row
                .loader_version
                .filter(|s| !s.is_empty())
                .or(parsed_loader_version)
                .or(loader_version);
        }
        let icon_path = row.icon_path.map(PathBuf::from).filter(|p| p.exists());
        return ExternalProfileMeta {
            name,
            mc_version,
            loader,
            loader_version,
            icon_path: icon_path.or_else(|| {
                find_existing_file_case_insensitive(dir, &["icon.png", "icon.jpg", "icon.jpeg", "icon.webp"])
            }),
            content_root: dir.to_path_buf(),
        };
    }

    let profile_json_path = dir.join("profile.json");
    if let Ok(raw) = fs::read_to_string(&profile_json_path) {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            name = v
                .get("name")
                .and_then(|x| x.as_str())
                .map(str::trim)
                .filter(|x| !x.is_empty())
                .map(str::to_string)
                .or_else(|| {
                    v.get("metadata")
                        .and_then(|m| m.get("name"))
                        .and_then(|x| x.as_str())
                        .map(str::trim)
                        .filter(|x| !x.is_empty())
                        .map(str::to_string)
                })
                .unwrap_or(name);
            mc_version = v
                .get("game_version")
                .and_then(|x| x.as_str())
                .map(str::trim)
                .filter(|x| !x.is_empty())
                .map(str::to_string)
                .or_else(|| {
                    v.get("gameVersion")
                        .and_then(|x| x.as_str())
                        .map(str::trim)
                        .filter(|x| !x.is_empty())
                        .map(str::to_string)
                })
                .or_else(|| {
                    v.get("metadata")
                        .and_then(|m| m.get("game_version"))
                        .and_then(|x| x.as_str())
                        .map(str::trim)
                        .filter(|x| !x.is_empty())
                        .map(str::to_string)
                });
            let loader_text = v
                .get("loader")
                .and_then(|x| x.as_str())
                .or_else(|| {
                    v.get("metadata")
                        .and_then(|m| m.get("loader"))
                        .and_then(|x| x.as_str())
                })
                .unwrap_or("");
            let (parsed_loader, parsed_loader_version) = parse_loader_from_text(loader_text);
            loader = parsed_loader;
            loader_version = parsed_loader_version.or_else(|| {
                v.get("loader_version")
                    .and_then(|x| x.as_str())
                    .map(str::trim)
                    .filter(|x| !x.is_empty())
                    .map(str::to_string)
                    .or_else(|| {
                        v.get("loaderVersion")
                            .and_then(|x| x.as_str())
                            .map(str::trim)
                            .filter(|x| !x.is_empty())
                            .map(str::to_string)
                    })
            });
        }
    }

    ExternalProfileMeta {
        name,
        mc_version,
        loader,
        loader_version,
        icon_path: find_existing_file_case_insensitive(
            dir,
            &["icon.png", "icon.jpg", "icon.jpeg", "icon.webp"],
        ),
        content_root: dir.to_path_buf(),
    }
}

fn parse_curseforge_profile_meta(dir: &Path, fallback_name: &str) -> ExternalProfileMeta {
    let mut name = fallback_name.to_string();
    let mut mc_version: Option<String> = None;
    let mut loader = "vanilla".to_string();
    let mut loader_version: Option<String> = None;
    let manifest_path = dir.join("minecraftinstance.json");
    if let Ok(raw) = fs::read_to_string(&manifest_path) {
        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
            name = v
                .get("name")
                .and_then(|x| x.as_str())
                .map(str::trim)
                .filter(|x| !x.is_empty())
                .map(str::to_string)
                .unwrap_or(name);
            mc_version = v
                .get("gameVersion")
                .and_then(|x| x.as_str())
                .map(str::trim)
                .filter(|x| !x.is_empty())
                .map(str::to_string);
            if let Some(loader_raw) = v
                .get("baseModLoader")
                .and_then(|x| x.as_object())
                .and_then(|obj| {
                    obj.get("name")
                        .and_then(|x| x.as_str())
                        .or_else(|| obj.get("forgeVersion").and_then(|x| x.as_str()))
                        .or_else(|| obj.get("mavenVersionString").and_then(|x| x.as_str()))
                })
                .or_else(|| v.get("baseModLoader").and_then(|x| x.as_str()))
            {
                let (parsed_loader, parsed_loader_version) = parse_loader_from_text(loader_raw);
                loader = parsed_loader;
                loader_version = parsed_loader_version;
            }
            if loader == "vanilla" {
                if let Some(arr) = v
                    .get("installedModpack")
                    .and_then(|x| x.get("gameVersion"))
                    .and_then(|x| x.as_array())
                {
                    let game_versions = arr
                        .iter()
                        .filter_map(|x| x.as_str().map(str::to_string))
                        .collect::<Vec<_>>();
                    if mc_version.is_none() {
                        mc_version = detect_mc_from_curseforge_versions(&game_versions);
                    }
                    loader = detect_loader_from_curseforge_versions(&game_versions);
                }
            }
        }
    }

    let content_root = if dir.join(".minecraft").is_dir() {
        dir.join(".minecraft")
    } else {
        dir.to_path_buf()
    };
    ExternalProfileMeta {
        name,
        mc_version,
        loader,
        loader_version,
        icon_path: find_existing_file_case_insensitive(
            dir,
            &[
                "thumbnail.png",
                "icon.png",
                "icon.jpg",
                "icon.jpeg",
                "icon.webp",
            ],
        ),
        content_root,
    }
}

fn read_external_profile_meta(
    source: &str,
    dir: &Path,
    fallback_name: &str,
) -> ExternalProfileMeta {
    match source {
        "curseforge" => parse_curseforge_profile_meta(dir, fallback_name),
        "modrinth" => parse_modrinth_profile_meta(dir, fallback_name),
        "prism" => parse_prism_profile_meta(dir, fallback_name),
        _ => ExternalProfileMeta {
            name: fallback_name.to_string(),
            mc_version: None,
            loader: "vanilla".to_string(),
            loader_version: None,
            icon_path: None,
            content_root: dir.to_path_buf(),
        },
    }
}

fn copy_profile_content_recursive(src: &Path, dst: &Path) -> AppResult<()> {
    fs::create_dir_all(dst).map_err(into_error)?;
    let skip_names = [
        "profile.json",
        "minecraftinstance.json",
        "manifest.json",
        "modrinth.index.json",
    ];
    for entry in fs::read_dir(src).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let from = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if skip_names
            .iter()
            .any(|skip| name.eq_ignore_ascii_case(skip))
        {
            continue;
        }
        let to = dst.join(&name);
        if from.is_dir() {
            copy_profile_content_recursive(&from, &to)?;
        } else {
            if let Some(parent) = to.parent() {
                fs::create_dir_all(parent).map_err(into_error)?;
            }
            fs::copy(&from, &to).map_err(into_error)?;
        }
    }
    Ok(())
}

fn choose_icon_file(instance_path: &Path) -> Option<PathBuf> {
    for ext in ICON_EXTS {
        let p = instance_path.join(format!("instance-icon{ext}"));
        if p.exists() {
            return Some(p);
        }
    }
    None
}

fn clear_icon_files(instance_path: &Path) {
    for ext in ICON_EXTS {
        let p = instance_path.join(format!("instance-icon{ext}"));
        if p.exists() {
            let _ = fs::remove_file(p);
        }
    }
}

fn extension_for_content_type(content_type: &str) -> Option<&'static str> {
    let ty = content_type
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    match ty.as_str() {
        "image/png" => Some(".png"),
        "image/jpeg" => Some(".jpg"),
        "image/webp" => Some(".webp"),
        "image/gif" => Some(".gif"),
        "image/bmp" => Some(".bmp"),
        "image/svg+xml" => Some(".svg"),
        "image/avif" => Some(".avif"),
        _ => None,
    }
}

fn ext_from_path(p: &Path) -> &'static str {
    match p
        .extension()
        .and_then(|v| v.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => ".jpg",
        "webp" => ".webp",
        "gif" => ".gif",
        "bmp" => ".bmp",
        "svg" => ".svg",
        "avif" => ".avif",
        _ => ".png",
    }
}

fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        ".jpg" | ".jpeg" => "image/jpeg",
        ".webp" => "image/webp",
        ".gif" => "image/gif",
        ".bmp" => "image/bmp",
        ".svg" => "image/svg+xml",
        ".avif" => "image/avif",
        _ => "image/png",
    }
}

fn kind_folder(kind: &str) -> AppResult<&'static str> {
    match kind {
        "mods" => Ok("mods"),
        "resourcepacks" => Ok("resourcepacks"),
        "shaderpacks" => Ok("shaderpacks"),
        _ => Err("content: invalid kind".to_string()),
    }
}

fn count_matching_files(dir: &Path, kind: &str) -> usize {
    let entries = match fs::read_dir(dir) {
        Ok(v) => v,
        Err(_) => return 0,
    };
    let mut count = 0usize;
    for ent in entries.flatten() {
        let p = ent.path();
        let meta = match ent.metadata() {
            Ok(v) => v,
            Err(_) => continue,
        };
        if !meta.is_file() {
            continue;
        }
        if is_allowed_content_file(kind, &p) {
            count += 1;
        }
    }
    count
}

fn mods_dir_candidates(app: &tauri::AppHandle, instance_id: &str) -> AppResult<Vec<PathBuf>> {
    let root = instance_dir(app, instance_id)?;
    Ok(vec![
        root.join("mods"),
        root.join(".minecraft").join("mods"),
        root.join("minecraft").join("mods"),
    ])
}

// Number of enabled mod jars per instance, for the profile summary. Read-only: unlike
// resolve_instance_mods_dir it never creates folders.
#[command]
pub fn instances_mod_counts(app: tauri::AppHandle) -> AppResult<Value> {
    let db = read_db(&app)?;
    let mut out = serde_json::Map::new();
    for inst in db.get("instances").and_then(|v| v.as_array()).cloned().unwrap_or_default() {
        let Some(id) = inst.get("id").and_then(|v| v.as_str()) else { continue };
        let Ok(candidates) = mods_dir_candidates(&app, id) else { continue };
        let count = candidates
            .iter()
            .filter(|dir| dir.is_dir())
            .map(|dir| count_matching_files(dir, "mods"))
            .max()
            .unwrap_or(0);
        out.insert(id.to_string(), json!(count));
    }
    Ok(Value::Object(out))
}

fn resolve_instance_mods_dir(app: &tauri::AppHandle, instance_id: &str) -> AppResult<PathBuf> {
    let root = instance_dir(app, instance_id)?;
    let candidates = mods_dir_candidates(app, instance_id)?;

    let mut best_existing: Option<(PathBuf, usize)> = None;
    for dir in candidates {
        if !dir.exists() {
            continue;
        }
        let score = count_matching_files(&dir, "mods");
        match &best_existing {
            Some((_, best_score)) if *best_score >= score => {}
            _ => best_existing = Some((dir, score)),
        }
    }

    if let Some((dir, _)) = best_existing {
        fs::create_dir_all(&dir).map_err(into_error)?;
        return Ok(dir);
    }

    let fallback = root.join("mods");
    fs::create_dir_all(&fallback).map_err(into_error)?;
    Ok(fallback)
}

fn find_existing_mod_file(
    app: &tauri::AppHandle,
    instance_id: &str,
    name: &str,
) -> AppResult<Option<PathBuf>> {
    let target = safe_basename(name);
    let target_lower = target.to_ascii_lowercase();
    for dir in mods_dir_candidates(app, instance_id)? {
        if !dir.exists() {
            continue;
        }
        let direct = dir.join(&target);
        if direct.exists() && direct.is_file() {
            return Ok(Some(direct));
        }
        let entries = match fs::read_dir(&dir) {
            Ok(v) => v,
            Err(_) => continue,
        };
        for ent in entries.flatten() {
            let path = ent.path();
            let meta = match ent.metadata() {
                Ok(v) => v,
                Err(_) => continue,
            };
            if !meta.is_file() {
                continue;
            }
            let fname = ent.file_name().to_string_lossy().to_string();
            if fname.to_ascii_lowercase() == target_lower {
                return Ok(Some(path));
            }
        }
    }
    Ok(None)
}

fn find_existing_content_file(
    app: &tauri::AppHandle,
    instance_id: &str,
    kind: &str,
    name: &str,
) -> AppResult<Option<PathBuf>> {
    if kind == "mods" {
        return find_existing_mod_file(app, instance_id, name);
    }
    let dir = ensure_content_dir(app, instance_id, kind)?;
    let target = safe_basename(name);
    let target_lower = target.to_ascii_lowercase();
    let direct = dir.join(&target);
    if direct.exists() && direct.is_file() {
        return Ok(Some(direct));
    }
    let entries = match fs::read_dir(&dir) {
        Ok(v) => v,
        Err(_) => return Ok(None),
    };
    for ent in entries.flatten() {
        let path = ent.path();
        let meta = match ent.metadata() {
            Ok(v) => v,
            Err(_) => continue,
        };
        if !meta.is_file() {
            continue;
        }
        let fname = ent.file_name().to_string_lossy().to_string();
        if fname.to_ascii_lowercase() == target_lower {
            return Ok(Some(path));
        }
    }
    Ok(None)
}

fn ensure_content_dir(app: &tauri::AppHandle, instance_id: &str, kind: &str) -> AppResult<PathBuf> {
    if kind == "mods" {
        return resolve_instance_mods_dir(app, instance_id);
    }
    let folder = kind_folder(kind)?;
    let dir = instance_dir(app, instance_id)?.join(folder);
    fs::create_dir_all(&dir).map_err(into_error)?;
    Ok(dir)
}

fn safe_basename(input: &str) -> String {
    input
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .chars()
        .map(|c| {
            if c.is_control() || ['<', '>', ':', '"', '/', '\\', '|', '?', '*'].contains(&c) {
                '_'
            } else {
                c
            }
        })
        .collect::<String>()
}

fn sanitize_file_name(name: &str) -> String {
    let out = safe_basename(name).replace('.', "_");
    let trimmed = out.trim();
    if trimmed.is_empty() {
        "instance".to_string()
    } else {
        trimmed.to_string()
    }
}

fn is_safe_relative_archive_path(rel: &str) -> bool {
    if rel.trim().is_empty() {
        return false;
    }
    if rel.contains('\0') {
        return false;
    }
    let p = Path::new(rel);
    if p.is_absolute() {
        return false;
    }
    !p.components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
}

fn collect_files_recursive(root: &Path, current: &Path, out: &mut Vec<PathBuf>) -> AppResult<()> {
    let entries = fs::read_dir(current).map_err(into_error)?;
    for entry in entries {
        let entry = entry.map_err(into_error)?;
        let path = entry.path();
        if path.is_dir() {
            collect_files_recursive(root, &path, out)?;
        } else if path.is_file() {
            if path.strip_prefix(root).is_ok() {
                out.push(path);
            }
        }
    }
    Ok(())
}

fn world_sync_temp_root() -> AppResult<PathBuf> {
    let dir = std::env::temp_dir().join("fishbattery-launcher").join("world-sync");
    fs::create_dir_all(&dir).map_err(into_error)?;
    Ok(dir)
}

// ---------------- Cloud world sync: safe file handling ----------------
//
// Downloads never touch the existing world until the new copy is fully downloaded,
// extracted and checked. Replacing a world moves the old copy into a backup folder
// instead of deleting it. Uploads and downloads are refused while the instance is
// running, because Minecraft keeps writing to the world while it is open.

const WORLD_SYNC_BACKUPS_PER_WORLD: usize = 3;
const WORLD_SYNC_SKIPPED_FILES: &[&str] = &["session.lock"];

// Deletes a file or folder when dropped unless disarmed. Used so every error path
// cleans up temporary downloads and half-extracted folders.
struct CleanupGuard {
    path: Option<PathBuf>,
}

impl CleanupGuard {
    fn new(path: PathBuf) -> Self {
        Self { path: Some(path) }
    }
    fn disarm(&mut self) {
        self.path = None;
    }
}

impl Drop for CleanupGuard {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            if path.is_dir() {
                let _ = fs::remove_dir_all(&path);
            } else if path.exists() {
                let _ = fs::remove_file(&path);
            }
        }
    }
}

fn instance_is_running(app: &tauri::AppHandle, instance_id: &str) -> bool {
    let state = app.state::<crate::state::AppState>();
    let running = state
        .launch_processes
        .lock()
        .map(|launches| launches.contains_key(instance_id))
        .unwrap_or(false);
    running
}

// Accepts only an existing .zip file inside the world-sync temp folder.
// The renderer passes these paths back to us, so never trust them blindly.
fn resolve_world_sync_temp_file(raw: &str, temp_root: &Path) -> AppResult<PathBuf> {
    let candidate = PathBuf::from(raw.trim());
    let root = fs::canonicalize(temp_root).map_err(into_error)?;
    let resolved = fs::canonicalize(&candidate)
        .map_err(|_| "worldSync: temporary file not found".to_string())?;
    if !resolved.starts_with(&root) || resolved == root {
        return Err("worldSync: refusing to touch a file outside the world sync temp folder".to_string());
    }
    if !resolved.is_file() {
        return Err("worldSync: temporary file not found".to_string());
    }
    let is_zip = resolved
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("zip"))
        .unwrap_or(false);
    if !is_zip {
        return Err("worldSync: unexpected temporary file type".to_string());
    }
    Ok(resolved)
}

fn require_https_url(raw: &str, label: &str) -> AppResult<String> {
    let parsed = url::Url::parse(raw.trim()).map_err(|_| format!("{label}: invalid URL"))?;
    if parsed.scheme() != "https" || parsed.host_str().unwrap_or("").is_empty() {
        return Err(format!("{label}: only https URLs are allowed"));
    }
    Ok(parsed.to_string())
}

// Zips a world folder for upload, skipping Minecraft's lock file.
fn write_world_sync_archive(world_dir: &Path, archive_path: &Path) -> AppResult<()> {
    let mut files = Vec::new();
    collect_files_recursive(world_dir, world_dir, &mut files)?;
    let mut zip = ZipWriter::new(fs::File::create(archive_path).map_err(into_error)?);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let mut written = 0usize;
    for path in files {
        let rel = path
            .strip_prefix(world_dir)
            .map_err(into_error)?
            .to_string_lossy()
            .replace('\\', "/");
        if !is_safe_relative_archive_path(&rel) {
            continue;
        }
        if WORLD_SYNC_SKIPPED_FILES.iter().any(|skip| rel.eq_ignore_ascii_case(skip)) {
            continue;
        }
        zip.start_file(rel, opts).map_err(into_error)?;
        let mut input = fs::File::open(&path).map_err(into_error)?;
        std::io::copy(&mut input, &mut zip).map_err(into_error)?;
        written += 1;
    }
    zip.finish().map_err(into_error)?;
    if written == 0 {
        return Err("instanceWorldSyncPrepareArchive: world folder is empty".to_string());
    }
    Ok(())
}

// Keeps only the newest `keep` backups of one world.
fn prune_world_backups(backups_dir: &Path, world_folder: &str, keep: usize) {
    let prefix = format!("{world_folder}-");
    let mut found: Vec<(String, PathBuf)> = match fs::read_dir(backups_dir) {
        Ok(entries) => entries
            .filter_map(|e| e.ok())
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                let suffix = name.strip_prefix(&prefix)?;
                // Backup names end in a millisecond timestamp; ignore anything else.
                if suffix.is_empty() || !suffix.chars().all(|c| c.is_ascii_digit()) {
                    return None;
                }
                Some((name, e.path()))
            })
            .collect(),
        Err(_) => return,
    };
    // Newest first (timestamps are fixed-width enough for this era; compare numerically).
    found.sort_by_key(|(name, _)| {
        std::cmp::Reverse(name[prefix.len()..].parse::<u128>().unwrap_or(0))
    });
    for (_, path) in found.into_iter().skip(keep) {
        let _ = fs::remove_dir_all(path);
    }
}

// Installs a downloaded world archive into `saves/<world_folder>`.
//
// 1. Extract into a staging folder next to `saves` (same disk, so the final move is a rename).
// 2. Check the result looks like a Minecraft world (has level.dat).
// 3. If a world with that name exists and `overwrite` is set, move it to
//    `<work_dir>/backups/<world>-<timestamp>` (never deleted here), else fail.
// 4. Move the staged world into place; if that fails, put the old world back.
//
// The existing world is untouched unless every earlier step succeeded.
// Returns the backup folder, if one was made.
fn install_world_sync_archive(
    archive_path: &Path,
    saves_dir: &Path,
    work_dir: &Path,
    world_folder: &str,
    overwrite: bool,
) -> AppResult<Option<PathBuf>> {
    let target_dir = saves_dir.join(world_folder);
    if target_dir.exists() && !overwrite {
        return Err("worldSyncDownloadAndExtract: local world already exists".to_string());
    }

    let staging_root = work_dir.join("staging");
    fs::create_dir_all(&staging_root).map_err(into_error)?;
    fs::create_dir_all(saves_dir).map_err(into_error)?;
    let staging_dir = staging_root.join(format!("{world_folder}-{}", now_ms()));
    let mut staging_guard = CleanupGuard::new(staging_dir.clone());
    extract_world_sync_archive(archive_path, &staging_dir).map_err(|err| {
        format!("worldSyncDownloadAndExtract: the downloaded world could not be unpacked ({err}). Your local world was not changed.")
    })?;
    if !staging_dir.join("level.dat").is_file() {
        return Err(
            "worldSyncDownloadAndExtract: the downloaded world is missing level.dat. Your local world was not changed."
                .to_string(),
        );
    }

    let mut backup_dir: Option<PathBuf> = None;
    if target_dir.exists() {
        let backups_dir = work_dir.join("backups");
        fs::create_dir_all(&backups_dir).map_err(into_error)?;
        let backup = backups_dir.join(format!("{world_folder}-{}", now_ms()));
        fs::rename(&target_dir, &backup).map_err(|err| {
            format!("worldSyncDownloadAndExtract: could not move the existing world aside ({err}). Nothing was changed.")
        })?;
        backup_dir = Some(backup);
    }

    if let Err(err) = fs::rename(&staging_dir, &target_dir) {
        if let Some(backup) = &backup_dir {
            let _ = fs::rename(backup, &target_dir);
        }
        return Err(format!(
            "worldSyncDownloadAndExtract: could not move the downloaded world into place ({err}). Your local world was restored."
        ));
    }
    staging_guard.disarm();

    if backup_dir.is_some() {
        prune_world_backups(&work_dir.join("backups"), world_folder, WORLD_SYNC_BACKUPS_PER_WORLD);
    }
    Ok(backup_dir)
}

fn extract_world_sync_archive(archive_path: &Path, target_dir: &Path) -> AppResult<()> {
    let mut archive =
        ZipArchive::new(fs::File::open(archive_path).map_err(into_error)?).map_err(into_error)?;
    fs::create_dir_all(target_dir).map_err(into_error)?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(into_error)?;
        let entry_name = entry.name().replace('\\', "/");
        if entry_name.trim().is_empty() {
            continue;
        }
        if !is_safe_relative_archive_path(&entry_name) {
            continue;
        }
        let target = target_dir.join(&entry_name);
        if entry.is_dir() {
            fs::create_dir_all(&target).map_err(into_error)?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut out = fs::File::create(&target).map_err(into_error)?;
        std::io::copy(&mut entry, &mut out).map_err(into_error)?;
    }
    Ok(())
}

fn make_import_instance_id() -> String {
    format!("imp-{}", now_ms())
}

fn unique_instance_name(db: &Value, desired: &str) -> String {
    let base = desired.trim();
    let base = if base.is_empty() {
        "Imported Instance"
    } else {
        base
    };
    let mut names = std::collections::HashSet::<String>::new();
    if let Some(rows) = db.get("instances").and_then(|v| v.as_array()) {
        for row in rows {
            if let Some(name) = row.get("name").and_then(|v| v.as_str()) {
                names.insert(name.to_ascii_lowercase());
            }
        }
    }
    if !names.contains(&base.to_ascii_lowercase()) {
        return base.to_string();
    }
    let mut n = 1usize;
    loop {
        let candidate = format!("{base} (Imported {n})");
        if !names.contains(&candidate.to_ascii_lowercase()) {
            return candidate;
        }
        n += 1;
    }
}

fn is_allowed_content_file(kind: &str, file_path: &Path) -> bool {
    let lower = file_path.to_string_lossy().to_ascii_lowercase();
    if kind == "mods" {
        return lower.ends_with(".jar") || lower.ends_with(".jar.disabled");
    }
    lower.ends_with(".zip") || lower.ends_with(".zip.disabled")
}

fn read_json_file<T>(path: &Path, fallback: T) -> T
where
    T: serde::de::DeserializeOwned,
{
    match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str::<T>(&raw).unwrap_or(fallback),
        Err(_) => fallback,
    }
}

fn write_json_file<T>(path: &Path, value: &T) -> AppResult<()>
where
    T: ?Sized + serde::Serialize,
{
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(into_error)?;
    }
    let raw = serde_json::to_string_pretty(value).map_err(into_error)?;
    // Write via temp file + rename so a crash never leaves a half-written file.
    crate::download::write_atomic(path, raw.as_bytes())?;
    Ok(())
}

fn instance_entry<'a>(db: &'a Value, instance_id: &str) -> Option<&'a Value> {
    db.get("instances")
        .and_then(|v| v.as_array())
        .and_then(|items| {
            items
                .iter()
                .find(|x| x.get("id").and_then(|v| v.as_str()) == Some(instance_id))
        })
}

fn mods_state_path(app: &tauri::AppHandle, instance_id: &str) -> AppResult<PathBuf> {
    Ok(instance_dir(app, instance_id)?.join("mods-state.json"))
}

fn packs_state_path(app: &tauri::AppHandle, instance_id: &str) -> AppResult<PathBuf> {
    Ok(instance_dir(app, instance_id)?.join("packs-state.json"))
}

fn lockfile_path(app: &tauri::AppHandle, instance_id: &str) -> AppResult<PathBuf> {
    Ok(instance_dir(app, instance_id)?.join("instance.lock.json"))
}

fn servers_path(app: &tauri::AppHandle, instance_id: &str) -> AppResult<PathBuf> {
    Ok(instance_dir(app, instance_id)?.join("servers.json"))
}

fn modrinth_versions_endpoint(
    project_id: &str,
    mc_version: Option<&str>,
    loader: Option<&str>,
) -> AppResult<String> {
    let mut url = reqwest::Url::parse(&format!(
        "https://api.modrinth.com/v2/project/{}/version",
        urlencoding::encode(project_id)
    ))
    .map_err(into_error)?;
    {
        let mut q = url.query_pairs_mut();
        if let Some(mc) = mc_version.map(str::trim).filter(|v| !v.is_empty()) {
            let versions = serde_json::to_string(&vec![mc]).map_err(into_error)?;
            q.append_pair("game_versions", &versions);
        }
        if let Some(loader_id) = loader
            .map(str::trim)
            .map(str::to_ascii_lowercase)
            .filter(|v| !v.is_empty() && v != "vanilla")
        {
            // Quilt often runs Fabric-compatible versions too, so keep client-side matching for that case.
            if loader_id != "quilt" {
                let loaders = serde_json::to_string(&vec![loader_id]).map_err(into_error)?;
                q.append_pair("loaders", &loaders);
            }
        }
    }
    Ok(url.to_string())
}

async fn modrinth_get_json<T: DeserializeOwned>(
    client: &reqwest::Client,
    url: &str,
) -> AppResult<T> {
    let mut backoff_ms = 500u64;
    for attempt in 0..4 {
        let response = client
            .get(url)
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?;

        if response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS {
            if attempt >= 3 {
                return Err(
                    "Modrinth API rate limit reached. Please retry in a moment.".to_string()
                );
            }
            let retry_after_ms = response
                .headers()
                .get(reqwest::header::RETRY_AFTER)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.parse::<u64>().ok())
                .map(|seconds| seconds.saturating_mul(1000))
                .unwrap_or(backoff_ms);
            tokio::time::sleep(Duration::from_millis(retry_after_ms.min(15_000))).await;
            backoff_ms = (backoff_ms * 2).min(8_000);
            continue;
        }

        return response
            .error_for_status()
            .map_err(into_error)?
            .json::<T>()
            .await
            .map_err(into_error);
    }
    Err("Modrinth API request failed".to_string())
}

fn content_metadata_path(app: &tauri::AppHandle, instance_id: &str) -> AppResult<PathBuf> {
    Ok(instance_dir(app, instance_id)?.join("content-metadata.json"))
}

fn normalize_content_metadata(mut v: Value) -> Value {
    if !v.is_object() {
        v = json!({});
    }
    for kind in ["mods", "resourcepacks", "shaderpacks"] {
        if !v.get(kind).map(|x| x.is_object()).unwrap_or(false) {
            v[kind] = json!({});
        }
    }
    v
}

fn read_content_metadata(app: &tauri::AppHandle, instance_id: &str) -> AppResult<Value> {
    let path = content_metadata_path(app, instance_id)?;
    Ok(normalize_content_metadata(read_json_file(&path, json!({}))))
}

fn write_content_metadata(
    app: &tauri::AppHandle,
    instance_id: &str,
    value: &Value,
) -> AppResult<()> {
    let path = content_metadata_path(app, instance_id)?;
    write_json_file(&path, &normalize_content_metadata(value.clone()))
}

fn content_metadata_get(cache: &Value, kind: &str, file_name: &str) -> Option<Value> {
    let key = file_name.trim().to_ascii_lowercase();
    if key.is_empty() {
        return None;
    }
    cache.get(kind)?.get(&key).cloned()
}

fn content_metadata_put(cache: &mut Value, kind: &str, file_name: &str, meta: Value) {
    let key = file_name.trim().to_ascii_lowercase();
    if key.is_empty() {
        return;
    }
    if !cache.get(kind).map(|x| x.is_object()).unwrap_or(false) {
        cache[kind] = json!({});
    }
    let mut next = meta;
    if !next.is_object() {
        next = json!({});
    }
    next["updatedAt"] = json!(now_ms());
    cache[kind][key] = next;
}

#[command]
pub fn instances_list(app: tauri::AppHandle) -> AppResult<Value> {
    let mut db = read_db(&app)?;
    // The PC test's instance is the launcher's own, not the player's.
    if let Some(items) = db.get_mut("instances").and_then(|v| v.as_array_mut()) {
        items.retain(|it| it.get("hidden").and_then(|v| v.as_bool()) != Some(true));
    }
    Ok(db)
}

#[command]
pub fn instances_create(app: tauri::AppHandle, cfg: Value) -> AppResult<Value> {
    let mut db = read_db(&app)?;
    let id = cfg
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "instances_create: cfg.id missing".to_string())?;
    let safe_id = validate_id(id)?;

    let mut next = cfg.clone();
    next["id"] = json!(safe_id.clone());
    next["createdAt"] = json!(now_ms());
    next["syncEnabled"] = json!(cfg
        .get("syncEnabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(true));

    let items = db
        .get_mut("instances")
        .and_then(|v| v.as_array_mut())
        .ok_or_else(|| "instances_create: invalid db".to_string())?;
    items.insert(0, next.clone());
    db["activeInstanceId"] = json!(safe_id.clone());
    db["updatedAt"] = json!(now_ms());

    let dir = instance_dir(&app, &safe_id)?;
    fs::create_dir_all(dir.join("mods")).map_err(into_error)?;
    write_db(&app, &db)?;
    Ok(next)
}

#[command]
pub fn instances_update(app: tauri::AppHandle, id: String, patch: Value) -> AppResult<Value> {
    let safe_id = validate_id(&id)?;
    let mut db = read_db(&app)?;
    let items = db
        .get_mut("instances")
        .and_then(|v| v.as_array_mut())
        .ok_or_else(|| "instances_update: invalid db".to_string())?;
    let idx = items
        .iter()
        .position(|v| v.get("id").and_then(|x| x.as_str()) == Some(safe_id.as_str()))
        .ok_or_else(|| "Instance not found".to_string())?;

    let current = items[idx].clone();
    let mut merged = current.clone();
    if let Some(obj) = patch.as_object() {
        for (k, v) in obj {
            merged[k] = v.clone();
        }
    }
    if patch.get("syncEnabled").is_some() {
        merged["syncEnabled"] = json!(patch
            .get("syncEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(true));
    } else {
        merged["syncEnabled"] = json!(current
            .get("syncEnabled")
            .and_then(|v| v.as_bool())
            .unwrap_or(true));
    }
    // Cloud sync keeps the newer copy of an instance edited on two devices.
    merged["updatedAt"] = json!(now_ms());
    items[idx] = merged.clone();
    db["updatedAt"] = json!(now_ms());
    write_db(&app, &db)?;
    Ok(merged)
}

#[command]
pub fn instances_remove(app: tauri::AppHandle, id: String) -> AppResult<Value> {
    let safe_id = validate_id(&id)?;
    let mut db = read_db(&app)?;
    let mut next_instances = vec![];
    let mut was_synced = false;
    if let Some(items) = db.get("instances").and_then(|v| v.as_array()) {
        for it in items {
            if it.get("id").and_then(|v| v.as_str()) != Some(safe_id.as_str()) {
                next_instances.push(it.clone());
            } else {
                was_synced = it.get("syncEnabled").and_then(|v| v.as_bool()).unwrap_or(true);
            }
        }
    }
    db["instances"] = Value::Array(next_instances);
    if was_synced {
        record_instance_tombstone(&mut db, &safe_id, now_ms());
    }
    if db.get("activeInstanceId").and_then(|v| v.as_str()) == Some(safe_id.as_str()) {
        let next_active = db
            .get("instances")
            .and_then(|v| v.as_array())
            .and_then(|v| v.first())
            .and_then(|v| v.get("id"))
            .cloned()
            .unwrap_or(Value::Null);
        db["activeInstanceId"] = next_active;
    }
    db["updatedAt"] = json!(now_ms());
    write_db(&app, &db)?;

    let dir = instance_dir(&app, &safe_id)?;
    if dir.exists() {
        fs::remove_dir_all(dir).map_err(into_error)?;
    }
    Ok(json!(true))
}

#[command]
pub fn instances_duplicate(app: tauri::AppHandle, id: String) -> AppResult<Value> {
    let source_id = validate_id(&id)?;
    let mut db = read_db(&app)?;
    let items = db
        .get("instances")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "instances_duplicate: invalid db".to_string())?;
    let original = items
        .iter()
        .find(|v| v.get("id").and_then(|x| x.as_str()) == Some(source_id.as_str()))
        .ok_or_else(|| "Instance not found".to_string())?
        .clone();

    let new_id = format!("{}-copy-{}", source_id, now_ms());
    let mut copy = original.clone();
    copy["id"] = json!(new_id.clone());
    let base_name = original
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Instance");
    copy["name"] = json!(format!("{base_name} (Copy)"));
    copy["createdAt"] = json!(now_ms());

    let src = instance_dir(&app, &source_id)?;
    let dst = instance_dir(&app, &new_id)?;
    if src.exists() {
        copy_dir_recursive(&src, &dst)?;
    } else {
        fs::create_dir_all(dst.join("mods")).map_err(into_error)?;
    }

    let list = db
        .get_mut("instances")
        .and_then(|v| v.as_array_mut())
        .ok_or_else(|| "instances_duplicate: invalid db".to_string())?;
    list.insert(0, copy.clone());
    db["activeInstanceId"] = json!(new_id);
    db["updatedAt"] = json!(now_ms());
    write_db(&app, &db)?;
    Ok(copy)
}

#[command]
pub fn instances_open_folder(app: tauri::AppHandle, id: String) -> AppResult<String> {
    let safe_id = validate_id(&id)?;
    let dir = instance_dir(&app, &safe_id)?;
    fs::create_dir_all(&dir).map_err(into_error)?;
    open_directory_in_shell(&dir)?;
    Ok(dir.to_string_lossy().to_string())
}

fn open_directory_in_shell(dir: &Path) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(dir)
            .spawn()
            .map_err(into_error)?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(dir)
            .spawn()
            .map_err(into_error)?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(into_error)?;
    }
    Ok(())
}

#[command]
pub fn instances_open_subfolder(
    app: tauri::AppHandle,
    id: String,
    folder: String,
) -> AppResult<String> {
    let safe_id = validate_id(&id)?;
    let folder_norm = folder.trim().to_ascii_lowercase();
    let dir = match folder_norm.as_str() {
        "" | "root" | "instance" => instance_dir(&app, &safe_id)?,
        "mods" => resolve_instance_mods_dir(&app, &safe_id)?,
        "resourcepacks" | "shaderpacks" => ensure_content_dir(&app, &safe_id, &folder_norm)?,
        "saves" | "worlds" => {
            let dir = instance_dir(&app, &safe_id)?.join("saves");
            fs::create_dir_all(&dir).map_err(into_error)?;
            dir
        }
        _ => return Err("instancesOpenSubfolder: invalid folder".to_string()),
    };
    open_directory_in_shell(&dir)?;
    Ok(dir.to_string_lossy().to_string())
}

#[command]
pub fn instance_world_open_folder(
    app: tauri::AppHandle,
    instance_id: String,
    world_id: String,
) -> AppResult<String> {
    let safe_id = validate_id(&instance_id)?;
    let world_folder = safe_basename(&world_id);
    if world_folder.trim().is_empty() {
        return Err("instanceWorldOpenFolder: invalid world id".to_string());
    }
    let saves_dir = instance_dir(&app, &safe_id)?.join("saves");
    fs::create_dir_all(&saves_dir).map_err(into_error)?;
    let dir = saves_dir.join(world_folder);
    if !dir.exists() || !dir.is_dir() {
        return Err("instanceWorldOpenFolder: world folder not found".to_string());
    }
    open_directory_in_shell(&dir)?;
    Ok(dir.to_string_lossy().to_string())
}

#[command]
pub fn content_reveal_file(
    app: tauri::AppHandle,
    instance_id: String,
    kind: String,
    name: String,
) -> AppResult<String> {
    let safe_id = validate_id(&instance_id)?;
    let kind_norm = kind.trim().to_ascii_lowercase();
    let path = find_existing_content_file(&app, &safe_id, &kind_norm, &name)?
        .ok_or_else(|| "Content file not found".to_string())?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg("/select,")
            .arg(&path)
            .spawn()
            .map_err(into_error)?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(&path)
            .spawn()
            .map_err(into_error)?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let parent = path.parent().unwrap_or(path.as_path());
        std::process::Command::new("xdg-open")
            .arg(parent)
            .spawn()
            .map_err(into_error)?;
    }
    Ok(path.to_string_lossy().to_string())
}

#[command]
pub fn instance_worlds_list(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let saves_dir = instance_dir(&app, &safe_id)?.join("saves");
    fs::create_dir_all(&saves_dir).map_err(into_error)?;

    let mut worlds = Vec::new();
    for entry in fs::read_dir(&saves_dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let level_dat = path.join("level.dat");
        if !level_dat.exists() {
            continue;
        }

        let metadata = fs::metadata(&level_dat)
            .or_else(|_| fs::metadata(&path))
            .map_err(into_error)?;
        let last_played_at = metadata
            .modified()
            .ok()
            .and_then(|ts| ts.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let icon_path = path.join("icon.png");
        let icon_data_url = if icon_path.exists() {
            match fs::read(&icon_path) {
                Ok(bytes) if !bytes.is_empty() => Some(format!(
                    "data:image/png;base64,{}",
                    STANDARD.encode(bytes)
                )),
                _ => None,
            }
        } else {
            None
        };

        let folder_name = entry.file_name().to_string_lossy().to_string();
        worlds.push(json!({
          "id": folder_name,
          "name": folder_name,
          "folderName": entry.file_name().to_string_lossy().to_string(),
          "path": path.to_string_lossy().to_string(),
          "iconDataUrl": icon_data_url,
          "lastPlayedAt": last_played_at,
          "hasIcon": icon_path.exists()
        }));
    }

    worlds.sort_by(|a, b| {
        let a_ts = a.get("lastPlayedAt").and_then(|v| v.as_u64()).unwrap_or(0);
        let b_ts = b.get("lastPlayedAt").and_then(|v| v.as_u64()).unwrap_or(0);
        b_ts.cmp(&a_ts)
    });

    Ok(json!({
      "instanceId": safe_id,
      "savesPath": saves_dir.to_string_lossy().to_string(),
      "worlds": worlds
    }))
}

#[command]
pub fn instance_world_sync_prepare_archive(
    app: tauri::AppHandle,
    instance_id: String,
    world_id: String,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let world_folder = safe_basename(&world_id);
    if world_folder.trim().is_empty() {
        return Err("instanceWorldSyncPrepareArchive: invalid world id".to_string());
    }
    if instance_is_running(&app, &safe_id) {
        return Err(
            "instanceWorldSyncPrepareArchive: close Minecraft for this instance before syncing its worlds"
                .to_string(),
        );
    }
    let world_dir = instance_dir(&app, &safe_id)?.join("saves").join(&world_folder);
    if !world_dir.exists() || !world_dir.is_dir() {
        return Err("instanceWorldSyncPrepareArchive: world folder not found".to_string());
    }

    let temp_root = world_sync_temp_root()?;
    let archive_path = temp_root.join(format!(
        "{}-{}-{}.zip",
        sanitize_file_name(&safe_id),
        sanitize_file_name(&world_folder),
        now_ms()
    ));
    let mut archive_guard = CleanupGuard::new(archive_path.clone());
    write_world_sync_archive(&world_dir, &archive_path)?;
    let archive_meta = fs::metadata(&archive_path).map_err(into_error)?;
    archive_guard.disarm();
    Ok(json!({
      "instanceId": safe_id,
      "worldId": world_folder,
      "worldName": world_folder,
      "archivePath": archive_path.to_string_lossy().to_string(),
      "compressedSizeBytes": archive_meta.len()
    }))
}

#[command]
pub async fn world_sync_upload_archive(
    file_path: String,
    upload_url: String,
    content_type: Option<String>,
) -> AppResult<Value> {
    let path = resolve_world_sync_temp_file(&file_path, &world_sync_temp_root()?)?;
    let upload_url = require_https_url(&upload_url, "worldSyncUploadArchive")?;
    let file = TokioFile::open(&path).await.map_err(into_error)?;
    let size = file.metadata().await.map_err(into_error)?.len();
    let stream = ReaderStream::new(file);
    let body = reqwest::Body::wrap(StreamBody::new(stream.map_ok(Frame::data)));
    let client = reqwest::Client::new();
    let response = client
        .put(upload_url)
        .header(
            reqwest::header::CONTENT_TYPE,
            content_type.unwrap_or_else(|| "application/zip".to_string()),
        )
        .header(reqwest::header::CONTENT_LENGTH, size.to_string())
        .body(body)
        .send()
        .await
        .map_err(into_error)?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!(
            "worldSyncUploadArchive: upload failed with status {}",
            status.as_u16()
        ));
    }
    let etag = response
        .headers()
        .get(reqwest::header::ETAG)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.trim_matches('"').to_string());
    fs::remove_file(&path).map_err(into_error)?;
    Ok(json!({
      "ok": true,
      "uploadedBytes": size,
      "etag": etag
    }))
}

#[command]
pub fn world_sync_remove_temp_file(file_path: String) -> AppResult<Value> {
    // Missing files are fine (already cleaned up); anything outside the temp folder is refused.
    if !PathBuf::from(file_path.trim()).exists() {
        return Ok(json!({ "ok": true }));
    }
    let path = resolve_world_sync_temp_file(&file_path, &world_sync_temp_root()?)?;
    fs::remove_file(&path).map_err(into_error)?;
    Ok(json!({ "ok": true }))
}

#[command]
pub async fn world_sync_download_and_extract(
    app: tauri::AppHandle,
    instance_id: String,
    world_id: String,
    download_url: String,
    overwrite_existing: bool,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let world_folder = safe_basename(&world_id);
    if world_folder.trim().is_empty() || world_folder.starts_with('.') {
        return Err("worldSyncDownloadAndExtract: invalid world id".to_string());
    }
    if instance_is_running(&app, &safe_id) {
        return Err(
            "worldSyncDownloadAndExtract: close Minecraft for this instance before downloading a world"
                .to_string(),
        );
    }
    let download_url = require_https_url(&download_url, "worldSyncDownloadAndExtract")?;
    let inst_dir = instance_dir(&app, &safe_id)?;
    let saves_dir = inst_dir.join("saves");
    // Fail before downloading anything if we would refuse to install it anyway.
    if saves_dir.join(&world_folder).exists() && !overwrite_existing {
        return Err("worldSyncDownloadAndExtract: local world already exists".to_string());
    }

    let temp_root = world_sync_temp_root()?;
    let archive_path = temp_root.join(format!(
        "{}-{}-download-{}.zip",
        sanitize_file_name(&safe_id),
        sanitize_file_name(&world_folder),
        now_ms()
    ));
    let _archive_guard = CleanupGuard::new(archive_path.clone());
    let client = reqwest::Client::new();
    let mut response = client
        .get(download_url)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?;
    let mut out = TokioFile::create(&archive_path).await.map_err(into_error)?;
    let mut downloaded_bytes = 0u64;
    while let Some(chunk) = response.chunk().await.map_err(into_error)? {
        tokio::io::AsyncWriteExt::write_all(&mut out, &chunk)
            .await
            .map_err(into_error)?;
        downloaded_bytes += chunk.len() as u64;
    }
    tokio::io::AsyncWriteExt::flush(&mut out)
        .await
        .map_err(into_error)?;
    drop(out);

    // Staging and backups live inside the instance folder (same disk as saves/),
    // so moving worlds around is a rename rather than a copy.
    let work_dir = inst_dir.join(".fishbattery").join("world-sync");
    let backup = install_world_sync_archive(
        &archive_path,
        &saves_dir,
        &work_dir,
        &world_folder,
        overwrite_existing,
    )?;
    let target_dir = saves_dir.join(&world_folder);
    Ok(json!({
      "ok": true,
      "instanceId": safe_id,
      "worldId": world_folder,
      "path": target_dir.to_string_lossy().to_string(),
      "downloadedBytes": downloaded_bytes,
      "backupPath": backup.map(|p| p.to_string_lossy().to_string())
    }))
}

#[command]
pub fn instances_export(app: tauri::AppHandle, id: String) -> AppResult<Value> {
    let safe_id = validate_id(&id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id)
        .ok_or_else(|| "instances:export: instance not found".to_string())?;
    let inst_name = inst
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("instance");

    let default_dir = app
        .path()
        .download_dir()
        .ok()
        .or_else(|| app.path().app_data_dir().ok())
        .ok_or_else(|| "instances:export: could not resolve output directory".to_string())?;
    let default_name = format!("{}.zip", sanitize_file_name(inst_name));
    let picked = FileDialog::new()
        .set_title("Export Instance")
        .add_filter("Zip archive", &["zip"])
        .set_directory(default_dir)
        .set_file_name(&default_name)
        .save_file();
    let Some(target_path) = picked else {
        return Ok(json!({ "ok": false, "canceled": true }));
    };

    let source_dir = instance_dir(&app, &safe_id)?;
    if !source_dir.exists() {
        return Err("instances:export: instance directory not found".to_string());
    }
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent).map_err(into_error)?;
    }

    let mut zip = ZipWriter::new(fs::File::create(&target_path).map_err(into_error)?);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let manifest = json!({
      "schemaVersion": 1,
      "exportedAt": chrono_like_now_iso(),
      "sourceInstanceId": safe_id,
      "instance": {
        "name": inst.get("name").cloned().unwrap_or(json!("Instance")),
        "mcVersion": inst.get("mcVersion").cloned().unwrap_or(json!("1.21.1")),
        "loader": inst.get("loader").cloned().unwrap_or(json!("fabric")),
        "displayLoader": inst.get("displayLoader").cloned().unwrap_or(Value::Null),
        "memoryMb": inst.get("memoryMb").cloned().unwrap_or(json!(4096)),
        "fabricLoaderVersion": inst.get("fabricLoaderVersion").cloned().unwrap_or(Value::Null),
        "quiltLoaderVersion": inst.get("quiltLoaderVersion").cloned().unwrap_or(Value::Null),
        "forgeVersion": inst.get("forgeVersion").cloned().unwrap_or(Value::Null),
        "neoforgeVersion": inst.get("neoforgeVersion").cloned().unwrap_or(Value::Null)
      }
    });
    zip.start_file("manifest.json", opts).map_err(into_error)?;
    zip.write_all(
        serde_json::to_string_pretty(&manifest)
            .map_err(into_error)?
            .as_bytes(),
    )
    .map_err(into_error)?;

    let lock_path = lockfile_path(&app, &safe_id)?;
    if lock_path.exists() {
        let mut bytes = Vec::new();
        fs::File::open(&lock_path)
            .map_err(into_error)?
            .read_to_end(&mut bytes)
            .map_err(into_error)?;
        zip.start_file("instance.lock.json", opts)
            .map_err(into_error)?;
        zip.write_all(&bytes).map_err(into_error)?;
    }

    let mut files = Vec::new();
    collect_files_recursive(&source_dir, &source_dir, &mut files)?;
    for file in files {
        let rel = file
            .strip_prefix(&source_dir)
            .map_err(into_error)?
            .to_string_lossy()
            .replace('\\', "/");
        let zip_name = format!("instance/{rel}");
        zip.start_file(zip_name, opts).map_err(into_error)?;
        let mut bytes = Vec::new();
        fs::File::open(&file)
            .map_err(into_error)?
            .read_to_end(&mut bytes)
            .map_err(into_error)?;
        zip.write_all(&bytes).map_err(into_error)?;
    }
    zip.finish().map_err(into_error)?;

    Ok(json!({
      "ok": true,
      "canceled": false,
      "path": target_path.to_string_lossy().to_string()
    }))
}

#[command]
pub async fn instances_import(app: tauri::AppHandle, path: Option<String>) -> AppResult<Value> {
    let picked = match path {
        Some(path) => Some(checked_archive_path(&path)?),
        None => FileDialog::new()
            .set_title("Import Instance")
            .add_filter("Archives", &["zip", "mrpack"])
            .pick_file(),
    };
    let Some(zip_path) = picked else {
        return Ok(json!({ "ok": false, "canceled": true }));
    };

    let mut import_probe =
        ZipArchive::new(fs::File::open(&zip_path).map_err(into_error)?).map_err(into_error)?;
    let mut probe_names = Vec::new();
    for i in 0..import_probe.len() {
        let entry = import_probe.by_index(i).map_err(into_error)?;
        probe_names.push(entry.name().replace('\\', "/"));
    }
    let is_mrpack = zip_path
        .extension()
        .and_then(|v| v.to_str())
        .map(|v| v.eq_ignore_ascii_case("mrpack"))
        .unwrap_or(false);
    let has_modrinth_index = probe_names.iter().any(|n| n == "modrinth.index.json");
    if is_mrpack || has_modrinth_index {
        let imported = import_pack_archive_from_path(
            app.clone(),
            zip_path.clone(),
            json!({ "provider": "auto", "defaults": {} }),
        )
        .await?;
        return Ok(json!({
          "ok": true,
          "canceled": false,
          "instance": imported
            .get("result")
            .and_then(|v| v.get("instance"))
            .cloned()
            .unwrap_or(Value::Null),
          "lockfileApplied": false,
          "lockfileResult": Value::Null,
          "detectedFormat": imported
            .get("result")
            .and_then(|v| v.get("detectedFormat"))
            .cloned()
            .unwrap_or(Value::Null),
          "notes": imported
            .get("result")
            .and_then(|v| v.get("notes"))
            .cloned()
            .unwrap_or_else(|| json!([]))
        }));
    }

    let mut archive =
        ZipArchive::new(fs::File::open(&zip_path).map_err(into_error)?).map_err(into_error)?;
    let mut manifest_value: Value = json!({});
    if let Ok(mut mf) = archive.by_name("manifest.json") {
        let mut raw = String::new();
        mf.read_to_string(&mut raw).map_err(into_error)?;
        manifest_value = serde_json::from_str(&raw).unwrap_or_else(|_| json!({}));
    }
    let manifest_instance = manifest_value
        .get("instance")
        .cloned()
        .unwrap_or_else(|| json!({}));

    let desired_name = manifest_instance
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or_else(|| {
            zip_path
                .file_stem()
                .and_then(|v| v.to_str())
                .filter(|v| !v.trim().is_empty())
                .unwrap_or("Imported Instance")
        });

    let db_before = read_db(&app)?;
    let new_name = unique_instance_name(&db_before, desired_name);
    let new_id = make_import_instance_id();

    let created = instances_create(
        app.clone(),
        json!({
          "id": new_id,
          "name": new_name,
          "mcVersion": manifest_instance.get("mcVersion").cloned().unwrap_or(json!("1.21.1")),
          "loader": manifest_instance.get("loader").cloned().unwrap_or(json!("fabric")),
          "displayLoader": manifest_instance.get("displayLoader").cloned().unwrap_or(Value::Null),
          "memoryMb": manifest_instance.get("memoryMb").cloned().unwrap_or(json!(4096)),
          "fabricLoaderVersion": manifest_instance.get("fabricLoaderVersion").cloned().unwrap_or(Value::Null),
          "quiltLoaderVersion": manifest_instance.get("quiltLoaderVersion").cloned().unwrap_or(Value::Null),
          "forgeVersion": manifest_instance.get("forgeVersion").cloned().unwrap_or(Value::Null),
          "neoforgeVersion": manifest_instance.get("neoforgeVersion").cloned().unwrap_or(Value::Null),
          "accountId": Value::Null,
          "syncEnabled": true
        }),
    )?;

    let out_dir = instance_dir(&app, &new_id)?;
    let mut imported_lockfile_raw: Option<String> = None;
    let mut extracted_any = false;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(into_error)?;
        if !entry.is_file() {
            continue;
        }
        let name = entry.name().to_string();
        if name == "instance.lock.json" || name == "instance/instance.lock.json" {
            let mut raw = String::new();
            entry.read_to_string(&mut raw).map_err(into_error)?;
            imported_lockfile_raw = Some(raw);
            continue;
        }
        if !name.starts_with("instance/") {
            continue;
        }
        let rel = &name["instance/".len()..];
        if !is_safe_relative_archive_path(rel) {
            continue;
        }
        let target = out_dir.join(rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut out = fs::File::create(&target).map_err(into_error)?;
        std::io::copy(&mut entry, &mut out).map_err(into_error)?;
        extracted_any = true;
    }
    if !extracted_any {
        return Err("instances:import: archive has no instance files".to_string());
    }

    let mut lockfile_applied = false;
    let mut lockfile_result = Value::Null;
    if let Some(raw) = imported_lockfile_raw {
        let target_lockfile = lockfile_path(&app, &new_id)?;
        write_json_file(
            &target_lockfile,
            &serde_json::from_str::<Value>(&raw).unwrap_or_else(|_| json!({})),
        )?;
        lockfile_applied = true;
        lockfile_result = json!({
          "appliedMods": 0,
          "appliedPacks": 0,
          "issues": [],
          "drift": {
            "clean": true,
            "checkedAt": chrono_like_now_iso(),
            "issues": []
          }
        });
    }

    Ok(json!({
      "ok": true,
      "canceled": false,
      "instance": created,
      "lockfileApplied": lockfile_applied,
      "lockfileResult": lockfile_result
    }))
}

#[command]
pub fn external_profiles_list(source: String) -> AppResult<Value> {
    let source_norm = source.trim().to_ascii_lowercase();
    let Some(root) = external_profiles_root(&source_norm) else {
        return Err("external_profiles_list: unsupported source".to_string());
    };
    if !root.exists() {
        return Ok(json!({
          "ok": true,
          "source": source_norm,
          "root": root.to_string_lossy().to_string(),
          "found": false,
          "profiles": []
        }));
    }

    let mut profiles = Vec::new();
    for entry in fs::read_dir(&root).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let folder_name = entry.file_name().to_string_lossy().to_string();
        let meta = read_external_profile_meta(&source_norm, &path, &folder_name);
        let modified = fs::metadata(&path)
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|ts| ts.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        profiles.push(json!({
          "id": folder_name,
          "name": meta.name,
          "path": path.to_string_lossy().to_string(),
          "mcVersion": meta.mc_version,
          "loader": meta.loader,
          "loaderVersion": meta.loader_version,
          "iconPath": meta.icon_path.map(|p| p.to_string_lossy().to_string()),
          "lastModified": modified
        }));
    }
    profiles.sort_by(|a, b| {
        let a_ts = a.get("lastModified").and_then(|v| v.as_u64()).unwrap_or(0);
        let b_ts = b.get("lastModified").and_then(|v| v.as_u64()).unwrap_or(0);
        b_ts.cmp(&a_ts)
    });

    Ok(json!({
      "ok": true,
      "source": source_norm,
      "root": root.to_string_lossy().to_string(),
      "found": true,
      "profiles": profiles
    }))
}

#[command]
pub async fn external_profile_import(
    app: tauri::AppHandle,
    source: String,
    profile_id: String,
    defaults: Option<Value>,
) -> AppResult<Value> {
    let source_norm = source.trim().to_ascii_lowercase();
    let profile_key = profile_id.trim();
    if profile_key.is_empty() {
        return Err("external_profile_import: profile id missing".to_string());
    }
    let Some(root) = external_profiles_root(&source_norm) else {
        return Err("external_profile_import: unsupported source".to_string());
    };
    let src_dir = root.join(profile_key);
    if !src_dir.is_dir() {
        return Err("external_profile_import: profile folder not found".to_string());
    }

    let defaults = defaults.unwrap_or_else(|| json!({}));
    let profile_meta = read_external_profile_meta(&source_norm, &src_dir, profile_key);
    let db = read_db(&app)?;
    let desired_name = defaults
        .get("name")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| profile_meta.name.clone());
    let unique_name = unique_instance_name(&db, &desired_name);
    let mc_version = profile_meta
        .mc_version
        .clone()
        .unwrap_or_else(|| "1.21.1".to_string());
    let loader = profile_meta.loader.clone();
    let new_id = format!("{}-profile-{}", source_norm, now_ms());
    let mut cfg = json!({
      "id": new_id,
      "name": unique_name,
      "accountId": defaults.get("accountId").cloned().unwrap_or(Value::Null),
      "mcVersion": mc_version,
      "loader": loader,
      "memoryMb": defaults.get("memoryMb").and_then(|v| v.as_u64()).unwrap_or(4096),
      "instancePreset": "none",
      "jvmArgsOverride": Value::Null,
      "syncEnabled": true
    });
    if loader != "vanilla" {
        let resolved = if let Some(v) = profile_meta.loader_version.clone() {
            Some(v)
        } else {
            loader_pick_version(loader.clone(), mc_version.clone()).await?
        };
        match loader.as_str() {
            "fabric" => cfg["fabricLoaderVersion"] = json!(resolved),
            "quilt" => cfg["quiltLoaderVersion"] = json!(resolved),
            "forge" => cfg["forgeVersion"] = json!(resolved),
            "neoforge" => cfg["neoforgeVersion"] = json!(resolved),
            _ => {}
        }
    }

    let created = instances_create(app.clone(), cfg.clone())?;
    let created_id = created
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "external_profile_import: missing created instance id".to_string())?
        .to_string();
    let out_root = instance_dir(&app, &created_id)?;
    // A Prism instance that was never launched has no .minecraft folder yet: nothing to copy.
    if profile_meta.content_root.is_dir() {
        copy_profile_content_recursive(&profile_meta.content_root, &out_root)?;
    }

    if let Some(icon_path) = profile_meta.icon_path.as_ref() {
        let _ = instances_set_icon_from_file(
            app.clone(),
            created_id.clone(),
            icon_path.to_string_lossy().to_string(),
            None,
        );
    } else {
        let _ = instances_set_icon_fallback(
            app.clone(),
            created_id.clone(),
            unique_name.clone(),
            Some(if source_norm == "curseforge" {
                "orange".to_string()
            } else {
                "blue".to_string()
            }),
        );
    }

    let _ = loader_install(
        app.clone(),
        created_id.clone(),
        mc_version.clone(),
        loader.clone(),
        if loader == "fabric" {
            cfg.get("fabricLoaderVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "quilt" {
            cfg.get("quiltLoaderVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "forge" {
            cfg.get("forgeVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "neoforge" {
            cfg.get("neoforgeVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else {
            None
        },
    )
    .await?;

    Ok(json!({
      "ok": true,
      "source": source_norm,
      "instance": created,
      "profile": {
        "id": profile_key,
        "name": profile_meta.name,
        "path": src_dir.to_string_lossy().to_string()
      }
    }))
}

fn find_instance_record(app: &tauri::AppHandle, instance_id: &str) -> AppResult<Value> {
    let safe_id = validate_id(instance_id)?;
    let db = read_db(app)?;
    db.get("instances")
        .and_then(|v| v.as_array())
        .and_then(|items| {
            items
                .iter()
                .find(|it| it.get("id").and_then(|v| v.as_str()) == Some(safe_id.as_str()))
                .cloned()
        })
        .ok_or_else(|| "Instance not found".to_string())
}

fn extract_imported_instance_archive(
    archive: &mut ZipArchive<fs::File>,
    out_dir: &Path,
) -> AppResult<(bool, Option<String>)> {
    let mut imported_lockfile_raw: Option<String> = None;
    let mut extracted_any = false;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(into_error)?;
        if !entry.is_file() {
            continue;
        }
        let name = entry.name().to_string();
        if name == "instance.lock.json" || name == "instance/instance.lock.json" {
            let mut raw = String::new();
            entry.read_to_string(&mut raw).map_err(into_error)?;
            imported_lockfile_raw = Some(raw);
            continue;
        }
        if !name.starts_with("instance/") {
            continue;
        }
        let rel = &name["instance/".len()..];
        if !is_safe_relative_archive_path(rel) {
            continue;
        }
        let target = out_dir.join(rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut out = fs::File::create(&target).map_err(into_error)?;
        std::io::copy(&mut entry, &mut out).map_err(into_error)?;
        extracted_any = true;
    }

    Ok((extracted_any, imported_lockfile_raw))
}

fn lockfile_apply_result() -> Value {
    json!({
      "appliedMods": 0,
      "appliedPacks": 0,
      "issues": [],
      "drift": {
        "clean": true,
        "checkedAt": chrono_like_now_iso(),
        "issues": []
      }
    })
}

async fn apply_pack_archive_to_instance_from_path(
    app: tauri::AppHandle,
    safe_id: String,
    zip_path: PathBuf,
    payload: Value,
) -> AppResult<Value> {
    let mut archive =
        ZipArchive::new(fs::File::open(&zip_path).map_err(into_error)?).map_err(into_error)?;
    let mut names = Vec::new();
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(into_error)?;
        names.push(entry.name().replace('\\', "/"));
    }

    let has_modrinth = names.iter().any(|n| n == "modrinth.index.json");
    let has_curseforge = names.iter().any(|n| n == "manifest.json");
    let detected_format = if has_modrinth {
        "modrinth"
    } else if has_curseforge {
        "curseforge"
    } else {
        "generic"
    };

    let current = find_instance_record(&app, &safe_id)?;
    let mut mc_version = current
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| "1.21.1".to_string());
    let mut loader = current
        .get("loader")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| "vanilla".to_string());
    let mut notes: Vec<String> = Vec::new();
    let mut modrinth_index: Option<MrpackIndex> = None;
    let mut curseforge_manifest: Option<Value> = None;

    if detected_format == "modrinth" {
        if let Ok(mut idx) = archive.by_name("modrinth.index.json") {
            let mut raw = String::new();
            idx.read_to_string(&mut raw).map_err(into_error)?;
            if let Ok(parsed) = serde_json::from_str::<Value>(&raw) {
                if let Some(v) = parsed
                    .get("dependencies")
                    .and_then(|d| d.get("minecraft"))
                    .and_then(|x| x.as_str())
                {
                    mc_version = v.to_string();
                }
                if let Some(deps) = parsed.get("dependencies").and_then(|d| d.as_object()) {
                    for candidate in ["fabric-loader", "quilt-loader", "neoforge", "forge"] {
                        if deps.get(candidate).is_some() {
                            loader = match candidate {
                                "fabric-loader" => "fabric",
                                "quilt-loader" => "quilt",
                                "neoforge" => "neoforge",
                                "forge" => "forge",
                                _ => "vanilla",
                            }
                            .to_string();
                            break;
                        }
                    }
                }
            }
            if let Ok(parsed_index) = serde_json::from_str::<MrpackIndex>(&raw) {
                modrinth_index = Some(parsed_index);
            }
            notes.push(
                "Modrinth archive applied into the current instance with dependency resolution."
                    .to_string(),
            );
        }
    } else if detected_format == "curseforge" {
        if let Ok(mut mf) = archive.by_name("manifest.json") {
            let mut raw = String::new();
            mf.read_to_string(&mut raw).map_err(into_error)?;
            if let Ok(manifest) = serde_json::from_str::<Value>(&raw) {
                if let Some(v) = manifest
                    .get("minecraft")
                    .and_then(|x| x.get("version"))
                    .and_then(|x| x.as_str())
                {
                    mc_version = v.to_string();
                }
                loader = detect_loader_from_curseforge_manifest(&manifest);
                curseforge_manifest = Some(manifest);
            }
            notes.push(
                "CurseForge manifest applied into the current instance with dependency resolution."
                    .to_string(),
            );
        }
    } else {
        notes.push("Generic archive applied into the current instance.".to_string());
    }

    let out_root = instance_dir(&app, &safe_id)?;
    if let Some(index) = modrinth_index.as_ref() {
        let downloaded = import_modrinth_archive_dependencies(&out_root, index).await?;
        if downloaded > 0 {
            notes.push(format!(
                "Downloaded {downloaded} files from Modrinth archive metadata."
            ));
        }
    }
    if let Some(manifest) = curseforge_manifest.as_ref() {
        let downloaded = import_curseforge_manifest_dependencies(&app, &out_root, manifest).await?;
        if downloaded > 0 {
            notes.push(format!(
                "Downloaded {downloaded} required files from CurseForge manifest."
            ));
        }
    }
    let mut extracted_any = false;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(into_error)?;
        if !entry.is_file() {
            continue;
        }
        let entry_name = entry.name().replace('\\', "/");
        let rel_opt = archive_entry_relative_path(&entry_name, detected_format);
        let Some(rel) = rel_opt else {
            continue;
        };
        if rel.trim().is_empty() || !is_safe_relative_archive_path(&rel) {
            continue;
        }
        let out = out_root.join(rel);
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut writer = fs::File::create(out).map_err(into_error)?;
        std::io::copy(&mut entry, &mut writer).map_err(into_error)?;
        extracted_any = true;
    }
    if !extracted_any {
        return Err("pack_archive_apply_to_instance: archive has no importable files".to_string());
    }

    let mut patch = json!({
      "mcVersion": mc_version,
      "loader": loader,
      "fabricLoaderVersion": Value::Null,
      "quiltLoaderVersion": Value::Null,
      "forgeVersion": Value::Null,
      "neoforgeVersion": Value::Null
    });
    if loader != "vanilla" {
        let resolved = loader_pick_version(loader.clone(), mc_version.clone()).await?;
        match loader.as_str() {
            "fabric" => patch["fabricLoaderVersion"] = json!(resolved),
            "quilt" => patch["quiltLoaderVersion"] = json!(resolved),
            "forge" => patch["forgeVersion"] = json!(resolved),
            "neoforge" => patch["neoforgeVersion"] = json!(resolved),
            _ => {}
        }
    }
    if let Some(memory_mb) = payload
        .get("defaults")
        .and_then(|v| v.get("memoryMb"))
        .and_then(|v| v.as_u64())
    {
        patch["memoryMb"] = json!(memory_mb);
    }

    let updated = instances_update(app.clone(), safe_id, patch)?;
    Ok(json!({
      "ok": true,
      "canceled": false,
      "result": {
        "instance": updated,
        "detectedFormat": detected_format,
        "notes": notes
      }
    }))
}

#[command]
pub async fn instances_import_into(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let picked = FileDialog::new()
        .set_title("Import Archive Into Instance")
        .add_filter("Archives", &["zip", "mrpack"])
        .pick_file();
    let Some(zip_path) = picked else {
        return Ok(json!({ "ok": false, "canceled": true }));
    };

    let mut import_probe =
        ZipArchive::new(fs::File::open(&zip_path).map_err(into_error)?).map_err(into_error)?;
    let mut probe_names = Vec::new();
    for i in 0..import_probe.len() {
        let entry = import_probe.by_index(i).map_err(into_error)?;
        probe_names.push(entry.name().replace('\\', "/"));
    }
    let is_mrpack = zip_path
        .extension()
        .and_then(|v| v.to_str())
        .map(|v| v.eq_ignore_ascii_case("mrpack"))
        .unwrap_or(false);
    let has_instance_entries = probe_names.iter().any(|n| n.starts_with("instance/"));
    let has_modrinth_index = probe_names.iter().any(|n| n == "modrinth.index.json");
    let has_curseforge_manifest = probe_names.iter().any(|n| n == "manifest.json");
    if !has_instance_entries && (is_mrpack || has_modrinth_index || has_curseforge_manifest) {
        let applied = apply_pack_archive_to_instance_from_path(
            app.clone(),
            safe_id.clone(),
            zip_path,
            json!({ "provider": "auto", "defaults": {} }),
        )
        .await?;
        return Ok(json!({
          "ok": true,
          "canceled": false,
          "instance": applied
            .get("result")
            .and_then(|v| v.get("instance"))
            .cloned()
            .unwrap_or(Value::Null),
          "lockfileApplied": false,
          "lockfileResult": Value::Null,
          "importKind": "pack",
          "detectedFormat": applied
            .get("result")
            .and_then(|v| v.get("detectedFormat"))
            .cloned()
            .unwrap_or(Value::Null)
        }));
    }

    let mut archive =
        ZipArchive::new(fs::File::open(&zip_path).map_err(into_error)?).map_err(into_error)?;
    let mut manifest_value: Value = json!({});
    if let Ok(mut mf) = archive.by_name("manifest.json") {
        let mut raw = String::new();
        mf.read_to_string(&mut raw).map_err(into_error)?;
        manifest_value = serde_json::from_str(&raw).unwrap_or_else(|_| json!({}));
    }
    let manifest_instance = manifest_value
        .get("instance")
        .cloned()
        .unwrap_or_else(|| json!({}));

    let out_dir = instance_dir(&app, &safe_id)?;
    let (extracted_any, imported_lockfile_raw) =
        extract_imported_instance_archive(&mut archive, &out_dir)?;
    if !extracted_any {
        return Err("instances:import_into: archive has no instance files".to_string());
    }

    let mut lockfile_applied = false;
    let mut lockfile_result = Value::Null;
    if let Some(raw) = imported_lockfile_raw {
        let target_lockfile = lockfile_path(&app, &safe_id)?;
        write_json_file(
            &target_lockfile,
            &serde_json::from_str::<Value>(&raw).unwrap_or_else(|_| json!({})),
        )?;
        lockfile_applied = true;
        lockfile_result = lockfile_apply_result();
    }

    let mut patch = serde_json::Map::new();
    if let Some(v) = manifest_instance.get("mcVersion") {
        patch.insert("mcVersion".to_string(), v.clone());
    }
    if let Some(v) = manifest_instance.get("memoryMb") {
        patch.insert("memoryMb".to_string(), v.clone());
    }
    if manifest_instance.get("loader").is_some() {
        patch.insert(
            "loader".to_string(),
            manifest_instance
                .get("loader")
                .cloned()
                .unwrap_or(json!("vanilla")),
        );
        patch.insert(
            "displayLoader".to_string(),
            manifest_instance
                .get("displayLoader")
                .cloned()
                .unwrap_or(Value::Null),
        );
        patch.insert(
            "fabricLoaderVersion".to_string(),
            manifest_instance
                .get("fabricLoaderVersion")
                .cloned()
                .unwrap_or(Value::Null),
        );
        patch.insert(
            "quiltLoaderVersion".to_string(),
            manifest_instance
                .get("quiltLoaderVersion")
                .cloned()
                .unwrap_or(Value::Null),
        );
        patch.insert(
            "forgeVersion".to_string(),
            manifest_instance
                .get("forgeVersion")
                .cloned()
                .unwrap_or(Value::Null),
        );
        patch.insert(
            "neoforgeVersion".to_string(),
            manifest_instance
                .get("neoforgeVersion")
                .cloned()
                .unwrap_or(Value::Null),
        );
    }

    let instance = if patch.is_empty() {
        find_instance_record(&app, &safe_id)?
    } else {
        instances_update(app.clone(), safe_id.clone(), Value::Object(patch))?
    };

    Ok(json!({
      "ok": true,
      "canceled": false,
      "instance": instance,
      "lockfileApplied": lockfile_applied,
      "lockfileResult": lockfile_result,
      "importKind": "instance",
      "detectedFormat": Value::Null
    }))
}

// Lets the UI pick the archive while the create dialog is still open, then import it in the
// background (instances_import / pack_archive_import take the path).
#[command]
pub fn instances_pick_archive() -> AppResult<Option<String>> {
    let picked = FileDialog::new()
        .set_title("Import modpack or instance")
        .add_filter("Archives", &["zip", "mrpack"])
        .pick_file();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

fn checked_archive_path(path: &str) -> AppResult<PathBuf> {
    let path = PathBuf::from(path);
    let ext_ok = path
        .extension()
        .and_then(|v| v.to_str())
        .map(|v| v.eq_ignore_ascii_case("zip") || v.eq_ignore_ascii_case("mrpack"))
        .unwrap_or(false);
    if !ext_ok || !path.is_file() {
        return Err("Pick a .zip or .mrpack file to import.".to_string());
    }
    Ok(path)
}

#[command]
pub fn instances_pick_icon() -> AppResult<Option<String>> {
    let picked = FileDialog::new()
        .set_title("Choose Instance Icon")
        .add_filter("Images", &["png", "jpg", "jpeg", "webp", "gif", "bmp"])
        .pick_file();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[command]
pub fn instances_preview_icon_data_url(icon_token: String) -> AppResult<String> {
    let path = PathBuf::from(icon_token);
    let bytes = fs::read(&path).map_err(into_error)?;
    if bytes.is_empty() {
        return Err("instances_preview_icon_data_url: empty icon file".to_string());
    }
    let ext = ext_from_path(&path);
    let mime = mime_for_ext(ext);
    Ok(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

#[command]
pub fn instances_set_icon_from_file(
    app: tauri::AppHandle,
    instance_id: String,
    icon_token: String,
    _transform: Option<Value>,
) -> AppResult<String> {
    let safe_id = validate_id(&instance_id)?;
    let src = PathBuf::from(icon_token);
    if !src.exists() {
        return Err("instances_set_icon_from_file: icon file not found".to_string());
    }
    let ext = ext_from_path(&src);
    let dir = instance_dir(&app, &safe_id)?;
    fs::create_dir_all(&dir).map_err(into_error)?;
    clear_icon_files(&dir);
    let out = dir.join(format!("instance-icon{ext}"));
    fs::copy(src, &out).map_err(into_error)?;
    Ok(out.to_string_lossy().to_string())
}

#[command]
pub async fn instances_set_icon_from_url(
    app: tauri::AppHandle,
    instance_id: String,
    url: String,
) -> AppResult<String> {
    let safe_id = validate_id(&instance_id)?;
    let parsed = url::Url::parse(url.trim()).map_err(into_error)?;
    let scheme = parsed.scheme().to_ascii_lowercase();
    if scheme != "https" && scheme != "http" {
        return Err("instances_set_icon_from_url: unsupported URL protocol".to_string());
    }

    let response = reqwest::Client::new()
        .get(parsed)
        .header("User-Agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?;
    if !response.status().is_success() {
        return Err(format!(
            "instances_set_icon_from_url: download failed ({})",
            response.status()
        ));
    }
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let ext = extension_for_content_type(content_type).unwrap_or(".png");
    let bytes = response.bytes().await.map_err(into_error)?;
    if bytes.is_empty() {
        return Err("instances_set_icon_from_url: empty response".to_string());
    }

    let dir = instance_dir(&app, &safe_id)?;
    fs::create_dir_all(&dir).map_err(into_error)?;
    clear_icon_files(&dir);
    let out = dir.join(format!("instance-icon{ext}"));
    download::write_atomic(&out, &bytes)?;
    Ok(out.to_string_lossy().to_string())
}

#[command]
pub fn instances_set_icon_fallback(
    app: tauri::AppHandle,
    instance_id: String,
    label: String,
    theme: Option<String>,
) -> AppResult<String> {
    let safe_id = validate_id(&instance_id)?;
    let text = label
        .split_whitespace()
        .filter(|x| !x.is_empty())
        .take(2)
        .map(|x| x.chars().next().unwrap_or('?').to_ascii_uppercase())
        .collect::<String>();
    let initials = if text.is_empty() {
        "FB".to_string()
    } else {
        text
    };
    let palette = match theme.unwrap_or_else(|| "green".to_string()).as_str() {
        "blue" => ("#12406b", "#1d6db8", "#d9f0ff"),
        _ => ("#124e3a", "#1d8d67", "#e6fff5"),
    };
    let svg = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="{a}"/><stop offset="100%" stop-color="{b}"/>
  </linearGradient></defs>
  <rect width="256" height="256" rx="38" fill="url(#g)"/>
  <text x="128" y="148" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="88" font-weight="700" fill="{c}">{t}</text>
</svg>"#,
        a = palette.0,
        b = palette.1,
        c = palette.2,
        t = initials
    );
    let dir = instance_dir(&app, &safe_id)?;
    fs::create_dir_all(&dir).map_err(into_error)?;
    clear_icon_files(&dir);
    let out = dir.join("instance-icon.svg");
    download::write_atomic(&out, svg.as_bytes())?;
    Ok(out.to_string_lossy().to_string())
}

#[command]
pub fn instances_get_icon(app: tauri::AppHandle, instance_id: String) -> AppResult<Option<String>> {
    let safe_id = validate_id(&instance_id)?;
    let dir = instance_dir(&app, &safe_id)?;
    let p = match choose_icon_file(&dir) {
        Some(v) => v,
        None => return Ok(None),
    };
    let bytes = fs::read(&p).map_err(into_error)?;
    if bytes.is_empty() {
        return Ok(None);
    }
    let ext = ext_from_path(&p);
    let mime = mime_for_ext(ext);
    Ok(Some(format!(
        "data:{mime};base64,{}",
        STANDARD.encode(bytes)
    )))
}

#[command]
pub fn instances_clear_icon(app: tauri::AppHandle, instance_id: String) -> AppResult<bool> {
    let safe_id = validate_id(&instance_id)?;
    let dir = instance_dir(&app, &safe_id)?;
    clear_icon_files(&dir);
    Ok(true)
}

#[command]
pub fn content_pick_files(_window: tauri::Window, kind: String) -> AppResult<Vec<String>> {
    let kind_norm = kind.trim().to_ascii_lowercase();
    let mut dialog = FileDialog::new()
        .set_title("Select files")
        .set_directory(".");
    dialog = if kind_norm == "mods" {
        dialog.add_filter("Mods", &["jar"])
    } else {
        dialog.add_filter("Packs", &["zip"])
    };
    let picked = dialog.pick_files().unwrap_or_default();
    Ok(picked
        .into_iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect::<Vec<_>>())
}

#[command]
pub fn content_add(
    app: tauri::AppHandle,
    instance_id: String,
    kind: String,
    file_paths: Vec<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let dir = ensure_content_dir(&app, &safe_id, &kind)?;
    let mut out = Vec::with_capacity(file_paths.len());

    for raw in file_paths {
        let source = PathBuf::from(raw.clone());
        let name = safe_basename(&raw);
        let mut row = json!({ "name": name, "ok": false });
        if name.trim().is_empty() {
            row["error"] = json!("Invalid file name");
            out.push(row);
            continue;
        }
        if !source.exists() {
            row["error"] = json!("File not found");
            out.push(row);
            continue;
        }
        if !is_allowed_content_file(&kind, &source) {
            row["error"] = json!("Invalid file type");
            out.push(row);
            continue;
        }
        let dest = dir.join(&name);
        match fs::copy(&source, &dest) {
            Ok(_) => row["ok"] = json!(true),
            Err(err) => row["error"] = json!(err.to_string()),
        }
        out.push(row);
    }

    Ok(Value::Array(out))
}

#[command]
pub fn content_list(app: tauri::AppHandle, instance_id: String, kind: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let kind_norm = kind.trim().to_ascii_lowercase();
    if kind_norm == "mods" {
        let mut dedup = std::collections::HashMap::<String, Value>::new();
        for dir in mods_dir_candidates(&app, &safe_id)? {
            if !dir.exists() {
                continue;
            }
            let entries = match fs::read_dir(&dir) {
                Ok(v) => v,
                Err(_) => continue,
            };
            for ent in entries {
                let ent = match ent {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                let p = ent.path();
                let meta = match ent.metadata() {
                    Ok(v) => v,
                    Err(_) => continue,
                };
                if !meta.is_file() || !is_allowed_content_file("mods", &p) {
                    continue;
                }
                let name = p
                    .file_name()
                    .and_then(|v| v.to_str())
                    .unwrap_or("")
                    .to_string();
                let modified_ms = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0);
                let key = name.to_ascii_lowercase();
                let should_replace = dedup
                    .get(&key)
                    .and_then(|v| v.get("modifiedMs"))
                    .and_then(|v| v.as_u64())
                    .map(|old| modified_ms > old)
                    .unwrap_or(true);
                if should_replace {
                    dedup.insert(
                        key,
                        json!({
                          "name": name,
                          "size": meta.len(),
                          "modifiedMs": modified_ms
                        }),
                    );
                }
            }
        }
        return Ok(Value::Array(dedup.into_values().collect::<Vec<_>>()));
    }
    let dir = ensure_content_dir(&app, &safe_id, &kind_norm)?;
    let mut out = Vec::new();
    let entries = fs::read_dir(dir).map_err(into_error)?;
    for ent in entries {
        let ent = ent.map_err(into_error)?;
        let p = ent.path();
        let meta = match ent.metadata() {
            Ok(v) => v,
            Err(_) => continue,
        };
        if !meta.is_file() {
            continue;
        }
        let name = p
            .file_name()
            .and_then(|v| v.to_str())
            .unwrap_or("")
            .to_string();
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        out.push(json!({
          "name": name,
          "size": meta.len(),
          "modifiedMs": modified_ms
        }));
    }
    Ok(Value::Array(out))
}

fn local_mod_query_from_file_name(file_name: &str) -> String {
    let clean = file_name
        .trim()
        .trim_end_matches(".disabled")
        .trim_end_matches(".jar")
        .to_string();
    if clean.is_empty() {
        return String::new();
    }
    let base = if let Some((id, rest)) = clean.split_once("__") {
        if let Some(found) = MOD_CATALOG.iter().find(|x| x.0 == id) {
            found.1.to_string()
        } else {
            rest.to_string()
        }
    } else {
        clean
    };
    let spaced = base
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect::<String>();
    spaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn local_pack_query_from_file_name(kind: &str, file_name: &str) -> String {
    let mut clean = file_name.trim().to_string();
    if clean.ends_with(".disabled") {
        clean = clean.trim_end_matches(".disabled").to_string();
    }
    if clean.ends_with(".zip") {
        clean = clean.trim_end_matches(".zip").to_string();
    }
    if clean.ends_with(".jar") {
        clean = clean.trim_end_matches(".jar").to_string();
    }
    if clean.is_empty() {
        return String::new();
    }

    let kind_label = if kind == "shaderpacks" {
        "shaderpack"
    } else {
        "resourcepack"
    };
    let base = if let Some((id, rest)) = clean.split_once("__") {
        if let Some(found) = PACK_CATALOG.iter().find(|x| x.0 == id && x.2 == kind_label) {
            found.1.to_string()
        } else {
            rest.to_string()
        }
    } else if let Some(found) = PACK_CATALOG
        .iter()
        .find(|x| x.0 == clean && x.2 == kind_label)
    {
        found.1.to_string()
    } else {
        clean
    };

    let spaced = base
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect::<String>();
    spaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[command]
pub async fn local_mods_metadata(
    app: tauri::AppHandle,
    instance_id: String,
    names: Vec<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = inst
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("1.21.1")
        .to_string();
    let loader = inst
        .get("loader")
        .and_then(|v| v.as_str())
        .unwrap_or("fabric")
        .to_ascii_lowercase();
    let mut unique = BTreeSet::<String>::new();
    for raw in names {
        let trimmed = raw.trim().to_string();
        if !trimmed.is_empty() {
            unique.insert(trimmed);
        }
        if unique.len() >= 250 {
            break;
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(into_error)?;
    let cf_key = curseforge_api_key(&app);
    let mut out = Vec::<Value>::new();
    let mut cache = read_content_metadata(&app, &safe_id)?;
    let mut cache_dirty = false;
    let now = now_ms();

    // Cached answers first, including recent "not found" ones so they aren't searched every visit.
    let mut pending = Vec::<String>::new();
    for file_name in unique {
        match content_metadata_get(&cache, "mods", &file_name) {
            Some(meta) if meta.get("source").and_then(|v| v.as_str()) == Some("none") => {
                let checked = meta.get("updatedAt").and_then(|v| v.as_u64()).unwrap_or(0);
                if now.saturating_sub(checked) < MOD_METADATA_MISS_RETRY_MS {
                    continue;
                }
                pending.push(file_name);
            }
            Some(meta) => out.push(mod_metadata_row(&file_name, &meta)),
            None => pending.push(file_name),
        }
    }

    // Then by file hash: exact matches for everything that came from Modrinth, in three requests.
    let mods_dirs = mods_dir_candidates(&app, &safe_id)?;
    let hashed = tokio::task::spawn_blocking(move || {
        pending
            .into_iter()
            .map(|name| {
                let hash = mods_dirs
                    .iter()
                    .map(|dir| dir.join(&name))
                    .find(|p| p.is_file())
                    .and_then(|p| fs::read(p).ok())
                    .map(|bytes| sha1_hex_of(&bytes));
                (name, hash)
            })
            .collect::<Vec<_>>()
    })
    .await
    .map_err(into_error)?;

    let by_hash = modrinth_metadata_by_hash(
        &client,
        &hashed
            .iter()
            .filter_map(|(_, h)| h.clone())
            .collect::<Vec<_>>(),
    )
    .await;

    let mut unmatched = Vec::<String>::new();
    for (file_name, hash) in hashed {
        match hash.as_ref().and_then(|h| by_hash.get(h)) {
            Some(meta) => {
                content_metadata_put(&mut cache, "mods", &file_name, meta.clone());
                cache_dirty = true;
                out.push(mod_metadata_row(&file_name, meta));
            }
            None => unmatched.push(file_name),
        }
    }

    // Last, a name search for jars Modrinth doesn't know (CurseForge-only or local builds), a few at once.
    let searches = futures_util::stream::iter(unmatched.into_iter().map(|file_name| {
        let client = &client;
        let cf_key = cf_key.as_ref();
        let mc = mc.as_str();
        let loader = loader.as_str();
        async move {
            let found = search_mod_metadata_by_name(client, cf_key, &file_name, mc, loader).await;
            (file_name, found)
        }
    }))
    .buffer_unordered(6)
    .collect::<Vec<_>>()
    .await;
    for (file_name, found) in searches {
        match found {
            Some(meta) => {
                out.push(mod_metadata_row(&file_name, &meta));
                content_metadata_put(&mut cache, "mods", &file_name, meta);
            }
            None => content_metadata_put(&mut cache, "mods", &file_name, json!({ "source": "none" })),
        }
        cache_dirty = true;
    }

    if cache_dirty {
        let _ = write_content_metadata(&app, &safe_id, &cache);
    }

    Ok(json!({ "items": out }))
}

// A "not found" answer is kept this long before the jar is looked up again.
const MOD_METADATA_MISS_RETRY_MS: u64 = 7 * 24 * 60 * 60 * 1000;

fn sha1_hex_of(bytes: &[u8]) -> String {
    use sha1::{Digest, Sha1};
    Sha1::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn mod_metadata_row(file_name: &str, meta: &Value) -> Value {
    json!({
      "fileName": file_name,
      "title": meta.get("title").and_then(|v| v.as_str()).unwrap_or(""),
      "description": meta.get("description").and_then(|v| v.as_str()).unwrap_or(""),
      "iconUrl": meta.get("iconUrl").and_then(|v| v.as_str()),
      "author": meta.get("author").and_then(|v| v.as_str()),
      "source": meta.get("source").and_then(|v| v.as_str()).unwrap_or("modrinth"),
      "projectId": meta.get("projectId").and_then(|v| v.as_str())
    })
}

async fn modrinth_try_json(client: &reqwest::Client, url: String) -> Option<Value> {
    let resp = client
        .get(url)
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .ok()?;
    resp.error_for_status().ok()?.json::<Value>().await.ok()
}

// sha1 -> cached metadata (title, description, icon, author, project id) for the jars Modrinth
// knows: one lookup of the hashes, one of their projects, one of the projects' teams.
async fn modrinth_metadata_by_hash(client: &reqwest::Client, hashes: &[String]) -> HashMap<String, Value> {
    let mut out = HashMap::new();
    if hashes.is_empty() {
        return out;
    }
    let versions: Value = match client
        .post("https://api.modrinth.com/v2/version_files")
        .header("user-agent", MODRINTH_USER_AGENT)
        .json(&json!({ "hashes": hashes, "algorithm": "sha1" }))
        .send()
        .await
        .and_then(|r| r.error_for_status())
    {
        Ok(resp) => resp.json().await.unwrap_or(Value::Null),
        Err(_) => return out,
    };
    let Some(versions) = versions.as_object() else {
        return out;
    };
    let mut project_ids: Vec<String> = versions
        .values()
        .filter_map(|v| v.get("project_id").and_then(|x| x.as_str()).map(str::to_string))
        .collect();
    project_ids.sort();
    project_ids.dedup();
    if project_ids.is_empty() {
        return out;
    }

    let mut projects = HashMap::<String, Value>::new();
    for chunk in project_ids.chunks(100) {
        let ids = serde_json::to_string(chunk).unwrap_or_default();
        let url = format!("https://api.modrinth.com/v2/projects?ids={}", urlencoding::encode(&ids));
        for p in modrinth_try_json(client, url).await.and_then(|v| v.as_array().cloned()).unwrap_or_default() {
            if let Some(id) = p.get("id").and_then(|v| v.as_str()) {
                projects.insert(id.to_string(), p);
            }
        }
    }

    // Owner username per team; fine to go without if this request fails.
    let mut team_ids: Vec<String> = projects
        .values()
        .filter_map(|p| p.get("team").and_then(|v| v.as_str()).map(str::to_string))
        .collect();
    team_ids.sort();
    team_ids.dedup();
    let mut owners = HashMap::<String, String>::new();
    for chunk in team_ids.chunks(100) {
        let ids = serde_json::to_string(chunk).unwrap_or_default();
        let url = format!("https://api.modrinth.com/v2/teams?ids={}", urlencoding::encode(&ids));
        for team in modrinth_try_json(client, url).await.and_then(|v| v.as_array().cloned()).unwrap_or_default() {
            let members = team.as_array().cloned().unwrap_or_default();
            let owner = members
                .iter()
                // v2 marks the owner with role "Owner" (v3 has is_owner).
                .find(|m| {
                    m.get("is_owner").and_then(|v| v.as_bool()).unwrap_or(false)
                        || m.get("role").and_then(|v| v.as_str()) == Some("Owner")
                })
                .or_else(|| members.first());
            if let Some(m) = owner {
                let team_id = m.get("team_id").and_then(|v| v.as_str()).unwrap_or("");
                let name = m.get("user").and_then(|u| u.get("username")).and_then(|v| v.as_str()).unwrap_or("");
                if !team_id.is_empty() && !name.is_empty() {
                    owners.insert(team_id.to_string(), name.to_string());
                }
            }
        }
    }

    for (hash, version) in versions {
        let Some(project) = version
            .get("project_id")
            .and_then(|v| v.as_str())
            .and_then(|id| projects.get(id))
        else {
            continue;
        };
        let author = project
            .get("team")
            .and_then(|v| v.as_str())
            .and_then(|t| owners.get(t))
            .cloned();
        out.insert(
            hash.clone(),
            json!({
              "title": project.get("title").cloned().unwrap_or(Value::Null),
              "description": project.get("description").cloned().unwrap_or(Value::Null),
              "iconUrl": project.get("icon_url").cloned().unwrap_or(Value::Null),
              "author": author,
              "source": "modrinth",
              "projectId": project.get("id").cloned().unwrap_or(Value::Null)
            }),
        );
    }
    out
}

// Best guess from the file name: the top Modrinth search hit, then CurseForge.
async fn search_mod_metadata_by_name(
    client: &reqwest::Client,
    cf_key: Option<&CurseForgeAccess>,
    file_name: &str,
    mc: &str,
    loader: &str,
) -> Option<Value> {
    let query = local_mod_query_from_file_name(file_name);
    if query.trim().is_empty() {
        return None;
    }
    let mut facets = vec![
        vec!["project_type:mod".to_string()],
        vec![format!("versions:{mc}")],
    ];
    if loader != "vanilla" {
        facets.push(vec![format!("categories:{loader}")]);
    }
    let facets_json = serde_json::to_string(&facets).ok()?;
    let modrinth_url = format!(
        "https://api.modrinth.com/v2/search?query={}&limit=5&index=relevance&facets={}",
        urlencoding::encode(&query),
        urlencoding::encode(&facets_json)
    );
    if let Some(hit) = modrinth_try_json(client, modrinth_url)
        .await
        .and_then(|p| p.get("hits").and_then(|v| v.as_array()).and_then(|a| a.first()).cloned())
    {
        return Some(json!({
          "title": hit.get("title").and_then(|v| v.as_str()).unwrap_or(&query),
          "description": hit.get("description").and_then(|v| v.as_str()).unwrap_or(""),
          "iconUrl": hit.get("icon_url").and_then(|v| v.as_str()),
          "author": hit.get("author").and_then(|v| v.as_str()).unwrap_or("unknown"),
          "source": "modrinth",
          "projectId": hit.get("project_id").and_then(|v| v.as_str())
        }));
    }

    let api_key = cf_key?;
    let payload: Value = client
        .get(api_key.url("https://api.curseforge.com/v1/mods/search"))
        .header("user-agent", MODRINTH_USER_AGENT)
        .headers(api_key.headers())
        .query(&[
            ("gameId", "432"),
            ("classId", "6"),
            ("pageSize", "5"),
            ("sortField", "2"),
            ("sortOrder", "desc"),
            ("searchFilter", query.as_str()),
        ])
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json()
        .await
        .ok()?;
    let hit = payload.get("data").and_then(|v| v.as_array()).and_then(|a| a.first())?;
    Some(json!({
      "title": hit.get("name").and_then(|v| v.as_str()).unwrap_or(&query),
      "description": hit.get("summary").and_then(|v| v.as_str()).unwrap_or(""),
      "iconUrl": hit.get("logo").and_then(|v| v.get("url")).and_then(|v| v.as_str()),
      "author": hit.get("authors").and_then(|v| v.as_array()).and_then(|a| a.first()).and_then(|a| a.get("name")).and_then(|v| v.as_str()).unwrap_or("unknown"),
      "source": "curseforge",
      "projectId": hit.get("id").and_then(|v| v.as_u64()).map(|v| v.to_string())
    }))
}

#[command]
pub async fn local_packs_metadata(
    app: tauri::AppHandle,
    instance_id: String,
    kind: String,
    names: Vec<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let kind_norm = kind.trim().to_ascii_lowercase();
    if kind_norm != "resourcepacks" && kind_norm != "shaderpacks" {
        return Err("localPacksMetadata: kind must be resourcepacks or shaderpacks".to_string());
    }
    let project_type = if kind_norm == "shaderpacks" {
        "shader"
    } else {
        "resourcepack"
    };

    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = inst
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("1.21.1")
        .to_string();

    let mut unique = BTreeSet::<String>::new();
    for raw in names {
        let trimmed = raw.trim().to_string();
        if !trimmed.is_empty() {
            unique.insert(trimmed);
        }
        if unique.len() >= 250 {
            break;
        }
    }

    let client = reqwest::Client::new();
    let mut out = Vec::<Value>::new();
    let mut cache = read_content_metadata(&app, &safe_id)?;
    let mut cache_dirty = false;

    for file_name in unique {
        if let Some(meta) = content_metadata_get(&cache, &kind_norm, &file_name) {
            out.push(json!({
              "fileName": file_name,
              "title": meta.get("title").and_then(|v| v.as_str()).unwrap_or(""),
              "description": meta.get("description").and_then(|v| v.as_str()).unwrap_or(""),
              "iconUrl": meta.get("iconUrl").and_then(|v| v.as_str()),
              "author": meta.get("author").and_then(|v| v.as_str()),
              "source": meta.get("source").and_then(|v| v.as_str()).unwrap_or("modrinth"),
              "projectId": meta.get("projectId").and_then(|v| v.as_str())
            }));
            continue;
        }

        let query = local_pack_query_from_file_name(&kind_norm, &file_name);
        if query.trim().is_empty() {
            continue;
        }
        let facets = vec![
            vec![format!("project_type:{project_type}")],
            vec![format!("versions:{mc}")],
        ];
        let facets_json = serde_json::to_string(&facets).map_err(into_error)?;
        let modrinth_url = format!(
            "https://api.modrinth.com/v2/search?query={}&limit=5&index=relevance&facets={}",
            urlencoding::encode(&query),
            urlencoding::encode(&facets_json)
        );
        let payload: Option<Value> = match client
            .get(modrinth_url)
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
        {
            Ok(resp) => match resp.error_for_status() {
                Ok(ok) => ok.json::<Value>().await.ok(),
                Err(_) => None,
            },
            Err(_) => None,
        };
        if let Some(hit) = payload.and_then(|v| {
            v.get("hits")
                .and_then(|h| h.as_array())
                .and_then(|arr| arr.first())
                .cloned()
        }) {
            let row = json!({
              "fileName": file_name,
              "title": hit.get("title").and_then(|v| v.as_str()).unwrap_or(&query),
              "description": hit.get("description").and_then(|v| v.as_str()).unwrap_or(""),
              "iconUrl": hit.get("icon_url").and_then(|v| v.as_str()),
              "author": hit.get("author").and_then(|v| v.as_str()).unwrap_or("unknown"),
              "source": "modrinth",
              "projectId": hit.get("project_id").and_then(|v| v.as_str())
            });
            content_metadata_put(
                &mut cache,
                &kind_norm,
                &file_name,
                json!({
                  "title": row.get("title").cloned().unwrap_or(Value::Null),
                  "description": row.get("description").cloned().unwrap_or(Value::Null),
                  "iconUrl": row.get("iconUrl").cloned().unwrap_or(Value::Null),
                  "author": row.get("author").cloned().unwrap_or(Value::Null),
                  "source": "modrinth",
                  "projectId": row.get("projectId").cloned().unwrap_or(Value::Null)
                }),
            );
            cache_dirty = true;
            out.push(row);
        }
    }

    if cache_dirty {
        let _ = write_content_metadata(&app, &safe_id, &cache);
    }

    Ok(json!({ "items": out }))
}

#[derive(Clone)]
struct LocalContentGroup {
    kind: String,
    title: String,
    source: Option<String>,
    project_id: Option<String>,
    names: Vec<String>,
}

fn upsert_local_content_group(
    groups: &mut HashMap<String, LocalContentGroup>,
    kind: &str,
    file_name: String,
    title: String,
    source: Option<String>,
    project_id: Option<String>,
) {
    let source_key = source
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_else(|| "local".to_string());
    let key = project_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| format!("{kind}:{source_key}:{value}"))
        .unwrap_or_else(|| format!("{kind}:local:{}", sanitize_project_token(&title)));
    if let Some(existing) = groups.get_mut(&key) {
        if !existing.names.iter().any(|name| name.eq_ignore_ascii_case(&file_name)) {
            existing.names.push(file_name);
        }
        if existing.project_id.is_none() && project_id.is_some() {
            existing.project_id = project_id;
        }
        if existing.source.is_none() && source.is_some() {
            existing.source = source;
        }
        if existing.title.trim().is_empty() && !title.trim().is_empty() {
            existing.title = title;
        }
        return;
    }
    groups.insert(
        key,
        LocalContentGroup {
            kind: kind.to_string(),
            title,
            source,
            project_id,
            names: vec![file_name],
        },
    );
}

fn content_names_include_latest(
    current_names: &[String],
    managed_name: &str,
    upstream_file_name: &str,
) -> bool {
    let managed_disabled = format!("{managed_name}.disabled");
    let upstream_disabled = format!("{upstream_file_name}.disabled");
    current_names.iter().any(|name| {
        name.eq_ignore_ascii_case(managed_name)
            || name.eq_ignore_ascii_case(&managed_disabled)
            || name.eq_ignore_ascii_case(upstream_file_name)
            || name.eq_ignore_ascii_case(&upstream_disabled)
    })
}

async fn resolve_latest_curseforge_mod(
    client: &reqwest::Client,
    api_key: &CurseForgeAccess,
    project_id: &str,
    mc_version: &str,
    loader: &str,
) -> AppResult<Option<Value>> {
    let mod_id = parse_curseforge_numeric_id(project_id)?;
    let files_resp: Value = client
        .get(api_key.url(format!(
            "https://api.curseforge.com/v1/mods/{mod_id}/files?pageSize=100&index=0"
        )))
        .header("user-agent", MODRINTH_USER_AGENT)
        .headers(api_key.headers())
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;
    let files = files_resp
        .get("data")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let selected = files
        .iter()
        .find(|file| {
            file.get("isAvailable")
                .and_then(|v| v.as_bool())
                .unwrap_or(true)
                && curseforge_file_matches(file, mc_version, loader)
        })
        .cloned()
        .or_else(|| {
            files.iter()
                .find(|file| file.get("isAvailable").and_then(|v| v.as_bool()).unwrap_or(true))
                .cloned()
        });
    let Some(file) = selected else {
        return Ok(None);
    };
    let file_id = file.get("id").and_then(|v| v.as_u64()).map(|value| value.to_string());
    let file_name = file
        .get("fileName")
        .and_then(|v| v.as_str())
        .unwrap_or("curseforge-mod.jar")
        .to_string();
    let version_name = file
        .get("displayName")
        .and_then(|v| v.as_str())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(file_name.as_str())
        .to_string();
    Ok(Some(json!({
      "projectId": mod_id.to_string(),
      "versionId": file_id,
      "versionName": version_name,
      "fileName": file_name
    })))
}

#[command]
pub async fn instance_content_check_updates(
    app: tauri::AppHandle,
    instance_id: String,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let (mc, loader) = instance_mc_and_loader(inst, None);
    let loader_norm = loader.trim().to_ascii_lowercase();
    let loader_filter = match loader_norm.as_str() {
        "fabric" | "quilt" | "forge" | "neoforge" => Some(loader_norm.as_str()),
        _ => None,
    };

    let mods_rows = content_list(app.clone(), safe_id.clone(), "mods".to_string())?;
    let resourcepack_rows = content_list(app.clone(), safe_id.clone(), "resourcepacks".to_string())?;
    let shaderpack_rows = content_list(app.clone(), safe_id.clone(), "shaderpacks".to_string())?;

    let mods = mods_rows.as_array().cloned().unwrap_or_default();
    let resourcepacks = resourcepack_rows.as_array().cloned().unwrap_or_default();
    let shaderpacks = shaderpack_rows.as_array().cloned().unwrap_or_default();

    let mod_names = mods
        .iter()
        .filter_map(|row| row.get("name").and_then(|v| v.as_str()).map(str::to_string))
        .collect::<Vec<String>>();
    let resourcepack_names = resourcepacks
        .iter()
        .filter_map(|row| row.get("name").and_then(|v| v.as_str()).map(str::to_string))
        .collect::<Vec<String>>();
    let shaderpack_names = shaderpacks
        .iter()
        .filter_map(|row| row.get("name").and_then(|v| v.as_str()).map(str::to_string))
        .collect::<Vec<String>>();

    let mod_meta_rows = local_mods_metadata(app.clone(), safe_id.clone(), mod_names).await?;
    let resourcepack_meta_rows =
        local_packs_metadata(app.clone(), safe_id.clone(), "resourcepacks".to_string(), resourcepack_names).await?;
    let shaderpack_meta_rows =
        local_packs_metadata(app.clone(), safe_id.clone(), "shaderpacks".to_string(), shaderpack_names).await?;

    let mod_meta_by_name = mod_meta_rows
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|row| {
            let file_name = row.get("fileName").and_then(|v| v.as_str())?.to_ascii_lowercase();
            Some((file_name, row))
        })
        .collect::<HashMap<String, Value>>();
    let resourcepack_meta_by_name = resourcepack_meta_rows
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|row| {
            let file_name = row.get("fileName").and_then(|v| v.as_str())?.to_ascii_lowercase();
            Some((file_name, row))
        })
        .collect::<HashMap<String, Value>>();
    let shaderpack_meta_by_name = shaderpack_meta_rows
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|row| {
            let file_name = row.get("fileName").and_then(|v| v.as_str())?.to_ascii_lowercase();
            Some((file_name, row))
        })
        .collect::<HashMap<String, Value>>();

    let mut groups = HashMap::<String, LocalContentGroup>::new();
    for row in mods {
        let Some(file_name) = row.get("name").and_then(|v| v.as_str()).map(str::to_string) else {
            continue;
        };
        let meta = mod_meta_by_name.get(&file_name.to_ascii_lowercase());
        let fallback = local_mod_query_from_file_name(&file_name);
        let title = meta
            .and_then(|value| value.get("title"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| {
                if fallback.trim().is_empty() {
                    file_name
                        .trim_end_matches(".disabled")
                        .trim_end_matches(".jar")
                        .to_string()
                } else {
                    fallback
                }
            });
        let source = meta
            .and_then(|value| value.get("source"))
            .and_then(|v| v.as_str())
            .map(|value| value.trim().to_ascii_lowercase())
            .filter(|value| !value.is_empty());
        let project_id = meta
            .and_then(|value| value.get("projectId"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);
        upsert_local_content_group(&mut groups, "mods", file_name, title, source, project_id);
    }
    for (kind, rows, meta_by_name) in [
        ("resourcepacks", resourcepacks, resourcepack_meta_by_name),
        ("shaderpacks", shaderpacks, shaderpack_meta_by_name),
    ] {
        for row in rows {
            let Some(file_name) = row.get("name").and_then(|v| v.as_str()).map(str::to_string) else {
                continue;
            };
            let meta = meta_by_name.get(&file_name.to_ascii_lowercase());
            let fallback = local_pack_query_from_file_name(kind, &file_name);
            let title = meta
                .and_then(|value| value.get("title"))
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| {
                    if fallback.trim().is_empty() {
                        file_name
                            .trim_end_matches(".disabled")
                            .trim_end_matches(".zip")
                            .to_string()
                    } else {
                        fallback
                    }
                });
            let source = meta
                .and_then(|value| value.get("source"))
                .and_then(|v| v.as_str())
                .map(|value| value.trim().to_ascii_lowercase())
                .filter(|value| !value.is_empty());
            let project_id = meta
                .and_then(|value| value.get("projectId"))
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string);
            upsert_local_content_group(&mut groups, kind, file_name, title, source, project_id);
        }
    }

    let client = reqwest::Client::new();
    let cf_key = curseforge_api_key(&app);
    let mut items = Vec::<Value>::new();
    let mut updateable_count = 0usize;

    let mut grouped_items = groups.into_values().collect::<Vec<_>>();
    grouped_items.sort_by(|left, right| left.title.to_ascii_lowercase().cmp(&right.title.to_ascii_lowercase()));

    for group in grouped_items {
        let source = group
            .source
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(|value| value.to_ascii_lowercase());
        let project_id = group
            .project_id
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);

        let mut item = json!({
          "kind": group.kind,
          "title": group.title,
          "source": source.clone(),
          "projectId": project_id.clone(),
          "currentFileNames": group.names,
          "latestVersionId": Value::Null,
          "latestVersionName": Value::Null,
          "latestFileName": Value::Null,
          "canUpdate": false,
          "updateAvailable": false,
          "reason": Value::Null
        });

        let Some(source_norm) = source.clone() else {
            item["reason"] = json!("No platform metadata was found for this file.");
            items.push(item);
            continue;
        };
        let Some(project_id_value) = project_id.clone() else {
            item["reason"] = json!("No platform project could be resolved for this file.");
            items.push(item);
            continue;
        };

        if source_norm == "modrinth" {
            let latest = resolve_latest_modrinth(
                &client,
                &project_id_value,
                &mc,
                if group.kind == "mods" { loader_filter } else { None },
            )
            .await?;
            let Some(latest_value) = latest else {
                item["reason"] = json!(if group.kind == "mods" {
                    format!("No compatible {loader_norm} build found for Minecraft {mc}.")
                } else {
                    format!("No compatible build found for Minecraft {mc}.")
                });
                items.push(item);
                continue;
            };
            let latest_file_name = latest_value
                .get("fileName")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let latest_version_name = latest_value
                .get("versionName")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let latest_version_id = latest_value
                .get("versionId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let managed_name = if group.kind == "mods" {
                safe_modrinth_file_name(&project_id_value, latest_file_name)
            } else {
                safe_modrinth_content_file_name(
                    if group.kind == "shaderpacks" {
                        "shaderpack"
                    } else {
                        "resourcepack"
                    },
                    &project_id_value,
                    latest_file_name,
                )
            };
            let update_available =
                !content_names_include_latest(item["currentFileNames"].as_array().and_then(|values| {
                    Some(
                        values
                            .iter()
                            .filter_map(|value| value.as_str().map(str::to_string))
                            .collect::<Vec<String>>(),
                    )
                }).unwrap_or_default().as_slice(), &managed_name, latest_file_name);
            item["latestVersionId"] = json!(latest_version_id);
            item["latestVersionName"] = json!(latest_version_name);
            item["latestFileName"] = json!(managed_name);
            item["canUpdate"] = json!(true);
            item["updateAvailable"] = json!(update_available);
            if update_available {
                updateable_count += 1;
            }
            items.push(item);
            continue;
        }

        if source_norm == "curseforge" && group.kind == "mods" {
            let Some(api_key) = cf_key.as_ref() else {
                item["reason"] = json!("CurseForge API key is not configured.");
                items.push(item);
                continue;
            };
            let latest = resolve_latest_curseforge_mod(
                &client,
                api_key,
                &project_id_value,
                &mc,
                &loader_norm,
            )
            .await?;
            let Some(latest_value) = latest else {
                item["reason"] = json!(format!(
                    "No compatible {loader_norm} build found for Minecraft {mc}."
                ));
                items.push(item);
                continue;
            };
            let latest_file_name = latest_value
                .get("fileName")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let latest_version_name = latest_value
                .get("versionName")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let latest_version_id = latest_value
                .get("versionId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let managed_name = safe_curseforge_file_name(&project_id_value, latest_file_name);
            let update_available =
                !content_names_include_latest(item["currentFileNames"].as_array().and_then(|values| {
                    Some(
                        values
                            .iter()
                            .filter_map(|value| value.as_str().map(str::to_string))
                            .collect::<Vec<String>>(),
                    )
                }).unwrap_or_default().as_slice(), &managed_name, latest_file_name);
            item["latestVersionId"] = json!(latest_version_id);
            item["latestVersionName"] = json!(latest_version_name);
            item["latestFileName"] = json!(managed_name);
            item["canUpdate"] = json!(true);
            item["updateAvailable"] = json!(update_available);
            if update_available {
                updateable_count += 1;
            }
            items.push(item);
            continue;
        }

        item["reason"] = json!("Updates are not supported for this platform.");
        items.push(item);
    }

    Ok(json!({
      "checkedAt": now_ms(),
      "items": items,
      "updateableCount": updateable_count
    }))
}

#[command]
pub fn content_remove(
    app: tauri::AppHandle,
    instance_id: String,
    kind: String,
    name: String,
) -> AppResult<bool> {
    let safe_id = validate_id(&instance_id)?;
    let kind_norm = kind.trim().to_ascii_lowercase();
    let target = if kind_norm == "mods" {
        if let Some(existing) = find_existing_mod_file(&app, &safe_id, &name)? {
            existing
        } else {
            let fallback_dir = ensure_content_dir(&app, &safe_id, "mods")?;
            fallback_dir.join(safe_basename(&name))
        }
    } else {
        let dir = ensure_content_dir(&app, &safe_id, &kind_norm)?;
        dir.join(safe_basename(&name))
    };
    if !target.exists() {
        return Ok(false);
    }
    fs::remove_file(target).map_err(into_error)?;
    Ok(true)
}

#[command]
pub fn content_toggle_enabled(
    app: tauri::AppHandle,
    instance_id: String,
    kind: String,
    name: String,
    enabled: bool,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let kind_norm = kind.trim().to_ascii_lowercase();
    let base = safe_basename(&name);
    let from = if kind_norm == "mods" {
        if let Some(existing) = find_existing_mod_file(&app, &safe_id, &base)? {
            existing
        } else {
            let fallback_dir = ensure_content_dir(&app, &safe_id, "mods")?;
            fallback_dir.join(&base)
        }
    } else {
        let dir = ensure_content_dir(&app, &safe_id, &kind_norm)?;
        dir.join(&base)
    };
    if !from.exists() {
        return Err("File not found".to_string());
    }
    let is_disabled = base.ends_with(".disabled");
    let target_name = if enabled {
        if is_disabled {
            base.trim_end_matches(".disabled").to_string()
        } else {
            base.clone()
        }
    } else if is_disabled {
        base.clone()
    } else {
        format!("{base}.disabled")
    };
    let parent = if let Some(p) = from.parent() {
        p.to_path_buf()
    } else {
        ensure_content_dir(&app, &safe_id, &kind_norm)?
    };
    let to = parent.join(&target_name);
    if from != to {
        fs::rename(from, to).map_err(into_error)?;
    }
    Ok(json!({ "ok": true, "name": target_name }))
}

#[command]
pub fn lockfile_generate(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mods_state: Value = read_json_file(
        &mods_state_path(&app, &safe_id)?,
        json!({ "enabled": {}, "resolved": {} }),
    );
    let packs_state: Value = read_json_file(
        &packs_state_path(&app, &safe_id)?,
        json!({ "enabled": {}, "resolved": {} }),
    );

    let mods_enabled = mods_state
        .get("enabled")
        .and_then(|v| v.as_object())
        .map(|m| {
            m.iter()
                .filter(|(_, v)| v.as_bool().unwrap_or(false))
                .count()
        })
        .unwrap_or(0);
    let packs_enabled = packs_state
        .get("enabled")
        .and_then(|v| v.as_object())
        .map(|m| {
            m.iter()
                .filter(|(_, v)| v.as_bool().unwrap_or(false))
                .count()
        })
        .unwrap_or(0);

    let lock = json!({
      "schemaVersion": 1,
      "generatedAt": chrono_like_now_iso(),
      "instance": {
        "id": safe_id,
        "name": inst.get("name").cloned().unwrap_or(Value::Null),
        "mcVersion": inst.get("mcVersion").cloned().unwrap_or(Value::Null),
        "loader": inst.get("loader").cloned().unwrap_or(Value::Null),
        "memoryMb": inst.get("memoryMb").cloned().unwrap_or(json!(4096)),
        "instancePreset": inst.get("instancePreset").cloned().unwrap_or(Value::Null),
        "jvmArgsOverride": inst.get("jvmArgsOverride").cloned().unwrap_or(Value::Null)
      },
      "artifacts": {
        "modsEnabled": mods_enabled,
        "packsEnabled": packs_enabled
      },
      "notes": []
    });
    write_json_file(&lockfile_path(&app, &safe_id)?, &lock)?;

    Ok(json!({
      "generatedAt": lock.get("generatedAt").cloned().unwrap_or(Value::Null),
      "artifacts": mods_enabled + packs_enabled,
      "notes": []
    }))
}

fn chrono_like_now_iso() -> String {
    // Keep a simple RFC3339-like UTC timestamp without adding extra crate deps.
    // Format: 2026-02-28T12:34:56.789Z
    let now = now_ms();
    let secs = (now / 1000) as i64;
    let millis = (now % 1000) as u32;
    let tm = time_from_unix_utc(secs);
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        tm.year, tm.month, tm.day, tm.hour, tm.min, tm.sec, millis
    )
}

struct UtcParts {
    year: i32,
    month: u32,
    day: u32,
    hour: u32,
    min: u32,
    sec: u32,
}

fn time_from_unix_utc(mut ts: i64) -> UtcParts {
    let sec = (ts.rem_euclid(60)) as u32;
    ts = ts.div_euclid(60);
    let min = (ts.rem_euclid(60)) as u32;
    ts = ts.div_euclid(60);
    let hour = (ts.rem_euclid(24)) as u32;
    let days = ts.div_euclid(24);
    let (year, month, day) = civil_from_days(days);
    UtcParts {
        year,
        month,
        day,
        hour,
        min,
        sec,
    }
}

fn civil_from_days(days: i64) -> (i32, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let mut y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    y += if m <= 2 { 1 } else { 0 };
    (y as i32, m as u32, d as u32)
}

#[command]
pub fn lockfile_drift(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let p = lockfile_path(&app, &safe_id)?;
    if !p.exists() {
        return Ok(json!({
          "clean": false,
          "checkedAt": chrono_like_now_iso(),
          "lockfilePresent": false,
          "expectedArtifacts": 0,
          "stateExpectedArtifacts": 0,
          "issues": [
            {
              "id": "lockfile-missing",
              "category": "mod",
              "severity": "warning",
              "message": "No lockfile found for this instance."
            }
          ]
        }));
    }
    Ok(json!({
      "clean": true,
      "checkedAt": chrono_like_now_iso(),
      "lockfilePresent": true,
      "expectedArtifacts": 0,
      "stateExpectedArtifacts": 0,
      "issues": []
    }))
}

#[command]
pub fn servers_list(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let p = servers_path(&app, &safe_id)?;
    Ok(read_json_file(
        &p,
        json!({
          "preferredServerId": Value::Null,
          "servers": []
        }),
    ))
}

#[command]
pub fn servers_upsert(
    app: tauri::AppHandle,
    instance_id: String,
    entry: Value,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let p = servers_path(&app, &safe_id)?;
    let mut state: Value = read_json_file(
        &p,
        json!({
          "preferredServerId": Value::Null,
          "servers": []
        }),
    );
    if !state.get("servers").map(|v| v.is_array()).unwrap_or(false) {
        state["servers"] = json!([]);
    }
    let name = entry
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    let address = entry
        .get("address")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if name.is_empty() || address.is_empty() {
        return Err("Server name and address are required".to_string());
    }
    let notes = entry
        .get("notes")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let source = entry
        .get("source")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);
    let playit_tunnel_id = entry
        .get("playitTunnelId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);
    let playit_hostname = entry
        .get("playitHostname")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);
    let playit_local_port = entry
        .get("playitLocalPort")
        .and_then(|v| match v {
            Value::Number(n) => n.as_u64(),
            Value::String(s) => s.trim().parse::<u64>().ok(),
            _ => None,
        })
        .filter(|v| *v > 0 && *v <= u16::MAX as u64)
        .map(|v| v as u16);
    let playit_active = entry.get("playitActive").and_then(|v| v.as_bool());
    let playit_auto_lan = entry.get("playitAutoLan").and_then(|v| v.as_bool());
    let now = now_ms();
    let incoming_id = entry
        .get("id")
        .and_then(|v| v.as_str())
        .map(|v| v.to_string());

    let servers = state
        .get_mut("servers")
        .and_then(|v| v.as_array_mut())
        .ok_or_else(|| "servers: invalid state".to_string())?;

    let mut out = Value::Null;
    if let Some(id) = incoming_id {
        if let Some(existing) = servers
            .iter_mut()
            .find(|x| x.get("id").and_then(|v| v.as_str()) == Some(id.as_str()))
        {
            existing["name"] = json!(name);
            existing["address"] = json!(address);
            existing["notes"] = if notes.is_empty() {
                Value::Null
            } else {
                json!(notes)
            };
            existing["source"] = source.clone().map(Value::String).unwrap_or(Value::Null);
            existing["playitTunnelId"] = playit_tunnel_id
                .clone()
                .map(Value::String)
                .unwrap_or(Value::Null);
            existing["playitHostname"] = playit_hostname
                .clone()
                .map(Value::String)
                .unwrap_or(Value::Null);
            existing["playitLocalPort"] = playit_local_port.map(|v| json!(v)).unwrap_or(Value::Null);
            existing["playitActive"] = playit_active.map(|v| json!(v)).unwrap_or(Value::Null);
            existing["playitAutoLan"] = playit_auto_lan.map(|v| json!(v)).unwrap_or(Value::Null);
            existing["updatedAt"] = json!(now);
            out = existing.clone();
        }
    }
    if out.is_null() {
        let id = format!("srv-{}", now_ms());
        let created = json!({
          "id": id,
          "name": name,
          "address": address,
          "notes": if notes.is_empty() { Value::Null } else { json!(notes) },
          "linkedProfile": Value::Null,
          "source": source,
          "playitTunnelId": playit_tunnel_id,
          "playitHostname": playit_hostname,
          "playitLocalPort": playit_local_port,
          "playitActive": playit_active,
          "playitAutoLan": playit_auto_lan,
          "createdAt": now,
          "updatedAt": now
        });
        servers.insert(0, created.clone());
        if state
            .get("preferredServerId")
            .map(|v| v.is_null())
            .unwrap_or(true)
        {
            state["preferredServerId"] = created.get("id").cloned().unwrap_or(Value::Null);
        }
        out = created;
    }
    write_json_file(&p, &state)?;
    Ok(out)
}

#[command]
pub fn servers_remove(
    app: tauri::AppHandle,
    instance_id: String,
    server_id: String,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let p = servers_path(&app, &safe_id)?;
    let mut state: Value = read_json_file(
        &p,
        json!({
          "preferredServerId": Value::Null,
          "servers": []
        }),
    );
    let old = state
        .get("servers")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let next: Vec<Value> = old
        .into_iter()
        .filter(|x| x.get("id").and_then(|v| v.as_str()) != Some(server_id.as_str()))
        .collect();
    state["servers"] = Value::Array(next.clone());
    if state.get("preferredServerId").and_then(|v| v.as_str()) == Some(server_id.as_str()) {
        state["preferredServerId"] = next
            .first()
            .and_then(|x| x.get("id"))
            .cloned()
            .unwrap_or(Value::Null);
    }
    write_json_file(&p, &state)?;
    Ok(state)
}

#[command]
pub fn servers_set_preferred(
    app: tauri::AppHandle,
    instance_id: String,
    server_id: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let p = servers_path(&app, &safe_id)?;
    let mut state: Value = read_json_file(
        &p,
        json!({
          "preferredServerId": Value::Null,
          "servers": []
        }),
    );
    if let Some(id) = server_id {
        let exists = state
            .get("servers")
            .and_then(|v| v.as_array())
            .map(|rows| {
                rows.iter()
                    .any(|x| x.get("id").and_then(|v| v.as_str()) == Some(id.as_str()))
            })
            .unwrap_or(false);
        if !exists {
            return Err("Server entry not found".to_string());
        }
        state["preferredServerId"] = json!(id);
    } else {
        state["preferredServerId"] = Value::Null;
    }
    write_json_file(&p, &state)?;
    Ok(state)
}

#[command]
pub async fn servers_refresh_status(
    app: tauri::AppHandle,
    instance_id: String,
    force: Option<bool>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let p = servers_path(&app, &safe_id)?;
    let mut state: Value = read_json_file(
        &p,
        json!({
          "preferredServerId": Value::Null,
          "servers": []
        }),
    );
    let now = now_ms();
    let ttl_ms = 5 * 60 * 1000;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(into_error)?;

    if let Some(servers) = state.get_mut("servers").and_then(|v| v.as_array_mut()) {
        for server in servers.iter_mut() {
            let address = server
                .get("address")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .unwrap_or("");
            if address.is_empty() {
                continue;
            }
            let checked_at = server
                .get("statusCheckedAt")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            if !force.unwrap_or(false) && checked_at > 0 && now.saturating_sub(checked_at) < ttl_ms {
                continue;
            }

            let endpoint = format!(
                "https://api.mcsrvstat.us/3/{}",
                urlencoding::encode(address)
            );
            let payload = match client
                .get(endpoint)
                .header("user-agent", MODRINTH_USER_AGENT)
                .send()
                .await
            {
                Ok(resp) => match resp.error_for_status() {
                    Ok(ok) => ok.json::<Value>().await.ok(),
                    Err(_) => None,
                },
                Err(_) => None,
            };

            server["statusCheckedAt"] = json!(now);
            if let Some(data) = payload {
                server["iconDataUrl"] = data.get("icon").cloned().unwrap_or(Value::Null);
                server["statusOnline"] = json!(data.get("online").and_then(|v| v.as_bool()).unwrap_or(false));
                server["statusPlayerCount"] = json!(
                    data.get("players")
                        .and_then(|v| v.get("online"))
                        .and_then(|v| v.as_u64())
                );
                server["statusPlayerMax"] = json!(
                    data.get("players")
                        .and_then(|v| v.get("max"))
                        .and_then(|v| v.as_u64())
                );
                server["statusVersion"] = json!(
                    data.get("version")
                        .and_then(|v| v.as_str())
                        .or_else(|| data.get("version").and_then(|v| v.get("name_clean")).and_then(|v| v.as_str()))
                );
                server["statusMotd"] = json!(
                    data.get("motd")
                        .and_then(|v| v.get("clean"))
                        .and_then(|v| v.as_array())
                        .map(|rows| {
                            rows.iter()
                                .filter_map(|row| row.as_str().map(str::trim))
                                .filter(|row| !row.is_empty())
                                .collect::<Vec<_>>()
                                .join(" • ")
                        })
                        .filter(|text| !text.trim().is_empty())
                        .or_else(|| {
                            data.get("motd")
                                .and_then(|v| v.get("clean"))
                                .and_then(|v| v.as_str())
                                .map(str::trim)
                                .filter(|text| !text.is_empty())
                                .map(str::to_string)
                        })
                );
            } else {
                server["statusOnline"] = Value::Null;
                server["statusPlayerCount"] = Value::Null;
                server["statusPlayerMax"] = Value::Null;
                server["statusVersion"] = Value::Null;
                server["statusMotd"] = Value::Null;
            }
        }
    }

    write_json_file(&p, &state)?;
    Ok(state)
}

#[command]
pub fn servers_export_profile(
    app: tauri::AppHandle,
    instance_id: String,
    server_id: String,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    if server_id.trim().is_empty() {
        return Err("servers:exportProfile: serverId missing".to_string());
    }

    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let servers_state = servers_list(app.clone(), safe_id.clone())?;
    let server = servers_state
        .get("servers")
        .and_then(|v| v.as_array())
        .and_then(|rows| {
            rows.iter()
                .find(|x| x.get("id").and_then(|v| v.as_str()) == Some(server_id.as_str()))
        })
        .cloned()
        .ok_or_else(|| "Server entry not found".to_string())?;

    let default_dir = app
        .path()
        .download_dir()
        .ok()
        .or_else(|| app.path().app_data_dir().ok())
        .ok_or_else(|| "servers:exportProfile: could not resolve output directory".to_string())?;
    let default_name = format!(
        "{}-server-profile.zip",
        sanitize_file_name(
            server
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("server")
        )
    );
    let picked = FileDialog::new()
        .set_title("Export Server Profile")
        .add_filter("Zip archive", &["zip"])
        .set_directory(default_dir)
        .set_file_name(&default_name)
        .save_file();
    let Some(target_path) = picked else {
        return Ok(json!({ "ok": false, "canceled": true }));
    };
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent).map_err(into_error)?;
    }

    let mut zip = ZipWriter::new(fs::File::create(&target_path).map_err(into_error)?);
    let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let mods_state: Value = read_json_file(
        &mods_state_path(&app, &safe_id)?,
        json!({ "enabled": {}, "resolved": {} }),
    );
    let packs_state: Value = read_json_file(
        &packs_state_path(&app, &safe_id)?,
        json!({ "enabled": {}, "resolved": {} }),
    );
    let enabled_mods: Vec<String> = mods_state
        .get("enabled")
        .and_then(|v| v.as_object())
        .map(|m| {
            m.iter()
                .filter_map(|(k, v)| {
                    if v.as_bool().unwrap_or(false) {
                        Some(k.clone())
                    } else {
                        None
                    }
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let enabled_packs: Vec<String> = packs_state
        .get("enabled")
        .and_then(|v| v.as_object())
        .map(|m| {
            m.iter()
                .filter_map(|(k, v)| {
                    if v.as_bool().unwrap_or(false) {
                        Some(k.clone())
                    } else {
                        None
                    }
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let profile = json!({
      "schemaVersion": 1,
      "exportedAt": chrono_like_now_iso(),
      "server": {
        "name": server.get("name").cloned().unwrap_or(json!("Server")),
        "address": server.get("address").cloned().unwrap_or(json!("")),
        "notes": server.get("notes").cloned().unwrap_or(Value::Null),
        "source": server.get("source").cloned().unwrap_or(Value::Null),
        "playitTunnelId": server.get("playitTunnelId").cloned().unwrap_or(Value::Null),
        "playitHostname": server.get("playitHostname").cloned().unwrap_or(Value::Null),
        "playitLocalPort": server.get("playitLocalPort").cloned().unwrap_or(Value::Null),
        "playitActive": server.get("playitActive").cloned().unwrap_or(Value::Null),
        "playitAutoLan": server.get("playitAutoLan").cloned().unwrap_or(Value::Null)
      },
      "instance": {
        "mcVersion": inst.get("mcVersion").cloned().unwrap_or(json!("1.21.1")),
        "loader": inst.get("loader").cloned().unwrap_or(json!("fabric")),
        "fabricLoaderVersion": inst.get("fabricLoaderVersion").cloned().unwrap_or(Value::Null),
        "quiltLoaderVersion": inst.get("quiltLoaderVersion").cloned().unwrap_or(Value::Null),
        "forgeVersion": inst.get("forgeVersion").cloned().unwrap_or(Value::Null),
        "neoforgeVersion": inst.get("neoforgeVersion").cloned().unwrap_or(Value::Null),
        "memoryMb": inst.get("memoryMb").cloned().unwrap_or(json!(4096)),
        "jvmArgsOverride": inst.get("jvmArgsOverride").cloned().unwrap_or(Value::Null),
        "instancePreset": inst.get("instancePreset").cloned().unwrap_or(Value::Null)
      },
      "enabledMods": enabled_mods,
      "enabledPacks": enabled_packs
    });
    zip.start_file("server-profile.json", opts)
        .map_err(into_error)?;
    zip.write_all(
        serde_json::to_string_pretty(&profile)
            .map_err(into_error)?
            .as_bytes(),
    )
    .map_err(into_error)?;

    let lock_path = lockfile_path(&app, &safe_id)?;
    if lock_path.exists() {
        let mut bytes = Vec::new();
        fs::File::open(&lock_path)
            .map_err(into_error)?
            .read_to_end(&mut bytes)
            .map_err(into_error)?;
        zip.start_file("instance.lock.json", opts)
            .map_err(into_error)?;
        zip.write_all(&bytes).map_err(into_error)?;
    }

    let cfg_dir = instance_dir(&app, &safe_id)?.join("config");
    if cfg_dir.exists() {
        let mut cfg_files = Vec::new();
        collect_files_recursive(&cfg_dir, &cfg_dir, &mut cfg_files)?;
        for file in cfg_files {
            let rel = file
                .strip_prefix(&cfg_dir)
                .map_err(into_error)?
                .to_string_lossy()
                .replace('\\', "/");
            zip.start_file(format!("config/{rel}"), opts)
                .map_err(into_error)?;
            let mut bytes = Vec::new();
            fs::File::open(&file)
                .map_err(into_error)?
                .read_to_end(&mut bytes)
                .map_err(into_error)?;
            zip.write_all(&bytes).map_err(into_error)?;
        }
    }
    zip.finish().map_err(into_error)?;

    Ok(json!({
      "ok": true,
      "canceled": false,
      "path": target_path.to_string_lossy().to_string()
    }))
}

#[command]
pub fn servers_import_profile(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let picked = FileDialog::new()
        .set_title("Import Server Profile")
        .add_filter("Zip archive", &["zip"])
        .pick_file();
    let Some(zip_path) = picked else {
        return Ok(json!({ "ok": false, "canceled": true }));
    };

    let mut archive =
        ZipArchive::new(fs::File::open(&zip_path).map_err(into_error)?).map_err(into_error)?;
    let mut profile: Value = json!({});
    if let Ok(mut entry) = archive.by_name("server-profile.json") {
        let mut raw = String::new();
        entry.read_to_string(&mut raw).map_err(into_error)?;
        profile = serde_json::from_str(&raw).map_err(into_error)?;
    } else {
        return Err("Import failed: missing server-profile.json".to_string());
    }

    let server = profile.get("server").cloned().unwrap_or_else(|| json!({}));
    let instance_patch = profile
        .get("instance")
        .cloned()
        .unwrap_or_else(|| json!({}));

    let mut patch = json!({});
    for key in [
        "mcVersion",
        "loader",
        "fabricLoaderVersion",
        "quiltLoaderVersion",
        "forgeVersion",
        "neoforgeVersion",
        "memoryMb",
        "jvmArgsOverride",
        "instancePreset",
    ] {
        if let Some(v) = instance_patch.get(key) {
            patch[key] = v.clone();
        }
    }
    let _ = instances_update(app.clone(), safe_id.clone(), patch)?;

    let mut mods_state: Value = read_json_file(
        &mods_state_path(&app, &safe_id)?,
        json!({ "enabled": {}, "resolved": {} }),
    );
    if !mods_state
        .get("enabled")
        .map(|v| v.is_object())
        .unwrap_or(false)
    {
        mods_state["enabled"] = json!({});
    }
    let mut packs_state: Value = read_json_file(
        &packs_state_path(&app, &safe_id)?,
        json!({ "enabled": {}, "resolved": {} }),
    );
    if !packs_state
        .get("enabled")
        .map(|v| v.is_object())
        .unwrap_or(false)
    {
        packs_state["enabled"] = json!({});
    }
    let enabled_mods: Vec<String> = profile
        .get("enabledMods")
        .and_then(|v| v.as_array())
        .map(|rows| {
            rows.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let enabled_packs: Vec<String> = profile
        .get("enabledPacks")
        .and_then(|v| v.as_array())
        .map(|rows| {
            rows.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    if let Some(obj) = mods_state
        .get_mut("enabled")
        .and_then(|v| v.as_object_mut())
    {
        for value in obj.values_mut() {
            *value = json!(false);
        }
        for id in enabled_mods.iter() {
            obj.insert(id.clone(), json!(true));
        }
    }
    if let Some(obj) = packs_state
        .get_mut("enabled")
        .and_then(|v| v.as_object_mut())
    {
        for value in obj.values_mut() {
            *value = json!(false);
        }
        for id in enabled_packs.iter() {
            obj.insert(id.clone(), json!(true));
        }
    }
    write_json_file(&mods_state_path(&app, &safe_id)?, &mods_state)?;
    write_json_file(&packs_state_path(&app, &safe_id)?, &packs_state)?;

    let created_server = servers_upsert(
        app.clone(),
        safe_id.clone(),
        json!({
          "name": server.get("name").cloned().unwrap_or(json!("Imported Server")),
          "address": server.get("address").cloned().unwrap_or(json!("")),
          "notes": server.get("notes").cloned().unwrap_or(Value::Null),
          "source": server.get("source").cloned().unwrap_or(Value::Null),
          "playitTunnelId": server.get("playitTunnelId").cloned().unwrap_or(Value::Null),
          "playitHostname": server.get("playitHostname").cloned().unwrap_or(Value::Null),
          "playitLocalPort": server.get("playitLocalPort").cloned().unwrap_or(Value::Null),
          "playitActive": server.get("playitActive").cloned().unwrap_or(Value::Null),
          "playitAutoLan": server.get("playitAutoLan").cloned().unwrap_or(Value::Null)
        }),
    )?;
    if let Some(server_id) = created_server.get("id").and_then(|v| v.as_str()) {
        let _ = servers_set_preferred(app.clone(), safe_id.clone(), Some(server_id.to_string()))?;
    }

    let cfg_root = instance_dir(&app, &safe_id)?.join("config");
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(into_error)?;
        if !entry.is_file() {
            continue;
        }
        let name = entry.name().to_string();
        if !name.starts_with("config/") {
            continue;
        }
        let rel = &name["config/".len()..];
        if !is_safe_relative_archive_path(rel) {
            continue;
        }
        let target = cfg_root.join(rel);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut out = fs::File::create(&target).map_err(into_error)?;
        std::io::copy(&mut entry, &mut out).map_err(into_error)?;
    }

    Ok(json!({
      "ok": true,
      "canceled": false,
      "result": {
        "server": created_server,
        "applied": {
          "mcVersion": instance_patch.get("mcVersion").cloned().unwrap_or(Value::Null),
          "loader": instance_patch.get("loader").cloned().unwrap_or(Value::Null),
          "fabricLoaderVersion": instance_patch.get("fabricLoaderVersion").cloned().unwrap_or(Value::Null),
          "quiltLoaderVersion": instance_patch.get("quiltLoaderVersion").cloned().unwrap_or(Value::Null),
          "forgeVersion": instance_patch.get("forgeVersion").cloned().unwrap_or(Value::Null),
          "neoforgeVersion": instance_patch.get("neoforgeVersion").cloned().unwrap_or(Value::Null),
          "enabledMods": enabled_mods.len(),
          "enabledPacks": enabled_packs.len()
        }
      }
    }))
}

#[derive(Debug, Deserialize)]
struct LoaderMetaEntry {
    version: String,
    stable: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct FabricLoaderRow {
    loader: LoaderMetaEntry,
}

#[derive(Debug, Deserialize)]
struct QuiltLoaderMeta {
    version: Option<String>,
    stable: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct QuiltLoaderRow {
    loader: Option<QuiltLoaderMeta>,
}

#[derive(Debug, Deserialize)]
struct ModrinthVersionFile {
    url: String,
    primary: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct ModrinthVersion {
    id: String,
    name: String,
    version_number: String,
    game_versions: Vec<String>,
    loaders: Vec<String>,
    files: Vec<ModrinthVersionFile>,
}

#[derive(Debug, Deserialize)]
struct MrpackFileEntry {
    path: String,
    downloads: Vec<String>,
    // The .mrpack format requires sha1 and sha512 for every file.
    #[serde(default)]
    hashes: HashMap<String, String>,
    #[serde(rename = "fileSize", default)]
    file_size: Option<u64>,
}

impl MrpackFileEntry {
    fn expected(&self) -> Expected {
        Expected::new(
            self.hashes.get("sha1").map(|s| s.as_str()),
            self.hashes.get("sha512").map(|s| s.as_str()),
            self.file_size,
        )
    }
}

// Downloads one file listed in a Modrinth pack index, verifying its hashes and
// trying each listed mirror in turn.
async fn download_mrpack_file(client: &reqwest::Client, f: &MrpackFileEntry, out: &Path) -> AppResult<()> {
    let urls: Vec<String> = f
        .downloads
        .iter()
        .map(|u| u.trim().to_string())
        .filter(|u| u.starts_with("https://"))
        .collect();
    if urls.is_empty() {
        return Err(format!("modpack file {} has no https download URL", f.path));
    }
    download::download_verified(client, &urls, out, &f.expected(), MODRINTH_USER_AGENT)
        .await
        .map_err(|err| format!("modpack file {} failed to download or verify ({err})", f.path))
}

#[derive(Debug, Deserialize)]
struct MrpackIndex {
    files: Vec<MrpackFileEntry>,
    #[serde(default)]
    dependencies: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
struct MojangManifestVersion {
    id: String,
    url: String,
}

#[derive(Debug, Deserialize)]
struct MojangVersionManifest {
    versions: Vec<MojangManifestVersion>,
}

fn parse_maven_versions(xml: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = xml;
    while let Some(start) = rest.find("<version>") {
        let after = &rest[start + "<version>".len()..];
        let Some(end) = after.find("</version>") else {
            break;
        };
        let value = after[..end].trim();
        if !value.is_empty() {
            out.push(value.to_string());
        }
        rest = &after[end + "</version>".len()..];
    }
    out.sort();
    out.dedup();
    out
}

fn compare_version_desc(a: &str, b: &str) -> std::cmp::Ordering {
    fn score(v: &str) -> Vec<i64> {
        let mut nums = Vec::new();
        let mut cur = String::new();
        for ch in v.chars() {
            if ch.is_ascii_digit() {
                cur.push(ch);
            } else if !cur.is_empty() {
                nums.push(cur.parse::<i64>().unwrap_or(0));
                cur.clear();
            }
        }
        if !cur.is_empty() {
            nums.push(cur.parse::<i64>().unwrap_or(0));
        }
        nums
    }

    let sa = score(a);
    let sb = score(b);
    let n = sa.len().max(sb.len());
    for i in 0..n {
        let da = *sa.get(i).unwrap_or(&0);
        let db = *sb.get(i).unwrap_or(&0);
        if da != db {
            return db.cmp(&da);
        }
    }
    b.cmp(a)
}

#[command]
pub async fn loader_pick_version(loader: String, mc_version: String) -> AppResult<Option<String>> {
    let loader_norm = loader.trim().to_ascii_lowercase();
    let mc = mc_version.trim().to_string();
    if mc.is_empty() {
        return Err("loader:pickVersion: mcVersion missing".to_string());
    }

    if loader_norm == "vanilla" {
        return Ok(None);
    }

    let client = reqwest::Client::new();

    if loader_norm == "fabric" {
        let url = format!(
            "https://meta.fabricmc.net/v2/versions/loader/{}",
            urlencoding::encode(&mc)
        );
        let rows = client
            .get(url)
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json::<Vec<FabricLoaderRow>>()
            .await
            .map_err(into_error)?;
        let stable = rows
            .iter()
            .find(|x| x.loader.stable.unwrap_or(false))
            .map(|x| x.loader.version.clone());
        let chosen = stable.or_else(|| rows.first().map(|x| x.loader.version.clone()));
        return chosen
            .map(Some)
            .ok_or_else(|| format!("No Fabric loaders found for Minecraft {mc}"));
    }

    if loader_norm == "quilt" {
        let url = format!(
            "https://meta.quiltmc.org/v3/versions/loader/{}",
            urlencoding::encode(&mc)
        );
        let rows = client
            .get(url)
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json::<Vec<QuiltLoaderRow>>()
            .await
            .map_err(into_error)?;

        let stable = rows.iter().find_map(|row| {
            let loader = row.loader.as_ref()?;
            if loader.stable.unwrap_or(false) {
                loader.version.clone()
            } else {
                None
            }
        });
        let fallback = rows
            .iter()
            .find_map(|row| row.loader.as_ref()?.version.clone());
        let chosen = stable.or(fallback);
        return chosen
            .map(Some)
            .ok_or_else(|| format!("No Quilt loaders found for Minecraft {mc}"));
    }

    if loader_norm == "forge" {
        let xml = client
            .get("https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml")
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .text()
            .await
            .map_err(into_error)?;
        let mut filtered: Vec<String> = parse_maven_versions(&xml)
            .into_iter()
            .filter(|v| v.starts_with(&format!("{mc}-")))
            .collect();
        filtered.sort_by(|a, b| compare_version_desc(a, b));
        return filtered
            .first()
            .cloned()
            .map(Some)
            .ok_or_else(|| format!("No Forge versions found for Minecraft {mc}"));
    }

    if loader_norm == "neoforge" {
        let xml = client
            .get("https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml")
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .text()
            .await
            .map_err(into_error)?;
        let all = parse_maven_versions(&xml);
        let mc_compact = mc.strip_prefix("1.").unwrap_or(mc.as_str()).to_string();
        let mut preferred: Vec<String> = all
            .iter()
            .filter(|v| v.starts_with(&format!("{mc_compact}.")))
            .cloned()
            .collect();
        let mut chosen_pool = if preferred.is_empty() {
            all
        } else {
            preferred.sort_by(|a, b| compare_version_desc(a, b));
            preferred
        };
        chosen_pool.sort_by(|a, b| compare_version_desc(a, b));
        return chosen_pool
            .first()
            .cloned()
            .map(Some)
            .ok_or_else(|| format!("No NeoForge versions found for Minecraft {mc}"));
    }

    Err(format!(
        "loader:pickVersion: unsupported loader {loader_norm}"
    ))
}

#[command]
pub async fn loader_install(
    app: tauri::AppHandle,
    instance_id: String,
    mc_version: String,
    loader: String,
    loader_version: Option<String>,
) -> AppResult<Value> {
    let _safe_id = validate_id(&instance_id)?;
    let mc = mc_version.trim().to_string();
    if mc.is_empty() {
        return Err("loader:install: mcVersion missing".to_string());
    }
    let loader_norm = loader.trim().to_ascii_lowercase();
    if loader_norm.is_empty() {
        return Err("loader:install: loader missing".to_string());
    }

    let resolved = if let Some(v) = loader_version {
        let t = v.trim().to_string();
        if t.is_empty() {
            loader_pick_version(loader_norm.clone(), mc.clone()).await?
        } else {
            Some(t)
        }
    } else {
        loader_pick_version(loader_norm.clone(), mc.clone()).await?
    };

    if loader_norm == "vanilla" {
        let _ = vanilla_install(app.clone(), mc.clone()).await?;
        return Ok(json!({
          "loaderVersion": Value::Null,
          "installed": true
        }));
    }

    if loader_norm == "fabric" {
        let version = resolved
            .clone()
            .ok_or_else(|| "loader:install: could not resolve Fabric loader version".to_string())?;
        let _ = fabric_install(
            app.clone(),
            instance_id.clone(),
            mc.clone(),
            version.clone(),
        )
        .await?;
        return Ok(json!({
          "loaderVersion": version,
          "installed": true
        }));
    }

    if loader_norm == "quilt" {
        let version = resolved
            .clone()
            .ok_or_else(|| "loader:install: could not resolve Quilt loader version".to_string())?;
        let _ = vanilla_install(app.clone(), mc.clone()).await?;
        let profile: Value = reqwest::Client::new()
            .get(format!(
                "https://meta.quiltmc.org/v3/versions/loader/{}/{}/profile/json",
                urlencoding::encode(&mc),
                urlencoding::encode(&version)
            ))
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;

        let quilt_id = format!("quilt-loader-{version}-{mc}");
        let vdir = versions_root(&app)?.join(&quilt_id);
        fs::create_dir_all(&vdir).map_err(into_error)?;
        let out_json = vdir.join(format!("{quilt_id}.json"));
        let mut final_profile = profile.clone();
        final_profile["id"] = json!(quilt_id.clone());
        final_profile["inheritsFrom"] = json!(mc.clone());
        final_profile["jar"] = json!(mc.clone());
        final_profile["type"] = json!("release");
        download::write_atomic(
            &out_json,
            serde_json::to_string_pretty(&final_profile).map_err(into_error)?.as_bytes(),
        )?;

        let vanilla_jar = versions_root(&app)?.join(&mc).join(format!("{mc}.jar"));
        let out_jar = vdir.join(format!("{quilt_id}.jar"));
        if vanilla_jar.exists() {
            fs::copy(vanilla_jar, out_jar).map_err(into_error)?;
        }

        if let Some(libs) = final_profile.get("libraries").and_then(|v| v.as_array()) {
            for lib in libs {
                let path = lib
                    .get("downloads")
                    .and_then(|v| v.get("artifact"))
                    .and_then(|v| v.get("path"))
                    .and_then(|v| v.as_str());
                let url = lib
                    .get("downloads")
                    .and_then(|v| v.get("artifact"))
                    .and_then(|v| v.get("url"))
                    .and_then(|v| v.as_str());
                let (Some(p), Some(u)) = (path, url) else {
                    continue;
                };
                let target = libraries_root(&app)?.join(p);
                let exp = Expected::from_mojang(lib.get("downloads").and_then(|v| v.get("artifact")));
                if download::file_matches(&target, &exp) {
                    continue;
                }
                if let Some(parent) = target.parent() {
                    fs::create_dir_all(parent).map_err(into_error)?;
                }
                let bytes = reqwest::Client::new()
                    .get(u)
                    .header("user-agent", MODRINTH_USER_AGENT)
                    .send()
                    .await
                    .map_err(into_error)?
                    .error_for_status()
                    .map_err(into_error)?
                    .bytes()
                    .await
                    .map_err(into_error)?;
                download::write_verified(&target, &bytes, &exp)?;
            }
        }

        return Ok(json!({
          "loaderVersion": version,
          "installed": true
        }));
    }

    // Forge/NeoForge current Phase 5 behavior: resolve version + prefetch installer.
    if (loader_norm == "forge" || loader_norm == "neoforge") && resolved.is_some() {
        let version = resolved.clone().unwrap_or_default();
        let mut version_candidates: Vec<String> = vec![version.clone()];
        if loader_norm == "forge" && !mc.is_empty() {
            // Modrinth dependencies for Forge are often short form (e.g. 11.15.1.2318),
            // while installer maven coordinates may require legacy full forms for old MC.
            if !version.starts_with(&(mc.clone() + "-")) {
                version_candidates.push(format!("{mc}-{version}"));
                version_candidates.push(format!("{mc}-{version}-{mc}"));
            } else if !version.ends_with(&(String::from("-") + &mc)) {
                version_candidates.push(format!("{version}-{mc}"));
            }
        }
        version_candidates.retain(|v| !v.trim().is_empty());
        {
            let mut seen = HashSet::new();
            version_candidates.retain(|v| seen.insert(v.clone()));
        }

        let base_dir = app
            .path()
            .app_data_dir()
            .map_err(into_error)?
            .join("data")
            .join("loaders")
            .join(&loader_norm);
        fs::create_dir_all(&base_dir).map_err(into_error)?;

        let client = reqwest::Client::new();
        let mut selected: Option<(String, PathBuf)> = None;
        let mut last_error = String::new();
        for candidate in version_candidates {
            let (url, file_name) = if loader_norm == "forge" {
                (
                    format!(
            "https://maven.minecraftforge.net/net/minecraftforge/forge/{0}/forge-{0}-installer.jar",
            urlencoding::encode(&candidate)
          ),
                    format!("forge-{candidate}-installer.jar"),
                )
            } else {
                (
          format!(
            "https://maven.neoforged.net/releases/net/neoforged/neoforge/{0}/neoforge-{0}-installer.jar",
            urlencoding::encode(&candidate)
          ),
          format!("neoforge-{candidate}-installer.jar"),
        )
            };
            let out_dir = base_dir.join(&candidate);
            fs::create_dir_all(&out_dir).map_err(into_error)?;
            let out_file = out_dir.join(file_name);
            let already_ok =
                out_file.exists() && fs::metadata(&out_file).map_err(into_error)?.len() > 0;
            if already_ok {
                selected = Some((candidate, out_file));
                break;
            }
            let resp = client
                .get(url)
                .header("user-agent", MODRINTH_USER_AGENT)
                .send()
                .await
                .map_err(into_error)?;
            if !resp.status().is_success() {
                last_error = format!("HTTP {} while fetching installer", resp.status());
                continue;
            }
            let bytes = resp.bytes().await.map_err(into_error)?;
            if bytes.is_empty() {
                last_error = "empty installer response".to_string();
                continue;
            }
            download::write_atomic(&out_file, &bytes)?;
            selected = Some((candidate, out_file));
            break;
        }

        let (selected_version, out_file) = selected.ok_or_else(|| {
      if last_error.is_empty() {
        format!("loader:install: failed to resolve downloadable {loader_norm} installer for {version}")
      } else {
        format!("loader:install: failed to resolve downloadable {loader_norm} installer for {version}: {last_error}")
      }
    })?;
        return Ok(json!({
          "loaderVersion": selected_version,
          "installerPath": out_file.to_string_lossy().to_string()
        }));
    }

    Ok(json!({ "loaderVersion": resolved }))
}

#[command]
pub fn mods_validate(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let _inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;

    // Phase 4 baseline validator: keep flow unblocked with a stable payload shape.
    // Deeper mod graph/dependency validation is ported in a later phase.
    Ok(json!({
      "summary": "no-issues",
      "issues": []
    }))
}

#[command]
pub fn mods_list(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let _inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let state_path = mods_state_path(&app, &safe_id)?;
    let state: Value = read_json_file(
        &state_path,
        json!({
          "enabled": {},
          "resolved": {}
        }),
    );

    let enabled_obj = state
        .get("enabled")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let resolved_obj = state
        .get("resolved")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    let mut keys = BTreeSet::<String>::new();
    for (id, _, _, _) in MOD_CATALOG {
        keys.insert(id.to_string());
    }
    for k in enabled_obj.keys() {
        keys.insert(k.clone());
    }
    for k in resolved_obj.keys() {
        keys.insert(k.clone());
    }

    let mut mods = Vec::new();
    for id in keys {
        let cat = MOD_CATALOG.iter().find(|x| x.0 == id);
        let resolved = resolved_obj.get(&id).cloned().unwrap_or(Value::Null);
        let required = cat.map(|x| x.2).unwrap_or(false);
        let enabled = enabled_obj
            .get(&id)
            .and_then(|v| v.as_bool())
            .unwrap_or_else(|| {
                resolved
                    .get("enabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false)
                    || required
            });
        let status = resolved
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("unavailable")
            .to_string();
        let display_name = cat.map(|x| x.1.to_string()).unwrap_or_else(|| {
            id.split('-')
                .filter(|p| !p.is_empty())
                .map(|p| {
                    let mut chars = p.chars();
                    match chars.next() {
                        Some(first) => first.to_ascii_uppercase().to_string() + chars.as_str(),
                        None => String::new(),
                    }
                })
                .collect::<Vec<_>>()
                .join(" ")
        });

        mods.push(json!({
          "id": id,
          "name": display_name,
          "required": required,
          "enabled": enabled,
          "status": status,
          "resolved": if resolved.is_null() { json!({}) } else { resolved }
        }));
    }

    Ok(json!({
      "mods": mods,
      "updatedAt": now_ms()
    }))
}

fn managed_file_name(id: &str, upstream: &str, enabled: bool) -> String {
    let safe = upstream
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    if enabled {
        format!("{id}__{safe}")
    } else {
        format!("{id}__{safe}.disabled")
    }
}

fn clear_prefixed_files(dir: &Path, id: &str, ext: &str) -> AppResult<()> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.starts_with(&format!("{id}__")) {
            continue;
        }
        let lower = file_name.to_ascii_lowercase();
        if lower.ends_with(ext) || lower.ends_with(&format!("{ext}.disabled")) {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}

fn toggle_prefixed_enabled(dir: &Path, id: &str, ext: &str, enabled: bool) -> AppResult<()> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.starts_with(&format!("{id}__")) {
            continue;
        }
        let lower = file_name.to_ascii_lowercase();
        if enabled && lower.ends_with(&format!("{ext}.disabled")) {
            let next = path.with_file_name(file_name.trim_end_matches(".disabled"));
            let _ = fs::rename(&path, next);
        }
        if !enabled && lower.ends_with(ext) {
            let next = path.with_file_name(format!("{file_name}.disabled"));
            let _ = fs::rename(path, next);
        }
    }
    Ok(())
}

fn managed_dependency_file_name(project_id: &str, upstream: &str) -> String {
    let safe_project = project_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    let safe_upstream = upstream
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    format!("dep__{safe_project}__{safe_upstream}")
}

fn clear_dependency_files_for_project(dir: &Path, project_id: &str) -> AppResult<()> {
    if !dir.exists() {
        return Ok(());
    }
    let safe_project = project_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    let prefix = format!("dep__{safe_project}__");
    for entry in fs::read_dir(dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.starts_with(&prefix) {
            continue;
        }
        let lower = file_name.to_ascii_lowercase();
        if lower.ends_with(".jar") || lower.ends_with(".jar.disabled") {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}

fn clear_all_dependency_files(dir: &Path) -> AppResult<()> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.starts_with("dep__") {
            continue;
        }
        let lower = file_name.to_ascii_lowercase();
        if lower.ends_with(".jar") || lower.ends_with(".jar.disabled") {
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}

async fn resolve_latest_modrinth(
    client: &reqwest::Client,
    project_id: &str,
    mc_version: &str,
    loader: Option<&str>,
) -> AppResult<Option<Value>> {
    let versions_url = modrinth_versions_endpoint(project_id, Some(mc_version), loader)?;
    let versions: Vec<Value> = modrinth_get_json(client, &versions_url).await?;

    for v in versions {
        let game_versions = v
            .get("game_versions")
            .and_then(|x| x.as_array())
            .cloned()
            .unwrap_or_default();
        let has_mc = game_versions.iter().any(|x| x.as_str() == Some(mc_version));
        if !has_mc {
            continue;
        }
        if let Some(loader_id) = loader {
            let loaders = v
                .get("loaders")
                .and_then(|x| x.as_array())
                .cloned()
                .unwrap_or_default();
            let loader_match = if loader_id == "quilt" {
                // Quilt commonly consumes Fabric mods; accept either label.
                loaders
                    .iter()
                    .any(|x| matches!(x.as_str(), Some("quilt" | "fabric")))
            } else {
                loaders.iter().any(|x| x.as_str() == Some(loader_id))
            };
            if !loader_match {
                continue;
            }
        }
        let files = v
            .get("files")
            .and_then(|x| x.as_array())
            .cloned()
            .unwrap_or_default();
        if files.is_empty() {
            continue;
        }
        let picked = files
            .iter()
            .find(|f| f.get("primary").and_then(|x| x.as_bool()) == Some(true))
            .cloned()
            .unwrap_or_else(|| files[0].clone());
        let url = picked
            .get("url")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        let file_name = picked
            .get("filename")
            .and_then(|x| x.as_str())
            .unwrap_or("file.bin")
            .to_string();
        if url.trim().is_empty() {
            continue;
        }
        let sha1 = picked
            .get("hashes")
            .and_then(|h| h.get("sha1"))
            .and_then(|x| x.as_str())
            .map(str::to_string);
        let sha512 = picked
            .get("hashes")
            .and_then(|h| h.get("sha512"))
            .and_then(|x| x.as_str())
            .map(str::to_string);
        let mut required_project_ids = Vec::<String>::new();
        for dep in v
            .get("dependencies")
            .and_then(|x| x.as_array())
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .filter(|d| d.get("dependency_type").and_then(|x| x.as_str()) == Some("required"))
        {
            if let Some(pid) = dep
                .get("project_id")
                .and_then(|x| x.as_str())
                .map(str::trim)
                .filter(|x| !x.is_empty())
            {
                required_project_ids.push(pid.to_string());
                continue;
            }
            // Some Modrinth dependencies only provide version_id; resolve it to project_id.
            if let Some(vid) = dep
                .get("version_id")
                .and_then(|x| x.as_str())
                .map(str::trim)
                .filter(|x| !x.is_empty())
            {
                let version_meta: Value = modrinth_get_json(
                    client,
                    &format!(
                        "https://api.modrinth.com/v2/version/{}",
                        urlencoding::encode(vid)
                    ),
                )
                .await?;
                if let Some(pid) = version_meta
                    .get("project_id")
                    .and_then(|x| x.as_str())
                    .map(str::trim)
                    .filter(|x| !x.is_empty())
                {
                    required_project_ids.push(pid.to_string());
                }
            }
        }
        required_project_ids.sort();
        required_project_ids.dedup();

        return Ok(Some(json!({
          "projectId": project_id,
          "versionId": v.get("id").and_then(|x| x.as_str()).unwrap_or(""),
          "versionName": v.get("version_number").and_then(|x| x.as_str()).unwrap_or("unknown"),
          "changelog": v.get("changelog").and_then(|x| x.as_str()).unwrap_or(""),
          "fileName": file_name,
          "url": url,
          "sha1": sha1,
          "sha512": sha512,
          "requiredProjectIds": required_project_ids
        })));
    }
    Ok(None)
}

async fn install_required_project_dependency(
    client: &reqwest::Client,
    project_id: &str,
    mc_version: &str,
    loader_filter: Option<&str>,
    mods_dir: &Path,
    cache_dir: &Path,
) -> AppResult<Vec<String>> {
    let Some(r) = resolve_latest_modrinth(client, project_id, mc_version, loader_filter).await?
    else {
        return Ok(Vec::new());
    };
    let url = r.get("url").and_then(|x| x.as_str()).unwrap_or("");
    let file_name = r
        .get("fileName")
        .and_then(|x| x.as_str())
        .unwrap_or("dependency.jar");
    let sha1 = r.get("sha1").and_then(|x| x.as_str()).unwrap_or(file_name);
    let cache_name = format!("dep-{}-{}.jar", project_id, sha1);
    let cache_path = cache_dir.join(cache_name);
    // The cache is shared by every instance; a bad cached file must be replaced, not reused.
    let exp = Expected::from_modrinth(Some(&r));
    if !download::file_matches(&cache_path, &exp) {
        let bytes = client
            .get(url)
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .bytes()
            .await
            .map_err(into_error)?;
        download::write_verified(&cache_path, &bytes, &exp)?;
    }
    clear_dependency_files_for_project(mods_dir, project_id)?;
    let placed_name = managed_dependency_file_name(project_id, file_name);
    let placed_path = mods_dir.join(placed_name);
    fs::copy(&cache_path, &placed_path).map_err(into_error)?;
    Ok(r.get("requiredProjectIds")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|v| v.as_str().map(str::to_string))
        .collect::<Vec<_>>())
}

fn instance_mc_and_loader(inst: &Value, mc_version: Option<String>) -> (String, String) {
    let mc = mc_version
        .and_then(|x| if x.trim().is_empty() { None } else { Some(x) })
        .unwrap_or_else(|| {
            inst.get("mcVersion")
                .and_then(|x| x.as_str())
                .unwrap_or("1.21.1")
                .to_string()
        });
    let loader = inst
        .get("loader")
        .and_then(|x| x.as_str())
        .unwrap_or("fabric")
        .to_string();
    (mc, loader)
}

async fn mods_refresh_internal(
    app: &tauri::AppHandle,
    safe_id: &str,
    mc_version: String,
    loader: String,
    selected: Option<HashSet<String>>,
) -> AppResult<Value> {
    let state_path = mods_state_path(app, safe_id)?;
    let mut state: Value = read_json_file(
        &state_path,
        json!({
          "enabled": {},
          "resolved": {}
        }),
    );
    if !state.get("enabled").map(|v| v.is_object()).unwrap_or(false) {
        state["enabled"] = json!({});
    }
    if !state
        .get("resolved")
        .map(|v| v.is_object())
        .unwrap_or(false)
    {
        state["resolved"] = json!({});
    }
    let enabled_obj = state
        .get("enabled")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let mut next_enabled = serde_json::Map::<String, Value>::new();
    let mut resolved_obj = state
        .get("resolved")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    let mods_dir = instance_dir(app, safe_id)?.join("mods");
    fs::create_dir_all(&mods_dir).map_err(into_error)?;
    let cache_dir = app_data_root(app)?.join("data").join("cache").join("mods");
    fs::create_dir_all(&cache_dir).map_err(into_error)?;
    if selected.is_none() {
        // Rebuild dependency jars on full refresh to keep them aligned with selected versions.
        clear_all_dependency_files(&mods_dir)?;
    }
    let client = reqwest::Client::new();
    let loader_norm = loader.trim().to_ascii_lowercase();
    let loader_filter = match loader_norm.as_str() {
        "fabric" | "quilt" | "forge" | "neoforge" => Some(loader_norm.as_str()),
        _ => None,
    };
    let mut dependency_queue = Vec::<String>::new();
    let mut dependency_seen = HashSet::<String>::new();

    for (id, _name, required, project_id) in MOD_CATALOG {
        let in_scope = selected.as_ref().map(|s| s.contains(id)).unwrap_or(true);
        let enabled = required
            || enabled_obj
                .get(id)
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
        next_enabled.insert(id.to_string(), json!(enabled));
        if !in_scope {
            continue;
        }
        if !enabled {
            clear_prefixed_files(&mods_dir, id, ".jar")?;
            resolved_obj.insert(
                id.to_string(),
                json!({
                  "catalogId": id,
                  "enabled": false,
                  "status": "unavailable",
                  "mcVersion": mc_version,
                  "loader": loader_norm,
                  "lastCheckedAt": now_ms()
                }),
            );
            continue;
        }

        let Some(r) =
            resolve_latest_modrinth(&client, project_id, &mc_version, loader_filter).await?
        else {
            clear_prefixed_files(&mods_dir, id, ".jar")?;
            resolved_obj.insert(
                id.to_string(),
                json!({
                  "catalogId": id,
                  "enabled": false,
                  "status": "unavailable",
                  "mcVersion": mc_version,
                  "loader": loader_norm,
                  "lastCheckedAt": now_ms()
                }),
            );
            continue;
        };

        let url = r.get("url").and_then(|x| x.as_str()).unwrap_or("");
        let file_name = r
            .get("fileName")
            .and_then(|x| x.as_str())
            .unwrap_or("mod.jar");
        let cache_name = format!(
            "{}-{}.jar",
            id,
            r.get("sha1").and_then(|x| x.as_str()).unwrap_or(file_name)
        );
        let cache_path = cache_dir.join(cache_name);
        // The cache is shared by every instance; a bad cached file must be replaced, not reused.
        let exp = Expected::from_modrinth(Some(&r));
        if !download::file_matches(&cache_path, &exp) {
            let bytes = client
                .get(url)
                .header("user-agent", MODRINTH_USER_AGENT)
                .send()
                .await
                .map_err(into_error)?
                .error_for_status()
                .map_err(into_error)?
                .bytes()
                .await
                .map_err(into_error)?;
            download::write_verified(&cache_path, &bytes, &exp)?;
        }
        clear_prefixed_files(&mods_dir, id, ".jar")?;
        let placed_name = managed_file_name(id, file_name, true);
        let placed_path = mods_dir.join(&placed_name);
        fs::copy(&cache_path, &placed_path).map_err(into_error)?;
        resolved_obj.insert(
      id.to_string(),
      json!({
        "catalogId": id,
        "enabled": true,
        "status": "ok",
        "mcVersion": mc_version,
        "loader": loader_norm,
        "versionName": r.get("versionName").cloned().unwrap_or(Value::Null),
        "upstreamFileName": file_name,
        "fileName": placed_name,
        "downloadUrl": url,
        "sha1": r.get("sha1").cloned().unwrap_or(Value::Null),
        "sha512": r.get("sha512").cloned().unwrap_or(Value::Null),
        "requiredProjectIds": r.get("requiredProjectIds").cloned().unwrap_or_else(|| json!([])),
        "lastCheckedAt": now_ms()
      }),
    );
        dependency_queue.extend(
            r.get("requiredProjectIds")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .filter_map(|v| v.as_str().map(str::to_string)),
        );
    }

    while let Some(project_id) = dependency_queue.pop() {
        let project_id = project_id.trim().to_string();
        if project_id.is_empty() || !dependency_seen.insert(project_id.clone()) {
            continue;
        }
        let next = install_required_project_dependency(
            &client,
            &project_id,
            &mc_version,
            loader_filter,
            &mods_dir,
            &cache_dir,
        )
        .await?;
        if !next.is_empty() {
            dependency_queue.extend(next);
        }
    }

    state["enabled"] = Value::Object(next_enabled);
    state["resolved"] = Value::Object(resolved_obj);
    write_json_file(&state_path, &state)?;
    mods_list(app.clone(), safe_id.to_string())
}

#[command]
pub fn mods_set_enabled(
    app: tauri::AppHandle,
    instance_id: String,
    mod_id: String,
    enabled: bool,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let _inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let id = mod_id.trim().to_string();
    if id.is_empty() {
        return Err("modsSetEnabled: modId missing".to_string());
    }
    let state_path = mods_state_path(&app, &safe_id)?;
    let mut state: Value = read_json_file(
        &state_path,
        json!({
          "enabled": {},
          "resolved": {}
        }),
    );
    if !state.get("enabled").map(|v| v.is_object()).unwrap_or(false) {
        state["enabled"] = json!({});
    }
    let required = MOD_CATALOG
        .iter()
        .find(|x| x.0 == id)
        .map(|x| x.2)
        .unwrap_or(false);
    let target_enabled = if required { true } else { enabled };
    state["enabled"][&id] = json!(target_enabled);
    if let Some(resolved_obj) = state.get_mut("resolved").and_then(|v| v.as_object_mut()) {
        if let Some(entry) = resolved_obj.get_mut(&id).and_then(|v| v.as_object_mut()) {
            entry.insert("enabled".to_string(), json!(target_enabled));
            entry.insert("lastCheckedAt".to_string(), json!(now_ms()));
        }
    }
    write_json_file(&state_path, &state)?;

    let mods_dir = instance_dir(&app, &safe_id)?.join("mods");
    fs::create_dir_all(&mods_dir).map_err(into_error)?;
    // Keep managed files deterministic (single visible state file per catalog id).
    let mut found_managed_file = false;
    if mods_dir.exists() {
        for entry in fs::read_dir(&mods_dir).map_err(into_error)? {
            let entry = entry.map_err(into_error)?;
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with(&format!("{id}__")) {
                found_managed_file = true;
            }
        }
    }

    toggle_prefixed_enabled(&mods_dir, &id, ".jar", target_enabled)?;

    // If enabling and no managed file exists in /mods yet, restore from cache when possible.
    if target_enabled && !found_managed_file {
        let resolved = state
            .get("resolved")
            .and_then(|v| v.get(&id))
            .cloned()
            .unwrap_or(Value::Null);
        let upstream = resolved
            .get("upstreamFileName")
            .and_then(|v| v.as_str())
            .or_else(|| resolved.get("fileName").and_then(|v| v.as_str()))
            .unwrap_or("mod.jar")
            .trim_end_matches(".disabled")
            .to_string();
        let sha1 = resolved.get("sha1").and_then(|v| v.as_str()).unwrap_or("");
        if !upstream.is_empty() {
            let cache_dir = app_data_root(&app)?.join("data").join("cache").join("mods");
            let cache_name = format!(
                "{}-{}.jar",
                id,
                if sha1.is_empty() { &upstream } else { sha1 }
            );
            let cache_path = cache_dir.join(cache_name);
            if cache_path.exists() && fs::metadata(&cache_path).map_err(into_error)?.len() > 0 {
                clear_prefixed_files(&mods_dir, &id, ".jar")?;
                let placed_name = managed_file_name(&id, &upstream, true);
                let placed_path = mods_dir.join(placed_name.clone());
                fs::copy(&cache_path, &placed_path).map_err(into_error)?;
                if let Some(resolved_obj) =
                    state.get_mut("resolved").and_then(|v| v.as_object_mut())
                {
                    if let Some(entry) = resolved_obj.get_mut(&id).and_then(|v| v.as_object_mut()) {
                        entry.insert("fileName".to_string(), json!(placed_name));
                    }
                }
                write_json_file(&state_path, &state)?;
            }
        }
    }

    Ok(json!(true))
}

#[command]
pub async fn mods_refresh(
    app: tauri::AppHandle,
    instance_id: String,
    mc_version: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let (mc, loader) = instance_mc_and_loader(inst, mc_version);
    mods_refresh_internal(&app, &safe_id, mc, loader, None).await
}

#[command]
pub async fn mods_plan_refresh(
    app: tauri::AppHandle,
    instance_id: String,
    mc_version: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let (mc, loader) = instance_mc_and_loader(inst, mc_version);
    let loader_norm = loader.trim().to_ascii_lowercase();
    let loader_filter = match loader_norm.as_str() {
        "fabric" | "quilt" | "forge" | "neoforge" => Some(loader_norm.as_str()),
        _ => None,
    };
    let state_path = mods_state_path(&app, &safe_id)?;
    let state: Value = read_json_file(
        &state_path,
        json!({
          "enabled": {},
          "resolved": {}
        }),
    );
    let enabled_obj = state
        .get("enabled")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let resolved_obj = state
        .get("resolved")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let client = reqwest::Client::new();
    let mut updates = Vec::<Value>::new();
    let mut blocked = Vec::<Value>::new();
    for (id, name, required, project_id) in MOD_CATALOG {
        let enabled = required
            || enabled_obj
                .get(id)
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
        if !enabled {
            continue;
        }
        let current = resolved_obj.get(id).cloned().unwrap_or(Value::Null);
        match resolve_latest_modrinth(&client, project_id, &mc, loader_filter).await? {
            Some(latest) => {
                let from = current
                    .get("versionName")
                    .and_then(|x| x.as_str())
                    .unwrap_or("");
                let to = latest
                    .get("versionName")
                    .and_then(|x| x.as_str())
                    .unwrap_or("");
                if from != to {
                    updates.push(json!({
                      "id": id,
                      "name": name,
                      "severity": "safe",
                      "fromVersion": if from.is_empty() { Value::Null } else { json!(from) },
                      "toVersion": if to.is_empty() { Value::Null } else { json!(to) },
                      "changelog": latest.get("changelog").cloned().unwrap_or_else(|| json!("")),
                      "dependencyAdded": [],
                      "dependencyRemoved": [],
                      "reason": "Compatible update available"
                    }));
                }
            }
            None => blocked.push(json!({
              "id": id,
              "name": name,
              "reason": format!("No compatible {loader_norm} build found for Minecraft {mc}.")
            })),
        }
    }
    Ok(json!({
      "checkedAt": now_ms(),
      "updates": updates,
      "blocked": blocked,
      "counts": {
        "safe": updates.len(),
        "caution": 0,
        "breaking": 0
      }
    }))
}

#[command]
pub async fn mods_refresh_selected(
    app: tauri::AppHandle,
    instance_id: String,
    mc_version: String,
    selected_ids: Vec<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let (mc, loader) = instance_mc_and_loader(inst, Some(mc_version));
    let selected = selected_ids
        .into_iter()
        .map(|x| x.trim().to_string())
        .filter(|x| !x.is_empty())
        .collect::<HashSet<_>>();
    mods_refresh_internal(&app, &safe_id, mc, loader, Some(selected)).await
}

#[command]
pub async fn mods_sync_bridge(
    app: tauri::AppHandle,
    instance_id: String,
    mc_version: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;

    let mc = mc_version
        .as_deref()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            inst.get("mcVersion")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
        })
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "mods:syncBridge: mcVersion missing".to_string())?;

    let loader = inst
        .get("loader")
        .and_then(|v| v.as_str())
        .unwrap_or("fabric")
        .trim()
        .to_ascii_lowercase();

    let mods_dir = instance_dir(&app, &safe_id)?.join("mods");
    if !matches!(loader.as_str(), "fabric" | "quilt" | "neoforge" | "forge") {
        // Vanilla can't load mods; don't leave a bridge jar behind from another loader.
        remove_bridge_jars(&mods_dir, None);
        return Ok(json!({
          "installed": false,
          "assetName": Value::Null,
          "skipped": true,
          "reason": format!("unsupported loader {loader}")
        }));
    }

    let owner = "fishbatteryapp";
    let repo = "fishbattery-cape-bridge";
    let tag = std::env::var("FISHBATTERY_CAPE_BRIDGE_TAG")
        .unwrap_or_default()
        .trim()
        .to_string();
    let api_url = if tag.is_empty() {
        format!("https://api.github.com/repos/{owner}/{repo}/releases/latest")
    } else {
        format!("https://api.github.com/repos/{owner}/{repo}/releases/tags/{tag}")
    };

    let client = reqwest::Client::new();
    let mut req = client
        .get(api_url)
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .header("Accept", "application/vnd.github+json");
    if let Ok(token) = std::env::var("GITHUB_TOKEN") {
        let t = token.trim().to_string();
        if !t.is_empty() {
            req = req.bearer_auth(t);
        }
    }
    let release: Value = req
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;

    let assets = release
        .get("assets")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "mods:syncBridge: malformed GitHub release payload".to_string())?;
    let loader_hint = loader.as_str();
    let names: Vec<&str> = assets
        .iter()
        .map(|a| a.get("name").and_then(|v| v.as_str()).unwrap_or(""))
        .collect();
    // Only the jar built for exactly this Minecraft version and loader: a jar for another
    // version can crash the game (Fabric refuses mods for the wrong Minecraft version).
    let Some(desired) = pick_bridge_asset(&names, &mc, loader_hint).map(|i| &assets[i]) else {
        // No build for this version: run without the bridge rather than with one for another
        // version, which Fabric refuses to start with.
        remove_bridge_jars(&mods_dir, None);
        return Ok(json!({
          "installed": false,
          "assetName": Value::Null,
          "skipped": true,
          "reason": format!("no Cape Bridge build for Minecraft {mc} ({loader_hint})")
        }));
    };

    let asset_name = desired
        .get("name")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "mods:syncBridge: asset name missing".to_string())?
        .to_string();
    let download_url = desired
        .get("browser_download_url")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "mods:syncBridge: asset download url missing".to_string())?
        .to_string();
    let release_tag = release
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or(if tag.is_empty() { "latest" } else { &tag })
        .to_string();

    fs::create_dir_all(&mods_dir).map_err(into_error)?;
    let out_path = mods_dir.join(&asset_name);
    if out_path.exists() {
        if let Ok(meta) = fs::metadata(&out_path) {
            if meta.is_file() && meta.len() > 0 {
                remove_bridge_jars(&mods_dir, Some(&asset_name));
                return Ok(json!({
                  "installed": false,
                  "assetName": asset_name,
                  "tag": release_tag,
                  "skipped": false
                }));
            }
        }
    }

    remove_bridge_jars(&mods_dir, Some(&asset_name));

    let tmp_path = out_path.with_extension("jar.partial");
    let mut download_req = client
        .get(download_url)
        .header("User-Agent", crate::LAUNCHER_USER_AGENT);
    if let Ok(token) = std::env::var("GITHUB_TOKEN") {
        let t = token.trim().to_string();
        if !t.is_empty() {
            download_req = download_req.bearer_auth(t);
        }
    }
    let bytes = match download_req
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
    {
        Ok(resp) => resp.bytes().await.map_err(into_error)?,
        Err(err) => return Err(format!("mods:syncBridge: download failed: {err}")),
    };
    if bytes.is_empty() {
        return Err("mods:syncBridge: downloaded bridge JAR is empty".to_string());
    }

    if let Err(err) = fs::write(&tmp_path, &bytes).map_err(into_error) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }
    if let Err(err) = fs::rename(&tmp_path, &out_path).map_err(into_error) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }

    Ok(json!({
      "installed": true,
      "assetName": asset_name,
      "tag": release_tag,
      "skipped": false
    }))
}

#[command]
pub fn mods_fix_duplicates(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let _inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mods_dir = instance_dir(&app, &safe_id)?.join("mods");
    fs::create_dir_all(&mods_dir).map_err(into_error)?;
    let mut groups = std::collections::HashMap::<String, Vec<PathBuf>>::new();
    for entry in fs::read_dir(&mods_dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        if !(lower.ends_with(".jar") || lower.ends_with(".jar.disabled")) {
            continue;
        }
        let key = if let Some(idx) = name.find("__") {
            name[..idx].to_ascii_lowercase()
        } else {
            lower.clone()
        };
        groups.entry(key).or_default().push(p);
    }
    let mut removed = Vec::<String>::new();
    for (_key, mut files) in groups {
        if files.len() <= 1 {
            continue;
        }
        files.sort_by_key(|p| fs::metadata(p).and_then(|m| m.modified()).ok());
        files.reverse();
        for extra in files.into_iter().skip(1) {
            let name = extra
                .file_name()
                .map(|x| x.to_string_lossy().to_string())
                .unwrap_or_else(|| extra.to_string_lossy().to_string());
            let _ = fs::remove_file(&extra);
            removed.push(name);
        }
    }
    Ok(json!({ "removed": removed }))
}

#[command]
pub fn packs_list(app: tauri::AppHandle, instance_id: String) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let _inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let state_path = packs_state_path(&app, &safe_id)?;
    let state: Value = read_json_file(
        &state_path,
        json!({
          "enabled": {},
          "resolved": {}
        }),
    );
    let enabled_obj = state
        .get("enabled")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let resolved_obj = state
        .get("resolved")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let mut items = Vec::<Value>::new();
    for (id, name, kind, required, _project_id) in PACK_CATALOG {
        let resolved = resolved_obj.get(id).cloned().unwrap_or(Value::Null);
        let enabled = required
            || enabled_obj
                .get(id)
                .and_then(|v| v.as_bool())
                .unwrap_or_else(|| {
                    resolved
                        .get("enabled")
                        .and_then(|x| x.as_bool())
                        .unwrap_or(false)
                });
        items.push(json!({
          "id": id,
          "name": name,
          "kind": kind,
          "required": required,
          "enabled": enabled,
          "status": resolved.get("status").and_then(|x| x.as_str()).unwrap_or("unavailable"),
          "versionName": resolved.get("versionName").cloned().unwrap_or(Value::Null),
          "error": resolved.get("error").cloned().unwrap_or(Value::Null)
        }));
    }
    Ok(json!({ "items": items }))
}

#[command]
pub fn packs_set_enabled(
    app: tauri::AppHandle,
    instance_id: String,
    pack_id: String,
    enabled: bool,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let _inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let id = pack_id.trim().to_string();
    if id.is_empty() {
        return Err("packsSetEnabled: packId missing".to_string());
    }
    let state_path = packs_state_path(&app, &safe_id)?;
    let mut state: Value = read_json_file(
        &state_path,
        json!({
          "enabled": {},
          "resolved": {}
        }),
    );
    if !state.get("enabled").map(|v| v.is_object()).unwrap_or(false) {
        state["enabled"] = json!({});
    }
    let required = PACK_CATALOG
        .iter()
        .find(|x| x.0 == id)
        .map(|x| x.3)
        .unwrap_or(false);
    state["enabled"][&id] = json!(if required { true } else { enabled });
    write_json_file(&state_path, &state)?;
    let kind = PACK_CATALOG
        .iter()
        .find(|x| x.0 == id)
        .map(|x| x.2)
        .unwrap_or("resourcepack");
    let dir = instance_dir(&app, &safe_id)?.join(if kind == "shaderpack" {
        "shaderpacks"
    } else {
        "resourcepacks"
    });
    fs::create_dir_all(&dir).map_err(into_error)?;
    toggle_prefixed_enabled(&dir, &id, ".zip", if required { true } else { enabled })?;
    Ok(json!(true))
}

#[command]
pub async fn packs_refresh(
    app: tauri::AppHandle,
    instance_id: String,
    mc_version: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let (mc, _loader) = instance_mc_and_loader(inst, mc_version);
    let state_path = packs_state_path(&app, &safe_id)?;
    let mut state: Value = read_json_file(
        &state_path,
        json!({
          "enabled": {},
          "resolved": {}
        }),
    );
    if !state.get("enabled").map(|v| v.is_object()).unwrap_or(false) {
        state["enabled"] = json!({});
    }
    if !state
        .get("resolved")
        .map(|v| v.is_object())
        .unwrap_or(false)
    {
        state["resolved"] = json!({});
    }
    let enabled_obj = state
        .get("enabled")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let mut next_enabled = serde_json::Map::<String, Value>::new();
    let mut resolved_obj = state
        .get("resolved")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let cache_dir = app_data_root(&app)?
        .join("data")
        .join("cache")
        .join("packs");
    fs::create_dir_all(&cache_dir).map_err(into_error)?;
    let client = reqwest::Client::new();
    for (id, _name, kind, required, project_id) in PACK_CATALOG {
        let enabled = required
            || enabled_obj
                .get(id)
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
        next_enabled.insert(id.to_string(), json!(enabled));
        let dir = instance_dir(&app, &safe_id)?.join(if kind == "shaderpack" {
            "shaderpacks"
        } else {
            "resourcepacks"
        });
        fs::create_dir_all(&dir).map_err(into_error)?;
        if !enabled {
            clear_prefixed_files(&dir, id, ".zip")?;
            resolved_obj.insert(
                id.to_string(),
                json!({
                  "catalogId": id,
                  "kind": kind,
                  "enabled": false,
                  "status": "unavailable",
                  "mcVersion": mc,
                  "lastCheckedAt": now_ms()
                }),
            );
            continue;
        }
        let Some(r) = resolve_latest_modrinth(&client, project_id, &mc, None).await? else {
            resolved_obj.insert(
                id.to_string(),
                json!({
                  "catalogId": id,
                  "kind": kind,
                  "enabled": false,
                  "status": "unavailable",
                  "mcVersion": mc,
                  "lastCheckedAt": now_ms()
                }),
            );
            continue;
        };
        let url = r.get("url").and_then(|x| x.as_str()).unwrap_or("");
        let file_name = r
            .get("fileName")
            .and_then(|x| x.as_str())
            .unwrap_or("pack.zip");
        let cache_name = format!(
            "{}-{}.zip",
            id,
            r.get("sha1").and_then(|x| x.as_str()).unwrap_or(file_name)
        );
        let cache_path = cache_dir.join(cache_name);
        // The cache is shared by every instance; a bad cached file must be replaced, not reused.
        let exp = Expected::from_modrinth(Some(&r));
        if !download::file_matches(&cache_path, &exp) {
            let bytes = client
                .get(url)
                .header("user-agent", MODRINTH_USER_AGENT)
                .send()
                .await
                .map_err(into_error)?
                .error_for_status()
                .map_err(into_error)?
                .bytes()
                .await
                .map_err(into_error)?;
            download::write_verified(&cache_path, &bytes, &exp)?;
        }
        clear_prefixed_files(&dir, id, ".zip")?;
        let placed_name = managed_file_name(id, file_name, true);
        let placed = dir.join(&placed_name);
        fs::copy(&cache_path, &placed).map_err(into_error)?;
        resolved_obj.insert(
            id.to_string(),
            json!({
              "catalogId": id,
              "kind": kind,
              "enabled": true,
              "status": "ok",
              "mcVersion": mc,
              "versionName": r.get("versionName").cloned().unwrap_or(Value::Null),
              "upstreamFileName": file_name,
              "fileName": placed_name,
              "downloadUrl": url,
              "sha1": r.get("sha1").cloned().unwrap_or(Value::Null),
              "sha512": r.get("sha512").cloned().unwrap_or(Value::Null),
              "lastCheckedAt": now_ms()
            }),
        );
    }
    state["enabled"] = Value::Object(next_enabled);
    state["resolved"] = Value::Object(resolved_obj);
    write_json_file(&state_path, &state)?;
    packs_list(app, safe_id)
}

fn detect_loader_from_curseforge_manifest(manifest: &Value) -> String {
    let loaders = manifest
        .get("minecraft")
        .and_then(|v| v.get("modLoaders"))
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    for row in loaders {
        let id = row
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if id.starts_with("fabric-") {
            return "fabric".to_string();
        }
        if id.starts_with("quilt-") {
            return "quilt".to_string();
        }
        if id.starts_with("neoforge-") {
            return "neoforge".to_string();
        }
        if id.starts_with("forge-") {
            return "forge".to_string();
        }
    }
    "vanilla".to_string()
}

fn detect_loader_from_curseforge_versions(game_versions: &[String]) -> String {
    for item in game_versions {
        let v = item.to_ascii_lowercase();
        if v.contains("fabric") {
            return "fabric".to_string();
        }
        if v.contains("quilt") {
            return "quilt".to_string();
        }
        if v.contains("neoforge") || v.contains("neo forge") {
            return "neoforge".to_string();
        }
        if v.contains("forge") {
            return "forge".to_string();
        }
    }
    "vanilla".to_string()
}

fn detect_mc_from_curseforge_versions(game_versions: &[String]) -> Option<String> {
    game_versions.iter().find_map(|v| {
        let t = v.trim();
        if t.starts_with("1.") {
            Some(t.to_string())
        } else {
            None
        }
    })
}

fn archive_entry_relative_path(entry_name: &str, detected_format: &str) -> Option<String> {
    let normalized = entry_name.replace('\\', "/");
    if normalized.starts_with("overrides/") {
        return Some(normalized["overrides/".len()..].to_string());
    }
    if normalized.starts_with("client-overrides/") {
        return Some(normalized["client-overrides/".len()..].to_string());
    }
    if normalized.starts_with("instance/") {
        return Some(normalized["instance/".len()..].to_string());
    }
    if detected_format == "generic" {
        return Some(normalized);
    }

    let lower = normalized.to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "manifest.json" | "modrinth.index.json" | "modlist.html" | "modlist.txt"
    ) {
        return None;
    }

    let allowed_prefixes = [
        "saves/",
        "mods/",
        "config/",
        "defaultconfigs/",
        "resourcepacks/",
        "shaderpacks/",
        "journeymap/",
        "xaero/",
        "schematics/",
        "datapacks/",
        "kubejs/",
        "patchouli_books/",
        "scripts/",
    ];
    if allowed_prefixes
        .iter()
        .any(|prefix| lower.starts_with(prefix))
    {
        return Some(normalized);
    }

    let allowed_files = [
        "options.txt",
        "optionsof.txt",
        "optionsshaders.txt",
        "servers.dat",
        "servers.dat_old",
    ];
    if allowed_files.contains(&lower.as_str()) {
        return Some(normalized);
    }

    None
}

async fn import_modrinth_archive_dependencies(
    out_root: &Path,
    index: &MrpackIndex,
) -> AppResult<usize> {
    let client = reqwest::Client::new();
    let mut downloaded = 0usize;
    for f in &index.files {
        if f.path.trim().is_empty() || !is_safe_relative_archive_path(&f.path) {
            continue;
        }
        if f.downloads.is_empty() {
            continue;
        }
        download_mrpack_file(&client, f, &out_root.join(&f.path)).await?;
        downloaded += 1;
    }
    Ok(downloaded)
}

async fn import_curseforge_manifest_dependencies(
    app: &tauri::AppHandle,
    out_root: &Path,
    manifest: &Value,
) -> AppResult<usize> {
    let files = manifest
        .get("files")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    if files.is_empty() {
        return Ok(0);
    }
    let api_key = curseforge_api_key(app).ok_or_else(|| {
    "pack archive import: CurseForge is not reachable (the Fishbattery API address is not configured)".to_string()
  })?;
    let client = reqwest::Client::new();
    let mods_dir = out_root.join("mods");
    fs::create_dir_all(&mods_dir).map_err(into_error)?;
    let mut downloaded = 0usize;

    for item in files {
        let required = item
            .get("required")
            .and_then(|x| x.as_bool())
            .unwrap_or(true);
        if !required {
            continue;
        }
        let dep_mod_id = match item.get("projectID").and_then(|x| x.as_u64()) {
            Some(v) => v,
            None => continue,
        };
        let dep_file_id = match item.get("fileID").and_then(|x| x.as_u64()) {
            Some(v) => v,
            None => continue,
        };
        let file_detail: Value = client
            .get(api_key.url(format!(
                "https://api.curseforge.com/v1/mods/{dep_mod_id}/files/{dep_file_id}"
            )))
            .header("user-agent", MODRINTH_USER_AGENT)
            .headers(api_key.headers())
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;
        let file_data = file_detail
            .get("data")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let file_name = file_data
            .get("fileName")
            .and_then(|v| v.as_str())
            .unwrap_or("mod.jar")
            .to_string();
        let download_url = if let Some(url) = file_data.get("downloadUrl").and_then(|v| v.as_str())
        {
            url.to_string()
        } else {
            let url_resp: Value = client
                .get(api_key.url(format!(
          "https://api.curseforge.com/v1/mods/{dep_mod_id}/files/{dep_file_id}/download-url"
        )))
                .header("user-agent", MODRINTH_USER_AGENT)
                .headers(api_key.headers())
                .send()
                .await
                .map_err(into_error)?
                .error_for_status()
                .map_err(into_error)?
                .json()
                .await
                .map_err(into_error)?;
            match url_resp.get("data").and_then(|v| v.as_str()) {
                Some(url) => url.to_string(),
                None => continue,
            }
        };
        let bytes = client
            .get(download_url)
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .bytes()
            .await
            .map_err(into_error)?;
        // Verify against CurseForge's published SHA-1; keep the API-provided name inside mods/.
        download::write_verified(
            &mods_dir.join(safe_basename(&file_name)),
            &bytes,
            &Expected::from_curseforge(Some(&file_data)),
        )?;
        downloaded += 1;
    }

    Ok(downloaded)
}

/// How the launcher reaches the CurseForge API. Normally through the Fishbattery API's
/// `/v1/curseforge` proxy, which adds the CurseForge API key on the server, so no key ships
/// inside the launcher. Developers can set FISHBATTERY_CURSEFORGE_API_KEY to call CurseForge
/// directly with their own key.
#[derive(Clone, Debug)]
pub(crate) enum CurseForgeAccess {
    Direct(String),
    Proxy(String),
}

const CURSEFORGE_API_BASE: &str = "https://api.curseforge.com/v1";

impl CurseForgeAccess {
    /// Map a `https://api.curseforge.com/v1/...` URL onto the configured route.
    pub(crate) fn url(&self, url: impl AsRef<str>) -> String {
        let url = url.as_ref();
        match self {
            CurseForgeAccess::Direct(_) => url.to_string(),
            CurseForgeAccess::Proxy(base) => match url.strip_prefix(CURSEFORGE_API_BASE) {
                Some(rest) => format!("{base}/v1/curseforge{rest}"),
                None => url.to_string(),
            },
        }
    }

    pub(crate) fn headers(&self) -> reqwest::header::HeaderMap {
        let mut headers = reqwest::header::HeaderMap::new();
        if let CurseForgeAccess::Direct(key) = self {
            if let Ok(value) = reqwest::header::HeaderValue::from_str(key) {
                headers.insert("x-api-key", value);
            }
        }
        headers
    }
}

fn curseforge_access_from(dev_key: Option<String>, api_base: Option<String>) -> Option<CurseForgeAccess> {
    if let Some(key) = dev_key
        .map(|k| k.trim().to_string())
        .filter(|k| !k.is_empty() && !k.eq_ignore_ascii_case("placeholder api key"))
    {
        return Some(CurseForgeAccess::Direct(key));
    }
    api_base.map(CurseForgeAccess::Proxy)
}

/// Kept under its old name; every CurseForge call site goes through this.
fn curseforge_api_key(_app: &tauri::AppHandle) -> Option<CurseForgeAccess> {
    let dev_key = std::env::var("FISHBATTERY_CURSEFORGE_API_KEY").ok();
    curseforge_access_from(dev_key, crate::commands::accounts_capes::shared_cape_api_base())
}

#[command]
pub async fn provider_packs_search_curseforge(
    app: tauri::AppHandle,
    query: String,
    limit: Option<u32>,
) -> AppResult<Value> {
    let api_key = curseforge_api_key(&app).ok_or_else(|| {
    "providerPacksSearch: CurseForge is not reachable (the Fishbattery API address is not configured)".to_string()
  })?;

    let capped = limit.unwrap_or(24).max(1).min(40);
    let mut req = reqwest::Client::new()
        .get(api_key.url("https://api.curseforge.com/v1/mods/search"))
        .header("user-agent", MODRINTH_USER_AGENT)
        .headers(api_key.headers())
        .query(&[
            ("gameId", "432"),
            ("classId", "4471"),
            ("pageSize", &capped.to_string()),
            ("sortField", "2"),
            ("sortOrder", "desc"),
        ]);
    let q = query.trim().to_string();
    if !q.is_empty() {
        req = req.query(&[("searchFilter", q.as_str())]);
    }
    let payload: Value = req
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;

    let hits = payload
    .get("data")
    .and_then(|v| v.as_array())
    .cloned()
    .unwrap_or_default()
    .into_iter()
    .map(|item| {
      let mod_id = item.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
      let idx = item
        .get("latestFilesIndexes")
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.first())
        .cloned()
        .unwrap_or_else(|| json!({}));
      let mod_loader = idx.get("modLoader").and_then(|v| v.as_u64()).unwrap_or(0);
      let loader = match mod_loader {
        4 => "Fabric",
        5 => "Quilt",
        6 => "Forge",
        11 => "NeoForge",
        _ => "varies",
      };
      json!({
        "id": format!("cf-{}", mod_id),
        "provider": "curseforge",
        "name": item.get("name").and_then(|v| v.as_str()).unwrap_or("CurseForge pack"),
        "description": item.get("summary").and_then(|v| v.as_str()).unwrap_or("CurseForge modpack"),
        "mcVersion": idx.get("gameVersion").and_then(|v| v.as_str()).unwrap_or("unknown"),
        "loader": loader,
        "iconUrl": item.get("logo").and_then(|v| v.get("url")).and_then(|v| v.as_str()),
        "tags": ["curseforge"]
      })
    })
    .collect::<Vec<_>>();

    Ok(json!({ "hits": hits }))
}

async fn import_pack_archive_from_path(
    app: tauri::AppHandle,
    zip_path: PathBuf,
    payload: Value,
) -> AppResult<Value> {
    let mut archive =
        ZipArchive::new(fs::File::open(&zip_path).map_err(into_error)?).map_err(into_error)?;
    let mut names = Vec::new();
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(into_error)?;
        names.push(entry.name().replace('\\', "/"));
    }

    let has_modrinth = names.iter().any(|n| n == "modrinth.index.json");
    let has_curseforge = names.iter().any(|n| n == "manifest.json");
    let detected_format = if has_modrinth {
        "modrinth"
    } else if has_curseforge {
        "curseforge"
    } else {
        "generic"
    };

    let defaults = payload
        .get("defaults")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let mut mc_version = defaults
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .unwrap_or_else(|| "1.21.1".to_string());
    let mut loader = "vanilla".to_string();
    let mut notes: Vec<String> = Vec::new();
    let mut modrinth_index: Option<MrpackIndex> = None;
    let mut curseforge_manifest: Option<Value> = None;

    if detected_format == "modrinth" {
        if let Ok(mut idx) = archive.by_name("modrinth.index.json") {
            let mut raw = String::new();
            idx.read_to_string(&mut raw).map_err(into_error)?;
            if let Ok(parsed) = serde_json::from_str::<Value>(&raw) {
                if let Some(v) = parsed
                    .get("dependencies")
                    .and_then(|d| d.get("minecraft"))
                    .and_then(|x| x.as_str())
                    .or_else(|| parsed.get("versionId").and_then(|x| x.as_str()))
                {
                    mc_version = v.to_string();
                }
                if let Some(deps) = parsed.get("dependencies").and_then(|d| d.as_object()) {
                    for candidate in ["fabric-loader", "quilt-loader", "neoforge", "forge"] {
                        if deps.get(candidate).is_some() {
                            loader = match candidate {
                                "fabric-loader" => "fabric",
                                "quilt-loader" => "quilt",
                                "neoforge" => "neoforge",
                                "forge" => "forge",
                                _ => "vanilla",
                            }
                            .to_string();
                            break;
                        }
                    }
                }
            }
            if let Ok(parsed_index) = serde_json::from_str::<MrpackIndex>(&raw) {
                modrinth_index = Some(parsed_index);
            }
            notes.push("Modrinth archive imported with dependency resolution.".to_string());
        }
    } else if detected_format == "curseforge" {
        if let Ok(mut mf) = archive.by_name("manifest.json") {
            let mut raw = String::new();
            mf.read_to_string(&mut raw).map_err(into_error)?;
            if let Ok(manifest) = serde_json::from_str::<Value>(&raw) {
                if let Some(v) = manifest
                    .get("minecraft")
                    .and_then(|x| x.get("version"))
                    .and_then(|x| x.as_str())
                {
                    mc_version = v.to_string();
                }
                loader = detect_loader_from_curseforge_manifest(&manifest);
                curseforge_manifest = Some(manifest);
            }
            notes.push("CurseForge manifest imported with dependency resolution.".to_string());
        }
    } else {
        notes.push("Generic archive imported without provider metadata.".to_string());
    }

    let db = read_db(&app)?;
    let desired_name = defaults
        .get("name")
        .and_then(|v| v.as_str())
        .filter(|v| !v.trim().is_empty())
        .map(str::to_string)
        .or_else(|| {
            zip_path
                .file_stem()
                .and_then(|v| v.to_str())
                .map(str::to_string)
        })
        .unwrap_or_else(|| "Imported Pack".to_string());
    let unique_name = unique_instance_name(&db, &desired_name);
    let new_id = format!("pack-{}", now_ms());
    let account_id = defaults.get("accountId").cloned().unwrap_or(Value::Null);
    let memory_mb = defaults
        .get("memoryMb")
        .and_then(|v| v.as_u64())
        .unwrap_or(6144);

    let mut cfg = json!({
      "id": new_id,
      "name": unique_name,
      "accountId": account_id,
      "mcVersion": mc_version,
      "loader": loader,
      "memoryMb": memory_mb,
      "instancePreset": "none",
      "jvmArgsOverride": Value::Null,
      "syncEnabled": true
    });
    if cfg.get("loader").and_then(|v| v.as_str()) != Some("vanilla") {
        let loader_s = cfg
            .get("loader")
            .and_then(|v| v.as_str())
            .unwrap_or("vanilla")
            .to_string();
        let mc_s = cfg
            .get("mcVersion")
            .and_then(|v| v.as_str())
            .unwrap_or("1.21.1")
            .to_string();
        let resolved = loader_pick_version(loader_s.clone(), mc_s).await?;
        match loader_s.as_str() {
            "fabric" => cfg["fabricLoaderVersion"] = json!(resolved),
            "quilt" => cfg["quiltLoaderVersion"] = json!(resolved),
            "forge" => cfg["forgeVersion"] = json!(resolved),
            "neoforge" => cfg["neoforgeVersion"] = json!(resolved),
            _ => {}
        }
    }
    let created = instances_create(app.clone(), cfg)?;

    let out_root = instance_dir(&app, &new_id)?;
    if let Some(index) = modrinth_index.as_ref() {
        let downloaded = import_modrinth_archive_dependencies(&out_root, index).await?;
        if downloaded > 0 {
            notes.push(format!(
                "Downloaded {downloaded} files from Modrinth archive metadata."
            ));
        }
    }
    if let Some(manifest) = curseforge_manifest.as_ref() {
        let downloaded = import_curseforge_manifest_dependencies(&app, &out_root, manifest).await?;
        if downloaded > 0 {
            notes.push(format!(
                "Downloaded {downloaded} required files from CurseForge manifest."
            ));
        }
    }
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(into_error)?;
        if !entry.is_file() {
            continue;
        }
        let entry_name = entry.name().replace('\\', "/");
        let rel_opt = archive_entry_relative_path(&entry_name, detected_format);
        let Some(rel) = rel_opt else {
            continue;
        };
        if rel.trim().is_empty() || !is_safe_relative_archive_path(&rel) {
            continue;
        }
        let out = out_root.join(rel);
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut writer = fs::File::create(out).map_err(into_error)?;
        std::io::copy(&mut entry, &mut writer).map_err(into_error)?;
    }

    Ok(json!({
      "ok": true,
      "canceled": false,
      "result": {
        "instance": created,
        "detectedFormat": detected_format,
        "notes": notes
      }
    }))
}

fn loader_from_modrinth(version: &ModrinthVersion) -> String {
    let lower: Vec<String> = version
        .loaders
        .iter()
        .map(|v| v.to_ascii_lowercase())
        .collect();
    if lower.iter().any(|v| v == "fabric") {
        return "fabric".to_string();
    }
    if lower.iter().any(|v| v == "quilt") {
        return "quilt".to_string();
    }
    if lower.iter().any(|v| v == "neoforge") {
        return "neoforge".to_string();
    }
    if lower.iter().any(|v| v == "forge") {
        return "forge".to_string();
    }
    "vanilla".to_string()
}

fn runtime_data_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app.path().app_data_dir().map_err(into_error)?.join("data"))
}

fn versions_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(runtime_data_root(app)?.join("versions"))
}

fn libraries_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(runtime_data_root(app)?.join("libraries"))
}

fn sanitize_project_token(input: &str) -> String {
    let out = input
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c.to_ascii_lowercase()
            } else {
                '_'
            }
        })
        .collect::<String>();
    if out.trim_matches('_').is_empty() {
        "project".to_string()
    } else {
        out
    }
}

fn modrinth_mod_prefix(project_id: &str) -> String {
    format!("mr_{}__", sanitize_project_token(project_id))
}

fn curseforge_mod_prefix(project_id: &str) -> String {
    format!("cf_{}__", sanitize_project_token(project_id))
}

fn safe_modrinth_file_name(project_id: &str, upstream_file_name: &str) -> String {
    let upstream = upstream_file_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    format!("{}{}", modrinth_mod_prefix(project_id), upstream)
}

fn safe_curseforge_file_name(project_id: &str, upstream_file_name: &str) -> String {
    let upstream = upstream_file_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    format!("{}{}", curseforge_mod_prefix(project_id), upstream)
}

fn modrinth_content_kind_label(kind: &str) -> AppResult<&'static str> {
    match kind.trim().to_ascii_lowercase().as_str() {
        "resourcepack" => Ok("resourcepack"),
        "shaderpack" => Ok("shaderpack"),
        _ => Err("modrinthContent: kind must be resourcepack or shaderpack".to_string()),
    }
}

fn modrinth_content_dir(
    app: &tauri::AppHandle,
    instance_id: &str,
    kind: &str,
) -> AppResult<PathBuf> {
    let folder = if kind == "shaderpack" {
        "shaderpacks"
    } else {
        "resourcepacks"
    };
    let dir = instance_dir(app, instance_id)?.join(folder);
    fs::create_dir_all(&dir).map_err(into_error)?;
    Ok(dir)
}

fn modrinth_content_prefix(kind: &str, project_id: &str) -> String {
    let token = sanitize_project_token(project_id);
    if kind == "shaderpack" {
        format!("mrs_{}__", token)
    } else {
        format!("mrp_{}__", token)
    }
}

fn safe_modrinth_content_file_name(
    kind: &str,
    project_id: &str,
    upstream_file_name: &str,
) -> String {
    let upstream = upstream_file_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    format!("{}{}", modrinth_content_prefix(kind, project_id), upstream)
}

fn installed_modrinth_content_project_ids(content_dir: &Path, kind: &str) -> HashSet<String> {
    let mut out = HashSet::<String>::new();
    if !content_dir.exists() {
        return out;
    }
    let prefix = if kind == "shaderpack" { "mrs_" } else { "mrp_" };
    let Ok(entries) = fs::read_dir(content_dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with(prefix) {
            continue;
        }
        if !(name.ends_with(".zip") || name.ends_with(".zip.disabled")) {
            continue;
        }
        if let Some(pos) = name.find("__") {
            let token = &name[prefix.len()..pos];
            if !token.trim().is_empty() {
                out.insert(token.to_string());
            }
        }
    }
    out
}

fn installed_modrinth_project_ids(mods_dir: &Path) -> HashSet<String> {
    let mut out = HashSet::<String>::new();
    if !mods_dir.exists() {
        return out;
    }
    let Ok(entries) = fs::read_dir(mods_dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with("mr_") {
            continue;
        }
        if !(name.ends_with(".jar") || name.ends_with(".jar.disabled")) {
            continue;
        }
        if let Some(pos) = name.find("__") {
            let token = &name["mr_".len()..pos];
            if !token.trim().is_empty() {
                out.insert(token.to_string());
            }
        }
    }
    out
}

fn installed_project_ids_from_metadata(cache: &Value, kind: &str, source: &str) -> HashSet<String> {
    cache.get(kind)
        .and_then(|v| v.as_object())
        .map(|items| {
            items.values()
                .filter(|meta| {
                    meta.get("source")
                        .and_then(|v| v.as_str())
                        .map(|value| value.eq_ignore_ascii_case(source))
                        .unwrap_or(false)
                })
                .filter_map(|meta| meta.get("projectId").and_then(|v| v.as_str()).map(str::to_string))
                .collect::<HashSet<String>>()
        })
        .unwrap_or_default()
}

fn installed_curseforge_project_ids(mods_dir: &Path, cache: &Value) -> HashSet<String> {
    let mut out = installed_project_ids_from_metadata(cache, "mods", "curseforge");
    if !mods_dir.exists() {
        return out;
    }
    let Ok(entries) = fs::read_dir(mods_dir) else {
        return out;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with("cf_") {
            continue;
        }
        if !(name.ends_with(".jar") || name.ends_with(".jar.disabled")) {
            continue;
        }
        if let Some(pos) = name.find("__") {
            let token = &name["cf_".len()..pos];
            if !token.trim().is_empty() {
                out.insert(token.to_string());
            }
        }
    }
    out
}

fn parse_curseforge_numeric_id(input: &str) -> AppResult<u64> {
    let base = input.trim();
    if base.is_empty() {
        return Err("curseforge: projectId missing".to_string());
    }
    let stripped = base.strip_prefix("cf-").unwrap_or(base);
    let digits = stripped
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect::<String>();
    let value = if digits.is_empty() { stripped } else { digits.as_str() };
    value
        .parse::<u64>()
        .map_err(|_| format!("curseforge: invalid projectId ({input})"))
}

fn curseforge_loader_label(code: u64) -> &'static str {
    match code {
        4 => "fabric",
        5 => "quilt",
        6 => "forge",
        11 => "neoforge",
        _ => "vanilla",
    }
}

fn curseforge_file_matches(file: &Value, mc: &str, loader: &str) -> bool {
    let game_versions = file
        .get("gameVersions")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(str::to_string))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let matches_mc = if mc.trim().is_empty() {
        true
    } else {
        game_versions.iter().any(|value| value == mc)
    };
    if !matches_mc {
        return false;
    }
    let detected_loader = detect_loader_from_curseforge_versions(&game_versions);
    loader == "vanilla" || detected_loader == loader || detected_loader == "vanilla"
}

#[command]
pub async fn modrinth_mods_search(
    app: tauri::AppHandle,
    instance_id: String,
    query: String,
    mc_version: Option<String>,
    loader: Option<String>,
    limit: Option<u32>,
    offset: Option<u32>,
    index: Option<String>,
    category: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = mc_version
        .and_then(|v| {
            if v.trim().is_empty() {
                None
            } else {
                Some(v.trim().to_string())
            }
        })
        .unwrap_or_else(|| {
            inst.get("mcVersion")
                .and_then(|v| v.as_str())
                .unwrap_or("1.21.1")
                .to_string()
        });
    let loader_hint = loader
        .and_then(|v| {
            if v.trim().is_empty() {
                None
            } else {
                Some(v.trim().to_ascii_lowercase())
            }
        })
        .unwrap_or_else(|| {
            inst.get("loader")
                .and_then(|v| v.as_str())
                .unwrap_or("fabric")
                .to_ascii_lowercase()
        });
    let q = query.trim().to_string();
    let capped = limit.unwrap_or(20).clamp(1, 100);
    let page_offset = offset.unwrap_or(0);
    let index = match index
        .as_deref()
        .map(|v| v.trim().to_ascii_lowercase())
        .unwrap_or_else(|| {
            if q.is_empty() {
                "downloads".to_string()
            } else {
                "relevance".to_string()
            }
        })
        .as_str()
    {
        "downloads" => "downloads",
        "updated" => "updated",
        "newest" => "newest",
        "follows" => "follows",
        _ => "relevance",
    };
    let category = category
        .and_then(|value| {
            let trimmed = value.trim().to_ascii_lowercase();
            if trimmed.is_empty() || trimmed == "all" {
                None
            } else {
                Some(trimmed)
            }
        });

    let mut facet_groups = vec![vec!["project_type:mod".to_string()]];
    if !mc.trim().is_empty() {
        facet_groups.push(vec![format!("versions:{mc}")]);
    }
    if loader_hint != "vanilla" {
        facet_groups.push(vec![format!("categories:{loader_hint}")]);
    }
    if let Some(category_value) = category.as_deref() {
        facet_groups.push(vec![format!("categories:{category_value}")]);
    }
    let facets = serde_json::to_string(&facet_groups).map_err(into_error)?;

    let url = format!(
        "https://api.modrinth.com/v2/search?query={}&limit={}&offset={}&index={}&facets={}",
        urlencoding::encode(&q),
        capped,
        page_offset,
        index,
        urlencoding::encode(&facets)
    );
    let client = reqwest::Client::new();
    let data: Value = modrinth_get_json(&client, &url).await?;

    let mods_dir = instance_dir(&app, &safe_id)?.join("mods");
    let installed = installed_modrinth_project_ids(&mods_dir);

    let hits_in = data
        .get("hits")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut hits = Vec::<Value>::with_capacity(hits_in.len());
    for h in hits_in {
        let project_id = h
            .get("project_id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        if project_id.trim().is_empty() {
            continue;
        }
        let token = sanitize_project_token(&project_id);
        let categories = h
            .get("display_categories")
            .and_then(|v| v.as_array())
            .cloned()
            .or_else(|| h.get("categories").and_then(|v| v.as_array()).cloned())
            .unwrap_or_default()
            .into_iter()
            .filter_map(|entry| entry.as_str().map(|value| value.to_string()))
            .collect::<Vec<String>>();
        hits.push(json!({
          "projectId": project_id,
          "source": "modrinth",
          "title": h.get("title").and_then(|v| v.as_str()).unwrap_or("Unknown Mod"),
          "description": h.get("description").and_then(|v| v.as_str()).unwrap_or(""),
          "iconUrl": h.get("icon_url").and_then(|v| v.as_str()),
          "author": h.get("author").and_then(|v| v.as_str()).unwrap_or("unknown"),
          "downloads": h.get("downloads").and_then(|v| v.as_u64()).unwrap_or(0),
          "follows": h.get("follows").and_then(|v| v.as_u64()).unwrap_or(0),
          "dateModified": h.get("date_modified").and_then(|v| v.as_str()),
          "latestVersionId": h.get("latest_version").and_then(|v| v.as_str()),
          "categories": categories,
          "installed": installed.contains(&token)
        }));
    }

    let total_hits = data
        .get("total_hits")
        .and_then(|v| v.as_u64())
        .unwrap_or(hits.len() as u64);

    Ok(json!({
      "hits": hits,
      "offset": page_offset,
      "limit": capped,
      "totalHits": total_hits,
      "hasNextPage": (page_offset as u64) + (capped as u64) < total_hits
    }))
}

#[command]
pub async fn modrinth_mods_install(
    app: tauri::AppHandle,
    instance_id: String,
    project_id: String,
    version_id: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = inst
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("1.21.1")
        .to_string();
    let loader = inst
        .get("loader")
        .and_then(|v| v.as_str())
        .unwrap_or("fabric")
        .to_ascii_lowercase();

    let pid = project_id.trim();
    if pid.is_empty() {
        return Err("modrinthModsInstall: projectId missing".to_string());
    }

    let client = reqwest::Client::new();
    let version: Value = if let Some(v_id) = version_id {
        modrinth_get_json(
            &client,
            &format!(
                "https://api.modrinth.com/v2/version/{}",
                urlencoding::encode(v_id.trim())
            ),
        )
        .await?
    } else {
        let versions_url =
            modrinth_versions_endpoint(pid, Some(mc.as_str()), Some(loader.as_str()))?;
        let versions: Vec<Value> = modrinth_get_json(&client, &versions_url).await?;
        let mut picked: Option<Value> = None;
        for v in versions {
            let game_versions = v
                .get("game_versions")
                .and_then(|x| x.as_array())
                .cloned()
                .unwrap_or_default();
            let has_mc = game_versions
                .iter()
                .any(|x| x.as_str() == Some(mc.as_str()));
            if !has_mc {
                continue;
            }
            if loader != "vanilla" {
                let loaders = v
                    .get("loaders")
                    .and_then(|x| x.as_array())
                    .cloned()
                    .unwrap_or_default();
                if !loaders.iter().any(|x| x.as_str() == Some(loader.as_str())) {
                    continue;
                }
            }
            let files = v
                .get("files")
                .and_then(|x| x.as_array())
                .cloned()
                .unwrap_or_default();
            if files.is_empty() {
                continue;
            }
            picked = Some(v);
            break;
        }
        picked.ok_or_else(|| format!("No compatible Modrinth version found for {mc} ({loader})"))?
    };

    let files = version
        .get("files")
        .and_then(|x| x.as_array())
        .cloned()
        .unwrap_or_default();
    if files.is_empty() {
        return Err("modrinthModsInstall: no downloadable files".to_string());
    }
    let picked = files
        .iter()
        .find(|f| f.get("primary").and_then(|x| x.as_bool()) == Some(true))
        .cloned()
        .unwrap_or_else(|| files[0].clone());
    let file_url = picked
        .get("url")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    if file_url.trim().is_empty() {
        return Err("modrinthModsInstall: file url missing".to_string());
    }
    let upstream = picked
        .get("filename")
        .and_then(|x| x.as_str())
        .unwrap_or("mod.jar")
        .to_string();

    let bytes = client
        .get(file_url.clone())
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .bytes()
        .await
        .map_err(into_error)?;

    let mods_dir = instance_dir(&app, &safe_id)?.join("mods");
    fs::create_dir_all(&mods_dir).map_err(into_error)?;
    let prefix = modrinth_mod_prefix(pid);
    for entry in fs::read_dir(&mods_dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with(&prefix) && (name.ends_with(".jar") || name.ends_with(".jar.disabled"))
        {
            let _ = fs::remove_file(entry.path());
        }
    }
    let placed_name = safe_modrinth_file_name(pid, &upstream);
    let placed_path = mods_dir.join(&placed_name);
    // Check the file against the hash the platform publishes before installing it.
    download::write_verified(&placed_path, &bytes, &Expected::from_modrinth(Some(&picked)))?;

    let mut cache = read_content_metadata(&app, &safe_id).unwrap_or_else(|_| json!({}));
    let project_meta: Option<Value> = match client
        .get(format!(
            "https://api.modrinth.com/v2/project/{}",
            urlencoding::encode(pid)
        ))
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
    {
        Ok(resp) => match resp.error_for_status() {
            Ok(ok) => ok.json::<Value>().await.ok(),
            Err(_) => None,
        },
        Err(_) => None,
    };
    let fallback_title = local_mod_query_from_file_name(&placed_name);
    content_metadata_put(
        &mut cache,
        "mods",
        &placed_name,
        json!({
          "title": project_meta
            .as_ref()
            .and_then(|v| v.get("title"))
            .and_then(|v| v.as_str())
            .filter(|v| !v.trim().is_empty())
            .unwrap_or(if fallback_title.trim().is_empty() { "Installed Mod" } else { fallback_title.as_str() }),
          "description": project_meta
            .as_ref()
            .and_then(|v| v.get("description"))
            .and_then(|v| v.as_str())
            .unwrap_or(""),
          "iconUrl": project_meta
            .as_ref()
            .and_then(|v| v.get("icon_url"))
            .and_then(|v| v.as_str()),
          "author": "unknown",
          "source": "modrinth",
          "projectId": pid
        }),
    );
    let _ = write_content_metadata(&app, &safe_id, &cache);

    Ok(json!({
      "ok": true,
      "projectId": pid,
      "versionId": version.get("id").and_then(|x| x.as_str()).unwrap_or(""),
      "versionName": version.get("version_number").and_then(|x| x.as_str()).unwrap_or(""),
      "fileName": placed_name
    }))
}

#[command]
pub async fn modrinth_content_search(
    app: tauri::AppHandle,
    instance_id: String,
    kind: String,
    query: String,
    mc_version: Option<String>,
    limit: Option<u32>,
    offset: Option<u32>,
    index: Option<String>,
    category: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let kind_label = modrinth_content_kind_label(&kind)?;
    let search_project_type = if kind_label == "shaderpack" {
        "shader"
    } else {
        kind_label
    };
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = mc_version
        .and_then(|v| {
            if v.trim().is_empty() {
                None
            } else {
                Some(v.trim().to_string())
            }
        })
        .unwrap_or_else(|| {
            inst.get("mcVersion")
                .and_then(|v| v.as_str())
                .unwrap_or("1.21.1")
                .to_string()
        });
    let q = query.trim().to_string();
    let capped = limit.unwrap_or(20).clamp(1, 100);
    let page_offset = offset.unwrap_or(0);
    let index = match index
        .as_deref()
        .map(|v| v.trim().to_ascii_lowercase())
        .unwrap_or_else(|| {
            if q.is_empty() {
                "downloads".to_string()
            } else {
                "relevance".to_string()
            }
        })
        .as_str()
    {
        "downloads" => "downloads",
        "updated" => "updated",
        "newest" => "newest",
        "follows" => "follows",
        _ => "relevance",
    };
    let category = category
        .and_then(|value| {
            let trimmed = value.trim().to_ascii_lowercase();
            if trimmed.is_empty() || trimmed == "all" {
                None
            } else {
                Some(trimmed)
            }
        });

    let mut facet_groups = vec![
        vec![format!("project_type:{search_project_type}")],
        vec![format!("versions:{mc}")],
    ];
    if let Some(category_value) = category.as_deref() {
        facet_groups.push(vec![format!("categories:{category_value}")]);
    }
    let facets = serde_json::to_string(&facet_groups).map_err(into_error)?;
    let url = format!(
        "https://api.modrinth.com/v2/search?query={}&limit={}&offset={}&index={}&facets={}",
        urlencoding::encode(&q),
        capped,
        page_offset,
        index,
        urlencoding::encode(&facets)
    );
    let client = reqwest::Client::new();
    let data: Value = modrinth_get_json(&client, &url).await?;

    let dir = modrinth_content_dir(&app, &safe_id, kind_label)?;
    let installed = installed_modrinth_content_project_ids(&dir, kind_label);
    let hits_in = data
        .get("hits")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut hits = Vec::<Value>::with_capacity(hits_in.len());
    for h in hits_in {
        let project_id = h
            .get("project_id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        if project_id.trim().is_empty() {
            continue;
        }
        let token = sanitize_project_token(&project_id);
        let categories = h
            .get("display_categories")
            .and_then(|v| v.as_array())
            .cloned()
            .or_else(|| h.get("categories").and_then(|v| v.as_array()).cloned())
            .unwrap_or_default()
            .into_iter()
            .filter_map(|entry| entry.as_str().map(|value| value.to_string()))
            .collect::<Vec<String>>();
        hits.push(json!({
          "projectId": project_id,
          "kind": kind_label,
          "source": "modrinth",
          "title": h.get("title").and_then(|v| v.as_str()).unwrap_or("Unknown Pack"),
          "description": h.get("description").and_then(|v| v.as_str()).unwrap_or(""),
          "iconUrl": h.get("icon_url").and_then(|v| v.as_str()),
          "author": h.get("author").and_then(|v| v.as_str()).unwrap_or("unknown"),
          "downloads": h.get("downloads").and_then(|v| v.as_u64()).unwrap_or(0),
          "follows": h.get("follows").and_then(|v| v.as_u64()).unwrap_or(0),
          "dateModified": h.get("date_modified").and_then(|v| v.as_str()),
          "latestVersionId": h.get("latest_version").and_then(|v| v.as_str()),
          "categories": categories,
          "installed": installed.contains(&token)
        }));
    }

    let total_hits = data
        .get("total_hits")
        .and_then(|v| v.as_u64())
        .unwrap_or(hits.len() as u64);

    Ok(json!({
      "hits": hits,
      "offset": page_offset,
      "limit": capped,
      "totalHits": total_hits,
      "hasNextPage": (page_offset as u64) + (capped as u64) < total_hits
    }))
}

#[command]
pub async fn curseforge_mods_search(
    app: tauri::AppHandle,
    instance_id: String,
    query: String,
    mc_version: Option<String>,
    loader: Option<String>,
    limit: Option<u32>,
    offset: Option<u32>,
    category: Option<String>,
) -> AppResult<Value> {
    let api_key = curseforge_api_key(&app).ok_or_else(|| {
        "curseforgeModsSearch: CurseForge is not reachable (the Fishbattery API address is not configured)".to_string()
    })?;
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = mc_version
        .and_then(|v| if v.trim().is_empty() { None } else { Some(v.trim().to_string()) })
        .unwrap_or_else(|| {
            inst.get("mcVersion")
                .and_then(|v| v.as_str())
                .unwrap_or("1.21.1")
                .to_string()
        });
    let loader_hint = loader
        .and_then(|v| if v.trim().is_empty() { None } else { Some(v.trim().to_ascii_lowercase()) })
        .unwrap_or_else(|| {
            inst.get("loader")
                .and_then(|v| v.as_str())
                .unwrap_or("fabric")
                .to_ascii_lowercase()
        });
    let q = query.trim().to_string();
    let capped = limit.unwrap_or(20).clamp(1, 100);
    let page_offset = offset.unwrap_or(0);
    let category = category
        .and_then(|value| {
            let trimmed = value.trim().to_ascii_lowercase();
            if trimmed.is_empty() || trimmed == "all" {
                None
            } else {
                Some(trimmed)
            }
        });

    let client = reqwest::Client::new();
    let mut req = client
        .get(api_key.url("https://api.curseforge.com/v1/mods/search"))
        .header("user-agent", MODRINTH_USER_AGENT)
        .headers(api_key.headers())
        .query(&[
            ("gameId", "432"),
            ("classId", "6"),
            ("pageSize", &capped.to_string()),
            ("index", &page_offset.to_string()),
            ("sortOrder", "desc"),
        ]);
    if !q.is_empty() {
        req = req.query(&[("searchFilter", q.as_str())]);
    } else {
        req = req.query(&[("sortField", "2")]);
    }
    if !mc.trim().is_empty() {
        req = req.query(&[("gameVersion", mc.as_str())]);
    }
    let payload: Value = req
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;

    let mods_dir = instance_dir(&app, &safe_id)?.join("mods");
    let cache = read_content_metadata(&app, &safe_id)?;
    let installed = installed_curseforge_project_ids(&mods_dir, &cache);

    let hits_in = payload
        .get("data")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut hits = Vec::<Value>::new();
    for item in hits_in {
        let project_id = item
            .get("id")
            .and_then(|v| v.as_u64())
            .map(|v| v.to_string())
            .unwrap_or_default();
        if project_id.is_empty() {
            continue;
        }
        let categories = item
            .get("categories")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|entry| entry.get("slug").and_then(|v| v.as_str()).map(str::to_string))
            .collect::<Vec<String>>();
        if let Some(category_value) = category.as_deref() {
            if !categories.iter().any(|value| value.eq_ignore_ascii_case(category_value)) {
                continue;
            }
        }
        let file_id = item
            .get("latestFilesIndexes")
            .and_then(|v| v.as_array())
            .and_then(|rows| {
                rows.iter().find(|entry| {
                    let game_version = entry.get("gameVersion").and_then(|v| v.as_str()).unwrap_or("");
                    let loader_code = entry.get("modLoader").and_then(|v| v.as_u64()).unwrap_or(0);
                    let loader_name = curseforge_loader_label(loader_code);
                    (mc.trim().is_empty() || game_version == mc)
                        && (loader_hint == "vanilla" || loader_name == loader_hint || loader_name == "vanilla")
                }).or_else(|| rows.first())
            })
            .and_then(|entry| entry.get("fileId").and_then(|v| v.as_u64()))
            .map(|v| v.to_string());
        hits.push(json!({
          "projectId": project_id.clone(),
          "source": "curseforge",
          "title": item.get("name").and_then(|v| v.as_str()).unwrap_or("Unknown Mod"),
          "description": item.get("summary").and_then(|v| v.as_str()).unwrap_or(""),
          "iconUrl": item.get("logo").and_then(|v| v.get("url")).and_then(|v| v.as_str()),
          "author": item.get("authors").and_then(|v| v.as_array()).and_then(|arr| arr.first()).and_then(|a| a.get("name")).and_then(|v| v.as_str()).unwrap_or("unknown"),
          "downloads": item.get("downloadCount").and_then(|v| v.as_u64()).unwrap_or(0),
          "follows": item.get("thumbsUpCount").and_then(|v| v.as_u64()).unwrap_or(0),
          "dateModified": item.get("dateModified").and_then(|v| v.as_str()),
          "latestVersionId": file_id,
          "categories": categories,
          "installed": installed.contains(&project_id)
        }));
    }

    let total_hits = payload
        .get("pagination")
        .and_then(|v| v.get("totalCount"))
        .and_then(|v| v.as_u64())
        .unwrap_or(hits.len() as u64);

    Ok(json!({
      "hits": hits,
      "offset": page_offset,
      "limit": capped,
      "totalHits": total_hits,
      "hasNextPage": (page_offset as u64) + (capped as u64) < total_hits
    }))
}

#[command]
pub async fn curseforge_mods_install(
    app: tauri::AppHandle,
    instance_id: String,
    project_id: String,
    file_id: Option<String>,
) -> AppResult<Value> {
    let api_key = curseforge_api_key(&app).ok_or_else(|| {
        "curseforgeModsInstall: CurseForge is not reachable (the Fishbattery API address is not configured)".to_string()
    })?;
    let safe_id = validate_id(&instance_id)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = inst
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("1.21.1")
        .to_string();
    let loader = inst
        .get("loader")
        .and_then(|v| v.as_str())
        .unwrap_or("fabric")
        .to_ascii_lowercase();
    let mod_id = parse_curseforge_numeric_id(&project_id)?;

    let client = reqwest::Client::new();
    let mod_detail: Value = client
        .get(api_key.url(format!("https://api.curseforge.com/v1/mods/{mod_id}")))
        .header("user-agent", MODRINTH_USER_AGENT)
        .headers(api_key.headers())
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;
    let mod_data = mod_detail.get("data").cloned().unwrap_or_else(|| json!({}));

    let selected_file: Value = if let Some(raw_file_id) = file_id.as_deref() {
        let numeric_file_id = raw_file_id
            .trim()
            .parse::<u64>()
            .map_err(|_| format!("curseforgeModsInstall: invalid fileId ({raw_file_id})"))?;
        let file_detail: Value = client
            .get(api_key.url(format!("https://api.curseforge.com/v1/mods/{mod_id}/files/{numeric_file_id}")))
            .header("user-agent", MODRINTH_USER_AGENT)
            .headers(api_key.headers())
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;
        file_detail.get("data").cloned().unwrap_or_else(|| json!({}))
    } else {
        let files_resp: Value = client
            .get(api_key.url(format!("https://api.curseforge.com/v1/mods/{mod_id}/files?pageSize=100&index=0")))
            .header("user-agent", MODRINTH_USER_AGENT)
            .headers(api_key.headers())
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;
        let files = files_resp
            .get("data")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        files
            .iter()
            .find(|file| {
                file.get("isAvailable")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true)
                    && curseforge_file_matches(file, &mc, &loader)
            })
            .cloned()
            .or_else(|| {
                files.iter()
                    .find(|file| file.get("isAvailable").and_then(|v| v.as_bool()).unwrap_or(true))
                    .cloned()
            })
            .ok_or_else(|| format!("No compatible CurseForge file found for {mc} ({loader})"))?
    };

    let selected_file_id = selected_file
        .get("id")
        .and_then(|v| v.as_u64())
        .ok_or_else(|| "curseforgeModsInstall: invalid selected file".to_string())?;
    let upstream = selected_file
        .get("fileName")
        .and_then(|v| v.as_str())
        .unwrap_or("curseforge-mod.jar")
        .to_string();
    let download_url = if let Some(url) = selected_file.get("downloadUrl").and_then(|v| v.as_str()) {
        url.to_string()
    } else {
        let url_resp: Value = client
            .get(api_key.url(format!(
                "https://api.curseforge.com/v1/mods/{mod_id}/files/{selected_file_id}/download-url"
            )))
            .header("user-agent", MODRINTH_USER_AGENT)
            .headers(api_key.headers())
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;
        url_resp
            .get("data")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "curseforgeModsInstall: missing download URL".to_string())?
            .to_string()
    };

    let bytes = client
        .get(download_url)
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .bytes()
        .await
        .map_err(into_error)?;

    let mods_dir = instance_dir(&app, &safe_id)?.join("mods");
    fs::create_dir_all(&mods_dir).map_err(into_error)?;
    let prefix = curseforge_mod_prefix(&project_id);
    for entry in fs::read_dir(&mods_dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with(&prefix) && (name.ends_with(".jar") || name.ends_with(".jar.disabled")) {
            let _ = fs::remove_file(entry.path());
        }
    }
    let placed_name = safe_curseforge_file_name(&project_id, &upstream);
    let placed_path = mods_dir.join(&placed_name);
    // Check the file against the hash the platform publishes before installing it.
    download::write_verified(&placed_path, &bytes, &Expected::from_curseforge(Some(&selected_file)))?;

    let mut cache = read_content_metadata(&app, &safe_id).unwrap_or_else(|_| json!({}));
    content_metadata_put(
        &mut cache,
        "mods",
        &placed_name,
        json!({
          "title": mod_data.get("name").and_then(|v| v.as_str()).unwrap_or("Installed Mod"),
          "description": mod_data.get("summary").and_then(|v| v.as_str()).unwrap_or(""),
          "iconUrl": mod_data.get("logo").and_then(|v| v.get("url")).and_then(|v| v.as_str()),
          "author": mod_data.get("authors").and_then(|v| v.as_array()).and_then(|arr| arr.first()).and_then(|a| a.get("name")).and_then(|v| v.as_str()).unwrap_or("unknown"),
          "source": "curseforge",
          "projectId": mod_id.to_string()
        }),
    );
    let _ = write_content_metadata(&app, &safe_id, &cache);

    Ok(json!({
      "ok": true,
      "projectId": mod_id.to_string(),
      "fileId": selected_file_id.to_string(),
      "fileName": placed_name
    }))
}

#[command]
pub async fn modrinth_content_install(
    app: tauri::AppHandle,
    instance_id: String,
    kind: String,
    project_id: String,
    version_id: Option<String>,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let kind_label = modrinth_content_kind_label(&kind)?;
    let db = read_db(&app)?;
    let inst = instance_entry(&db, &safe_id).ok_or_else(|| "Instance not found".to_string())?;
    let mc = inst
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("1.21.1")
        .to_string();
    let pid = project_id.trim();
    if pid.is_empty() {
        return Err("modrinthContentInstall: projectId missing".to_string());
    }

    let client = reqwest::Client::new();
    let version: Value = if let Some(v_id) = version_id {
        modrinth_get_json(
            &client,
            &format!(
                "https://api.modrinth.com/v2/version/{}",
                urlencoding::encode(v_id.trim())
            ),
        )
        .await?
    } else {
        let versions_url = modrinth_versions_endpoint(pid, Some(mc.as_str()), None)?;
        let versions: Vec<Value> = modrinth_get_json(&client, &versions_url).await?;
        let mut picked: Option<Value> = None;
        for v in versions {
            let game_versions = v
                .get("game_versions")
                .and_then(|x| x.as_array())
                .cloned()
                .unwrap_or_default();
            let has_mc = game_versions
                .iter()
                .any(|x| x.as_str() == Some(mc.as_str()));
            if !has_mc {
                continue;
            }
            let files = v
                .get("files")
                .and_then(|x| x.as_array())
                .cloned()
                .unwrap_or_default();
            if files.is_empty() {
                continue;
            }
            picked = Some(v);
            break;
        }
        picked
            .ok_or_else(|| format!("No compatible Modrinth {kind_label} version found for {mc}"))?
    };

    let files = version
        .get("files")
        .and_then(|x| x.as_array())
        .cloned()
        .unwrap_or_default();
    if files.is_empty() {
        return Err("modrinthContentInstall: no downloadable files".to_string());
    }
    let picked = files
        .iter()
        .find(|f| f.get("primary").and_then(|x| x.as_bool()) == Some(true))
        .cloned()
        .unwrap_or_else(|| files[0].clone());
    let file_url = picked
        .get("url")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    if file_url.trim().is_empty() {
        return Err("modrinthContentInstall: file url missing".to_string());
    }
    let upstream = picked
        .get("filename")
        .and_then(|x| x.as_str())
        .unwrap_or("content.zip")
        .to_string();

    let bytes = client
        .get(file_url.clone())
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .bytes()
        .await
        .map_err(into_error)?;

    let dir = modrinth_content_dir(&app, &safe_id, kind_label)?;
    let prefix = modrinth_content_prefix(kind_label, pid);
    for entry in fs::read_dir(&dir).map_err(into_error)? {
        let entry = entry.map_err(into_error)?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with(&prefix) && (name.ends_with(".zip") || name.ends_with(".zip.disabled"))
        {
            let _ = fs::remove_file(entry.path());
        }
    }
    let placed_name = safe_modrinth_content_file_name(kind_label, pid, &upstream);
    let placed_path = dir.join(&placed_name);
    // Check the file against the hash the platform publishes before installing it.
    download::write_verified(&placed_path, &bytes, &Expected::from_modrinth(Some(&picked)))?;

    let mut cache = read_content_metadata(&app, &safe_id).unwrap_or_else(|_| json!({}));
    let project_meta: Option<Value> = match client
        .get(format!(
            "https://api.modrinth.com/v2/project/{}",
            urlencoding::encode(pid)
        ))
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
    {
        Ok(resp) => match resp.error_for_status() {
            Ok(ok) => ok.json::<Value>().await.ok(),
            Err(_) => None,
        },
        Err(_) => None,
    };
    let cache_kind = if kind_label == "shaderpack" {
        "shaderpacks"
    } else {
        "resourcepacks"
    };
    let fallback_title = local_pack_query_from_file_name(cache_kind, &placed_name);
    content_metadata_put(
        &mut cache,
        cache_kind,
        &placed_name,
        json!({
          "title": project_meta
            .as_ref()
            .and_then(|v| v.get("title"))
            .and_then(|v| v.as_str())
            .filter(|v| !v.trim().is_empty())
            .unwrap_or(if fallback_title.trim().is_empty() { "Installed Pack" } else { fallback_title.as_str() }),
          "description": project_meta
            .as_ref()
            .and_then(|v| v.get("description"))
            .and_then(|v| v.as_str())
            .unwrap_or(""),
          "iconUrl": project_meta
            .as_ref()
            .and_then(|v| v.get("icon_url"))
            .and_then(|v| v.as_str()),
          "author": "unknown",
          "source": "modrinth",
          "projectId": pid
        }),
    );
    let _ = write_content_metadata(&app, &safe_id, &cache);

    Ok(json!({
      "ok": true,
      "kind": kind_label,
      "projectId": pid,
      "versionId": version.get("id").and_then(|x| x.as_str()).unwrap_or(""),
      "versionName": version.get("version_number").and_then(|x| x.as_str()).unwrap_or(""),
      "fileName": placed_name
    }))
}

#[command]
pub async fn vanilla_install(app: tauri::AppHandle, mc_version: String) -> AppResult<bool> {
    let mc = mc_version.trim();
    if mc.is_empty() {
        return Err("vanilla:install: mcVersion missing".to_string());
    }

    let manifest: MojangVersionManifest = reqwest::Client::new()
        .get("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json")
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;

    let entry = manifest
        .versions
        .into_iter()
        .find(|v| v.id == mc)
        .ok_or_else(|| format!("Unknown Minecraft version: {mc}"))?;

    let version_json: Value = reqwest::Client::new()
        .get(entry.url)
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;

    let vdir = versions_root(&app)?.join(mc);
    fs::create_dir_all(&vdir).map_err(into_error)?;
    let json_path = vdir.join(format!("{mc}.json"));
    download::write_atomic(
        &json_path,
        serde_json::to_string_pretty(&version_json).map_err(into_error)?.as_bytes(),
    )?;

    if let Some(client_url) = version_json
        .get("downloads")
        .and_then(|v| v.get("client"))
        .and_then(|v| v.get("url"))
        .and_then(|v| v.as_str())
    {
        let jar_path = vdir.join(format!("{mc}.jar"));
        let exp = Expected::from_mojang(version_json.get("downloads").and_then(|v| v.get("client")));
        if !download::file_matches(&jar_path, &exp) {
            let bytes = reqwest::Client::new()
                .get(client_url)
                .header("user-agent", MODRINTH_USER_AGENT)
                .send()
                .await
                .map_err(into_error)?
                .error_for_status()
                .map_err(into_error)?
                .bytes()
                .await
                .map_err(into_error)?;
            download::write_verified(&jar_path, &bytes, &exp)?;
        }
    }

    Ok(true)
}

#[command]
pub async fn fabric_pick_loader(mc_version: String) -> AppResult<String> {
    let resolved = loader_pick_version("fabric".to_string(), mc_version)
        .await?
        .ok_or_else(|| "fabric:pickLoader: could not resolve loader".to_string())?;
    Ok(resolved)
}

#[command]
pub async fn fabric_install(
    app: tauri::AppHandle,
    instance_id: String,
    mc_version: String,
    loader_version: String,
) -> AppResult<Value> {
    let mc = mc_version.trim().to_string();
    let lv = normalize_fabric_loader_version(&loader_version);
    if mc.is_empty() {
        return Err("fabric:install: mcVersion missing".to_string());
    }
    if lv.is_empty() {
        return Err("fabric:install: loaderVersion missing".to_string());
    }
    let _safe_id = validate_id(&instance_id)?;

    let _ = vanilla_install(app.clone(), mc.clone()).await?;
    let profile: Value = reqwest::Client::new()
        .get(format!(
            "https://meta.fabricmc.net/v2/versions/loader/{}/{}/profile/json",
            urlencoding::encode(&mc),
            urlencoding::encode(&lv)
        ))
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .json()
        .await
        .map_err(into_error)?;

    let fabric_id = format!("fabric-loader-{lv}-{mc}");
    let vdir = versions_root(&app)?.join(&fabric_id);
    fs::create_dir_all(&vdir).map_err(into_error)?;
    let out_json = vdir.join(format!("{fabric_id}.json"));
    let mut final_profile = profile.clone();
    final_profile["id"] = json!(fabric_id.clone());
    final_profile["inheritsFrom"] = json!(mc.clone());
    final_profile["jar"] = json!(mc.clone());
    final_profile["type"] = json!("release");
    download::write_atomic(
        &out_json,
        serde_json::to_string_pretty(&final_profile).map_err(into_error)?.as_bytes(),
    )?;

    let vanilla_jar = versions_root(&app)?.join(&mc).join(format!("{mc}.jar"));
    let out_jar = vdir.join(format!("{fabric_id}.jar"));
    if vanilla_jar.exists() {
        fs::copy(vanilla_jar, out_jar).map_err(into_error)?;
    }

    // Best-effort library prefetch for artifact entries present in profile JSON.
    if let Some(libs) = final_profile.get("libraries").and_then(|v| v.as_array()) {
        for lib in libs {
            let path = lib
                .get("downloads")
                .and_then(|v| v.get("artifact"))
                .and_then(|v| v.get("path"))
                .and_then(|v| v.as_str());
            let url = lib
                .get("downloads")
                .and_then(|v| v.get("artifact"))
                .and_then(|v| v.get("url"))
                .and_then(|v| v.as_str());
            let (Some(p), Some(u)) = (path, url) else {
                continue;
            };
            let target = libraries_root(&app)?.join(p);
            let exp = Expected::from_mojang(lib.get("downloads").and_then(|v| v.get("artifact")));
            if download::file_matches(&target, &exp) {
                continue;
            }
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(into_error)?;
            }
            let bytes = reqwest::Client::new()
                .get(u)
                .header("user-agent", MODRINTH_USER_AGENT)
                .send()
                .await
                .map_err(into_error)?
                .error_for_status()
                .map_err(into_error)?
                .bytes()
                .await
                .map_err(into_error)?;
            download::write_verified(&target, &bytes, &exp)?;
        }
    }

    Ok(json!({ "ok": true }))
}

#[command]
pub async fn provider_packs_install(
    app: tauri::AppHandle,
    provider: String,
    pack_id: String,
    defaults: Option<Value>,
) -> AppResult<Value> {
    let p = provider.trim().to_ascii_lowercase();
    if p != "atlauncher" && p != "ftb" && p != "curseforge" && p != "technic" {
        return Err(format!("providerPacksInstall: unsupported provider {p}"));
    }
    let pid = pack_id.trim();
    if pid.is_empty() {
        return Err("providerPacksInstall: packId missing".to_string());
    }

    let defaults = defaults.unwrap_or_else(|| json!({}));
    let default_name = defaults
        .get("name")
        .and_then(|v| v.as_str())
        .map(str::to_string);
    let default_mem = defaults
        .get("memoryMb")
        .and_then(|v| v.as_u64())
        .unwrap_or(6144);
    let account_id = defaults.get("accountId").cloned().unwrap_or(Value::Null);

    let db = read_db(&app)?;
    let name = unique_instance_name(
        &db,
        default_name
            .clone()
            .unwrap_or_else(|| format!("{} {}", p.to_ascii_uppercase(), pid))
            .as_str(),
    );
    let id = format!("{}-{}", p, now_ms());

    let mut mc_version = "latest".to_string();
    let mut notes = vec![];

    if p == "technic" {
        // Keep this explicit: no implicit file picker side-effects on "install".
        // Use pack_archive_import from the dedicated archive button flow.
        return Err(
      "providerPacksInstall: direct install is not available for technic in this build. Use 'Import pack archive'."
        .to_string(),
    );
    } else if p == "curseforge" {
        let api_key = curseforge_api_key(&app).ok_or_else(|| {
      "providerPacksInstall: CurseForge is not reachable (the Fishbattery API address is not configured)".to_string()
    })?;
        let numeric_token = {
            let base = pid.strip_prefix("cf-").unwrap_or(pid);
            let digits = base
                .chars()
                .skip_while(|c| !c.is_ascii_digit())
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>();
            if digits.is_empty() {
                base.to_string()
            } else {
                digits
            }
        };
        let mod_id = numeric_token
            .parse::<u64>()
            .map_err(|_| format!("providerPacksInstall: invalid CurseForge pack id ({pid})"))?;

        let client = reqwest::Client::new();
        let mod_detail: Value = client
            .get(api_key.url(format!("https://api.curseforge.com/v1/mods/{mod_id}")))
            .header("user-agent", MODRINTH_USER_AGENT)
            .headers(api_key.headers())
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;
        let mod_data = mod_detail.get("data").cloned().unwrap_or_else(|| json!({}));
        let provider_name = mod_data
            .get("name")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_string);
        let provider_icon_url = mod_data
            .get("logo")
            .and_then(|v| v.get("url"))
            .and_then(|v| v.as_str())
            .map(str::to_string);

        let files_resp: Value = client
            .get(api_key.url(format!(
                "https://api.curseforge.com/v1/mods/{mod_id}/files?pageSize=50&index=0"
            )))
            .header("user-agent", MODRINTH_USER_AGENT)
            .headers(api_key.headers())
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;
        let files = files_resp
            .get("data")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        if files.is_empty() {
            return Err("providerPacksInstall: no installable CurseForge files found".to_string());
        }

        let selected = files
            .iter()
            .find(|f| {
                f.get("isAvailable")
                    .and_then(|x| x.as_bool())
                    .unwrap_or(true)
            })
            .cloned()
            .unwrap_or_else(|| files[0].clone());
        let file_id = selected
            .get("id")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "providerPacksInstall: invalid CurseForge file id".to_string())?;
        let file_name = selected
            .get("fileName")
            .and_then(|v| v.as_str())
            .unwrap_or("curseforge-pack.zip")
            .to_string();
        let game_versions = selected
            .get("gameVersions")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str().map(str::to_string))
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();

        if let Some(v) = detect_mc_from_curseforge_versions(&game_versions) {
            mc_version = v;
        } else if let Some(v) = mod_data
            .get("latestFilesIndexes")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|x| x.get("gameVersion"))
            .and_then(|x| x.as_str())
        {
            mc_version = v.to_string();
        }
        let loader_kind = detect_loader_from_curseforge_versions(&game_versions);

        let download_url = if let Some(url) = selected.get("downloadUrl").and_then(|v| v.as_str()) {
            url.to_string()
        } else {
            let url_resp: Value = client
                .get(api_key.url(format!(
                    "https://api.curseforge.com/v1/mods/{mod_id}/files/{file_id}/download-url"
                )))
                .header("user-agent", MODRINTH_USER_AGENT)
                .headers(api_key.headers())
                .send()
                .await
                .map_err(into_error)?
                .error_for_status()
                .map_err(into_error)?
                .json()
                .await
                .map_err(into_error)?;
            url_resp
                .get("data")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "providerPacksInstall: missing CurseForge download URL".to_string())?
                .to_string()
        };

        let cf_base_name = default_name
            .clone()
            .filter(|v| !v.trim().is_empty())
            .or(provider_name)
            .unwrap_or_else(|| format!("CurseForge {mod_id}"));
        let cf_name = unique_instance_name(&db, &cf_base_name);

        let mut cfg = json!({
          "id": id,
          "name": cf_name,
          "accountId": account_id,
          "mcVersion": mc_version,
          "loader": loader_kind,
          "memoryMb": default_mem,
          "instancePreset": "none",
          "jvmArgsOverride": Value::Null,
          "syncEnabled": true,
          // Which pack this is, for FPS sessions and estimates.
          "packSource": "curseforge",
          "packProjectId": mod_id.to_string(),
          "packVersionId": file_id.to_string()
        });
        if loader_kind != "vanilla" {
            let resolved = loader_pick_version(loader_kind.clone(), mc_version.clone()).await?;
            match loader_kind.as_str() {
                "fabric" => cfg["fabricLoaderVersion"] = json!(resolved),
                "quilt" => cfg["quiltLoaderVersion"] = json!(resolved),
                "forge" => cfg["forgeVersion"] = json!(resolved),
                "neoforge" => cfg["neoforgeVersion"] = json!(resolved),
                _ => {}
            }
        }

        let mut created = instances_create(app.clone(), cfg.clone())?;
        let created_id = created
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "providerPacksInstall: missing created instance id".to_string())?
            .to_string();
        let mut created_loader = created
            .get("loader")
            .and_then(|v| v.as_str())
            .unwrap_or("vanilla")
            .to_string();
        let mut created_mc = created
            .get("mcVersion")
            .and_then(|v| v.as_str())
            .unwrap_or("latest")
            .to_string();

        let pack_bytes = client
            .get(download_url)
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .bytes()
            .await
            .map_err(into_error)?;
        let mut archive =
            ZipArchive::new(std::io::Cursor::new(pack_bytes.to_vec())).map_err(into_error)?;
        let out_root = instance_dir(&app, &created_id)?;
        let mut installed_manifest_mods = 0usize;
        let mut content_meta =
            read_content_metadata(&app, &created_id).unwrap_or_else(|_| json!({}));
        let mut content_meta_dirty = false;

        let mut manifest: Option<Value> = None;
        if let Ok(mut mf) = archive.by_name("manifest.json") {
            let mut raw = String::new();
            mf.read_to_string(&mut raw).map_err(into_error)?;
            if let Ok(parsed) = serde_json::from_str::<Value>(&raw) {
                manifest = Some(parsed);
            }
        }

        if let Some(mf) = manifest.as_ref() {
            let mut effective_loader = created_loader.clone();
            let mut effective_mc = created_mc.clone();
            if let Some(v) = mf
                .get("minecraft")
                .and_then(|x| x.get("version"))
                .and_then(|x| x.as_str())
                .map(str::trim)
                .filter(|v| !v.is_empty())
            {
                effective_mc = v.to_string();
            }
            let manifest_loader = detect_loader_from_curseforge_manifest(mf);
            if manifest_loader != "vanilla" || effective_loader == "vanilla" {
                effective_loader = manifest_loader;
            }

            if effective_loader != created_loader || effective_mc != created_mc {
                let mut patch = json!({
                  "mcVersion": effective_mc,
                  "loader": effective_loader,
                  "fabricLoaderVersion": Value::Null,
                  "quiltLoaderVersion": Value::Null,
                  "forgeVersion": Value::Null,
                  "neoforgeVersion": Value::Null,
                });
                if effective_loader != "vanilla" {
                    let resolved =
                        loader_pick_version(effective_loader.clone(), effective_mc.clone()).await?;
                    match effective_loader.as_str() {
                        "fabric" => patch["fabricLoaderVersion"] = json!(resolved),
                        "quilt" => patch["quiltLoaderVersion"] = json!(resolved),
                        "forge" => patch["forgeVersion"] = json!(resolved),
                        "neoforge" => patch["neoforgeVersion"] = json!(resolved),
                        _ => {}
                    }
                }
                created = instances_update(app.clone(), created_id.clone(), patch)?;
                created_loader = created
                    .get("loader")
                    .and_then(|v| v.as_str())
                    .unwrap_or("vanilla")
                    .to_string();
                created_mc = created
                    .get("mcVersion")
                    .and_then(|v| v.as_str())
                    .unwrap_or("latest")
                    .to_string();
                notes.push(format!(
                    "Using CurseForge manifest runtime: {} {}.",
                    created_loader, created_mc
                ));
            }
        }

        let _ = loader_install(
            app.clone(),
            created_id.clone(),
            created_mc.clone(),
            created_loader.clone(),
            if created_loader == "fabric" {
                created
                    .get("fabricLoaderVersion")
                    .and_then(|v| v.as_str())
                    .map(str::to_string)
            } else if created_loader == "quilt" {
                created
                    .get("quiltLoaderVersion")
                    .and_then(|v| v.as_str())
                    .map(str::to_string)
            } else if created_loader == "forge" {
                created
                    .get("forgeVersion")
                    .and_then(|v| v.as_str())
                    .map(str::to_string)
            } else if created_loader == "neoforge" {
                created
                    .get("neoforgeVersion")
                    .and_then(|v| v.as_str())
                    .map(str::to_string)
            } else {
                None
            },
        )
        .await?;

        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(into_error)?;
            if !entry.is_file() {
                continue;
            }
            let entry_name = entry.name().replace('\\', "/");
            let rel_opt = if entry_name.starts_with("overrides/") {
                Some(entry_name["overrides/".len()..].to_string())
            } else if entry_name.starts_with("client-overrides/") {
                Some(entry_name["client-overrides/".len()..].to_string())
            } else {
                None
            };
            let Some(rel) = rel_opt else {
                continue;
            };
            if rel.trim().is_empty() || !is_safe_relative_archive_path(&rel) {
                continue;
            }
            let out = out_root.join(rel);
            if let Some(parent) = out.parent() {
                fs::create_dir_all(parent).map_err(into_error)?;
            }
            let mut writer = fs::File::create(out).map_err(into_error)?;
            std::io::copy(&mut entry, &mut writer).map_err(into_error)?;
        }

        if let Some(icon_url) = provider_icon_url {
            let _ = instances_set_icon_from_url(app.clone(), created_id.clone(), icon_url).await;
        } else if let Some(label) = created.get("name").and_then(|v| v.as_str()) {
            let _ = instances_set_icon_fallback(
                app.clone(),
                created_id.clone(),
                label.to_string(),
                Some("blue".to_string()),
            );
        }

        if let Some(mf) = manifest {
            if let Some(files) = mf.get("files").and_then(|v| v.as_array()) {
                let mods_dir = out_root.join("mods");
                fs::create_dir_all(&mods_dir).map_err(into_error)?;
                for item in files {
                    let required = item
                        .get("required")
                        .and_then(|x| x.as_bool())
                        .unwrap_or(true);
                    if !required {
                        continue;
                    }
                    let dep_mod_id = match item.get("projectID").and_then(|x| x.as_u64()) {
                        Some(v) => v,
                        None => continue,
                    };
                    let dep_file_id = match item.get("fileID").and_then(|x| x.as_u64()) {
                        Some(v) => v,
                        None => continue,
                    };
                    let file_detail: Value = match client
                        .get(api_key.url(format!(
                            "https://api.curseforge.com/v1/mods/{dep_mod_id}/files/{dep_file_id}"
                        )))
                        .header("user-agent", MODRINTH_USER_AGENT)
                        .headers(api_key.headers())
                        .send()
                        .await
                    {
                        Ok(resp) => match resp.error_for_status() {
                            Ok(ok) => ok.json().await.map_err(into_error)?,
                            Err(_) => continue,
                        },
                        Err(_) => continue,
                    };
                    let dep_data = file_detail
                        .get("data")
                        .cloned()
                        .unwrap_or_else(|| json!({}));
                    let dep_name = dep_data
                        .get("fileName")
                        .and_then(|v| v.as_str())
                        .map(str::to_string)
                        .unwrap_or_else(|| format!("cf-{dep_mod_id}-{dep_file_id}.jar"));
                    let dep_url =
                        if let Some(url) = dep_data.get("downloadUrl").and_then(|v| v.as_str()) {
                            url.to_string()
                        } else {
                            let url_resp: Value = match client
                                .get(api_key.url(format!(
                "https://api.curseforge.com/v1/mods/{dep_mod_id}/files/{dep_file_id}/download-url"
              )))
                                .header("user-agent", MODRINTH_USER_AGENT)
                                .headers(api_key.headers())
                                .send()
                                .await
                            {
                                Ok(resp) => match resp.error_for_status() {
                                    Ok(ok) => ok.json().await.map_err(into_error)?,
                                    Err(_) => continue,
                                },
                                Err(_) => continue,
                            };
                            match url_resp.get("data").and_then(|v| v.as_str()) {
                                Some(v) => v.to_string(),
                                None => continue,
                            }
                        };
                    let dep_bytes = match client
                        .get(dep_url)
                        .header("user-agent", MODRINTH_USER_AGENT)
                        .send()
                        .await
                    {
                        Ok(resp) => match resp.error_for_status() {
                            Ok(ok) => ok.bytes().await.map_err(into_error)?,
                            Err(_) => continue,
                        },
                        Err(_) => continue,
                    };
                    // Verify against CurseForge's published SHA-1; keep the API-provided name inside mods/.
                    download::write_verified(
                        &mods_dir.join(safe_basename(&dep_name)),
                        &dep_bytes,
                        &Expected::from_curseforge(Some(&dep_data)),
                    )?;
                    let fallback_title = local_mod_query_from_file_name(&dep_name);
                    content_metadata_put(
                        &mut content_meta,
                        "mods",
                        &dep_name,
                        json!({
                          "title": dep_data
                            .get("displayName")
                            .and_then(|v| v.as_str())
                            .filter(|v| !v.trim().is_empty())
                            .unwrap_or(if fallback_title.trim().is_empty() { "Installed Mod" } else { fallback_title.as_str() }),
                          "description": dep_data.get("fileName").and_then(|v| v.as_str()).unwrap_or("Installed from CurseForge pack"),
                          "iconUrl": Value::Null,
                          "author": "unknown",
                          "source": "curseforge",
                          "projectId": dep_mod_id.to_string()
                        }),
                    );
                    content_meta_dirty = true;
                    installed_manifest_mods += 1;
                }
            }
        }

        if content_meta_dirty {
            let _ = write_content_metadata(&app, &created_id, &content_meta);
        }

        notes.push(format!("Installed CurseForge pack archive: {file_name}"));
        notes.push(format!(
            "Resolved {installed_manifest_mods} required manifest mod files."
        ));
        return Ok(json!({
          "instance": created,
          "notes": notes
        }));
    } else if p == "ftb" {
        let numeric = pid.strip_prefix("ftb-").unwrap_or(pid);
        if let Ok(pack_id_num) = numeric.parse::<u64>() {
            let detail: Value = reqwest::Client::new()
                .get(format!(
                    "https://api.modpacks.ch/public/modpack/{pack_id_num}"
                ))
                .header("user-agent", MODRINTH_USER_AGENT)
                .send()
                .await
                .map_err(into_error)?
                .error_for_status()
                .map_err(into_error)?
                .json()
                .await
                .map_err(into_error)?;
            let version_id = detail
                .get("versions")
                .and_then(|x| x.as_array())
                .and_then(|arr| arr.first())
                .and_then(|x| x.get("id"))
                .and_then(|x| x.as_u64());
            if let Some(v) = detail
                .get("versions")
                .and_then(|x| x.as_array())
                .and_then(|arr| arr.first())
                .and_then(|x| x.get("targets"))
                .and_then(|x| x.as_array())
            {
                if let Some(game) = v.iter().find(|t| {
                    t.get("type").and_then(|x| x.as_str()) == Some("game")
                        || t.get("name").and_then(|x| x.as_str()) == Some("minecraft")
                }) {
                    if let Some(ver) = game.get("version").and_then(|x| x.as_str()) {
                        mc_version = ver.to_string();
                    }
                }
            }
            let mut loader_kind = "vanilla".to_string();
            if let Some(v) = detail
                .get("versions")
                .and_then(|x| x.as_array())
                .and_then(|arr| arr.first())
                .and_then(|x| x.get("targets"))
                .and_then(|x| x.as_array())
            {
                if let Some(modloader) = v
                    .iter()
                    .find(|t| t.get("type").and_then(|x| x.as_str()) == Some("modloader"))
                {
                    let loader_name = modloader
                        .get("name")
                        .and_then(|x| x.as_str())
                        .unwrap_or("vanilla")
                        .to_ascii_lowercase();
                    loader_kind = if loader_name.contains("fabric") {
                        "fabric".to_string()
                    } else if loader_name.contains("quilt") {
                        "quilt".to_string()
                    } else if loader_name.contains("neoforge") || loader_name.contains("neo") {
                        "neoforge".to_string()
                    } else if loader_name.contains("forge") {
                        "forge".to_string()
                    } else {
                        "vanilla".to_string()
                    };
                }
            }
            let mut cfg = json!({
              "id": id,
              "name": name,
              "accountId": account_id,
              "mcVersion": mc_version,
              "loader": loader_kind,
              "memoryMb": default_mem,
              "instancePreset": "none",
              "jvmArgsOverride": Value::Null,
              "syncEnabled": true
            });
            if loader_kind != "vanilla" {
                let resolved = loader_pick_version(loader_kind.clone(), mc_version.clone()).await?;
                match loader_kind.as_str() {
                    "fabric" => cfg["fabricLoaderVersion"] = json!(resolved),
                    "quilt" => cfg["quiltLoaderVersion"] = json!(resolved),
                    "forge" => cfg["forgeVersion"] = json!(resolved),
                    "neoforge" => cfg["neoforgeVersion"] = json!(resolved),
                    _ => {}
                }
            }
            let created = instances_create(app.clone(), cfg.clone())?;
            let _ = loader_install(
                app.clone(),
                created
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string(),
                created
                    .get("mcVersion")
                    .and_then(|v| v.as_str())
                    .unwrap_or("latest")
                    .to_string(),
                created
                    .get("loader")
                    .and_then(|v| v.as_str())
                    .unwrap_or("vanilla")
                    .to_string(),
                if created.get("loader").and_then(|v| v.as_str()) == Some("fabric") {
                    created
                        .get("fabricLoaderVersion")
                        .and_then(|v| v.as_str())
                        .map(str::to_string)
                } else if created.get("loader").and_then(|v| v.as_str()) == Some("quilt") {
                    created
                        .get("quiltLoaderVersion")
                        .and_then(|v| v.as_str())
                        .map(str::to_string)
                } else if created.get("loader").and_then(|v| v.as_str()) == Some("forge") {
                    created
                        .get("forgeVersion")
                        .and_then(|v| v.as_str())
                        .map(str::to_string)
                } else if created.get("loader").and_then(|v| v.as_str()) == Some("neoforge") {
                    created
                        .get("neoforgeVersion")
                        .and_then(|v| v.as_str())
                        .map(str::to_string)
                } else {
                    None
                },
            )
            .await?;

            if let Some(v_id) = version_id {
                let version_detail: Value = reqwest::Client::new()
                    .get(format!(
                        "https://api.modpacks.ch/public/modpack/{pack_id_num}/{v_id}"
                    ))
                    .header("user-agent", MODRINTH_USER_AGENT)
                    .send()
                    .await
                    .map_err(into_error)?
                    .error_for_status()
                    .map_err(into_error)?
                    .json()
                    .await
                    .map_err(into_error)?;
                if let Some(files) = version_detail.get("files").and_then(|x| x.as_array()) {
                    let root = created
                        .get("id")
                        .and_then(|v| v.as_str())
                        .map(|x| instance_dir(&app, x))
                        .transpose()?
                        .ok_or_else(|| {
                            "providerPacksInstall: missing created instance id".to_string()
                        })?;
                    let client = reqwest::Client::new();
                    let mut downloaded = 0usize;
                    for f in files {
                        if f.get("serveronly").and_then(|x| x.as_bool()) == Some(true) {
                            continue;
                        }
                        if f.get("optional").and_then(|x| x.as_bool()) == Some(true) {
                            continue;
                        }
                        let name = f.get("name").and_then(|x| x.as_str()).unwrap_or("").trim();
                        let url = f.get("url").and_then(|x| x.as_str()).unwrap_or("").trim();
                        if name.is_empty() || url.is_empty() {
                            continue;
                        }
                        let rel_base = f
                            .get("path")
                            .and_then(|x| x.as_str())
                            .unwrap_or("")
                            .trim_start_matches("./")
                            .replace('\\', "/");
                        let rel = if rel_base.is_empty() {
                            name.to_string()
                        } else {
                            format!("{rel_base}/{name}")
                        };
                        if !is_safe_relative_archive_path(&rel) {
                            continue;
                        }
                        let out = root.join(&rel);
                        if let Some(parent) = out.parent() {
                            fs::create_dir_all(parent).map_err(into_error)?;
                        }
                        let bytes = client
                            .get(url)
                            .header("user-agent", MODRINTH_USER_AGENT)
                            .send()
                            .await
                            .map_err(into_error)?
                            .error_for_status()
                            .map_err(into_error)?
                            .bytes()
                            .await
                            .map_err(into_error)?;
                        // FTB lists sha1 + size for each pack file.
                        download::write_verified(&out, &bytes, &Expected::from_mojang(Some(f)))?;
                        downloaded += 1;
                    }
                    notes.push(format!(
                        "Downloaded {downloaded} required files from FTB metadata."
                    ));
                }
            }

            notes.push(format!("Installed FTB pack ({pid}) with loader setup."));
            return Ok(json!({
              "instance": created,
              "notes": notes
            }));
        }
        return Err("providerPacksInstall: invalid FTB pack id".to_string());
    } else {
        let safe = pid.strip_prefix("atl-").unwrap_or(pid);
        let latest: Value = reqwest::Client::new()
            .get(format!(
                "https://api.atlauncher.com/v1/pack/{}/latest",
                urlencoding::encode(safe)
            ))
            .header("user-agent", MODRINTH_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?
            .error_for_status()
            .map_err(into_error)?
            .json()
            .await
            .map_err(into_error)?;
        if let Some(ver) = latest
            .get("data")
            .and_then(|d| d.get("minecraftVersion"))
            .and_then(|x| x.as_str())
        {
            mc_version = ver.to_string();
        }
        notes.push(format!(
            "Created instance from ATLauncher metadata ({pid})."
        ));
        notes.push(
            "Direct ATLauncher file sync is not available from current public API.".to_string(),
        );
    }

    let created = instances_create(
        app.clone(),
        json!({
          "id": id,
          "name": name,
          "accountId": account_id,
          "mcVersion": mc_version,
          "loader": "vanilla",
          "memoryMb": default_mem,
          "instancePreset": "none",
          "jvmArgsOverride": Value::Null,
          "syncEnabled": true
        }),
    )?;
    let _ = vanilla_install(
        app.clone(),
        created
            .get("mcVersion")
            .and_then(|v| v.as_str())
            .unwrap_or("latest")
            .to_string(),
    )
    .await;

    Ok(json!({
      "instance": created,
      "notes": notes
    }))
}

#[command]
pub async fn modrinth_packs_install(app: tauri::AppHandle, payload: Value) -> AppResult<Value> {
    let project_id = payload
        .get("projectId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .ok_or_else(|| "modrinthPacksInstall: projectId missing".to_string())?
        .to_string();
    let version_id = payload
        .get("versionId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);
    let requested_mc_version = payload
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);
    let requested_loader = payload
        .get("loader")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(|v| v.to_ascii_lowercase());
    let require_compatibility = payload
        .get("requireCompatibility")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let account_id = payload.get("accountId").cloned().unwrap_or(Value::Null);
    let memory_mb = payload
        .get("memoryMb")
        .and_then(|v| v.as_u64())
        .unwrap_or(6144);
    let name_override = payload
        .get("nameOverride")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);

    let client = reqwest::Client::new();
    let version: ModrinthVersion = if let Some(v_id) = version_id.clone() {
        modrinth_get_json(
            &client,
            &format!(
                "https://api.modrinth.com/v2/version/{}",
                urlencoding::encode(&v_id)
            ),
        )
        .await?
    } else {
        let versions_url = modrinth_versions_endpoint(
            &project_id,
            requested_mc_version.as_deref(),
            requested_loader.as_deref(),
        )?;
        let mut versions: Vec<ModrinthVersion> = modrinth_get_json(&client, &versions_url).await?;
        versions.retain(|v| !v.files.is_empty());
        if let Some(mc) = requested_mc_version.as_deref() {
            versions.retain(|v| v.game_versions.iter().any(|gv| gv == mc));
        }
        if let Some(loader_hint) = requested_loader.as_deref() {
            if loader_hint != "vanilla" {
                versions.retain(|v| {
                    if loader_hint == "quilt" {
                        v.loaders
                            .iter()
                            .any(|l| matches!(l.as_str(), "quilt" | "fabric"))
                    } else {
                        v.loaders.iter().any(|l| l == loader_hint)
                    }
                });
            }
        }
        if versions.is_empty() && !require_compatibility {
            let fallback_url = modrinth_versions_endpoint(&project_id, None, None)?;
            versions = modrinth_get_json(&client, &fallback_url).await?;
            versions.retain(|v| !v.files.is_empty());
        }
        versions.into_iter().next().ok_or_else(|| {
            if let (Some(mc), Some(loader_hint)) =
                (requested_mc_version.as_deref(), requested_loader.as_deref())
            {
                format!(
            "modrinthPacksInstall: no compatible version found for Minecraft {mc} ({loader_hint})"
          )
            } else if let Some(mc) = requested_mc_version.as_deref() {
                format!("modrinthPacksInstall: no compatible version found for Minecraft {mc}")
            } else {
                "modrinthPacksInstall: no installable versions found".to_string()
            }
        })?
    };

    let pack_file = version
        .files
        .iter()
        .find(|f| f.primary.unwrap_or(false))
        .or_else(|| version.files.first())
        .ok_or_else(|| "modrinthPacksInstall: no downloadable file found".to_string())?;

    let pack_bytes = client
        .get(&pack_file.url)
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .bytes()
        .await
        .map_err(into_error)?;

    let mut idx_raw = String::new();
    {
        let cursor = std::io::Cursor::new(pack_bytes.to_vec());
        let mut zip = ZipArchive::new(cursor).map_err(into_error)?;
        let mut idx = zip
            .by_name("modrinth.index.json")
            .map_err(|_| "Invalid .mrpack: missing modrinth.index.json".to_string())?;
        idx.read_to_string(&mut idx_raw).map_err(into_error)?;
    }
    let index: MrpackIndex = serde_json::from_str(&idx_raw).map_err(into_error)?;

    let loader = loader_from_modrinth(&version);
    let mc_version = index
        .dependencies
        .get("minecraft")
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .or_else(|| {
            version
                .game_versions
                .first()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        })
        .unwrap_or_else(|| "latest".to_string());
    let loader_version_from_pack = match loader.as_str() {
        "forge" => index
            .dependencies
            .get("forge")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        "neoforge" => index
            .dependencies
            .get("neoforge")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        "fabric" => index
            .dependencies
            .get("fabric-loader")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        "quilt" => index
            .dependencies
            .get("quilt-loader")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        _ => None,
    };

    let mut db = read_db(&app)?;
    let desired_name = name_override.unwrap_or_else(|| {
        if version.name.trim().is_empty() {
            format!("Modpack {project_id}")
        } else {
            version.name.clone()
        }
    });
    let unique_name = unique_instance_name(&db, &desired_name);
    let new_id = format!("modrinth-{}", now_ms());

    let mut cfg = json!({
      "id": new_id,
      "name": unique_name,
      "accountId": account_id,
      "mcVersion": mc_version,
      "loader": loader,
      "memoryMb": memory_mb,
      "instancePreset": "none",
      "jvmArgsOverride": Value::Null,
      "syncEnabled": true,
      // Which pack this is, for FPS sessions and estimates.
      "packSource": "modrinth",
      "packProjectId": project_id,
      "packVersionId": version.id
    });

    if loader != "vanilla" {
        let resolved = if let Some(v) = loader_version_from_pack.clone() {
            Some(v)
        } else {
            loader_pick_version(loader.clone(), mc_version.clone()).await?
        };
        match loader.as_str() {
            "fabric" => cfg["fabricLoaderVersion"] = json!(resolved),
            "quilt" => cfg["quiltLoaderVersion"] = json!(resolved),
            "forge" => cfg["forgeVersion"] = json!(resolved),
            "neoforge" => cfg["neoforgeVersion"] = json!(resolved),
            _ => {}
        }
    }

    let created = instances_create(app.clone(), cfg.clone())?;
    // Refresh db after create.
    db = read_db(&app)?;
    let _ = db;

    let install_loader_res = loader_install(
        app.clone(),
        new_id.clone(),
        mc_version.clone(),
        loader.clone(),
        if loader == "fabric" {
            cfg.get("fabricLoaderVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "quilt" {
            cfg.get("quiltLoaderVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "forge" {
            cfg.get("forgeVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "neoforge" {
            cfg.get("neoforgeVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else {
            None
        },
    )
    .await?;
    if loader == "forge" || loader == "neoforge" {
        if let Some(resolved_after_install) = install_loader_res
            .get("loaderVersion")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_string)
        {
            let mut patch = json!({});
            if loader == "forge" {
                patch["forgeVersion"] = json!(resolved_after_install);
            } else {
                patch["neoforgeVersion"] = json!(resolved_after_install);
            }
            let _ = instances_update(app.clone(), new_id.clone(), patch)?;
        }
    }

    let cursor = std::io::Cursor::new(pack_bytes.to_vec());
    let mut zip = ZipArchive::new(cursor).map_err(into_error)?;
    let out_root = instance_dir(&app, &new_id)?;
    fs::create_dir_all(&out_root).map_err(into_error)?;

    for f in index.files {
        if f.path.trim().is_empty() || !is_safe_relative_archive_path(&f.path) {
            continue;
        }
        if f.downloads.is_empty() {
            continue;
        }
        download_mrpack_file(&client, &f, &out_root.join(&f.path)).await?;
    }

    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(into_error)?;
        if !entry.is_file() {
            continue;
        }
        let name = entry.name().replace('\\', "/");
        let prefix = if name.starts_with("overrides/") {
            "overrides/"
        } else if name.starts_with("client-overrides/") {
            "client-overrides/"
        } else {
            ""
        };
        if prefix.is_empty() {
            continue;
        }
        let rel = &name[prefix.len()..];
        if !is_safe_relative_archive_path(rel) {
            continue;
        }
        let out = out_root.join(rel);
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut writer = fs::File::create(out).map_err(into_error)?;
        std::io::copy(&mut entry, &mut writer).map_err(into_error)?;
    }

    Ok(json!({
      "instance": created,
      "version": {
        "id": version.id,
        "name": version.name,
        "versionNumber": version.version_number
      }
    }))
}

#[command]
pub async fn pack_archive_apply_to_instance(
    app: tauri::AppHandle,
    instance_id: String,
    payload: Value,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let picked = FileDialog::new()
        .set_title("Import Pack Archive Into Instance")
        .add_filter("Pack archives", &["zip", "mrpack"])
        .pick_file();
    let Some(zip_path) = picked else {
        return Ok(json!({ "ok": false, "canceled": true }));
    };
    apply_pack_archive_to_instance_from_path(app, safe_id, zip_path, payload).await
}

#[command]
pub async fn pack_archive_import(app: tauri::AppHandle, payload: Value) -> AppResult<Value> {
    let given = payload
        .get("path")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let picked = match given {
        Some(path) => Some(checked_archive_path(path)?),
        None => FileDialog::new()
            .set_title("Import Pack Archive")
            .add_filter("Pack archives", &["zip", "mrpack"])
            .pick_file(),
    };
    let Some(zip_path) = picked else {
        return Ok(json!({ "ok": false, "canceled": true }));
    };

    import_pack_archive_from_path(app, zip_path, payload).await
}

#[command]
pub async fn modrinth_packs_apply_to_instance(
    app: tauri::AppHandle,
    instance_id: String,
    payload: Value,
) -> AppResult<Value> {
    let safe_id = validate_id(&instance_id)?;
    let project_id = payload
        .get("projectId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .ok_or_else(|| "modrinthPacksApplyToInstance: projectId missing".to_string())?
        .to_string();
    let version_id = payload
        .get("versionId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);
    let requested_mc_version = payload
        .get("mcVersion")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(str::to_string);
    let requested_loader = payload
        .get("loader")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(|v| v.to_ascii_lowercase());
    let require_compatibility = payload
        .get("requireCompatibility")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let memory_mb = payload
        .get("memoryMb")
        .and_then(|v| v.as_u64())
        .unwrap_or(6144);

    let db = read_db(&app)?;
    let existing = instance_entry(&db, &safe_id)
        .ok_or_else(|| "modrinthPacksApplyToInstance: instance not found".to_string())?;
    let preserved_name = existing
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Instance")
        .to_string();
    let preserved_account = existing.get("accountId").cloned().unwrap_or(Value::Null);
    drop(db);

    let client = reqwest::Client::new();
    let version: ModrinthVersion = if let Some(v_id) = version_id.clone() {
        modrinth_get_json(
            &client,
            &format!(
                "https://api.modrinth.com/v2/version/{}",
                urlencoding::encode(&v_id)
            ),
        )
        .await?
    } else {
        let versions_url = modrinth_versions_endpoint(
            &project_id,
            requested_mc_version.as_deref(),
            requested_loader.as_deref(),
        )?;
        let mut versions: Vec<ModrinthVersion> = modrinth_get_json(&client, &versions_url).await?;
        versions.retain(|v| !v.files.is_empty());
        if let Some(mc) = requested_mc_version.as_deref() {
            versions.retain(|v| v.game_versions.iter().any(|gv| gv == mc));
        }
        if let Some(loader_hint) = requested_loader.as_deref() {
            if loader_hint != "vanilla" {
                versions.retain(|v| {
                    if loader_hint == "quilt" {
                        v.loaders
                            .iter()
                            .any(|l| matches!(l.as_str(), "quilt" | "fabric"))
                    } else {
                        v.loaders.iter().any(|l| l == loader_hint)
                    }
                });
            }
        }
        if versions.is_empty() && !require_compatibility {
            let fallback_url = modrinth_versions_endpoint(&project_id, None, None)?;
            versions = modrinth_get_json(&client, &fallback_url).await?;
            versions.retain(|v| !v.files.is_empty());
        }
        versions
      .into_iter()
      .next()
      .ok_or_else(|| {
        if let (Some(mc), Some(loader_hint)) =
          (requested_mc_version.as_deref(), requested_loader.as_deref())
        {
          format!(
            "modrinthPacksApplyToInstance: no compatible version found for Minecraft {mc} ({loader_hint})"
          )
        } else if let Some(mc) = requested_mc_version.as_deref() {
          format!(
            "modrinthPacksApplyToInstance: no compatible version found for Minecraft {mc}"
          )
        } else {
          "modrinthPacksApplyToInstance: no installable versions found".to_string()
        }
      })?
    };

    let pack_file = version
        .files
        .iter()
        .find(|f| f.primary.unwrap_or(false))
        .or_else(|| version.files.first())
        .ok_or_else(|| "modrinthPacksApplyToInstance: no downloadable file found".to_string())?;

    let pack_bytes = client
        .get(&pack_file.url)
        .header("user-agent", MODRINTH_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?
        .error_for_status()
        .map_err(into_error)?
        .bytes()
        .await
        .map_err(into_error)?;

    let mut idx_raw = String::new();
    {
        let cursor = std::io::Cursor::new(pack_bytes.to_vec());
        let mut zip = ZipArchive::new(cursor).map_err(into_error)?;
        let mut idx = zip
            .by_name("modrinth.index.json")
            .map_err(|_| "Invalid .mrpack: missing modrinth.index.json".to_string())?;
        idx.read_to_string(&mut idx_raw).map_err(into_error)?;
    }
    let index: MrpackIndex = serde_json::from_str(&idx_raw).map_err(into_error)?;

    let loader = loader_from_modrinth(&version);
    let mc_version = index
        .dependencies
        .get("minecraft")
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .or_else(|| {
            version
                .game_versions
                .first()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        })
        .unwrap_or_else(|| "latest".to_string());
    let loader_version_from_pack = match loader.as_str() {
        "forge" => index
            .dependencies
            .get("forge")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        "neoforge" => index
            .dependencies
            .get("neoforge")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        "fabric" => index
            .dependencies
            .get("fabric-loader")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        "quilt" => index
            .dependencies
            .get("quilt-loader")
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        _ => None,
    };

    let mut patch = json!({
      "name": preserved_name,
      "accountId": preserved_account,
      "mcVersion": mc_version,
      "loader": loader,
      "memoryMb": memory_mb,
      "fabricLoaderVersion": Value::Null,
      "quiltLoaderVersion": Value::Null,
      "forgeVersion": Value::Null,
      "neoforgeVersion": Value::Null,
    });

    if loader != "vanilla" {
        let resolved = if let Some(v) = loader_version_from_pack.clone() {
            Some(v)
        } else {
            loader_pick_version(loader.clone(), mc_version.clone()).await?
        };
        match loader.as_str() {
            "fabric" => patch["fabricLoaderVersion"] = json!(resolved),
            "quilt" => patch["quiltLoaderVersion"] = json!(resolved),
            "forge" => patch["forgeVersion"] = json!(resolved),
            "neoforge" => patch["neoforgeVersion"] = json!(resolved),
            _ => {}
        }
    }

    let mut updated = instances_update(app.clone(), safe_id.clone(), patch)?;

    let install_loader_res = loader_install(
        app.clone(),
        safe_id.clone(),
        mc_version.clone(),
        loader.clone(),
        if loader == "fabric" {
            updated
                .get("fabricLoaderVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "quilt" {
            updated
                .get("quiltLoaderVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "forge" {
            updated
                .get("forgeVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else if loader == "neoforge" {
            updated
                .get("neoforgeVersion")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        } else {
            None
        },
    )
    .await?;

    if loader == "forge" || loader == "neoforge" {
        if let Some(resolved_after_install) = install_loader_res
            .get("loaderVersion")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_string)
        {
            let mut loader_patch = json!({});
            if loader == "forge" {
                loader_patch["forgeVersion"] = json!(resolved_after_install);
            } else {
                loader_patch["neoforgeVersion"] = json!(resolved_after_install);
            }
            updated = instances_update(app.clone(), safe_id.clone(), loader_patch)?;
        }
    }

    let cursor = std::io::Cursor::new(pack_bytes.to_vec());
    let mut zip = ZipArchive::new(cursor).map_err(into_error)?;
    let out_root = instance_dir(&app, &safe_id)?;
    fs::create_dir_all(&out_root).map_err(into_error)?;

    for f in index.files {
        if f.path.trim().is_empty() || !is_safe_relative_archive_path(&f.path) {
            continue;
        }
        if f.downloads.is_empty() {
            continue;
        }
        download_mrpack_file(&client, &f, &out_root.join(&f.path)).await?;
    }

    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(into_error)?;
        if !entry.is_file() {
            continue;
        }
        let name = entry.name().replace('\\', "/");
        let prefix = if name.starts_with("overrides/") {
            "overrides/"
        } else if name.starts_with("client-overrides/") {
            "client-overrides/"
        } else {
            ""
        };
        if prefix.is_empty() {
            continue;
        }
        let rel = &name[prefix.len()..];
        if !is_safe_relative_archive_path(rel) {
            continue;
        }
        let out = out_root.join(rel);
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(into_error)?;
        }
        let mut writer = fs::File::create(out).map_err(into_error)?;
        std::io::copy(&mut entry, &mut writer).map_err(into_error)?;
    }

    Ok(json!({
      "instance": updated,
      "version": {
        "id": version.id,
        "name": version.name,
        "versionNumber": version.version_number
      }
    }))
}

#[cfg(test)]
mod world_sync_tests {
    use super::*;

    fn scratch_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join("fishbattery-world-sync-tests")
            .join(format!("{name}-{}-{}", std::process::id(), now_ms()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn make_zip(path: &Path, entries: &[(&str, &[u8])]) {
        let mut zip = ZipWriter::new(fs::File::create(path).unwrap());
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        for (name, data) in entries {
            zip.start_file(*name, opts).unwrap();
            zip.write_all(data).unwrap();
        }
        zip.finish().unwrap();
    }

    fn make_world(dir: &Path, marker: &str) {
        fs::create_dir_all(dir.join("region")).unwrap();
        fs::write(dir.join("level.dat"), marker).unwrap();
        fs::write(dir.join("region").join("r.0.0.mca"), format!("{marker}-region")).unwrap();
    }

    fn read(path: &Path) -> String {
        fs::read_to_string(path).unwrap()
    }

    fn staging_is_empty(work: &Path) -> bool {
        match fs::read_dir(work.join("staging")) {
            Ok(mut entries) => entries.next().is_none(),
            Err(_) => true,
        }
    }

    #[test]
    fn installs_new_world_without_backup() {
        let root = scratch_dir("new");
        let (saves, work) = (root.join("saves"), root.join("work"));
        let archive = root.join("w.zip");
        make_zip(&archive, &[("level.dat", b"cloud"), ("region/r.0.0.mca", b"cloud-region")]);
        let backup = install_world_sync_archive(&archive, &saves, &work, "World", false).unwrap();
        assert!(backup.is_none());
        assert_eq!(read(&saves.join("World/level.dat")), "cloud");
        assert_eq!(read(&saves.join("World/region/r.0.0.mca")), "cloud-region");
        assert!(staging_is_empty(&work));
    }

    #[test]
    fn corrupt_download_leaves_existing_world_untouched() {
        let root = scratch_dir("corrupt");
        let (saves, work) = (root.join("saves"), root.join("work"));
        make_world(&saves.join("World"), "local");
        let archive = root.join("w.zip");
        fs::write(&archive, b"this is not a zip, e.g. a truncated download").unwrap();
        let err = install_world_sync_archive(&archive, &saves, &work, "World", true).unwrap_err();
        assert!(err.contains("not changed"), "{err}");
        assert_eq!(read(&saves.join("World/level.dat")), "local");
        assert_eq!(read(&saves.join("World/region/r.0.0.mca")), "local-region");
        assert!(staging_is_empty(&work));
        assert!(!work.join("backups").exists());
    }

    #[test]
    fn archive_without_level_dat_is_rejected() {
        let root = scratch_dir("nolevel");
        let (saves, work) = (root.join("saves"), root.join("work"));
        make_world(&saves.join("World"), "local");
        let archive = root.join("w.zip");
        make_zip(&archive, &[("region/r.0.0.mca", b"partial")]);
        let err = install_world_sync_archive(&archive, &saves, &work, "World", true).unwrap_err();
        assert!(err.contains("level.dat"), "{err}");
        assert_eq!(read(&saves.join("World/level.dat")), "local");
        assert!(staging_is_empty(&work));
    }

    #[test]
    fn overwrite_moves_old_world_to_backup() {
        let root = scratch_dir("overwrite");
        let (saves, work) = (root.join("saves"), root.join("work"));
        make_world(&saves.join("World"), "local");
        let archive = root.join("w.zip");
        make_zip(&archive, &[("level.dat", b"cloud")]);
        let backup = install_world_sync_archive(&archive, &saves, &work, "World", true)
            .unwrap()
            .expect("backup path");
        assert_eq!(read(&saves.join("World/level.dat")), "cloud");
        assert!(!saves.join("World/region").exists(), "old files must not leak into the new world");
        assert_eq!(read(&backup.join("level.dat")), "local");
        assert_eq!(read(&backup.join("region/r.0.0.mca")), "local-region");
        assert!(backup.starts_with(work.join("backups")));
    }

    #[test]
    fn existing_world_without_overwrite_is_refused() {
        let root = scratch_dir("noover");
        let (saves, work) = (root.join("saves"), root.join("work"));
        make_world(&saves.join("World"), "local");
        let archive = root.join("w.zip");
        make_zip(&archive, &[("level.dat", b"cloud")]);
        let err = install_world_sync_archive(&archive, &saves, &work, "World", false).unwrap_err();
        assert!(err.contains("already exists"), "{err}");
        assert_eq!(read(&saves.join("World/level.dat")), "local");
    }

    #[test]
    fn keeps_only_the_newest_backups() {
        let root = scratch_dir("prune");
        let (saves, work) = (root.join("saves"), root.join("work"));
        make_world(&saves.join("World"), "v0");
        // An unrelated world's backup must survive pruning.
        fs::create_dir_all(work.join("backups").join("Other-1")).unwrap();
        for i in 1..=5 {
            let archive = root.join(format!("w{i}.zip"));
            make_zip(&archive, &[("level.dat", format!("v{i}").as_bytes())]);
            install_world_sync_archive(&archive, &saves, &work, "World", true).unwrap();
            std::thread::sleep(Duration::from_millis(3));
        }
        let mut kept: Vec<String> = fs::read_dir(work.join("backups"))
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| p.file_name().unwrap().to_string_lossy().starts_with("World-"))
            .map(|p| read(&p.join("level.dat")))
            .collect();
        kept.sort();
        assert_eq!(kept, vec!["v2", "v3", "v4"]);
        assert!(work.join("backups").join("Other-1").exists());
        assert_eq!(read(&saves.join("World/level.dat")), "v5");
    }

    #[test]
    fn archive_entries_cannot_escape_the_world_folder() {
        let root = scratch_dir("zipslip");
        let (saves, work) = (root.join("saves"), root.join("work"));
        let archive = root.join("w.zip");
        make_zip(&archive, &[("level.dat", b"cloud"), ("../../escaped.txt", b"bad")]);
        install_world_sync_archive(&archive, &saves, &work, "World", false).unwrap();
        assert!(!root.join("escaped.txt").exists());
        assert!(!saves.join("escaped.txt").exists());
        assert!(!work.join("escaped.txt").exists());
    }

    #[test]
    fn upload_archive_skips_session_lock() {
        let root = scratch_dir("upload");
        let world = root.join("World");
        make_world(&world, "local");
        fs::write(world.join("session.lock"), b"locked").unwrap();
        let archive = root.join("up.zip");
        write_world_sync_archive(&world, &archive).unwrap();
        let mut zip = ZipArchive::new(fs::File::open(&archive).unwrap()).unwrap();
        let names: BTreeSet<String> = (0..zip.len()).map(|i| zip.by_index(i).unwrap().name().to_string()).collect();
        assert!(names.contains("level.dat"));
        assert!(names.contains("region/r.0.0.mca"));
        assert!(!names.contains("session.lock"));
    }

    #[test]
    fn temp_file_paths_are_confined_to_the_temp_folder() {
        let root = scratch_dir("confine");
        let temp_root = root.join("world-sync");
        fs::create_dir_all(&temp_root).unwrap();
        let inside = temp_root.join("a.zip");
        fs::write(&inside, b"zip").unwrap();
        let outside = root.join("precious.zip");
        fs::write(&outside, b"keep me").unwrap();
        let not_zip = temp_root.join("notes.txt");
        fs::write(&not_zip, b"txt").unwrap();

        assert!(resolve_world_sync_temp_file(inside.to_str().unwrap(), &temp_root).is_ok());
        assert!(resolve_world_sync_temp_file(outside.to_str().unwrap(), &temp_root).is_err());
        let traversal = temp_root.join("..").join("precious.zip");
        assert!(resolve_world_sync_temp_file(traversal.to_str().unwrap(), &temp_root).is_err());
        assert!(resolve_world_sync_temp_file(not_zip.to_str().unwrap(), &temp_root).is_err());
        assert!(resolve_world_sync_temp_file(temp_root.to_str().unwrap(), &temp_root).is_err());
        #[cfg(unix)]
        {
            let link = temp_root.join("link.zip");
            std::os::unix::fs::symlink(&outside, &link).unwrap();
            assert!(resolve_world_sync_temp_file(link.to_str().unwrap(), &temp_root).is_err());
        }
        assert_eq!(read(&outside), "keep me");
    }

    #[test]
    fn only_https_urls_are_accepted() {
        assert!(require_https_url("https://bucket.r2.example/x?sig=1", "t").is_ok());
        assert!(require_https_url("http://bucket.r2.example/x", "t").is_err());
        assert!(require_https_url("file:///etc/passwd", "t").is_err());
        assert!(require_https_url("not a url", "t").is_err());
    }
}

#[cfg(test)]
mod curseforge_access_tests {
    use super::*;

    #[test]
    fn curseforge_goes_through_the_fishbattery_proxy_without_a_key() {
        let access = curseforge_access_from(None, Some("https://api.fishbattery.app".into())).unwrap();
        assert_eq!(
            access.url("https://api.curseforge.com/v1/mods/search"),
            "https://api.fishbattery.app/v1/curseforge/mods/search"
        );
        assert_eq!(
            access.url(format!("https://api.curseforge.com/v1/mods/{}/files/{}/download-url", 1, 2)),
            "https://api.fishbattery.app/v1/curseforge/mods/1/files/2/download-url"
        );
        assert!(access.headers().get("x-api-key").is_none(), "no key is sent to the proxy");
    }

    #[test]
    fn a_developer_key_calls_curseforge_directly() {
        let access = curseforge_access_from(Some(" dev-key ".into()), Some("https://api.fishbattery.app".into())).unwrap();
        assert_eq!(access.url("https://api.curseforge.com/v1/mods/5"), "https://api.curseforge.com/v1/mods/5");
        assert_eq!(access.headers().get("x-api-key").unwrap(), "dev-key");
        // A placeholder or blank key falls back to the proxy.
        assert!(matches!(curseforge_access_from(Some("placeholder api key".into()), Some("https://x".into())), Some(CurseForgeAccess::Proxy(_))));
        assert!(matches!(curseforge_access_from(Some("  ".into()), Some("https://x".into())), Some(CurseForgeAccess::Proxy(_))));
        assert!(curseforge_access_from(None, None).is_none());
    }
}

#[cfg(test)]
mod external_profile_tests {
    use super::*;

    fn scratch_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join("fishbattery-external-profile-tests")
            .join(format!("{name}-{}-{}", std::process::id(), now_ms()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn ini_values_are_read_and_unquoted() {
        let text = "[General]\nInstanceType=OneSix\nname=\"My Pack\"\niconKey=custom_icon\n";
        assert_eq!(ini_value(text, "name").as_deref(), Some("My Pack"));
        assert_eq!(ini_value(text, "iconKey").as_deref(), Some("custom_icon"));
        assert_eq!(ini_value(text, "missing"), None);
    }

    #[test]
    fn prism_instance_with_forge_is_parsed() {
        let launcher = scratch_dir("prism-forge");
        let inst = launcher.join("instances").join("Better Pack");
        fs::create_dir_all(inst.join(".minecraft").join("mods")).unwrap();
        fs::create_dir_all(launcher.join("icons")).unwrap();
        fs::write(launcher.join("icons").join("pack_icon.png"), b"png").unwrap();
        fs::write(inst.join("instance.cfg"), "[General]\nname=Better Pack 2\niconKey=pack_icon\n").unwrap();
        fs::write(
            inst.join("mmc-pack.json"),
            r#"{"components":[{"uid":"org.lwjgl3","version":"3.3.1"},{"uid":"net.minecraft","version":"1.20.1"},{"uid":"net.minecraftforge","version":"47.2.0"}],"formatVersion":1}"#,
        )
        .unwrap();

        let meta = parse_prism_profile_meta(&inst, "Better Pack");
        assert_eq!(meta.name, "Better Pack 2");
        assert_eq!(meta.mc_version.as_deref(), Some("1.20.1"));
        assert_eq!(meta.loader, "forge");
        assert_eq!(meta.loader_version.as_deref(), Some("1.20.1-47.2.0"));
        assert_eq!(meta.icon_path, Some(launcher.join("icons").join("pack_icon.png")));
        assert_eq!(meta.content_root, inst.join(".minecraft"));
        let _ = fs::remove_dir_all(&launcher);
    }

    #[test]
    fn prism_instance_with_fabric_and_no_icon_or_game_folder() {
        let launcher = scratch_dir("prism-fabric");
        let inst = launcher.join("instances").join("Fabric Test");
        fs::create_dir_all(&inst).unwrap();
        fs::write(inst.join("instance.cfg"), "name=Fabric Test\niconKey=grass\n").unwrap();
        fs::write(
            inst.join("mmc-pack.json"),
            r#"{"components":[{"uid":"net.minecraft","cachedVersion":"1.21.1"},{"uid":"net.fabricmc.intermediary","version":"1.21.1"},{"uid":"net.fabricmc.fabric-loader","version":"0.16.9"}]}"#,
        )
        .unwrap();

        let meta = parse_prism_profile_meta(&inst, "Fabric Test");
        assert_eq!(meta.mc_version.as_deref(), Some("1.21.1"));
        assert_eq!(meta.loader, "fabric");
        assert_eq!(meta.loader_version.as_deref(), Some("0.16.9"));
        assert_eq!(meta.icon_path, None);
        assert!(!meta.content_root.is_dir());
        let _ = fs::remove_dir_all(&launcher);
    }

    #[test]
    fn prism_custom_instance_dir_is_respected() {
        let launcher = scratch_dir("prism-cfg");
        assert_eq!(prism_instances_dir(&launcher), launcher.join("instances"));
        fs::write(launcher.join("prismlauncher.cfg"), "InstanceDir=my-instances\n").unwrap();
        assert_eq!(prism_instances_dir(&launcher), launcher.join("my-instances"));
        let _ = fs::remove_dir_all(&launcher);
    }
}

/// Index of the Cape Bridge jar built for exactly `mc` and `loader`
/// (`fishbattery-cape-bridge-<modver>-<mc>-<loader>.jar`). "1.21" must not match the 1.21.1 jar.
fn is_bridge_jar_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    (lower.ends_with(".jar") || lower.ends_with(".jar.disabled"))
        && (lower.contains("cape-bridge") || (lower.contains("fishbattery") && lower.contains("bridge")))
}

pub(crate) fn instance_mods_dir(app: &tauri::AppHandle, instance_id: &str) -> Option<PathBuf> {
    instance_dir(app, instance_id).ok().map(|d| d.join("mods"))
}

/// Removes every Cape Bridge jar from a mods folder except `keep`.
pub(crate) fn remove_bridge_jars(mods_dir: &Path, keep: Option<&str>) {
    let Ok(entries) = fs::read_dir(mods_dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if Some(name.as_str()) == keep || !is_bridge_jar_name(&name) || !entry.path().is_file() {
            continue;
        }
        let _ = fs::remove_file(entry.path());
    }
}

/// The Cape Bridge jar already in the mods folder for exactly this version and loader.
pub(crate) fn local_bridge_jar(mods_dir: &Path, mc: &str, loader: &str) -> Option<String> {
    let entries = fs::read_dir(mods_dir).ok()?;
    let names: Vec<String> = entries
        .flatten()
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| is_bridge_jar_name(n) && n.to_ascii_lowercase().ends_with(".jar"))
        .collect();
    let refs: Vec<&str> = names.iter().map(String::as_str).collect();
    pick_bridge_asset(&refs, mc, loader).map(|i| names[i].clone())
}

fn pick_bridge_asset(names: &[&str], mc: &str, loader: &str) -> Option<usize> {
    let suffix = format!("-{}-{}.jar", mc.to_ascii_lowercase(), loader.to_ascii_lowercase());
    names
        .iter()
        .position(|name| name.to_ascii_lowercase().ends_with(&suffix))
}

#[cfg(test)]
mod bridge_asset_tests {
    use super::pick_bridge_asset;

    const ASSETS: [&str; 8] = [
        "fishbattery-cape-bridge-1.4.0-1.21-fabric.jar",
        "fishbattery-cape-bridge-1.4.0-1.21.1-fabric.jar",
        "fishbattery-cape-bridge-1.4.0-1.21.11-fabric.jar",
        "fishbattery-cape-bridge-1.4.0-1.21.11-quilt.jar",
        "fishbattery-cape-bridge-1.4.0-1.16.2-fabric.jar",
        "fishbattery-cape-bridge-1.4.0-sources.jar",
        "fishbattery-cape-bridge-1.4.0-1.21.1-neoforge.jar",
        "fishbattery-cape-bridge-1.4.0-1.20.1-forge.jar",
    ];

    #[test]
    fn picks_the_exact_version_and_loader() {
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21", "fabric"), Some(0));
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21.1", "fabric"), Some(1));
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21.11", "fabric"), Some(2));
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21.11", "quilt"), Some(3));
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21.1", "neoforge"), Some(6));
        assert_eq!(pick_bridge_asset(&ASSETS, "1.20.1", "forge"), Some(7));
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21.1", "forge"), None);
    }

    #[test]
    fn stale_bridge_jars_are_removed() {
        let dir = std::env::temp_dir().join(format!("fb-bridge-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        for name in [
            "fishbattery-cape-bridge-1.5.0-26.3-fabric.jar",
            "fishbattery-cape-bridge-1.5.0-1.21.1-fabric.jar",
            "sodium-fabric-0.6.0.jar",
        ] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        assert_eq!(
            super::local_bridge_jar(&dir, "1.21.1", "fabric").as_deref(),
            Some("fishbattery-cape-bridge-1.5.0-1.21.1-fabric.jar")
        );
        assert_eq!(super::local_bridge_jar(&dir, "26.2", "fabric"), None);
        super::remove_bridge_jars(&dir, Some("fishbattery-cape-bridge-1.5.0-1.21.1-fabric.jar"));
        assert!(!dir.join("fishbattery-cape-bridge-1.5.0-26.3-fabric.jar").exists());
        assert!(dir.join("fishbattery-cape-bridge-1.5.0-1.21.1-fabric.jar").exists());
        assert!(dir.join("sodium-fabric-0.6.0.jar").exists());
        super::remove_bridge_jars(&dir, None);
        assert!(!dir.join("fishbattery-cape-bridge-1.5.0-1.21.1-fabric.jar").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn never_falls_back_to_another_version() {
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21.4", "fabric"), None);
        assert_eq!(pick_bridge_asset(&ASSETS, "1.21", "quilt"), None);
        assert_eq!(pick_bridge_asset(&["fishbattery-cape-bridge-1.4.0-1.16.2-fabric.jar"], "1.21.11", "fabric"), None);
    }
}

#[cfg(test)]
mod modrinth_app_db_tests {
    use super::*;

    #[test]
    fn reads_current_instances_schema() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE instances (id TEXT, path TEXT, applied_content_set_id TEXT, name TEXT, icon_path TEXT);
             CREATE TABLE instance_content_sets (id TEXT, instance_id TEXT, game_version TEXT, loader TEXT, loader_version TEXT);
             INSERT INTO instances VALUES ('i1', 'Fabulously Optimized', 'c1', 'Fabulously Optimized', NULL);
             INSERT INTO instance_content_sets VALUES ('c1', 'i1', '26.2', 'fabric', '0.20.1');",
        )
        .unwrap();
        let rows = modrinth_db_rows_from(&conn);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].path, "Fabulously Optimized");
        assert_eq!(rows[0].game_version.as_deref(), Some("26.2"));
        assert_eq!(rows[0].loader.as_deref(), Some("fabric"));
        assert_eq!(rows[0].loader_version.as_deref(), Some("0.20.1"));
    }

    #[test]
    fn reads_legacy_profiles_schema() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE profiles (path TEXT, name TEXT, icon_path TEXT, game_version TEXT, mod_loader TEXT, mod_loader_version TEXT);
             INSERT INTO profiles VALUES ('Cobblemon', 'Cobblemon', NULL, '1.21.1', 'fabric', NULL);",
        )
        .unwrap();
        let rows = modrinth_db_rows_from(&conn);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].game_version.as_deref(), Some("1.21.1"));
        assert_eq!(rows[0].loader_version, None);
    }
}

#[cfg(test)]
mod instance_tombstone_tests {
    use super::*;

    #[test]
    fn records_and_overwrites_deletion_times() {
        let mut db = json!({ "instances": [] });
        record_instance_tombstone(&mut db, "a1", 100);
        record_instance_tombstone(&mut db, "b1", 200);
        record_instance_tombstone(&mut db, "a1", 300);
        assert_eq!(db["deletedInstances"], json!({ "a1": 300, "b1": 200 }));
        // normalize_db keeps the record.
        let db = normalize_db(db);
        assert_eq!(db["deletedInstances"]["b1"], json!(200));
    }
}
