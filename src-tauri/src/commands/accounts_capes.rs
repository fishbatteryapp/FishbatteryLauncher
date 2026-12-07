use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use tauri::command;
use tauri::Manager;
use tokio::time::sleep;

use crate::error::{into_error, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredAccount {
    pub id: String,
    pub username: String,
    #[serde(rename = "mclcAuth")]
    pub mclc_auth: serde_json::Value,
    #[serde(rename = "accessToken")]
    pub access_token: Option<String>,
    #[serde(rename = "msmcRefreshToken")]
    pub msmc_refresh_token: Option<String>,
    #[serde(rename = "addedAt")]
    pub added_at: u64,
    /// The tokens above live in the OS credential store, not in accounts.json.
    #[serde(default, rename = "tokensInKeychain", skip_serializing_if = "std::ops::Not::not")]
    pub tokens_in_keychain: bool,
}

const DEVICE_AUTH_CLIENT_ID: &str = "00000000441cc96b";
const DEVICE_AUTH_SCOPE: &str = "service::user.auth.xboxlive.com::MBI_SSL";
const DEVICE_AUTH_TIMEOUT: Duration = Duration::from_secs(5 * 60);

#[derive(Debug, Clone, Deserialize)]
struct DeviceCodeResponse {
    user_code: String,
    device_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
}

#[derive(Debug, Clone, Deserialize)]
struct MicrosoftAccessTokenResponse {
    access_token: String,
    #[serde(default)]
    refresh_token: String,
}

#[derive(Debug, Clone, Deserialize)]
struct MicrosoftDeviceErrorResponse {
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct XboxLiveAuthResponse {
    token: String,
    display_claims: HashMap<String, Vec<HashMap<String, String>>>,
}

#[derive(Debug, Clone, Deserialize)]
struct MinecraftAccessTokenResponse {
    username: String,
    access_token: String,
}

#[derive(Debug, Clone, Deserialize)]
struct MinecraftProfileResponse {
    id: String,
    name: String,
}

#[derive(Debug, Clone, Deserialize)]
struct MinecraftOwnershipResponse {
    items: Vec<serde_json::Value>,
}

fn http_error_message(status: reqwest::StatusCode, body: &str, fallback: &str) -> String {
    let text = body.trim();
    if text.is_empty() {
        format!("{fallback} (HTTP {})", status.as_u16())
    } else {
        format!("{fallback} (HTTP {}): {text}", status.as_u16())
    }
}

async fn request_device_code(client: &reqwest::Client) -> AppResult<DeviceCodeResponse> {
    let res = client
        .post("https://login.live.com/oauth20_connect.srf")
        .form(&[
            ("scope", DEVICE_AUTH_SCOPE),
            ("client_id", DEVICE_AUTH_CLIENT_ID),
            ("response_type", "device_code"),
        ])
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        return Err(http_error_message(
            status,
            &text,
            "Microsoft device sign-in could not be started",
        ));
    }
    serde_json::from_str::<DeviceCodeResponse>(&text).map_err(into_error)
}

async fn poll_device_access_token(
    client: &reqwest::Client,
    device: &DeviceCodeResponse,
) -> AppResult<MicrosoftAccessTokenResponse> {
    let timeout = Instant::now() + DEVICE_AUTH_TIMEOUT.min(Duration::from_secs(device.expires_in));
    let interval = Duration::from_secs(device.interval.max(1));

    while Instant::now() < timeout {
        sleep(interval).await;

        let res = client
            .post("https://login.live.com/oauth20_token.srf")
            .form(&[
                ("client_id", DEVICE_AUTH_CLIENT_ID),
                ("device_code", device.device_code.as_str()),
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ])
            .send()
            .await
            .map_err(into_error)?;
        let status = res.status();
        let text = res.text().await.map_err(into_error)?;

        if status.is_success() {
            if let Ok(token) = serde_json::from_str::<MicrosoftAccessTokenResponse>(&text) {
                return Ok(token);
            }
        }

        if let Ok(err) = serde_json::from_str::<MicrosoftDeviceErrorResponse>(&text) {
            match err.error.as_deref().unwrap_or_default() {
                "authorization_pending" | "slow_down" => continue,
                "authorization_declined" => {
                    return Err("Microsoft sign-in was cancelled.".to_string());
                }
                "expired_token" => {
                    return Err(
                        "Microsoft sign-in timed out. Retry and finish the browser sign-in sooner."
                            .to_string(),
                    );
                }
                _ => {
                    let detail = err
                        .error_description
                        .or(err.error)
                        .unwrap_or_else(|| "Unknown device sign-in error".to_string());
                    return Err(format!("Microsoft sign-in failed: {detail}"));
                }
            }
        }
    }

    Err("Microsoft sign-in timed out. Retry and finish the browser sign-in sooner.".to_string())
}

async fn refresh_microsoft_access_token(
    client: &reqwest::Client,
    refresh_token: &str,
) -> AppResult<MicrosoftAccessTokenResponse> {
    let token = refresh_token.trim();
    if token.is_empty() {
        return Err("Minecraft account is missing the Microsoft refresh token. Remove and re-add the account.".to_string());
    }

    let res = client
        .post("https://login.live.com/oauth20_token.srf")
        .form(&[
            ("client_id", DEVICE_AUTH_CLIENT_ID),
            ("refresh_token", token),
            ("grant_type", "refresh_token"),
            ("scope", DEVICE_AUTH_SCOPE),
        ])
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        return Err(http_error_message(
            status,
            &text,
            "Microsoft session refresh failed",
        ));
    }
    serde_json::from_str::<MicrosoftAccessTokenResponse>(&text).map_err(into_error)
}

async fn authenticate_xbox_live(
    client: &reqwest::Client,
    microsoft_access_token: &str,
) -> AppResult<(String, String)> {
    let res = client
        .post("https://user.auth.xboxlive.com/user/authenticate")
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .header(reqwest::header::ACCEPT, "application/json")
        .header("x-xbl-contract-version", "1")
        .json(&serde_json::json!({
          "Properties": {
            "AuthMethod": "RPS",
            "SiteName": "user.auth.xboxlive.com",
            "RpsTicket": microsoft_access_token,
          },
          "RelyingParty": "http://auth.xboxlive.com",
          "TokenType": "JWT",
        }))
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        return Err(http_error_message(
            status,
            &text,
            "Xbox Live authentication failed",
        ));
    }
    let payload = serde_json::from_str::<XboxLiveAuthResponse>(&text).map_err(into_error)?;
    let user_hash = payload
        .display_claims
        .get("xui")
        .and_then(|rows| rows.first())
        .and_then(|row| row.get("uhs"))
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            "Xbox Live authentication succeeded but no user hash was returned.".to_string()
        })?;
    Ok((payload.token, user_hash))
}

async fn obtain_xsts_for_minecraft(
    client: &reqwest::Client,
    xbox_token: &str,
) -> AppResult<String> {
    let res = client
        .post("https://xsts.auth.xboxlive.com/xsts/authorize")
        .header(reqwest::header::ACCEPT, "application/json")
        .json(&serde_json::json!({
          "Properties": {
            "SandboxId": "RETAIL",
            "UserTokens": [xbox_token]
          },
          "RelyingParty": "rp://api.minecraftservices.com/",
          "TokenType": "JWT"
        }))
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        return Err(http_error_message(
            status,
            &text,
            "Xbox security token generation failed",
        ));
    }
    let payload = serde_json::from_str::<XboxLiveAuthResponse>(&text).map_err(into_error)?;
    Ok(payload.token)
}

async fn authenticate_minecraft(
    client: &reqwest::Client,
    user_hash: &str,
    xsts_token: &str,
) -> AppResult<MinecraftAccessTokenResponse> {
    let res = client
        .post("https://api.minecraftservices.com/authentication/login_with_xbox")
        .header(reqwest::header::ACCEPT, "application/json")
        .json(&serde_json::json!({
          "identityToken": format!("XBL3.0 x={user_hash};{xsts_token}")
        }))
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        return Err(http_error_message(
            status,
            &text,
            "Minecraft authentication failed after Xbox sign-in",
        ));
    }
    serde_json::from_str::<MinecraftAccessTokenResponse>(&text).map_err(into_error)
}

async fn fetch_minecraft_profile_with_token(
    client: &reqwest::Client,
    minecraft_access_token: &str,
) -> AppResult<MinecraftProfileResponse> {
    let res = client
        .get("https://api.minecraftservices.com/minecraft/profile")
        .header(
            reqwest::header::AUTHORIZATION,
            format!("Bearer {minecraft_access_token}"),
        )
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        if status.as_u16() == 404 {
            return Err("Microsoft sign-in succeeded, but this account does not appear to own Minecraft Java.".to_string());
        }
        return Err(http_error_message(
            status,
            &text,
            "Minecraft profile lookup failed",
        ));
    }
    serde_json::from_str::<MinecraftProfileResponse>(&text).map_err(into_error)
}

async fn verify_minecraft_ownership(
    client: &reqwest::Client,
    minecraft_access_token: &str,
) -> AppResult<()> {
    let res = client
        .get("https://api.minecraftservices.com/entitlements/mcstore")
        .header(
            reqwest::header::AUTHORIZATION,
            format!("Bearer {minecraft_access_token}"),
        )
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        return Err(http_error_message(
            status,
            &text,
            "Minecraft ownership check failed",
        ));
    }
    let payload = serde_json::from_str::<MinecraftOwnershipResponse>(&text).map_err(into_error)?;
    if payload.items.is_empty() {
        return Err(
            "Microsoft sign-in succeeded, but this account does not appear to own Minecraft Java."
                .to_string(),
        );
    }
    Ok(())
}

