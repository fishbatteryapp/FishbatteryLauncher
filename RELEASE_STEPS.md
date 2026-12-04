# Fishbattery Launcher Release Steps

This is the canonical release process for this repo.

## 1. One-time setup (Azure + GitHub)

### Azure Trusted Signing prerequisites

1. Create/verify an Azure Artifact Signing account.
2. Create/verify certificate profile (current names used: `Fishbattery` / `Fishbattery`).
3. Ensure identity validation is completed in Azure.
4. Ensure the service principal used by GitHub has roles:
   - `Artifact Signing Certificate Profile Signer` on certificate profile scope
   - `Reader` on signing account scope

### GitHub `release` environment configuration

Repository: `fishbatteryapp/FishbatteryLauncher`  
Environment name: `release`

#### Environment secrets

- `AZURE_CLIENT_ID`
- `AZURE_CLIENT_SECRET`
- `AZURE_TENANT_ID`
- `AZURE_SUBSCRIPTION_ID`
- `TAURI_SIGNING_PRIVATE_KEY`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
- (No CurseForge key here any more: set `CURSEFORGE_API_KEY` on the Fishbattery API server instead. The launcher uses the API's `/v1/curseforge` proxy, so the key never ships in the app.)
- `DISCORD_WEBHOOK_URL` (optional if you want release notes/changelog posted to Discord after publish)
- `APPLE_CERTIFICATE` (optional, for macOS code signing)
- `APPLE_CERTIFICATE_PASSWORD` (optional, for macOS code signing)
- `APPLE_SIGNING_IDENTITY` (optional, e.g. `Developer ID Application: Name (TEAMID)`; Tauri finds it from the certificate when left out)
- `APPLE_TEAM_ID` (optional, needed for notarization with the Apple ID flow)
- `APPLE_ID` (optional, for notarization if you use Apple ID flow)
- `APPLE_PASSWORD` (optional, app-specific password for notarization if you use Apple ID flow)
- `APPLE_API_KEY` (optional, App Store Connect API key ID for notarization if you use API key flow)
- `APPLE_API_ISSUER` (optional, App Store Connect API issuer for notarization if you use API key flow)
- `APPLE_API_KEY_P8` (optional, private key contents for notarization if you use API key flow)

#### Environment variables

- `AZURE_TRUSTED_SIGNING_ENDPOINT` (example: `https://neu.codesigning.azure.net/`)
- `AZURE_TRUSTED_SIGNING_ACCOUNT_NAME` (example: `Fishbattery`)
- `AZURE_TRUSTED_SIGNING_CERT_PROFILE_NAME` (example: `Fishbattery`)
- `AZURE_TRUSTED_SIGNING_PUBLISHER_NAME` (the CN/O/L publisher string)
- `AZURE_TRUSTED_SIGNING_TIMESTAMP_URL` (optional but recommended)
- `FISHBATTERY_UPDATER_PUBKEY` (public key, not private key)
- `FISHBATTERY_UPDATER_ENDPOINT_STABLE`
- `FISHBATTERY_UPDATER_ENDPOINT_BETA` (optional)
- `APPLE_SIGNING_IDENTITY` (optional, macOS signing identity common name)
- `APPLE_TEAM_ID` (optional, team ID if you use Apple ID notarization flow)

## 2. Pre-release checklist

1. Confirm `src-tauri/tauri.conf.json` has:
   - correct `productName`
   - correct `version`
   - updater plugin object present (`plugins.updater`) with non-null shape
2. Confirm `package.json` version matches intended release version.
3. Commit and push all changes to `main`.
4. Confirm working tree is clean (`git status`).

## 3. Create release tag

Use semantic version tags (`vX.Y.Z`), for example:

```powershell
git checkout main
git pull
git tag v0.4.0
git push origin v0.4.0
```

This triggers `.github/workflows/release.yml`.

### Without a computer (GitHub app or github.com)

1. Open **Actions → Tag release → Run workflow** (branch: `main`).
2. Enter the version without the `v`, for example `0.8.0-beta.2`, and run it.

The workflow checks that `package.json`, `tauri.conf.json` and `Cargo.toml` on `main` have that
version, that `CHANGELOG.md` has a `## vX.Y.Z` section and that the tag doesn't exist yet. It then
creates the tag on `main` and starts `release.yml` on it. Continue with "Monitor GitHub Actions run" below.

### Beta releases

Tag a pre-release with `-beta.N` or `-rc.N` (and set the same version in `package.json`,
`src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`), for example:

```powershell
git tag v0.8.0-beta.1
git push origin v0.8.0-beta.1
```

- The release is marked as a pre-release, so the stable update feed
  (`releases/latest/download/latest.json`) and the website download page ignore it.
- The `Publish to beta update channel` step uploads its `latest.json` to the fixed
  `updater-beta` release (created automatically the first time, as a pre-release).
  Launchers on the **Beta** channel read
  `releases/download/updater-beta/latest.json`, falling back to the stable feed.
- Stable releases are published to the beta feed too, but only when they are newer than what
  the feed already points at, so beta users are never offered a downgrade.
- Do not delete the `updater-beta` release; beta launchers would fall back to stable updates.
- `CHANGELOG.md` needs a `## v0.8.0-beta.1` section, like any other release.

## 4. Monitor GitHub Actions run

1. Open Actions run for the tag.
2. Ensure all release jobs pass:
   - `Release (windows-latest)`
   - `Release (macos-15)`
   - `Release (macos-15-intel)`
3. On Windows job, verify these specific steps succeed:
   - `Azure login (Trusted Signing)`
   - `Sign Windows release artifacts (post-build)`
   - `Replace release assets with signed Windows artifacts`
   - `Publish to beta update channel` (non-blocking; check its log says which version the beta feed points at)
4. On macOS jobs, confirm `.dmg` and `.app.tar.gz` assets are uploaded for each architecture.

## 5. Validate release assets

On GitHub Release page for the tag:

1. Confirm expected assets exist for Windows and macOS.
2. Confirm `latest.json` / updater metadata assets are present.
3. Confirm Windows assets were replaced by signed versions (same file names, uploaded in post-build step).
4. Confirm macOS release assets include both Apple Silicon (`aarch64`) and Intel (`x86_64`) variants.
5. Confirm the Linux `.AppImage` and `.deb` are attached.
6. Open `latest.json` and confirm it lists `windows-x86_64`, `darwin-aarch64`, `darwin-x86_64` and `linux-x86_64`. A platform whose job failed is simply missing; re-run that job (the beta feed job runs again afterwards only if you re-run it too).

Before tagging a release that changes packaging, run **Actions → Test installers (macOS and Linux) → Run workflow** on the branch and try the `.dmg`/`.AppImage` it attaches.

## 6. Validate code signing on Windows

For downloaded installer (`.exe`/`.msi`):

1. Right-click -> Properties -> `Digital Signatures` tab exists.
2. Publisher matches expected certificate subject.

Note: SmartScreen reputation can still warn for new binaries even when signed.

## 7. If release must be rebuilt

If artifacts are wrong and you need to rebuild same version:

```powershell
git tag -d v0.4.0
git push origin :refs/tags/v0.4.0
git tag v0.4.0
git push origin v0.4.0
```

Then rerun and recheck assets.

## 8. Troubleshooting

### `403 Forbidden` from Trusted Signing

Usually RBAC/scope issue. Recheck:

- SP has `Artifact Signing Certificate Profile Signer` on:
  `/subscriptions/<sub>/resourceGroups/<rg>/providers/Microsoft.CodeSigning/codeSigningAccounts/<account>/certificateProfiles/<profile>`
- SP has `Reader` on:
  `/subscriptions/<sub>/resourceGroups/<rg>/providers/Microsoft.CodeSigning/codeSigningAccounts/<account>`

Wait 5-15 minutes after role changes, then rerun workflow.

### `Unknown publisher` in SmartScreen dialog

- If file has no digital signature tab: signing failed or unsigned asset downloaded.
- If file is signed but SmartScreen still warns: this is reputation-based and can persist temporarily.

### macOS app will not open normally

- If the release contains only updater archives and no `.dmg`, the macOS job did not publish a proper installer bundle.
- If the app downloads but Gatekeeper blocks it, macOS signing/notarization secrets are likely missing or invalid.
- Unsigned macOS builds can still be opened manually, but notarized signed builds are required for a normal install experience.
- To open an unsigned build: try to open it once, then **System Settings → Privacy & Security → Open Anyway**. If macOS says the app "is damaged", run `xattr -dr com.apple.quarantine "/Applications/Fishbattery Launcher.app"` once.

### Old Minecraft versions on Apple Silicon

Versions before 1.19 run with an Intel Java through Rosetta 2. If a launch fails with "needs Rosetta 2", run `softwareupdate --install-rosetta --agree-to-license` in Terminal.

### Tauri updater panic about `plugins.updater`

`plugins.updater` in `src-tauri/tauri.conf.json` must be an object, not `null`.
