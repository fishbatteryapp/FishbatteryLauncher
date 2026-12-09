# Changelog

## v0.8.2-beta.2 - 2026-12-09

Beta release. Install it from the GitHub release page, or update from v0.8.1 or v0.8.2-beta.1 on the **Beta** update channel. Capes on more versions, FPS recording and the 1.20.1 cape fix need Cape Bridge 1.6.0, which the launcher installs on its own once it is released.

### Added
- Performance tab for each instance: your average FPS, 1% low and peak memory from every session, recorded while you play (game window in front, no menu open, not away). Works in every instance that gets the Cape Bridge (see below), with Cape Bridge 1.6.0.
- Test this PC (Settings → General): plays the same one-minute scene in Minecraft 1.21.1 on every PC and gives a PC score.
- FPS estimates in the Modrinth and CurseForge modpack browsers: "About 70–95 FPS on your PC · from 18 players", from players who share their FPS. Needs a PC test.
- Share FPS from modpacks: off until you turn it on. Sends a modpack's average FPS with your graphics card, PC score and video settings; no account, IP address or world names are stored.

### Fixed
- Your Fishbattery cape shows on the character preview again. The preview pointed at a file the launcher window isn't allowed to load.
- Your Fishbattery cape shows in-game when it was chosen on another device or on the website: the launcher now downloads it before launching instead of starting without it. The launch log says why when there's no cape.
- Capes show in-game on Minecraft 1.20 and 1.20.1 (with Cape Bridge 1.6.0).
- Modpacks that use an older Fabric or Quilt loader, like Fabulously Optimized, no longer refuse to start because of the Cape Bridge (with Cape Bridge 1.6.0).
- A Cape Bridge jar for another Minecraft version or loader is removed before launch, so changing an instance's version or loader can't leave one behind that stops the game. Without a connection, the jar already installed for the instance's version is used.

### Changed
- Fishbattery capes work on every Fabric and Quilt version from Minecraft 1.16 up (before: 1.20 and newer), with Cape Bridge 1.6.0. Versions without a Cape Bridge build launch without it.
- Fishbattery capes and FPS recording work in NeoForge (Minecraft 1.20.5 and newer) and Forge (1.17.1 to 1.20.1) instances too, with Cape Bridge 1.6.0.
- The first-start screen is now "Before you play" and asks about FPS sharing and advertising cookies, both off until you turn them on. Players who already answered the cookie question see it once for FPS sharing.

## v0.8.2-beta.1 - 2026-12-07

Beta release. Install it from the GitHub release page, or update from v0.8.1 on the **Beta** update channel.

### Changed
- Home fits the window without scrolling, at any window size. Recently played shows as many instances as fit, and the other sections keep to one row.
- Recent worlds & servers are now three equal tiles that say whether it's a singleplayer world or a server. Discover modpacks uses the same tiles.

## v0.8.1 - 2026-12-06

### Fixed
- Equipping a Fishbattery cape that the server refuses now shows the reason, instead of quietly switching back to the previous cape.
- Equipping or removing a Minecraft cape retries once with a refreshed sign-in when the Microsoft session has expired.

## v0.8.0 - 2026-12-05

The redesign, macOS and Linux builds, Prism imports, shared capes and safer cloud sync. Everything from the 0.8.0 betas is included; the changes since v0.8.0-beta.2 are listed first in each section.

### Added
- Minecraft 26.x: the in-game Fishbattery cape works there too, with Cape Bridge 1.5.0.
- **Send feedback** in the sidebar: report a bug or suggest an idea straight from the launcher, signed in or anonymously.
- **Interface scale** in **Settings → Window**: Auto sizes the launcher to your window, or pick a fixed 90–150%.
- Import instances from Prism Launcher, alongside Modrinth App and CurseForge. Launcher folders are also found on macOS and Linux.
- Shared capes: other Fishbattery players see your launcher cape in-game, and you see theirs (Fabric and Quilt, Minecraft 1.20+). Turn sharing off in **Skin & Capes**.
- Referral capes: invite friends from your account page on fishbattery.app to unlock capes.
- Sign in to your Fishbattery account with Google.
- A **Versions** dialog for cloud-synced worlds, to download or restore an earlier upload.
- Download progress, with game files downloaded in parallel.
- Anonymous usage statistics (app opens, launches, installs; no personal data) with an opt-out in **Settings → General → Privacy**.
- macOS and Linux builds.