async fn add_account_via_device_code() -> AppResult<StoredAccount> {
    let client = reqwest::Client::new();
    let device = request_device_code(&client).await?;
    let url = format!(
        "{}?otc={}",
        device.verification_uri,
        urlencoding::encode(&device.user_code)
    );
    webbrowser::open(&url).map_err(into_error)?;

    let microsoft = poll_device_access_token(&client, &device).await?;
    let (xbox_token, user_hash) = authenticate_xbox_live(&client, &microsoft.access_token).await?;
    let xsts_token = obtain_xsts_for_minecraft(&client, &xbox_token).await?;
    let minecraft = authenticate_minecraft(&client, &user_hash, &xsts_token).await?;
    verify_minecraft_ownership(&client, &minecraft.access_token).await?;
    let profile = fetch_minecraft_profile_with_token(&client, &minecraft.access_token).await?;

    Ok(StoredAccount {
        id: profile.id.clone(),
        username: profile.name.clone(),
        mclc_auth: serde_json::json!({
          "access_token": minecraft.access_token,
          "token_type": "Bearer",
          "uuid": profile.id,
          "name": profile.name,
          "meta": {
            "type": "Xbox",
            "xuid": minecraft.username,
          },
          "user_properties": {}
        }),
        access_token: Some(minecraft.access_token),
        msmc_refresh_token: Some(microsoft.refresh_token)
            .filter(|value| !value.trim().is_empty()),
        added_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0),

        tokens_in_keychain: false,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccountsDb {
    #[serde(rename = "activeId")]
    pub active_id: Option<String>,
    pub accounts: Vec<StoredAccount>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalCapeItem {
    pub id: String,
    pub name: String,
    pub tier: String,
    #[serde(rename = "accountId")]
    pub account_id: Option<String>,
    pub source: Option<String>,
    #[serde(rename = "fileName")]
    pub file_name: String,
    #[serde(rename = "fullPath")]
    pub full_path: String,
    #[serde(rename = "previewDataUrl")]
    pub preview_data_url: String,
    #[serde(rename = "downloadUrl")]
    pub download_url: Option<String>,
    #[serde(rename = "fileDataUrl")]
    pub file_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalCapeCatalog {
    pub roots: Vec<String>,
    pub items: Vec<LocalCapeItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalCapeSelection {
    #[serde(rename = "accountId")]
    pub account_id: String,
    #[serde(rename = "capeId")]
    pub cape_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LocalCapeSelectionDb {
    #[serde(rename = "byAccountId")]
    by_account_id: HashMap<String, Option<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CustomCapeDb {
    #[serde(rename = "byAccountId")]
    by_account_id: HashMap<String, LocalCapeItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LauncherAccountEntry {
    id: String,
    #[serde(rename = "subscriptionTier")]
    subscription_tier: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LauncherAccountDb {
    #[serde(rename = "activeAccountId")]
    active_account_id: Option<String>,
    accounts: Vec<LauncherAccountEntry>,
    #[serde(rename = "updatedAt")]
    updated_at: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LauncherSessionDb {
    #[serde(rename = "accessToken")]
    access_token: Option<String>,
    #[serde(rename = "refreshToken")]
    refresh_token: Option<String>,
    #[serde(rename = "accountId")]
    account_id: Option<String>,
    #[serde(rename = "updatedAt")]
    updated_at: Option<u64>,
}

fn safe_read_json<T>(path: &Path, fallback: T) -> T
where
    T: serde::de::DeserializeOwned,
{
    match fs::read_to_string(path) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or(fallback),
        Err(_) => fallback,
    }
}

fn safe_write_json<T>(path: &Path, value: &T) -> AppResult<()>
where
    T: ?Sized + Serialize,
{
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(into_error)?;
    }
    let raw = serde_json::to_string_pretty(value).map_err(into_error)?;
    // Write via temp file + rename so a crash never leaves a half-written file.
    crate::download::write_atomic(path, raw.as_bytes())?;
    Ok(())
}

fn app_data_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    app.path().app_data_dir().map_err(into_error)
}

fn accounts_db_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("data").join("accounts.json"))
}

fn account_avatar_path(app: &tauri::AppHandle, id: &str) -> AppResult<PathBuf> {
    let safe_id = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .collect::<String>();
    Ok(app_data_root(app)?
        .join("data")
        .join("account-avatars")
        .join(format!("{safe_id}.png")))
}

fn read_avatar_data_url(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    if bytes.is_empty() {
        return None;
    }
    Some(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
}

async fn fetch_avatar_to_cache(path: &Path, id: &str, username: &str) -> AppResult<()> {
    let compact = id.replace('-', "");
    if compact.trim().is_empty() {
        return Err("accounts_get_avatar: account UUID missing".to_string());
    }
    let safe_name = username.trim();
    let mut urls = vec![
        format!("https://crafatar.com/avatars/{compact}?size=128&overlay"),
        format!("https://mc-heads.net/avatar/{compact}/128"),
    ];
    if !safe_name.is_empty() {
        urls.push(format!(
            "https://mc-heads.net/avatar/{}/128",
            urlencoding::encode(safe_name)
        ));
    }

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(into_error)?;
    }

    let client = reqwest::Client::new();
    let mut last_error = String::new();
    for url in urls {
        let res = match client
            .get(&url)
            .header("User-Agent", crate::LAUNCHER_USER_AGENT)
            .send()
            .await
        {
            Ok(v) => v,
            Err(e) => {
                last_error = e.to_string();
                continue;
            }
        };
        if !res.status().is_success() {
            last_error = format!("{} -> {}", url, res.status());
            continue;
        }
        let bytes = match res.bytes().await {
            Ok(v) if !v.is_empty() => v,
            Ok(_) => {
                last_error = format!("{url} -> empty");
                continue;
            }
            Err(e) => {
                last_error = e.to_string();
                continue;
            }
        };
        fs::write(path, bytes).map_err(into_error)?;
        return Ok(());
    }

    Err(format!(
        "accounts_get_avatar: avatar fetch failed ({last_error})"
    ))
}

fn read_accounts_db(app: &tauri::AppHandle) -> AppResult<AccountsDb> {
    let path = accounts_db_path(app)?;
    let on_disk: AccountsDb = safe_read_json(
        &path,
        AccountsDb {
            active_id: None,
            accounts: vec![],
        },
    );
    let (db, has_plaintext_tokens) = hydrate_account_tokens(on_disk);
    if has_plaintext_tokens {
        // Accounts saved by older versions: move their tokens into the credential store now.
        let _ = safe_write_json(&path, &account_tokens_to_keychain(&db));
    }
    Ok(db)
}

fn write_accounts_db(app: &tauri::AppHandle, db: &AccountsDb) -> AppResult<()> {
    let path = accounts_db_path(app)?;
    safe_write_json(&path, &account_tokens_to_keychain(db))
}

// ---- Account tokens in the OS credential store ------------------------------------------
// accounts.json keeps the account list; each account's Microsoft refresh token and Minecraft
// access token are stored in the OS credential store (see crate::secrets). Without a usable
// store the tokens stay in the file, as before.

fn msa_refresh_key(account_id: &str) -> String {
    format!("msa-refresh:{account_id}")
}

fn minecraft_access_key(account_id: &str) -> String {
    format!("mc-access:{account_id}")
}

fn minecraft_access_token_of(account: &StoredAccount) -> Option<String> {
    account
        .access_token
        .clone()
        .or_else(|| {
            account
                .mclc_auth
                .get("access_token")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        })
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
}

fn strip_account_tokens(account: &mut StoredAccount) {
    account.msmc_refresh_token = None;
    account.access_token = None;
    if let Some(auth) = account.mclc_auth.as_object_mut() {
        auth.remove("access_token");
        auth.remove("accessToken");
    }
}

/// The copy of `db` that is written to disk: tokens moved to the credential store when possible.
fn account_tokens_to_keychain(db: &AccountsDb) -> AccountsDb {
    let mut out = db.clone();
    for account in &mut out.accounts {
        let refresh = account
            .msmc_refresh_token
            .clone()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty());
        let access = minecraft_access_token_of(account);
        if refresh.is_none() && access.is_none() {
            // Nothing in memory (e.g. the store could not be read this session): keep the flag
            // so the tokens already in the store are not forgotten.
            continue;
        }
        let stored = refresh
            .as_deref()
            .map_or(Ok(()), |t| crate::secrets::set(&msa_refresh_key(&account.id), t))
            .and_then(|_| {
                access
                    .as_deref()
                    .map_or(Ok(()), |t| crate::secrets::set(&minecraft_access_key(&account.id), t))
            });
        if stored.is_ok() {
            strip_account_tokens(account);
            account.tokens_in_keychain = true;
        } else {
            account.tokens_in_keychain = false;
        }
    }
    out
}

/// Fill in tokens from the credential store. Also reports whether any account still has
/// tokens in the file (saved by an older version, or while no store was available).
fn hydrate_account_tokens(mut db: AccountsDb) -> (AccountsDb, bool) {
    let mut has_plaintext = false;
    for account in &mut db.accounts {
        if !account.tokens_in_keychain {
            if account.msmc_refresh_token.as_deref().is_some_and(|t| !t.trim().is_empty())
                || minecraft_access_token_of(account).is_some()
            {
                has_plaintext = true;
            }
            continue;
        }
        if let Ok(Some(refresh)) = crate::secrets::get(&msa_refresh_key(&account.id)) {
            account.msmc_refresh_token = Some(refresh);
        }
        if let Ok(Some(access)) = crate::secrets::get(&minecraft_access_key(&account.id)) {
            account.access_token = Some(access.clone());
            if let Some(auth) = account.mclc_auth.as_object_mut() {
                auth.insert("access_token".to_string(), serde_json::Value::String(access));
            }
        }
    }
    (db, has_plaintext)
}

fn forget_account_tokens(account_id: &str) {
    let _ = crate::secrets::delete(&msa_refresh_key(account_id));
    let _ = crate::secrets::delete(&minecraft_access_key(account_id));
}

/// What the UI gets: the account list without any tokens.
fn public_account(account: &StoredAccount) -> StoredAccount {
    let mut out = account.clone();
    strip_account_tokens(&mut out);
    out
}

fn public_accounts_db(db: &AccountsDb) -> AccountsDb {
    AccountsDb {
        active_id: db.active_id.clone(),
        accounts: db.accounts.iter().map(public_account).collect(),
    }
}

fn selection_db_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("capes").join("selection.json"))
}

fn custom_capes_db_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("capes").join("custom.json"))
}

fn custom_capes_asset_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("capes").join("custom"))
}

fn launcher_accounts_db_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?
        .join("data")
        .join("launcher-accounts.json"))
}

fn launcher_session_db_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?
        .join("data")
        .join("launcher-session.json"))
}

fn capes_catalog_cache_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("capes").join("catalog.json"))
}

fn read_selection_db(app: &tauri::AppHandle) -> AppResult<LocalCapeSelectionDb> {
    let path = selection_db_path(app)?;
    Ok(safe_read_json(
        &path,
        LocalCapeSelectionDb {
            by_account_id: HashMap::new(),
        },
    ))
}

fn write_selection_db(app: &tauri::AppHandle, db: &LocalCapeSelectionDb) -> AppResult<()> {
    let path = selection_db_path(app)?;
    safe_write_json(&path, db)
}

fn read_custom_capes_db(app: &tauri::AppHandle) -> AppResult<CustomCapeDb> {
    let path = custom_capes_db_path(app)?;
    Ok(safe_read_json(
        &path,
        CustomCapeDb {
            by_account_id: HashMap::new(),
        },
    ))
}

fn write_custom_capes_db(app: &tauri::AppHandle, db: &CustomCapeDb) -> AppResult<()> {
    let path = custom_capes_db_path(app)?;
    safe_write_json(&path, db)
}

fn read_launcher_accounts_db(app: &tauri::AppHandle) -> AppResult<LauncherAccountDb> {
    let path = launcher_accounts_db_path(app)?;
    Ok(safe_read_json(
        &path,
        LauncherAccountDb {
            active_account_id: None,
            accounts: vec![],
            updated_at: None,
        },
    ))
}

fn write_launcher_accounts_db(app: &tauri::AppHandle, db: &LauncherAccountDb) -> AppResult<()> {
    let path = launcher_accounts_db_path(app)?;
    safe_write_json(&path, db)
}

fn read_launcher_session_db(app: &tauri::AppHandle) -> AppResult<LauncherSessionDb> {
    let path = launcher_session_db_path(app)?;
    Ok(safe_read_json(
        &path,
        LauncherSessionDb {
            access_token: None,
            refresh_token: None,
            account_id: None,
            updated_at: None,
        },
    ))
}

fn write_launcher_session_db(app: &tauri::AppHandle, db: &LauncherSessionDb) -> AppResult<()> {
    let path = launcher_session_db_path(app)?;
    safe_write_json(&path, db)
}

fn read_capes_catalog_cache(app: &tauri::AppHandle) -> AppResult<LocalCapeCatalog> {
    let path = capes_catalog_cache_path(app)?;
    Ok(safe_read_json(
        &path,
        LocalCapeCatalog {
            roots: vec!["cloud".to_string()],
            items: vec![],
        },
    ))
}

fn write_capes_catalog_cache(app: &tauri::AppHandle, catalog: &LocalCapeCatalog) -> AppResult<()> {
    let path = capes_catalog_cache_path(app)?;
    safe_write_json(&path, catalog)
}

