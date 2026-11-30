# Fishbattery Codebase Map

Where each major feature lives, and which file to open first.

## Repositories

- `FishbatteryLauncher` (this repo): the Tauri desktop launcher
- `fishbattery-web`: static website (fishbattery.app)
- `fishbattery-auth-api`: account, auth, cloud sync, capes and CurseForge proxy API
- `fishbattery-cape-bridge`: Fabric mod that shows launcher capes in game

## Launcher frontend (`src/`)

- `index.html`, `index.css`: UI shell and styling.
- `main.ts`: startup, view switching and the event wiring that ties the feature modules together.
- `features/`
  - `instances.ts`: instance list, create/import, presets, launch and install progress.
  - `content.ts`: installed mods, resource packs and shader packs per instance.
  - `discover.ts`: Modrinth / CurseForge browsing and installs.
  - `settings.ts`: launcher and per-instance settings, updates, diagnostics.
  - `accounts.ts`: Microsoft accounts and Fishbattery account sign-in (password, 2FA, Google).
  - `skinsCapes.ts`: skins, official capes, Fishbattery capes, shared cape toggle.
  - `multiplayer.ts`: servers and playit.gg hosting.
  - `worldsSync.ts`: cloud world sync.
  - `home.ts`, `logs.ts`, `ads.ts`, `core.ts`: home view, log viewer, sponsored card, shared helpers.
- `ui/`: theme, icons, form controls, image pickers, 3D character preview (skinview3d).
- `state.ts`, `uiState.ts`, `types.ts`: shared state and types.
- `data/instancePresets.ts`: preset (Max FPS, PvP Ready, ...) definitions.
- `../api/`, `../compat/`, `../shared/`: API helpers, the `invoke` compatibility layer, and static catalogs.

## Launcher backend (`src-tauri/src/`)

- `main.rs`: Tauri setup and command registration.
- `commands/runtime_ops.rs`: instances, Minecraft/loader installs, worlds, Modrinth/CurseForge content.
- `commands/lifecycle.rs`: launching and stopping the game, crash diagnosis and fixes, rollback snapshots, playtime.
- `commands/accounts_capes.rs`: Microsoft sign-in, skins/capes, shared-cape profile linking.
- `commands/oauth_loopback.rs`: one-shot loopback listener for Google sign-in.
- `commands/playit.rs`: playit.gg agent download and tunnels.
- `commands/maintenance.rs`: updater (channels, check/download/install) and the performance optimizer.
- `commands/health.rs`, `system_health.rs`: diagnostics and preflight checks.
- `commands/window_shell.rs`: window controls and opening external links.
- `download.rs`: hashed, atomic, parallel downloads.
- `secrets.rs`: OS credential store (keychain) access for account tokens.
- `logs.rs`, `playtime.rs`, `events.rs`, `state.rs`, `error.rs`: support modules.

## Fast "Where is X?" index

- Microsoft account login: `src-tauri/src/commands/accounts_capes.rs`, `src/features/accounts.ts`
- Fishbattery account login / cloud sync: `api/launcherAccount.ts`, `api/cloudSync.ts`, `src/features/accounts.ts`
- Capes (launcher): `src/features/skinsCapes.ts`, `src-tauri/src/commands/accounts_capes.rs`
- Capes (API): `fishbattery-auth-api/src/index.ts` (`/v1/capes/*`)
- Capes (in game): `fishbattery-cape-bridge` (`LauncherCapeRuntime`, `SharedCapes`)
- CurseForge: `src-tauri/src/commands/runtime_ops.rs` (`CurseForgeAccess`), API `/v1/curseforge/*`
- Updater: `src-tauri/src/commands/maintenance.rs`, `src/features/settings.ts`
- Release pipeline: `.github/workflows/release.yml`, `RELEASE_STEPS.md`