### Changed
- A new look throughout, matching fishbattery.app: calmer colours, a light blue accent, the Figtree font and fewer boxes. Every page has the same header; the library, instance pages, content browser, Multiplayer and Settings were reorganised so related controls sit together.
- Cloud sync merges instances from all your devices instead of replacing the list, and a deleted instance stays deleted on your other devices. A new device takes your cloud settings on its first sync. **Ask every time** is gone from the conflict policy, since nothing is dropped any more.
- World auto-sync only uploads a world that changed on this device. If it changed on two devices, nothing is overwritten and the launcher tells you which world needs a choice.
- Default memory is no longer synced between devices.
- Imports and modpack installs run in the background, so the launcher stays usable.
- Mod names and icons load much faster: mods are recognised by file hash.
- The sign-in dialog offers Google and email only.
- Each instance keeps its own game log.
- The profile summary shows real playtime and data; the synthetic benchmark was removed.
- Faster startup.
- Microsoft/Minecraft account tokens are stored in the OS credential store instead of a file. Fishbattery sign-in uses short-lived tokens that refresh automatically.
- CurseForge is reached through the Fishbattery API, so no API key ships in the app.
- The **Beta** update channel delivers beta builds.

### Fixed
- Instances could disappear after syncing two devices, and auto-sync could replace newer world progress with an older copy.
- Skin & Capes said "Minecraft session expired" a day after the last launch; the session now refreshes automatically.
- Cloud sync could fail with "Account API returned 429".
- The Install button went off-screen after picking a modpack at larger interface scales.
- Modrinth App imports showed "unknown | vanilla" with the Modrinth App's newer database.
- Saved skin cards were uneven and the active skin preview was cut off.
- On smaller windows the top bar wrapped and covered the page, and library cards squeezed names to one letter per line. The window can no longer shrink below 960×600.
- Cloud world sync is safe against data loss, and pulling sync state works correctly.
- Downloads are checked against their published hashes and written atomically.
- A crash ("renderCompatibilityState is not defined") after a Cape Bridge-only update.
- The launcher only installs the Cape Bridge jar built for the instance's exact Minecraft version and loader.

## v0.8.0-beta.2 - 2026-12-04

Beta release. Install it from the GitHub release page, or update from v0.8.0-beta.1 on the **Beta** update channel.

### Added
- **Send feedback** in the sidebar: report a bug or suggest an idea straight from the launcher, signed in or anonymously.
- **Interface scale** in **Settings → Window**: Auto sizes the launcher to your window (smaller on small windows, larger on big monitors), or pick a fixed 90–150%.

### Changed
- New look, matching fishbattery.app: calmer colours, a light blue accent, the Figtree font and fewer boxes. Home and Settings sit on one surface, and recently played instances are a simple list.
- The library uses larger cards with bigger pack icons.
- The sidebar shows the Fishbattery logo and the launcher version.
- Instances without their own icon get a plain block icon instead of coloured initials.
- Content stays in a centred column on wide screens instead of stretching across the whole window.
- Your accent colour and corner radius are kept; if you never changed them, they move to the new defaults.

### Fixed
- On smaller windows the top bar wrapped onto extra rows and covered the page below it.
- Library cards squeezed instance names to one letter per line at some window sizes.
- The usage statistics switch in Settings was squashed by its long description.
- The launcher window can no longer be shrunk below 960×600, where the layout broke.

## v0.8.0-beta.1 - 2026-12-03

Beta release. Install it from the GitHub release page: launchers on v0.7.0 and older don't receive beta updates automatically.