fn custom_cape_id(account_id: &str) -> String {
    format!("custom-upload-{}", sanitize_cape_id(account_id))
}

fn is_custom_local_cape_id(cape_id: &str) -> bool {
    cape_id.trim().starts_with("custom-upload-")
}

fn merge_custom_capes_into_catalog(app: &tauri::AppHandle, catalog: &mut LocalCapeCatalog) {
    let db = match read_custom_capes_db(app) {
        Ok(v) => v,
        Err(_) => return,
    };
    if !catalog.roots.iter().any(|root| root == "custom") {
        catalog.roots.push("custom".to_string());
    }
    for item in db.by_account_id.values() {
        catalog.items.retain(|existing| existing.id != item.id);
        catalog.items.push(item.clone());
    }
}

fn normalize_tier(raw: Option<&str>) -> &'static str {
    match raw.unwrap_or("").trim().to_ascii_lowercase().as_str() {
        "founder" => "founder",
        "premium" => "premium",
        _ => "free",
    }
}

fn current_launcher_tier(app: &tauri::AppHandle) -> &'static str {
    let db = match read_launcher_accounts_db(app) {
        Ok(v) => v,
        Err(_) => return "free",
    };
    let active = db
        .accounts
        .iter()
        .find(|a| db.active_account_id.as_deref() == Some(a.id.as_str()))
        .or_else(|| db.accounts.first());
    normalize_tier(active.and_then(|a| a.subscription_tier.as_deref()))
}

fn can_use_cape_tier(app: &tauri::AppHandle, tier: &str) -> bool {
    let launcher_tier = current_launcher_tier(app);
    match tier {
        "founder" => launcher_tier == "founder",
        "premium" => launcher_tier == "premium" || launcher_tier == "founder",
        _ => true,
    }
}

fn find_cape_by_id<'a>(catalog: &'a LocalCapeCatalog, cape_id: &str) -> Option<&'a LocalCapeItem> {
    catalog.items.iter().find(|item| item.id == cape_id)
}

fn launcher_api_base() -> String {
    for key in ["FISHBATTERY_ACCOUNT_API", "FISHBATTERY_ACCOUNT_API_URL"] {
        let raw = std::env::var(key).unwrap_or_default();
        let trimmed = raw.trim().trim_end_matches('/').to_string();
        if !trimmed.is_empty() {
            return trimmed;
        }
    }
    "https://api.fishbattery.app".to_string()
}

fn launcher_api_path(env_key: &str, fallback: &str) -> String {
    let raw = std::env::var(env_key).unwrap_or_default();
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return fallback.to_string();
    }
    if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{trimmed}")
    }
}

fn cape_catalog_path() -> String {
    launcher_api_path("FISHBATTERY_ACCOUNT_CAPES_PATH", "/v1/capes/launcher")
}

fn cape_catalog_public_path() -> String {
    launcher_api_path(
        "FISHBATTERY_ACCOUNT_CAPES_PUBLIC_PATH",
        "/v1/capes/launcher/public",
    )
}

fn cape_selected_path() -> String {
    launcher_api_path(
        "FISHBATTERY_ACCOUNT_CAPES_SELECTED_PATH",
        "/v1/capes/launcher/selected",
    )
}

fn absolute_url_from_base(base: &str, raw: &str) -> String {
    let value = raw.trim();
    if value.is_empty() {
        return String::new();
    }
    if value.starts_with("data:") || value.starts_with("http://") || value.starts_with("https://") {
        return value.to_string();
    }
    match url::Url::parse(base).and_then(|b| b.join(value)) {
        Ok(u) => u.to_string(),
        Err(_) => value.to_string(),
    }
}

fn extract_cape_items(payload: &serde_json::Value) -> Vec<serde_json::Value> {
    payload
        .get("items")
        .and_then(|v| v.as_array())
        .or_else(|| payload.get("capes").and_then(|v| v.as_array()))
        .cloned()
        .unwrap_or_default()
}

fn merge_cape_payloads(
    primary: &serde_json::Value,
    secondary: &serde_json::Value,
) -> serde_json::Value {
    let mut out: Vec<serde_json::Value> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    for row in extract_cape_items(primary)
        .into_iter()
        .chain(extract_cape_items(secondary).into_iter())
    {
        let id = pick_first_string(&[
            row.get("id").and_then(|v| v.as_str()).map(str::to_string),
            row.get("capeId")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            row.get("slug").and_then(|v| v.as_str()).map(str::to_string),
        ])
        .to_ascii_lowercase();
        if id.is_empty() || seen.contains(&id) {
            continue;
        }
        seen.insert(id);
        out.push(row);
    }
    serde_json::json!({ "items": out })
}

fn pick_first_string(values: &[Option<String>]) -> String {
    values
        .iter()
        .flatten()
        .map(|s| s.trim().to_string())
        .find(|s| !s.is_empty())
        .unwrap_or_default()
}

fn sanitize_cape_id(value: &str) -> String {
    value
        .trim()
        .to_ascii_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn infer_ext(file_name: &str, fallback_url: Option<&str>) -> &'static str {
    let name = file_name.to_ascii_lowercase();
    if name.ends_with(".jpg") || name.ends_with(".jpeg") {
        return ".jpg";
    }
    if name.ends_with(".webp") {
        return ".webp";
    }
    if name.ends_with(".bmp") {
        return ".bmp";
    }
    if name.ends_with(".gif") {
        return ".gif";
    }
    if let Some(url) = fallback_url {
        let lower = url.to_ascii_lowercase();
        if lower.contains(".jpg") || lower.contains(".jpeg") {
            return ".jpg";
        }
        if lower.contains(".webp") {
            return ".webp";
        }
        if lower.contains(".bmp") {
            return ".bmp";
        }
        if lower.contains(".gif") {
            return ".gif";
        }
    }
    ".png"
}

fn normalize_cape_tier(raw: Option<&str>) -> String {
    match raw.unwrap_or_default().trim().to_ascii_lowercase().as_str() {
        "founder" => "founder".to_string(),
        "premium" => "premium".to_string(),
        // Earned by inviting friends / playing a beta build. The API lists these only for
        // players who unlocked them.
        "referral" => "referral".to_string(),
        "beta" => "beta".to_string(),
        _ => "free".to_string(),
    }
}

fn capes_cache_root(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("capes").join("cache"))
}

fn local_capes_empty() -> LocalCapeCatalog {
    LocalCapeCatalog {
        roots: vec!["cloud".to_string(), "custom".to_string()],
        items: vec![],
    }
}

async fn read_json_response(res: reqwest::Response) -> AppResult<serde_json::Value> {
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        return Err(format!(
            "Fishbattery cape API returned {}: {}",
            status.as_u16(),
            if text.trim().is_empty() {
                "Unknown error".to_string()
            } else {
                text.trim().to_string()
            }
        ));
    }
    serde_json::from_str::<serde_json::Value>(&text).map_err(into_error)
}

async fn fetch_cape_catalog_payload(app: &tauri::AppHandle) -> AppResult<serde_json::Value> {
    let base = launcher_api_base();
    let client = reqwest::Client::new();
    let session = read_launcher_session_db(app).ok();
    let access_token = session
        .and_then(|s| s.access_token)
        .unwrap_or_default()
        .trim()
        .to_string();

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let no_cache_value = "no-cache, no-store, max-age=0";

    let authed_payload = if !access_token.is_empty() {
        let mut url = absolute_url_from_base(&base, &cape_catalog_path());
        if !url.is_empty() {
            url = if url.contains('?') {
                format!("{url}&_ts={ts}")
            } else {
                format!("{url}?_ts={ts}")
            };
        }
        let res = client
            .get(url)
            .header(
                reqwest::header::AUTHORIZATION,
                format!("Bearer {access_token}"),
            )
            .header("User-Agent", crate::LAUNCHER_USER_AGENT)
            .header(reqwest::header::ACCEPT, "application/json")
            .header(reqwest::header::CACHE_CONTROL, no_cache_value)
            .header(reqwest::header::PRAGMA, "no-cache")
            .send()
            .await
            .map_err(into_error);
        if let Ok(response) = res {
            read_json_response(response).await.ok()
        } else {
            None
        }
    } else {
        None
    };

    let mut public_url = absolute_url_from_base(&base, &cape_catalog_public_path());
    if !public_url.is_empty() {
        public_url = if public_url.contains('?') {
            format!("{public_url}&_ts={ts}")
        } else {
            format!("{public_url}?_ts={ts}")
        };
    }
    let public_payload = {
        let response = client
            .get(public_url)
            .header("User-Agent", crate::LAUNCHER_USER_AGENT)
            .header(reqwest::header::ACCEPT, "application/json")
            .header(reqwest::header::CACHE_CONTROL, no_cache_value)
            .header(reqwest::header::PRAGMA, "no-cache")
            .send()
            .await
            .map_err(into_error);
        if let Ok(res) = response {
            read_json_response(res).await.ok()
        } else {
            None
        }
    };

    match (authed_payload, public_payload) {
        (Some(a), Some(p)) => Ok(merge_cape_payloads(&a, &p)),
        (Some(a), None) => Ok(a),
        (None, Some(p)) => Ok(p),
        (None, None) => Err("Fishbattery cape API returned no usable catalog payload".to_string()),
    }
}

async fn to_data_url_if_remote(client: &reqwest::Client, source: &str, file_name: &str) -> String {
    let src = source.trim();
    if src.is_empty() || src.starts_with("data:") {
        return src.to_string();
    }
    if !(src.starts_with("http://") || src.starts_with("https://")) {
        return src.to_string();
    }
    let res = match client
        .get(src)
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .send()
        .await
    {
        Ok(v) => v,
        Err(_) => return src.to_string(),
    };
    if !res.status().is_success() {
        return src.to_string();
    }
    let bytes = match res.bytes().await {
        Ok(v) if !v.is_empty() => v,
        _ => return src.to_string(),
    };
    let mime = match infer_ext(file_name, Some(src)) {
        ".jpg" => "image/jpeg",
        ".webp" => "image/webp",
        ".bmp" => "image/bmp",
        ".gif" => "image/gif",
        _ => "image/png",
    };
    format!("data:{mime};base64,{}", STANDARD.encode(bytes))
}

