<p align="center"><a href="https://fishbattery.app"><img src="src-tauri/icons/128x128.png" width="96" alt="Fishbattery Launcher"></a></p>

# Fishbattery Launcher

**Official website and downloads: [fishbattery.app](https://fishbattery.app)**

Fishbattery Launcher is a free, open-source launcher for modded Minecraft. Import from Prism, Modrinth App or CurseForge, install modpacks and sync your worlds across PCs.

[Download](https://fishbattery.app/download) · [Docs](https://fishbattery.app/docs) · [Release notes](https://fishbattery.app/blog) · [Discord](https://discord.gg/yT5zRsRXsf)

This repository holds the launcher's source code (Tauri, Rust and TypeScript).

Current app version: `0.8.1`.

## What It Does

- Manages vanilla and modded Minecraft instances.
- Supports Modrinth and provider pack flows from the create/import UI.
- Ships preset-backed installs for:
  - `Max FPS` (Modrinth project `fishbattery-fps`)
  - `PvP Ready` (Modrinth project `fishbattery-pvp`)
- Validates preset loader/version availability and marks unavailable combinations in the UI.
- Supports official Minecraft skins/capes plus Fishbattery cape catalog selection.
- Includes a global sidebar skin/cape mannequin preview.
- Supports Fishbattery account sign-in, cloud sync, and subscription-aware UX.
- Includes update checks/channels, diagnostics, preflight checks, and rollback helpers.

## Tech Stack

- Tauri 2
- Rust (`src-tauri`) for launcher/runtime commands
- TypeScript + Vite (`src`) for renderer UI
- Microsoft account sign-in (device code flow) implemented in Rust (`src-tauri/src/commands/accounts_capes.rs`)
- `skinview3d` for 3D skin/cape preview rendering

## Repository Layout

- `src/`: renderer UI (TypeScript + Vite)
  - `main.ts`: startup, view switching and event wiring
  - `features/`: one module per area (`instances`, `content`, `discover`, `settings`, `accounts`, `skinsCapes`, `multiplayer`, `worldsSync`, `home`, `logs`, `ads`, `core`)
  - `ui/`: shared UI pieces (theme, icons, controls, image pickers, 3D character preview)
  - `state.ts` / `uiState.ts` / `types.ts`: shared state and types; `data/instancePresets.ts`: preset definitions
- `src-tauri/`: Tauri app + Rust commands (`src/commands/*`: launching, downloads, accounts and capes, Google sign-in loopback, playit, maintenance)
- `scripts/prepare-runtimes.mjs`: stages the Java runtimes bundled with Windows and macOS builds
- `api/`: TypeScript API helpers (launcher account, cloud sync, packs search)
- `compat/`: backend invocation compatibility layer
- `shared/`: shared static catalogs/types
- `.github/workflows/release.yml`: tagged release build pipeline
- `RELEASE_STEPS.md`: canonical release checklist and procedures
- `CHANGELOG.md`: versioned release notes

## Requirements

- Node.js 22 recommended (Node 20+ supported)
- npm
- Rust stable toolchain
- Tauri platform prerequisites
  - Windows: Visual Studio C++ Build Tools
  - macOS: Xcode Command Line Tools
  - Linux: `libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev` (Debian/Ubuntu names)

## Local Development

Install dependencies:

```bash
npm install
```

Run frontend only:

```bash
npm run dev
```

Run full launcher (Tauri + frontend):

```bash
npm run tauri:dev
```

## Build

Build frontend bundle:

```bash
npm run build
```

Build launcher bundles:

```bash
npm run tauri:build
```

## Environment Configuration

Frontend (`.env`, see `.env.example`):

- `VITE_FISHBATTERY_ACCOUNT_API`
- `VITE_FISHBATTERY_UPGRADE_URL`
- Optional `VITE_FISHBATTERY_ACCOUNT_*_PATH` overrides

Runtime/backend (optional overrides):

- `FISHBATTERY_ACCOUNT_API` / `FISHBATTERY_ACCOUNT_API_URL`
- `FISHBATTERY_ACCOUNT_CAPES_PATH`
- `FISHBATTERY_ACCOUNT_CAPES_PUBLIC_PATH`
- `FISHBATTERY_ACCOUNT_CAPES_SELECTED_PATH`
- `FISHBATTERY_UPDATER_PUBKEY` (or `TAURI_UPDATER_PUBKEY`)
- `FISHBATTERY_UPDATER_ENDPOINT_STABLE` / `FISHBATTERY_UPDATER_ENDPOINT_BETA`

CurseForge:

- The launcher reaches CurseForge through the Fishbattery API's `/v1/curseforge` proxy, which
  adds the CurseForge API key on the server (`CURSEFORGE_API_KEY` in fishbattery-auth-api).
  No key ships inside the app.
- For local development you can set `FISHBATTERY_CURSEFORGE_API_KEY` to call CurseForge
  directly with your own key.

## Releases

Tagged releases (`v*`) are built by `.github/workflows/release.yml`.

Current release pipeline status:

- Windows (`.exe` installer), signed with Azure Trusted Signing; signed assets and updated `latest.json` signatures are uploaded back to the GitHub release
- macOS Apple Silicon and Intel (`.dmg`, plus `.app.tar.gz` for the updater), built after Windows; signed and notarized only when the optional Apple secrets are set
- Linux x64 (`.AppImage`, which auto-updates, and `.deb`). Linux builds bundle no Java; the launcher downloads the Java version an instance needs on its first launch
- Every platform is merged into the release's `latest.json`; the beta feed is updated last

On Apple Silicon Macs, Minecraft versions before 1.19 have no native (arm64) libraries, so the
launcher runs them with an Intel Java through Rosetta 2 (downloaded on first use) and explains
how to install Rosetta if it is missing.

`.github/workflows/ci.yml` builds and tests the launcher on Windows, macOS and Linux for every
pull request. `.github/workflows/installers.yml` builds unsigned macOS and Linux installers
(attached to the workflow run, nothing is published) when packaging files change, or by hand
from the Actions tab.

Follow `RELEASE_STEPS.md` for the full process, required secrets, and rebuild instructions.

## App Data

Launcher data is stored in the platform-specific Tauri app-data directory for:

`app.fishbattery.launcher.tauri`

This includes instances metadata, account metadata, capes cache, diagnostics, and runtime artifacts. Account sign-in tokens are kept in the OS credential store (Windows Credential Manager, macOS Keychain, Secret Service on Linux), not in these files.

## Contributing

Issues and pull requests are welcome.

## License

Fishbattery Launcher
Copyright © 2026 Fishbattery

Licensed under the GNU General Public License v3.0.