### Added
- Import instances from Prism Launcher, alongside Modrinth App and CurseForge. Launcher folders are now also found on macOS and Linux.
- Shared capes: other Fishbattery players see your launcher cape in-game, and you see theirs (Fabric and Quilt, Minecraft 1.20+, with Cape Bridge 1.4.0). Turn sharing off in **Skin & Capes**.
- Referral capes: invite friends from your account page on fishbattery.app to unlock capes. They show up as **Referral** in the cape picker.
- Sign in to your Fishbattery account with Google.
- A **Versions** dialog for cloud-synced worlds, to download or restore an earlier upload.
- Download progress, with game files downloaded in parallel.
- Anonymous usage statistics (app opens, launches, installs; no personal data) with an opt-out in **Settings → General → Privacy**.
- macOS and Linux builds.

### Changed
- Each instance keeps its own game log.
- The profile summary shows real playtime and data; the synthetic benchmark was removed.
- Faster startup.
- Microsoft/Minecraft account tokens are stored in the OS credential store (Windows Credential Manager) instead of a file.
- Fishbattery sign-in uses short-lived access tokens that refresh automatically.
- CurseForge is reached through the Fishbattery API, so no API key ships in the app.
- The **Beta** update channel now delivers beta builds.

### Fixed
- Cloud world sync is safe against data loss, and pulling sync state works correctly.
- Downloads are checked against their published hashes and written atomically, so an interrupted download can't leave a broken file.
- A crash ("renderCompatibilityState is not defined") after a Cape Bridge-only update.
- The launcher only installs the Cape Bridge jar built for the instance's exact Minecraft version and loader, never a jar for another version.

## v0.7.0 - 2026-03-28

### Added
- Added a major launcher UI overhaul across Quick Actions, instance pages, worlds, settings, icons, and overall navigation to make the app faster to scan and cleaner to use.
- Added dedicated cloud world sync with manual world picking, automatic picked-world uploads every 5 minutes when changes are detected, cross-device world downloads, synced-world Home shortcuts, usage/limit summaries, and remove-sync controls.
- Added extended bundled Java 25 runtime support in release builds for newer Minecraft setups.

### Changed
- Expanded launcher support for newer Minecraft versions, including refreshed latest-version flows centered around Minecraft `1.21.11`.
- Refined Quick Actions into a denser, less bloated layout while keeping recent instances, recent worlds and servers, synced worlds, and discover sections intact.
- Updated Premium messaging across the launcher and website to clearly advertise up to `10` cloud-synced worlds with `40 GB` total storage.
- Updated cloud sync handling on the service side, including dedicated world-sync storage and newer sync-state handling. If you experience missing sync data, disabled sync actions, or unusual cross-device sync behavior after updating, please open a support ticket in the Fishbattery Discord so we can help quickly.

### Fixed
- Fixed cloud world sync action states so sync/remove actions now show clearer in-progress feedback and refresh correctly after changes.
- Fixed multiple world and server action rows to use the correct iconography and more consistent button behavior across the refreshed UI.

## v0.6.3 - 2026-03-25

### Fixed
- Fixed Microsoft/Minecraft account sessions being launched with stale auth tokens by refreshing the Microsoft, Xbox, XSTS, and Minecraft session chain before each launch.
- Fixed multiplayer server joins failing after an account had been added earlier and its stored Minecraft session had gone stale.

## v0.6.2 - 2026-03-21

### Fixed
- Fixed legacy Forge and other older modpack launches failing when library metadata pointed at dead or moved Maven artifact hosts.
- Added broader fallback repository retries for launch-time library downloads across Maven Central, Mojang, Forge, NeoForged, Fabric, Quilt, Mohist, and Sponge-compatible artifact paths.
- Fixed legacy `java3d:vecmath:1.5.2` resolution by remapping it to the live `javax.vecmath` artifact coordinates on Maven Central.

## v0.6.1 - 2026-03-20