async fn payload_to_local_cape_catalog(
    app: &tauri::AppHandle,
    payload: &serde_json::Value,
) -> LocalCapeCatalog {
    let mut items: Vec<LocalCapeItem> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let base = launcher_api_base();
    let cache_root = capes_cache_root(app).unwrap_or_else(|_| PathBuf::from("."));
    let raw_items = payload
        .get("items")
        .and_then(|v| v.as_array())
        .or_else(|| payload.get("capes").and_then(|v| v.as_array()))
        .cloned()
        .unwrap_or_default();
    let client = reqwest::Client::new();

    for raw in raw_items {
        let id = pick_first_string(&[
            raw.get("id").and_then(|v| v.as_str()).map(str::to_string),
            raw.get("capeId")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            raw.get("slug").and_then(|v| v.as_str()).map(str::to_string),
        ]);
        if id.is_empty() || seen.contains(&id) {
            continue;
        }
        let name = pick_first_string(&[
            raw.get("name").and_then(|v| v.as_str()).map(str::to_string),
            raw.get("title")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            raw.get("displayName")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            Some(id.clone()),
        ]);
        let tier = normalize_cape_tier(raw.get("tier").and_then(|v| v.as_str()));
        let file_name = pick_first_string(&[
            raw.get("fileName")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            raw.get("filename")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            Some(format!("{}.png", sanitize_cape_id(&id))),
        ]);
        let download_url_raw = pick_first_string(&[
            raw.get("downloadUrl")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            raw.get("fileUrl")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            raw.get("url").and_then(|v| v.as_str()).map(str::to_string),
        ]);
        let download_url = if download_url_raw.trim().is_empty() {
            None
        } else {
            Some(absolute_url_from_base(&base, &download_url_raw))
        };
        let file_data_url = raw
            .get("fileDataUrl")
            .and_then(|v| v.as_str())
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());
        let preview_inline = pick_first_string(&[
            raw.get("previewDataUrl")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            raw.get("thumbnailDataUrl")
                .and_then(|v| v.as_str())
                .map(str::to_string),
        ]);
        let preview_source_raw = if !preview_inline.is_empty() {
            preview_inline.clone()
        } else {
            pick_first_string(&[
                raw.get("previewUrl")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                raw.get("thumbnailUrl")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                raw.get("imageUrl")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                download_url.clone(),
            ])
        };
        let preview_source = absolute_url_from_base(&base, &preview_source_raw);
        let preview_data_url = to_data_url_if_remote(&client, &preview_source, &file_name).await;
        let ext = infer_ext(&file_name, download_url.as_deref());
        let full_path = cache_root.join(format!("{}-asset-v2{}", sanitize_cape_id(&id), ext));
        items.push(LocalCapeItem {
            id: id.clone(),
            name,
            tier,
            account_id: None,
            source: Some("cloud".to_string()),
            file_name,
            full_path: full_path.to_string_lossy().to_string(),
            preview_data_url,
            download_url,
            file_data_url,
        });
        seen.insert(id);
    }

    LocalCapeCatalog {
        roots: vec!["cloud".to_string()],
        items,
    }
}

fn decode_data_url_to_bytes(raw: &str) -> Option<Vec<u8>> {
    let value = raw.trim();
    if !value.starts_with("data:") {
        return None;
    }
    let marker = ";base64,";
    let idx = value.find(marker)?;
    let b64 = &value[idx + marker.len()..];
    STANDARD.decode(b64).ok()
}

const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];

fn is_png(bytes: &[u8]) -> bool {
    bytes.len() > PNG_SIGNATURE.len() && bytes[..PNG_SIGNATURE.len()] == PNG_SIGNATURE
}

async fn ensure_cached_cape_file(item: &LocalCapeItem) -> Option<PathBuf> {
    let full_path = PathBuf::from(item.full_path.trim());
    if full_path.is_file() {
        // A cached file that isn't a PNG (an error page saved by an older version) is replaced.
        if fs::read(&full_path).map(|b| is_png(&b)).unwrap_or(false) {
            return Some(full_path);
        }
        let _ = fs::remove_file(&full_path);
    }
    if let Some(parent) = full_path.parent() {
        let _ = fs::create_dir_all(parent);
    }

    let mut bytes: Option<Vec<u8>> = None;
    if let Some(url) = item.download_url.as_deref() {
        if url.starts_with("http://") || url.starts_with("https://") {
            let client = reqwest::Client::new();
            if let Ok(res) = client
                .get(url)
                .header("User-Agent", crate::LAUNCHER_USER_AGENT)
                .send()
                .await
            {
                if res.status().is_success() {
                    if let Ok(buf) = res.bytes().await {
                        if is_png(&buf) {
                            bytes = Some(buf.to_vec());
                        }
                    }
                }
            }
        }
    }
    if bytes.is_none() {
        bytes = item
            .file_data_url
            .as_deref()
            .and_then(decode_data_url_to_bytes)
            .filter(|b| is_png(b));
    }
    let data = bytes?;
    if fs::write(&full_path, data).is_ok() {
        return Some(full_path);
    }
    None
}

async fn fetch_remote_selected_cape_id(app: &tauri::AppHandle) -> AppResult<Option<String>> {
    let session = read_launcher_session_db(app)?;
    let access_token = session.access_token.unwrap_or_default().trim().to_string();
    if access_token.is_empty() {
        return Err("Not signed in.".to_string());
    }
    let base = launcher_api_base();
    let url = absolute_url_from_base(&base, &cape_selected_path());
    let client = reqwest::Client::new();
    let res = client
        .get(url)
        .header(
            reqwest::header::AUTHORIZATION,
            format!("Bearer {access_token}"),
        )
        .header(reqwest::header::ACCEPT, "application/json")
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if status.as_u16() == 404 {
        return Err("selected endpoint unsupported".to_string());
    }
    if !status.is_success() {
        return Err(format!(
            "Fishbattery cape API returned {}: {}",
            status.as_u16(),
            if text.trim().is_empty() {
                "Unknown error".to_string()
            } else {
                text.trim().to_string()
            }
        ));
    }
    let payload = serde_json::from_str::<serde_json::Value>(&text).map_err(into_error)?;
    let selected = payload
        .get("selectedCapeId")
        .and_then(|v| v.as_str())
        .or_else(|| payload.get("capeId").and_then(|v| v.as_str()))
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty());
    Ok(selected)
}

/// Start of the error returned when the Fishbattery API refuses a launcher cape choice.
const CAPE_SELECTION_REFUSED_PREFIX: &str = "Could not equip this Fishbattery cape";

fn cape_selection_refused_message(status: u16, body: &str) -> String {
    let detail = serde_json::from_str::<serde_json::Value>(body)
        .ok()
        .and_then(|v| v.get("message").and_then(|m| m.as_str()).map(str::to_string))
        .unwrap_or_else(|| body.trim().to_string());
    let detail = match (status, detail.trim()) {
        (401, _) => "your Fishbattery sign-in has expired. Sign in again and retry.".to_string(),
        (429, _) => "the Fishbattery server is busy. Try again in a minute.".to_string(),
        (_, "") => format!("the server answered {status}."),
        (_, text) => format!("{text} ({status})."),
    };
    format!("{CAPE_SELECTION_REFUSED_PREFIX}: {detail}")
}

async fn persist_remote_selected_cape_id(
    app: &tauri::AppHandle,
    cape_id: Option<&str>,
) -> AppResult<Option<String>> {
    let session = read_launcher_session_db(app)?;
    let access_token = session.access_token.unwrap_or_default().trim().to_string();
    if access_token.is_empty() {
        return Err("Not signed in.".to_string());
    }
    let base = launcher_api_base();
    let url = absolute_url_from_base(&base, &cape_selected_path());
    let client = reqwest::Client::new();
    let body = serde_json::json!({ "capeId": cape_id.map(str::to_string) });
    let res = client
        .put(url)
        .header(
            reqwest::header::AUTHORIZATION,
            format!("Bearer {access_token}"),
        )
        .header(reqwest::header::ACCEPT, "application/json")
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .json(&body)
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    // A 404 from an API without this route is ignored; one about the cape itself is a refusal.
    if status.as_u16() == 404 && !text.contains("cape not found") {
        return Err("selected endpoint unsupported".to_string());
    }
    if !status.is_success() {
        return Err(cape_selection_refused_message(status.as_u16(), &text));
    }
    let payload = serde_json::from_str::<serde_json::Value>(&text).map_err(into_error)?;
    Ok(payload
        .get("selectedCapeId")
        .and_then(|v| v.as_str())
        .or_else(|| payload.get("capeId").and_then(|v| v.as_str()))
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .or_else(|| cape_id.map(str::to_string)))
}

#[command]
pub fn accounts_list(app: tauri::AppHandle) -> AppResult<AccountsDb> {
    read_accounts_db(&app).map(|db| public_accounts_db(&db))
}

#[command]
pub async fn accounts_get_avatar(
    app: tauri::AppHandle,
    id: String,
    refresh: Option<bool>,
) -> AppResult<Option<String>> {
    let target_id = id.trim();
    if target_id.is_empty() {
        return Err("accounts_get_avatar: id missing".to_string());
    }
    let path = account_avatar_path(&app, target_id)?;
    let cached = read_avatar_data_url(&path);
    if !refresh.unwrap_or(false) {
        return Ok(cached);
    }

    let db = read_accounts_db(&app)?;
    let account = db.accounts.iter().find(|a| a.id == target_id);
    if let Some(a) = account {
        let _ = fetch_avatar_to_cache(&path, &a.id, &a.username).await;
    }

    Ok(read_avatar_data_url(&path).or(cached))
}

#[command]
pub async fn accounts_add(app: tauri::AppHandle) -> AppResult<StoredAccount> {
    let account = add_account_via_device_code().await?;
    let mut db = read_accounts_db(&app)?;
    db.accounts.retain(|a| a.id != account.id);
    db.accounts.insert(0, account.clone());
    db.active_id = Some(account.id.clone());
    write_accounts_db(&app, &db)?;
    Ok(public_account(&account))
}

#[command]
pub fn accounts_set_active(app: tauri::AppHandle, id: Option<String>) -> AppResult<AccountsDb> {
    let mut db = read_accounts_db(&app)?;
    db.active_id = id.map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
    write_accounts_db(&app, &db)?;
    Ok(public_accounts_db(&db))
}

#[command]
pub fn accounts_remove(app: tauri::AppHandle, id: String) -> AppResult<()> {
    let mut db = read_accounts_db(&app)?;
    let target = id.trim().to_string();
    db.accounts.retain(|a| a.id != target);
    forget_account_tokens(&target);
    if db.active_id.as_deref() == Some(target.as_str()) {
        db.active_id = db.accounts.first().map(|a| a.id.clone());
    }
    write_accounts_db(&app, &db)
}

#[command]
pub async fn capes_list_local(app: tauri::AppHandle) -> AppResult<LocalCapeCatalog> {
    let fetched = match fetch_cape_catalog_payload(&app).await {
        Ok(payload) => payload_to_local_cape_catalog(&app, &payload).await,
        Err(_) => read_capes_catalog_cache(&app).unwrap_or_else(|_| local_capes_empty()),
    };
    let mut catalog = fetched;
    merge_custom_capes_into_catalog(&app, &mut catalog);
    if !can_use_cape_tier(&app, "founder") {
        catalog.items.retain(|item| item.tier != "founder");
    }
    let _ = write_capes_catalog_cache(&app, &catalog);
    Ok(catalog)
}

/// The catalog entry for a cape: from the cached catalog, or fetched when it isn't there.
async fn catalog_item(app: &tauri::AppHandle, cape_id: &str) -> Option<LocalCapeItem> {
    if let Ok(cached) = read_capes_catalog_cache(app) {
        if let Some(item) = find_cape_by_id(&cached, cape_id) {
            return Some(item.clone());
        }
    }
    let catalog = capes_list_local(app.clone()).await.ok()?;
    find_cape_by_id(&catalog, cape_id).cloned()
}

/// The selected Fishbattery cape's file for a launch, downloaded first when it isn't cached yet
/// (a cape chosen on another device or on the website has never been downloaded here).
/// Err says why there is no cape, for the launch log.
pub async fn selected_cape_file_for_launch(app: &tauri::AppHandle, account_id: &str) -> Result<PathBuf, String> {
    let db = read_selection_db(app).map_err(|e| format!("could not read the cape selection ({e})"))?;
    let Some(cape_id) = db.by_account_id.get(account_id).cloned().flatten() else {
        return Err("no Fishbattery cape selected for this account".to_string());
    };
    let item = catalog_item(app, &cape_id)
        .await
        .ok_or_else(|| format!("cape {cape_id} is not in the cape catalog"))?;
    if !can_use_cape_tier(app, &item.tier) {
        return Err(format!("cape {cape_id} needs a {} account", item.tier));
    }
    ensure_cached_cape_file(&item)
        .await
        .ok_or_else(|| format!("could not download cape {cape_id}"))
}

/// The cape's texture as a data URL, for the 3D previews (the webview can't load local files).
#[command]
pub async fn capes_local_texture(app: tauri::AppHandle, cape_id: String) -> AppResult<Option<String>> {
    let Some(item) = catalog_item(&app, cape_id.trim()).await else {
        return Ok(None);
    };
    if let Some(data_url) = item.file_data_url.as_deref().filter(|v| v.starts_with("data:image/")) {
        return Ok(Some(data_url.to_string()));
    }
    let Some(path) = ensure_cached_cape_file(&item).await else {
        return Ok(None);
    };
    let bytes = fs::read(&path).map_err(into_error)?;
    Ok(Some(format!("data:image/png;base64,{}", STANDARD.encode(bytes))))
}

#[command]
pub async fn capes_get_local_selection(
    app: tauri::AppHandle,
    account_id: String,
) -> AppResult<LocalCapeSelection> {
    let account = account_id.trim().to_string();
    if account.is_empty() {
        return Err("capes_get_local_selection: accountId missing".to_string());
    }

    let mut db = read_selection_db(&app)?;
    let local_selected = db.by_account_id.get(&account).cloned().flatten();
    let catalog = capes_list_local(app.clone()).await?;
    let keep_local_custom = local_selected
        .as_deref()
        .filter(|id| is_custom_local_cape_id(id))
        .and_then(|id| find_cape_by_id(&catalog, id))
        .is_some();
    let remote_selected = if keep_local_custom {
        None
    } else {
        fetch_remote_selected_cape_id(&app).await.ok().flatten()
    };
    if remote_selected.is_some() {
        db.by_account_id
            .insert(account.clone(), remote_selected.clone());
        write_selection_db(&app, &db)?;
    }
    let selected = remote_selected.or(local_selected);
    let valid = selected.filter(|id| {
        if let Some(cape) = find_cape_by_id(&catalog, id) {
            return can_use_cape_tier(&app, &cape.tier);
        }
        false
    });
    if valid.is_none() {
        db.by_account_id.insert(account.clone(), None);
        write_selection_db(&app, &db)?;
    }
    Ok(LocalCapeSelection {
        account_id: account,
        cape_id: valid,
    })
}

#[command]
pub async fn capes_set_local_selection(
    app: tauri::AppHandle,
    account_id: String,
    cape_id: Option<String>,
) -> AppResult<LocalCapeSelection> {
    let account = account_id.trim().to_string();
    if account.is_empty() {
        return Err("capes_set_local_selection: accountId missing".to_string());
    }
    let normalized = cape_id
        .map(|x| x.trim().to_string())
        .filter(|x| !x.is_empty());
    let catalog = capes_list_local(app.clone()).await?;
    if let Some(ref chosen) = normalized {
        let item = find_cape_by_id(&catalog, chosen);
        if item.is_none() {
            return Err("capes_set_local_selection: cape not found".to_string());
        }
        let item = item.expect("checked");
        if !can_use_cape_tier(&app, &item.tier) {
            if item.tier == "founder" {
                return Err("Founder cape is available only to founder accounts.".to_string());
            }
            return Err("Launcher Premium is required to use premium capes.".to_string());
        }
        let _ = ensure_cached_cape_file(item).await;
    }
    let remote_selected = if normalized
        .as_deref()
        .map(is_custom_local_cape_id)
        .unwrap_or(false)
    {
        None
    } else {
        // The server's choice is what other players (and the next read) see. If it refuses
        // the cape, say so: keeping it only locally made the old cape come back on the next
        // refresh. Without a connection or sign-in the choice stays local, as before.
        match persist_remote_selected_cape_id(&app, normalized.as_deref()).await {
            Ok(selected) => selected,
            Err(err) if err.starts_with(CAPE_SELECTION_REFUSED_PREFIX) => return Err(err),
            Err(_) => None,
        }
    };
    let effective = remote_selected.or(normalized.clone());
    if let Some(ref chosen) = effective {
        if let Some(item) = find_cape_by_id(&catalog, chosen) {
            let _ = ensure_cached_cape_file(item).await;
        }
    }
    let mut db = read_selection_db(&app)?;
    db.by_account_id.insert(account.clone(), effective.clone());
    write_selection_db(&app, &db)?;
    Ok(LocalCapeSelection {
        account_id: account,
        cape_id: effective,
    })
}

#[command]
pub async fn capes_upload_local_custom(
    app: tauri::AppHandle,
    account_id: String,
    image_data_url: String,
) -> AppResult<LocalCapeCatalog> {
    let account = account_id.trim().to_string();
    if account.is_empty() {
        return Err("capes_upload_local_custom: accountId missing".to_string());
    }
    if !can_use_cape_tier(&app, "premium") {
        return Err("Launcher Premium is required to upload a custom cape.".to_string());
    }
    let raw = image_data_url.trim();
    if !raw.starts_with("data:image/png;base64,") {
        return Err("Custom cape uploads must be PNG textures.".to_string());
    }
    let bytes = decode_data_url_to_bytes(raw)
        .filter(|data| !data.is_empty())
        .ok_or_else(|| "Custom cape upload could not be decoded.".to_string())?;

    let safe_account = sanitize_cape_id(&account);
    let file_name = format!("custom-cape-{safe_account}.png");
    let asset_root = custom_capes_asset_root(&app)?;
    fs::create_dir_all(&asset_root).map_err(into_error)?;
    let full_path = asset_root.join(&file_name);
    fs::write(&full_path, bytes).map_err(into_error)?;

    let custom_item = LocalCapeItem {
        id: custom_cape_id(&account),
        name: "Custom cape".to_string(),
        tier: "premium".to_string(),
        account_id: Some(account.clone()),
        source: Some("custom".to_string()),
        file_name,
        full_path: full_path.to_string_lossy().to_string(),
        preview_data_url: raw.to_string(),
        download_url: None,
        file_data_url: Some(raw.to_string()),
    };

    let mut custom_db = read_custom_capes_db(&app)?;
    custom_db.by_account_id.insert(account.clone(), custom_item.clone());
    write_custom_capes_db(&app, &custom_db)?;

    let mut selection_db = read_selection_db(&app)?;
    selection_db
        .by_account_id
        .insert(account.clone(), Some(custom_item.id.clone()));
    write_selection_db(&app, &selection_db)?;

    let mut catalog = capes_list_local(app.clone()).await?;
    merge_custom_capes_into_catalog(&app, &mut catalog);
    let _ = write_capes_catalog_cache(&app, &catalog);
    Ok(catalog)
}

#[command]
pub fn launcher_accounts_sync(
    app: tauri::AppHandle,
    payload: serde_json::Value,
) -> AppResult<bool> {
    let db: LauncherAccountDb = serde_json::from_value(payload).map_err(into_error)?;
    write_launcher_accounts_db(&app, &db)?;
    Ok(true)
}