### Added
- Added a `Play Latest Version` action in the library for quickly spinning up a fresh vanilla instance.

### Changed
- Refreshed Fishbattery branding across the launcher splash screen, website branding, and packaged app icons so the app presents a more consistent identity.
- Vanilla quick-play flow now uses cleaner vanilla-specific setup and visuals when creating the latest-version instance.

### Fixed
- Fixed Windows desktop icon updates not reliably rebuilding after icon asset changes, which could leave the taskbar icon stuck on an older logo.
- Fixed launcher icon consistency so the splash screen, favicon, installer assets, and packaged desktop app icon now match.

## v0.6.0 - 2026-03-18

### Added
- Added built-in Playit agent download and runtime management so Fishbattery can bring linked Playit tunnels online without a separate Playit install.
- Added a dedicated `Multiplayer` Playit flow for setup-code exchange, tunnel management, and auto-LAN hosting.

### Changed
- Auto-LAN hosting now reuses the same Playit tunnel per instance, disables it when the LAN world closes, and rebinds it to the next LAN port when that instance is opened to LAN again.

### Fixed
- Fixed Playit setup-code exchange in the launcher by routing it through Fishbattery's backend instead of the renderer network layer.
- Fixed Playit custom tunnel creation by sending the required tunnel description field.
- Fixed Playit agent startup by launching the official binary with its required `start` mode and secret-file flow.
- Fixed Playit tunnel summaries so local IP and local port display correctly in the launcher UI.
- Fixed Playit auto-LAN tunnel updates by using Playit's tunnel-config endpoint for local port rebinding instead of relying on the generic update call.

## v0.5.2 - 2026-03-15

### Added
- Added a startup splash screen that stays visible until the launcher is ready.

### Changed
- Simplified the startup splash so it uses a single clean surface.
- Removed rounded window treatment so the launcher matches Windows' actual square native frame.

### Fixed
- Fixed updater confirmation flow so it shows active loading/progress state while the update is downloading or applying.
- Fixed ad impression tracking so impressions only count while the ad is actively visible in the launcher UI.

## v0.5.1 - 2026-03-14

### Changed
- Tauri release builds now stage bundled Java runtimes into release resources and verify they are present before packaging.

### Fixed
- Fixed NeoForge installer recovery for profiles like `neoforge-21.1.219` that do not include the Minecraft version in the profile id string.
- Fixed launcher releases missing bundled runtime payloads required for bundled Java discovery.
- Fixed skin and cape selection in the Capes view feeling like a full page refresh by reusing returned profile state and preserving scroll position.

## v0.5.0 - 2026-03-14

### Added
- Added direct import of installed local CurseForge and Modrinth profiles from their default launcher folders.
- Added a dedicated `Import` workspace in the instance editor for archive/profile import into the current instance.
- Added installed-mod search with alphabetical sorting in the instance editor.
- Added clearer in-progress overlays and status messaging for create, save, install, and import actions.

### Changed
- Reworked the instance editor into clearer `Create`, `Installed`, and `Discover` workflows depending on context.
- Moved `Join Server` to each instance card instead of a single top-level button.
- Vanilla instances now run on Fabric internally for Fishbattery cape support while still displaying as vanilla in the UI.
- Delete actions now use the icon action area on instance cards instead of breaking button-row alignment.

### Fixed
- Fixed Microsoft account login with a Rust-native device-code flow and improved error reporting.
- Fixed local Modrinth profile imports being detected/imported as `unknown | vanilla` instead of their real loader/version.
- Fixed custom/player-made modpack imports so `.mrpack` archives, Modrinth indexes, CurseForge manifests, and saved world/config data are preserved more reliably.
- Fixed discover mods/packs lists showing results incompatible with the current Minecraft version or mod loader.
- Fixed legacy Forge launches failing on `lzma:lzma:0.0.1` by adding working fallback download sources.
- Fixed extra Windows command prompt flashes during launch-time Java/runtime helper execution.
- Fixed launcher cape binding so other players no longer inherit the local player's selected cape.