#[command]
pub fn launcher_session_sync(app: tauri::AppHandle, payload: serde_json::Value) -> AppResult<bool> {
    let db: LauncherSessionDb = serde_json::from_value(payload).map_err(into_error)?;
    write_launcher_session_db(&app, &db)?;
    Ok(true)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfficialMinecraftCape {
    pub id: String,
    pub name: String,
    pub url: String,
    #[serde(rename = "previewDataUrl")]
    pub preview_data_url: Option<String>,
    pub state: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfficialMinecraftSkin {
    pub id: String,
    pub url: String,
    pub variant: String,
    pub alias: Option<String>,
    pub state: String,
    pub active: bool,
    #[serde(rename = "previewDataUrl")]
    pub preview_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfficialMinecraftCapeState {
    #[serde(rename = "accountId")]
    pub account_id: String,
    pub username: String,
    #[serde(rename = "skinUrl")]
    pub skin_url: Option<String>,
    #[serde(rename = "skinDataUrl")]
    pub skin_data_url: Option<String>,
    pub skins: Vec<OfficialMinecraftSkin>,
    #[serde(rename = "activeSkinId")]
    pub active_skin_id: Option<String>,
    pub capes: Vec<OfficialMinecraftCape>,
    #[serde(rename = "activeCapeId")]
    pub active_cape_id: Option<String>,
}

fn get_account_by_id(app: &tauri::AppHandle, account_id: &str) -> AppResult<StoredAccount> {
    let db = read_accounts_db(app)?;
    db.accounts
        .into_iter()
        .find(|a| a.id == account_id)
        .ok_or_else(|| "Minecraft account not found".to_string())
}

pub async fn refresh_account_session(
    app: &tauri::AppHandle,
    account_id: &str,
) -> AppResult<StoredAccount> {
    let target_id = account_id.trim();
    if target_id.is_empty() {
        return Err("Minecraft account not found".to_string());
    }

    let mut db = read_accounts_db(app)?;
    let Some(index) = db.accounts.iter().position(|account| account.id == target_id) else {
        return Err("Minecraft account not found".to_string());
    };
    let existing = db.accounts[index].clone();
    let refresh_token = existing
        .msmc_refresh_token
        .clone()
        .unwrap_or_default()
        .trim()
        .to_string();
    if refresh_token.is_empty() {
        if existing.tokens_in_keychain {
            return Err(
                "Could not read this account's sign-in from the system keychain. Unlock your keychain (or allow Fishbattery Launcher access to it) and try again, or remove and re-add the account."
                    .to_string(),
            );
        }
        return Err(
            "Minecraft account is missing the Microsoft refresh token. Remove and re-add the account."
                .to_string(),
        );
    }

    let client = reqwest::Client::new();
    let microsoft = refresh_microsoft_access_token(&client, &refresh_token).await?;
    let (xbox_token, user_hash) = authenticate_xbox_live(&client, &microsoft.access_token).await?;
    let xsts_token = obtain_xsts_for_minecraft(&client, &xbox_token).await?;
    let minecraft = authenticate_minecraft(&client, &user_hash, &xsts_token).await?;
    verify_minecraft_ownership(&client, &minecraft.access_token).await?;
    let profile = fetch_minecraft_profile_with_token(&client, &minecraft.access_token).await?;

    if profile.id.trim() != existing.id.trim() {
        return Err(
            "Microsoft session refresh resolved to a different Minecraft account. Remove and re-add this account."
                .to_string(),
        );
    }

    let next_refresh_token = if microsoft.refresh_token.trim().is_empty() {
        existing.msmc_refresh_token.clone()
    } else {
        Some(microsoft.refresh_token.trim().to_string())
    };

    let refreshed = StoredAccount {
        id: profile.id.clone(),
        username: profile.name.clone(),
        mclc_auth: serde_json::json!({
          "access_token": minecraft.access_token,
          "token_type": "Bearer",
          "uuid": profile.id,
          "name": profile.name,
          "meta": {
            "type": "Xbox",
            "xuid": minecraft.username,
          },
          "user_properties": {}
        }),
        access_token: Some(minecraft.access_token),
        msmc_refresh_token: next_refresh_token,
        added_at: existing.added_at,
        tokens_in_keychain: false,
    };

    db.accounts[index] = refreshed.clone();
    write_accounts_db(app, &db)?;
    Ok(refreshed)
}

fn account_minecraft_token(account: &StoredAccount) -> AppResult<String> {
    let from_mclc = account
        .mclc_auth
        .get("access_token")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .trim()
        .to_string();
    let from_mclc_alt = account
        .mclc_auth
        .get("accessToken")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .trim()
        .to_string();
    let from_legacy = account
        .access_token
        .clone()
        .unwrap_or_default()
        .trim()
        .to_string();
    let token = if !from_mclc.is_empty() {
        from_mclc
    } else if !from_mclc_alt.is_empty() {
        from_mclc_alt
    } else {
        from_legacy
    };
    if token.is_empty() {
        return Err(
            "Minecraft access token is missing for this account. Remove and re-add the account."
                .to_string(),
        );
    }
    Ok(token)
}

/// Seconds until a Minecraft access token (a JWT) expires, when its expiry can be read.
fn minecraft_token_expires_in(token: &str) -> Option<i64> {
    let payload = token.split('.').nth(1)?;
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(payload.trim_end_matches('='))
        .ok()?;
    let claims: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    let exp = claims.get("exp")?.as_i64()?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs() as i64;
    Some(exp - now)
}

/// Refresh when the saved Minecraft token has less than this many seconds left.
const MINECRAFT_TOKEN_REFRESH_MARGIN_SECS: i64 = 300;

fn minecraft_token_needs_refresh(account: &StoredAccount) -> bool {
    match account_minecraft_token(account) {
        Ok(token) => minecraft_token_expires_in(&token)
            .map(|left| left < MINECRAFT_TOKEN_REFRESH_MARGIN_SECS)
            .unwrap_or(false),
        Err(_) => true,
    }
}

/// One session refresh at a time, so screens that load together don't refresh twice.
fn session_refresh_lock() -> &'static tokio::sync::Mutex<()> {
    static LOCK: std::sync::OnceLock<tokio::sync::Mutex<()>> = std::sync::OnceLock::new();
    LOCK.get_or_init(|| tokio::sync::Mutex::new(()))
}

/// The account with a Minecraft token that works: Minecraft tokens last about a day, so the
/// skin and cape screens refresh an expired one through Microsoft (like a launch does) instead
/// of asking the player to re-add the account.
async fn account_with_fresh_token(app: &tauri::AppHandle, account_id: &str) -> AppResult<StoredAccount> {
    let account = get_account_by_id(app, account_id)?;
    if !minecraft_token_needs_refresh(&account) {
        return Ok(account);
    }
    let _guard = session_refresh_lock().lock().await;
    // Another screen may have refreshed it while this one waited.
    let account = get_account_by_id(app, account_id)?;
    if !minecraft_token_needs_refresh(&account) {
        return Ok(account);
    }
    refresh_account_session(app, account_id).await.map_err(|err| {
        format!("Minecraft session expired and could not be refreshed ({err}). Re-add this account in the launcher.")
    })
}

fn minecraft_session_error_for_action(action: &str) -> String {
    format!(
    "Minecraft session expired while trying to {action}. Re-add this account in the launcher and try again."
  )
}

fn map_official_cape(raw: &serde_json::Value) -> Option<OfficialMinecraftCape> {
    let id = raw.get("id")?.as_str()?.trim().to_string();
    let url = raw.get("url")?.as_str()?.trim().to_string();
    if id.is_empty() || url.is_empty() {
        return None;
    }
    let state = raw
        .get("state")
        .and_then(|v| v.as_str())
        .unwrap_or("UNKNOWN")
        .trim()
        .to_ascii_uppercase();
    let active = state == "ACTIVE";
    let alias = raw
        .get("alias")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    Some(OfficialMinecraftCape {
        id: id.clone(),
        name: if alias.is_empty() { id } else { alias },
        url,
        preview_data_url: None,
        state,
        active,
    })
}

fn map_official_skin(raw: &serde_json::Value) -> Option<OfficialMinecraftSkin> {
    let id = raw.get("id")?.as_str()?.trim().to_string();
    let url = raw.get("url")?.as_str()?.trim().to_string();
    if id.is_empty() || url.is_empty() {
        return None;
    }
    let state = raw
        .get("state")
        .and_then(|v| v.as_str())
        .unwrap_or("UNKNOWN")
        .trim()
        .to_ascii_uppercase();
    let active = state == "ACTIVE";
    let variant = match raw
        .get("variant")
        .and_then(|v| v.as_str())
        .unwrap_or("CLASSIC")
        .trim()
        .to_ascii_uppercase()
        .as_str()
    {
        "SLIM" => "SLIM".to_string(),
        _ => "CLASSIC".to_string(),
    };
    let alias = raw
        .get("alias")
        .and_then(|v| v.as_str())
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty());
    Some(OfficialMinecraftSkin {
        id,
        url,
        variant,
        alias,
        state,
        active,
        preview_data_url: None,
    })
}

fn bytes_to_data_url(bytes: &[u8], content_type: Option<&str>) -> String {
    let mime = content_type
        .unwrap_or("image/png")
        .split(';')
        .next()
        .unwrap_or("image/png")
        .trim()
        .to_ascii_lowercase();
    let safe_mime = if mime.starts_with("image/") {
        mime
    } else {
        "image/png".to_string()
    };
    format!("data:{};base64,{}", safe_mime, STANDARD.encode(bytes))
}

async fn fetch_preview_data_url(client: &reqwest::Client, target: &str) -> Option<String> {
    let url = target.trim();
    if url.is_empty() {
        return None;
    }
    let res = client
        .get(url)
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let content_type = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let bytes = res.bytes().await.ok()?;
    if bytes.is_empty() {
        return None;
    }
    Some(bytes_to_data_url(&bytes, content_type.as_deref()))
}

async fn fetch_minecraft_profile(
    client: &reqwest::Client,
    account: &StoredAccount,
) -> AppResult<serde_json::Value> {
    let token = account_minecraft_token(account)?;
    let res = client
        .get("https://api.minecraftservices.com/minecraft/profile")
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.map_err(into_error)?;
    if !status.is_success() {
        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err("Minecraft session expired and could not be refreshed. Re-add this account in the launcher.".to_string());
        }
        return Err(format!(
            "Could not load official capes ({}): {}",
            status.as_u16(),
            if text.trim().is_empty() {
                "Unknown error"
            } else {
                text.trim()
            }
        ));
    }
    serde_json::from_str::<serde_json::Value>(&text).map_err(into_error)
}

async fn profile_to_cape_state(
    client: &reqwest::Client,
    account: &StoredAccount,
    profile: &serde_json::Value,
) -> OfficialMinecraftCapeState {
    let mut capes = profile
        .get("capes")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(map_official_cape).collect::<Vec<_>>())
        .unwrap_or_default();
    let mut skins = profile
        .get("skins")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(map_official_skin).collect::<Vec<_>>())
        .unwrap_or_default();

    for skin in &mut skins {
        skin.preview_data_url = fetch_preview_data_url(client, &skin.url).await;
    }
    for cape in &mut capes {
        cape.preview_data_url = fetch_preview_data_url(client, &cape.url).await;
    }

    let active_skin = skins
        .iter()
        .find(|s| s.active)
        .cloned()
        .or_else(|| skins.first().cloned());
    let active_cape = capes.iter().find(|c| c.active).cloned();
    let skin_url = active_skin.as_ref().map(|s| s.url.clone());
    let skin_data_url = active_skin
        .as_ref()
        .and_then(|s| s.preview_data_url.clone());
    OfficialMinecraftCapeState {
        account_id: account.id.clone(),
        username: account.username.clone(),
        skin_url,
        skin_data_url,
        active_skin_id: active_skin.map(|s| s.id),
        active_cape_id: active_cape.map(|c| c.id),
        skins,
        capes,
    }
}

#[command]
pub async fn capes_list_official(
    app: tauri::AppHandle,
    account_id: String,
    _force_refresh: Option<bool>,
) -> AppResult<OfficialMinecraftCapeState> {
    let normalized = account_id.trim().to_string();
    if normalized.is_empty() {
        return Err("capes_list_official: accountId missing".to_string());
    }
    let mut account = account_with_fresh_token(&app, &normalized).await?;
    let client = reqwest::Client::new();
    let profile = match fetch_minecraft_profile(&client, &account).await {
        Ok(profile) => profile,
        // A token whose expiry can't be read was still rejected: refresh once and retry.
        Err(err) if err.contains("session expired") => {
            let _guard = session_refresh_lock().lock().await;
            account = refresh_account_session(&app, &normalized).await.map_err(|refresh_err| {
                format!("Minecraft session expired and could not be refreshed ({refresh_err}). Re-add this account in the launcher.")
            })?;
            fetch_minecraft_profile(&client, &account).await?
        }
        Err(err) => return Err(err),
    };
    Ok(profile_to_cape_state(&client, &account, &profile).await)
}

/// Equips (or with `None` removes) an official cape with one Minecraft token. Returns the
/// HTTP status and body.
async fn send_official_cape_change(
    client: &reqwest::Client,
    token: &str,
    cape_id: Option<&str>,
) -> AppResult<(u16, String)> {
    let endpoint = "https://api.minecraftservices.com/minecraft/profile/capes/active";
    let auth = format!("Bearer {token}");
    let res = match cape_id {
        Some(chosen) => {
            let payload = serde_json::json!({ "capeId": chosen });
            let mut res = client
                .put(endpoint)
                .header(reqwest::header::AUTHORIZATION, &auth)
                .header("User-Agent", crate::LAUNCHER_USER_AGENT)
                .json(&payload)
                .send()
                .await
                .map_err(into_error)?;
            if matches!(res.status().as_u16(), 404 | 405) {
                res = client
                    .post(endpoint)
                    .header(reqwest::header::AUTHORIZATION, &auth)
                    .header("User-Agent", crate::LAUNCHER_USER_AGENT)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(into_error)?;
            }
            res
        }
        None => client
            .delete(endpoint)
            .header(reqwest::header::AUTHORIZATION, &auth)
            .header("User-Agent", crate::LAUNCHER_USER_AGENT)
            .send()
            .await
            .map_err(into_error)?,
    };
    let status = res.status().as_u16();
    let text = res.text().await.unwrap_or_default();
    Ok((status, text))
}

#[command]
pub async fn capes_set_official_active(
    app: tauri::AppHandle,
    account_id: String,
    cape_id: Option<String>,
) -> AppResult<OfficialMinecraftCapeState> {
    let normalized = account_id.trim().to_string();
    if normalized.is_empty() {
        return Err("capes_set_official_active: accountId missing".to_string());
    }
    let chosen = cape_id.map(|raw| raw.trim().to_string()).filter(|id| !id.is_empty());
    let mut account = account_with_fresh_token(&app, &normalized).await?;
    let client = reqwest::Client::new();

    let mut token = account_minecraft_token(&account)?;
    let (mut status, mut text) = send_official_cape_change(&client, &token, chosen.as_deref()).await?;
    if status == 401 {
        // The saved token was rejected even though it didn't look expired: refresh once and retry.
        let _guard = session_refresh_lock().lock().await;
        account = refresh_account_session(&app, &normalized).await.map_err(|err| {
            format!("Minecraft session expired and could not be refreshed ({err}). Re-add this account in the launcher.")
        })?;
        token = account_minecraft_token(&account)?;
        (status, text) = send_official_cape_change(&client, &token, chosen.as_deref()).await?;
    }

    if !(200..300).contains(&status) {
        if status == 401 || status == 403 {
            return Err(minecraft_session_error_for_action("update official cape"));
        }
        return Err(format!(
            "Could not update official cape ({}): {}",
            status,
            if text.trim().is_empty() { "Unknown error" } else { text.trim() }
        ));
    }

    // Minecraft answers with the updated profile. Use it: reading the profile again right
    // away can still return the previous cape, which made the choice look like it didn't stick.
    let profile = match official_profile_from_change_response(&text) {
        Some(profile) => profile,
        None => fetch_minecraft_profile(&client, &account).await?,
    };
    Ok(profile_to_cape_state(&client, &account, &profile).await)
}

/// The profile in a cape or skin change response, when it is one (it has an id and a capes list).
fn official_profile_from_change_response(text: &str) -> Option<serde_json::Value> {
    let value = serde_json::from_str::<serde_json::Value>(text).ok()?;
    let has_id = value.get("id").and_then(|v| v.as_str()).map(|v| !v.trim().is_empty()).unwrap_or(false);
    if has_id && value.get("capes").map(|v| v.is_array()).unwrap_or(false) {
        Some(value)
    } else {
        None
    }
}

#[command]
pub async fn skins_set_official_active(
    app: tauri::AppHandle,
    account_id: String,
    skin_id: String,
) -> AppResult<OfficialMinecraftCapeState> {
    let normalized = account_id.trim().to_string();
    let skin = skin_id.trim().to_string();
    if normalized.is_empty() {
        return Err("skins_set_official_active: accountId missing".to_string());
    }
    if skin.is_empty() {
        return Err("skins_set_official_active: skinId missing".to_string());
    }
    let account = account_with_fresh_token(&app, &normalized).await?;
    let token = account_minecraft_token(&account)?;
    let client = reqwest::Client::new();
    let endpoint = "https://api.minecraftservices.com/minecraft/profile/skins/active";
    let payload = serde_json::json!({ "skinId": skin });
    let mut res = client
        .put(endpoint)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .json(&payload)
        .send()
        .await
        .map_err(into_error)?;
    if !res.status().is_success() && (res.status().as_u16() == 404 || res.status().as_u16() == 405)
    {
        res = client
            .post(endpoint)
            .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
            .header("User-Agent", crate::LAUNCHER_USER_AGENT)
            .json(&payload)
            .send()
            .await
            .map_err(into_error)?;
    }
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err(minecraft_session_error_for_action("update official skin"));
        }
        return Err(format!(
            "Could not update official skin ({}): {}",
            status.as_u16(),
            if text.trim().is_empty() {
                "Unknown error"
            } else {
                text.trim()
            }
        ));
    }
    let profile = fetch_minecraft_profile(&client, &account).await?;
    Ok(profile_to_cape_state(&client, &account, &profile).await)
}

#[command]
pub async fn skins_upload_official(
    app: tauri::AppHandle,
    account_id: String,
    image_data_url: String,
    variant: Option<String>,
) -> AppResult<OfficialMinecraftCapeState> {
    let normalized = account_id.trim().to_string();
    if normalized.is_empty() {
        return Err("skins_upload_official: accountId missing".to_string());
    }
    let raw = image_data_url.trim();
    let prefix = "data:image/png;base64,";
    if !raw.to_ascii_lowercase().starts_with(prefix) {
        return Err("Skin must be a PNG image.".to_string());
    }
    let b64 = &raw[prefix.len()..];
    let bytes = STANDARD.decode(b64).map_err(into_error)?;
    if bytes.is_empty() {
        return Err("Skin image is empty.".to_string());
    }
    if bytes.len() > 8 * 1024 * 1024 {
        return Err("Skin image is too large.".to_string());
    }

    let account = account_with_fresh_token(&app, &normalized).await?;
    let token = account_minecraft_token(&account)?;
    let client = reqwest::Client::new();
    let chosen_variant = match variant
        .unwrap_or_else(|| "CLASSIC".to_string())
        .to_ascii_uppercase()
        .as_str()
    {
        "SLIM" => "slim",
        _ => "classic",
    };
    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name("skin.png")
        .mime_str("image/png")
        .map_err(into_error)?;
    let form = reqwest::multipart::Form::new()
        .text("variant", chosen_variant.to_string())
        .part("file", part);
    let res = client
        .post("https://api.minecraftservices.com/minecraft/profile/skins")
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .header("User-Agent", crate::LAUNCHER_USER_AGENT)
        .multipart(form)
        .send()
        .await
        .map_err(into_error)?;
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err(minecraft_session_error_for_action("upload skin"));
        }
        return Err(format!(
            "Could not upload skin ({}): {}",
            status.as_u16(),
            if text.trim().is_empty() {
                "Unknown error"
            } else {
                text.trim()
            }
        ));
    }
    let profile = fetch_minecraft_profile(&client, &account).await?;
    Ok(profile_to_cape_state(&client, &account, &profile).await)
}

// ---------------------------------------------------------------------------------------------
// Shared capes: prove to the Fishbattery API that this launcher's Fishbattery account owns the
// Minecraft profile being launched, so other players' cape bridge mods can show its cape.
//
// The proof is Mojang's own server-join handshake: the API hands out a random serverId, we
// "join" it with the Minecraft access token (sent only to Mojang, exactly as joining a server
// does), and the API checks with Mojang's `hasJoined` that this profile joined that serverId.
// The Minecraft token never reaches the Fishbattery API.
// ---------------------------------------------------------------------------------------------

const MOJANG_SESSION_JOIN_URL: &str = "https://sessionserver.mojang.com/session/minecraft/join";
/// Re-prove ownership at most once a day per Minecraft profile + Fishbattery account.
const PROFILE_LINK_REFRESH_MS: u64 = 24 * 60 * 60 * 1000;