## v0.4.15 - 2026-03-14

### Changed
- Moved `Join Server` from the global toolbar onto each instance card, using that instance's preferred server.
- Pack-backed preset combo actions in the instance editor now apply the same Modrinth-backed preset source used during instance creation.

## v0.4.15-beta.1 - 2026-03-14

### Fixed
- Fixed legacy Forge launches failing when `lzma:lzma:0.0.1` was resolved against dead Maven sources by adding working legacy fallback mirrors.
- Fixed additional Windows command prompt flashes during launch-time Java runtime checks and legacy loader installer execution.

## v0.4.14 - 2026-03-14

### Changed
- Microsoft account sign-in now uses a Rust-native browser/device-code flow in the Tauri backend instead of the bundled Node/MSMC helper runtime.

### Fixed
- Fixed Microsoft account sign-in failing after browser approval during the Xbox/Minecraft token exchange.
- Fixed launcher auth errors surfacing as `[object Object]` instead of a readable sign-in failure message.

## v0.4.13 - 2026-03-13

### Changed
- Microsoft account sign-in now completes in the system browser using a localhost callback flow instead of MSMC's built-in popup launcher flow.

### Fixed
- Fixed Microsoft login hitting Microsoft's removed `oauth20_desktop.srf` redirect page during account connection.
- Fixed repeated Windows registry lookup errors during Microsoft sign-in on systems where MSMC could not resolve a compatible browser path.

## v0.4.11 - 2026-03-13

### Added
- Added resilient Forge profile fallback for legacy installers by importing/deriving profile data when the installer does not generate a launcher profile.
- Added Modrinth `.mrpack` dependency parsing so installs can use pack-declared Minecraft/loader versions directly.

### Changed
- Loader installer resolution now tries legacy Forge version forms automatically (including `mc-loader` and `mc-loader-mc`) and keeps the resolved installer version in instance metadata.
- Skin/cape sidebar mannequin is now initialized globally and kept active across pages instead of only after opening Skin & Capes.
- Launcher dialogs (`alert`/`confirm`/`prompt`) now use the unified Fishbattery modal style.
- Sidebar mannequin UI now renders as a single card block (removed nested inner card frame).

### Fixed
- Fixed old Forge preset launches failing with `installer completed but no launch profile was generated`.
- Fixed Windows launch-time command prompt flashes by hiding console windows for Java probes and hook command execution.
- Fixed Modrinth pack installs choosing wrong compatibility versions in some Forge scenarios (for example PvP 1.8.9 selecting 1.12.2).
- Fixed launcher cape catalog sync to merge authenticated and public cape payloads, improving visibility of newly added free capes.
- Improved Minecraft session-expired messaging for official skin/cape update/upload calls.

## v0.4.10 - 2026-03-12

### Added
- Added preset-backed Modrinth pack installs for:
  - `Max FPS` -> `fishbattery-fps`
  - `PvP Ready` -> `fishbattery-pvp`
- Added loader/version compatibility checks for pack-backed presets in the create/edit modal.
- Added launcher startup sign-in prompt when no Fishbattery account session is active.

### Changed
- Preset availability UI now shows explicit state:
  - `Checking upload availability...`
  - `Not uploaded for <loader> <version>`
- Non-pack presets now display `(coming soon)` and are unselectable.
- Release workflow is temporarily Windows-only.
- Auth API access token TTL is now configurable via `ACCESS_TOKEN_TTL` / `AUTH_ACCESS_TOKEN_TTL` (default `30d`).

### Fixed
- Cloud sync auth failures now invalidate stale launcher sessions and prompt re-auth cleanly (`Session expired. Please sign in again.`).
- CurseForge browse missing-key UX now shows a clear, actionable message instead of raw provider error text.
- Release workflow now materializes `src-tauri/resources/secrets/curseforge-api-key.txt` from `FISHBATTERY_CURSEFORGE_API_KEY` during CI builds.