#[derive(Debug, Default, Serialize, Deserialize)]
struct ProfileLinkDb {
    #[serde(default, rename = "byMinecraftUuid")]
    by_minecraft_uuid: HashMap<String, ProfileLinkRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ProfileLinkRecord {
    #[serde(rename = "fishbatteryAccountId")]
    fishbattery_account_id: String,
    #[serde(rename = "linkedAt")]
    linked_at: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProfileLinkOutcome {
    NotSignedIn,
    AlreadyLinked,
    Linked,
}

fn profile_link_db_path(app: &tauri::AppHandle) -> AppResult<PathBuf> {
    Ok(app_data_root(app)?.join("capes").join("profile-links.json"))
}

fn unix_ms_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 32 lowercase hex characters, or None if `raw` is not a UUID.
pub(crate) fn undashed_minecraft_uuid(raw: &str) -> Option<String> {
    let hex: String = raw.trim().chars().filter(|c| *c != '-').collect::<String>().to_ascii_lowercase();
    (hex.len() == 32 && hex.chars().all(|c| c.is_ascii_hexdigit())).then_some(hex)
}

/// The API base handed to the cape bridge mod (`-Dfishbattery.capeApi.base`). The mod only
/// accepts HTTPS (or plain HTTP to localhost), so anything else is dropped here as well.
pub fn shared_cape_api_base() -> Option<String> {
    let base = launcher_api_base();
    let parsed = url::Url::parse(&base).ok()?;
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    let ok = match parsed.scheme() {
        "https" => !host.is_empty(),
        "http" => host == "localhost" || host == "127.0.0.1",
        _ => false,
    };
    ok.then_some(base)
}

fn link_is_fresh(db: &ProfileLinkDb, uuid: &str, account_id: &str, now: u64) -> bool {
    db.by_minecraft_uuid.get(uuid).is_some_and(|record| {
        record.fishbattery_account_id == account_id
            && now.saturating_sub(record.linked_at) < PROFILE_LINK_REFRESH_MS
    })
}

async fn post_fishbattery_json(
    client: &reqwest::Client,
    api_base: &str,
    path: &str,
    access_token: &str,
    body: serde_json::Value,
) -> AppResult<serde_json::Value> {
    let url = absolute_url_from_base(api_base, path);
    let res = client
        .post(url)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {access_token}"))
        .header(reqwest::header::ACCEPT, "application/json")
        .header("X-Fishbattery-Client", "launcher")
        .json(&body)
        .send()
        .await
        .map_err(into_error)?;
    let status = res.status();
    let text = res.text().await.unwrap_or_default();
    if !status.is_success() {
        let message = serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.get("error").and_then(|e| e.as_str()).map(str::to_string))
            .unwrap_or_else(|| text.trim().chars().take(200).collect());
        return Err(format!("Fishbattery API {path} returned {}: {message}", status.as_u16()));
    }
    serde_json::from_str(&text).map_err(into_error)
}

/// Challenge -> Mojang join -> complete. `uuid` must already be undashed.
async fn prove_profile_ownership(
    client: &reqwest::Client,
    api_base: &str,
    mojang_join_url: &str,
    fishbattery_token: &str,
    minecraft_access_token: &str,
    uuid: &str,
    name: &str,
) -> AppResult<()> {
    let challenge = post_fishbattery_json(
        client,
        api_base,
        "/v1/capes/minecraft-link/challenge",
        fishbattery_token,
        serde_json::json!({}),
    )
    .await?;
    let server_id = challenge
        .get("serverId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric()))
        .ok_or_else(|| "shared capes: API returned no challenge".to_string())?
        .to_string();

    let join = client
        .post(mojang_join_url)
        .json(&serde_json::json!({
            "accessToken": minecraft_access_token,
            "selectedProfile": uuid,
            "serverId": server_id,
        }))
        .send()
        .await
        .map_err(into_error)?;
    if !join.status().is_success() {
        return Err(format!(
            "shared capes: Mojang session server refused the join ({})",
            join.status().as_u16()
        ));
    }

    post_fishbattery_json(
        client,
        api_base,
        "/v1/capes/minecraft-link/complete",
        fishbattery_token,
        serde_json::json!({ "serverId": server_id, "username": name }),
    )
    .await?;
    Ok(())
}

/// Links `minecraft_uuid` to the signed-in Fishbattery account (if any). Cheap when the link
/// was made recently; otherwise three small requests (API challenge, Mojang join, API complete).
pub async fn link_minecraft_profile_for_shared_capes(
    app: &tauri::AppHandle,
    minecraft_access_token: &str,
    minecraft_uuid: &str,
    minecraft_name: &str,
) -> AppResult<ProfileLinkOutcome> {
    let session = read_launcher_session_db(app)?;
    let access_token = session.access_token.unwrap_or_default().trim().to_string();
    let account_id = session.account_id.unwrap_or_default().trim().to_string();
    if access_token.is_empty() || account_id.is_empty() {
        return Ok(ProfileLinkOutcome::NotSignedIn);
    }
    let uuid = undashed_minecraft_uuid(minecraft_uuid)
        .ok_or_else(|| "shared capes: invalid Minecraft profile id".to_string())?;
    let name = minecraft_name.trim();
    if name.is_empty() || minecraft_access_token.trim().is_empty() {
        return Err("shared capes: Minecraft profile is missing a name or session".to_string());
    }

    let db_path = profile_link_db_path(app)?;
    let mut db: ProfileLinkDb = safe_read_json(&db_path, ProfileLinkDb::default());
    if link_is_fresh(&db, &uuid, &account_id, unix_ms_now()) {
        return Ok(ProfileLinkOutcome::AlreadyLinked);
    }

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .user_agent(crate::LAUNCHER_USER_AGENT)
        .build()
        .map_err(into_error)?;
    prove_profile_ownership(
        &client,
        &launcher_api_base(),
        MOJANG_SESSION_JOIN_URL,
        &access_token,
        minecraft_access_token,
        &uuid,
        name,
    )
    .await?;

    db.by_minecraft_uuid.insert(
        uuid,
        ProfileLinkRecord {
            fishbattery_account_id: account_id,
            linked_at: unix_ms_now(),
        },
    );
    let _ = safe_write_json(&db_path, &db);
    Ok(ProfileLinkOutcome::Linked)
}

#[cfg(test)]
mod shared_cape_tests {
    use super::*;

    fn jwt_with_exp(exp: i64) -> String {
        let payload = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .encode(serde_json::json!({ "exp": exp, "sub": "x" }).to_string());
        format!("eyJhbGciOiJIUzI1NiJ9.{payload}.sig")
    }

    #[test]
    fn refused_cape_choice_explains_why() {
        let msg = cape_selection_refused_message(403, r#"{"message":"Invite friends to unlock this cape"}"#);
        assert_eq!(msg, "Could not equip this Fishbattery cape: Invite friends to unlock this cape (403).");
        assert!(msg.starts_with(CAPE_SELECTION_REFUSED_PREFIX));
        assert!(cape_selection_refused_message(401, "").contains("Sign in again"));
        assert!(cape_selection_refused_message(429, "slow down").contains("busy"));
        assert!(cape_selection_refused_message(500, "").ends_with("the server answered 500."));
    }

    #[test]
    fn cape_change_response_is_used_as_the_new_profile() {
        let profile = official_profile_from_change_response(
            r#"{"id":"abc","name":"Fish","skins":[],"capes":[{"id":"c1","state":"ACTIVE","url":"u","alias":"Migrator"}]}"#,
        )
        .expect("profile");
        assert_eq!(profile["capes"][0]["state"], "ACTIVE");
        assert!(official_profile_from_change_response("").is_none());
        assert!(official_profile_from_change_response(r#"{"errorMessage":"nope"}"#).is_none());
    }

    #[test]
    fn minecraft_token_expiry_is_read_from_the_jwt() {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() as i64;
        let left = minecraft_token_expires_in(&jwt_with_exp(now + 3600)).unwrap();
        assert!((3590..=3600).contains(&left));
        assert!(minecraft_token_expires_in(&jwt_with_exp(now - 10)).unwrap() < 0);
        assert_eq!(minecraft_token_expires_in("not-a-jwt"), None);
        assert_eq!(minecraft_token_expires_in("a.%%%.c"), None);
    }

    #[test]
    fn minecraft_uuids_are_normalised() {
        assert_eq!(
            undashed_minecraft_uuid("069A79F4-44E9-4726-A5BE-FCA90E38AAF5").as_deref(),
            Some("069a79f444e94726a5befca90e38aaf5")
        );
        assert_eq!(
            undashed_minecraft_uuid("069a79f444e94726a5befca90e38aaf5").as_deref(),
            Some("069a79f444e94726a5befca90e38aaf5")
        );
        assert_eq!(undashed_minecraft_uuid("Steve"), None);
        assert_eq!(undashed_minecraft_uuid(""), None);
        assert_eq!(undashed_minecraft_uuid("zz9a79f444e94726a5befca90e38aaf5"), None);
    }

    #[test]
    fn links_are_refreshed_daily_and_per_account() {
        let mut db = ProfileLinkDb::default();
        let uuid = "069a79f444e94726a5befca90e38aaf5";
        let now = 10 * PROFILE_LINK_REFRESH_MS;
        assert!(!link_is_fresh(&db, uuid, "acct-1", now));
        db.by_minecraft_uuid.insert(
            uuid.to_string(),
            ProfileLinkRecord { fishbattery_account_id: "acct-1".into(), linked_at: now - 1000 },
        );
        assert!(link_is_fresh(&db, uuid, "acct-1", now));
        // A different Fishbattery account on this launcher must prove ownership itself.
        assert!(!link_is_fresh(&db, uuid, "acct-2", now));
        // A day later the link is proven again (e.g. in case it was taken over elsewhere).
        assert!(!link_is_fresh(&db, uuid, "acct-1", now + PROFILE_LINK_REFRESH_MS));
    }

    #[test]
    fn only_secure_api_bases_reach_the_mod() {
        std::env::set_var("FISHBATTERY_ACCOUNT_API", "https://api.fishbattery.app/");
        assert_eq!(shared_cape_api_base().as_deref(), Some("https://api.fishbattery.app"));
        std::env::set_var("FISHBATTERY_ACCOUNT_API", "http://localhost:8787");
        assert_eq!(shared_cape_api_base().as_deref(), Some("http://localhost:8787"));
        std::env::set_var("FISHBATTERY_ACCOUNT_API", "http://api.example.com");
        assert_eq!(shared_cape_api_base(), None);
        std::env::remove_var("FISHBATTERY_ACCOUNT_API");
        assert_eq!(shared_cape_api_base().as_deref(), Some("https://api.fishbattery.app"));
    }

    /// End-to-end against a running auth API whose MOJANG_SESSION_SERVER points at a fake
    /// session server. Run with FB_TEST_API, FB_TEST_MOJANG_JOIN, FB_TEST_MC_TOKEN,
    /// FB_TEST_MC_UUID and FB_TEST_MC_NAME set: `cargo test -- --ignored shared_cape_link`.
    #[tokio::test]
    #[ignore]
    async fn shared_cape_link_end_to_end() {
        let env = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("{k} not set"));
        let (api, join_url) = (env("FB_TEST_API"), env("FB_TEST_MOJANG_JOIN"));
        let (mc_token, mc_uuid, mc_name) = (env("FB_TEST_MC_TOKEN"), env("FB_TEST_MC_UUID"), env("FB_TEST_MC_NAME"));
        let client = reqwest::Client::new();
        let stamp = unix_ms_now();
        let reg: serde_json::Value = client
            .post(format!("{api}/v1/auth/register"))
            .json(&serde_json::json!({
                "email": format!("rust-{stamp}@example.test"),
                "password": "password-123",
                "displayName": format!("Rust{stamp}"),
            }))
            .send().await.unwrap().json().await.unwrap();
        let token = reg["accessToken"].as_str().unwrap().to_string();
        let uuid = undashed_minecraft_uuid(&mc_uuid).unwrap();

        // Wrong Minecraft token: Mojang refuses the join and nothing is linked.
        let bad = prove_profile_ownership(&client, &api, &join_url, &token, "wrong-token", &uuid, &mc_name).await;
        assert!(bad.unwrap_err().contains("refused the join"));
        // Right token but someone else's name: the API's hasJoined check fails.
        let wrong_name = prove_profile_ownership(&client, &api, &join_url, &token, &mc_token, &uuid, "NotMe").await;
        let wrong_name = wrong_name.unwrap_err();
        assert!(wrong_name.contains("403"), "expected 403, got {wrong_name}");

        prove_profile_ownership(&client, &api, &join_url, &token, &mc_token, &uuid, &mc_name)
            .await
            .expect("link succeeds");
        let sharing: serde_json::Value = client
            .get(format!("{api}/v1/capes/sharing"))
            .bearer_auth(&token)
            .send().await.unwrap().json().await.unwrap();
        assert_eq!(sharing["enabled"], true);
        assert_eq!(sharing["minecraftProfiles"][0]["uuid"], uuid.as_str());
        assert_eq!(sharing["minecraftProfiles"][0]["name"], mc_name.as_str());
    }
}

#[cfg(test)]
mod keychain_tests {
    use super::*;

    fn account(id: &str) -> StoredAccount {
        StoredAccount {
            id: id.to_string(),
            username: "Steve".into(),
            mclc_auth: serde_json::json!({ "access_token": format!("mc-{id}"), "uuid": id, "name": "Steve" }),
            access_token: Some(format!("mc-{id}")),
            msmc_refresh_token: Some(format!("msa-{id}")),
            added_at: 1,
            tokens_in_keychain: false,
        }
    }

    fn json(db: &AccountsDb) -> String {
        serde_json::to_string(db).unwrap()
    }

    // One test, because the test credential store is shared and its availability is toggled.
    #[test]
    fn account_tokens_live_in_the_credential_store() {
        let store = crate::secrets::backend::store();
        store.lock().unwrap().available = true;

        // An accounts.json written by an older version, with plaintext tokens.
        let legacy = AccountsDb { active_id: Some("a1".into()), accounts: vec![account("a1"), account("a2")] };
        let (hydrated, has_plaintext) = hydrate_account_tokens(legacy.clone());
        assert!(has_plaintext, "old plaintext tokens are detected for migration");
        assert_eq!(hydrated.accounts[0].msmc_refresh_token.as_deref(), Some("msa-a1"));

        // What gets written to disk: no token anywhere in the file.
        let disk = account_tokens_to_keychain(&hydrated);
        let text = json(&disk);
        for secret in ["msa-a1", "mc-a1", "msa-a2", "mc-a2"] {
            assert!(!text.contains(secret), "{secret} must not be written to accounts.json: {text}");
        }
        assert!(disk.accounts.iter().all(|a| a.tokens_in_keychain));
        assert_eq!(store.lock().unwrap().items.get("msa-refresh:a1").map(String::as_str), Some("msa-a1"));
        assert_eq!(store.lock().unwrap().items.get("mc-access:a2").map(String::as_str), Some("mc-a2"));

        // Reading it back restores the tokens for the launcher (and finds nothing to migrate).
        let reread: AccountsDb = serde_json::from_str(&text).unwrap();
        let (back, has_plaintext) = hydrate_account_tokens(reread);
        assert!(!has_plaintext);
        assert_eq!(back.accounts[1].msmc_refresh_token.as_deref(), Some("msa-a2"));
        assert_eq!(back.accounts[1].access_token.as_deref(), Some("mc-a2"));
        assert_eq!(back.accounts[1].mclc_auth["access_token"], "mc-a2");

        // The UI never receives tokens.
        let public = json(&public_accounts_db(&back));
        assert!(!public.contains("msa-a") && !public.contains("mc-a"), "{public}");
        assert!(public.contains("Steve") && public.contains("\"activeId\":\"a1\""));

        // A refreshed token replaces the stored one.
        let mut refreshed = back.clone();
        refreshed.accounts[0].msmc_refresh_token = Some("msa-a1-new".into());
        account_tokens_to_keychain(&refreshed);
        assert_eq!(store.lock().unwrap().items.get("msa-refresh:a1").map(String::as_str), Some("msa-a1-new"));

        // Removing an account deletes its stored tokens.
        forget_account_tokens("a2");
        assert!(!store.lock().unwrap().items.contains_key("msa-refresh:a2"));
        assert!(!store.lock().unwrap().items.contains_key("mc-access:a2"));

        // The store becomes unreadable (e.g. a locked keyring): the flag is kept on write, so
        // the tokens already stored are not lost.
        store.lock().unwrap().available = false;
        let (locked, _) = hydrate_account_tokens(serde_json::from_str(&json(&disk)).unwrap());
        assert!(locked.accounts[0].msmc_refresh_token.is_none());
        let rewritten = account_tokens_to_keychain(&locked);
        assert!(rewritten.accounts[0].tokens_in_keychain);

        // No credential store at all: new tokens stay in the file as before, so sign-in works.
        let fresh = AccountsDb { active_id: None, accounts: vec![account("b1")] };
        let disk = account_tokens_to_keychain(&fresh);
        assert!(!disk.accounts[0].tokens_in_keychain);
        assert_eq!(disk.accounts[0].msmc_refresh_token.as_deref(), Some("msa-b1"));
        let (_, has_plaintext) = hydrate_account_tokens(disk);
        assert!(has_plaintext, "migrated once a store becomes available");

        store.lock().unwrap().available = true;
    }
}

#[cfg(test)]
mod cape_tier_tests {
    use super::normalize_cape_tier;

    #[test]
    fn keeps_known_tiers_and_defaults_to_free() {
        assert_eq!(normalize_cape_tier(Some("Founder")), "founder");
        assert_eq!(normalize_cape_tier(Some("premium")), "premium");
        assert_eq!(normalize_cape_tier(Some(" referral ")), "referral");
        assert_eq!(normalize_cape_tier(Some("Beta")), "beta");
        assert_eq!(normalize_cape_tier(Some("mystery")), "free");
        assert_eq!(normalize_cape_tier(None), "free");
    }
}
