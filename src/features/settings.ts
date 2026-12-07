// Settings: persisted settings, the settings panels, themes/background and the updater.
import { AppSettings, DiscoverKind, DiscoverLoaderFilter, DiscoverPlatform, DiscoverSortMode, InstanceContentFilter, InstanceFilterMode, InstanceGroupMode, InstanceSortMode, InstanceWorldsFilter, LogFilterMode, SettingsTabId, UpdaterUiState } from "../types";
import { DISCORD_INVITE_URL } from "./ads";
import { DISCOVER_KIND_SET, DISCOVER_LOADER_FILTER_SET, DISCOVER_PAGE_SIZE_SET, DISCOVER_PLATFORM_SET, DISCOVER_SORT_MODE_SET, setDiscoverKind } from "./discover";
import { INSTANCE_CONTENT_FILTER_SET, INSTANCE_FILTER_MODE_SET, INSTANCE_GROUP_MODE_SET, INSTANCE_SORT_MODE_SET, INSTANCE_WORLDS_FILTER_SET, formatPresetLabel, getLauncherTier, getPreferredInstanceContext, getPreferredInstanceId, setInstanceContentFilter } from "./instances";
import { LOG_FILTER_MODE_SET, appendLog, setLogFilterMode } from "./logs";
import { OCEAN_THEME_DEFAULT_BG, PREMIUM_THEMES, THEME_BEHAVIOR_TEXT, THEME_ID_SET, THEME_OPTIONS, ThemeId, defaultAccentForTheme, getSystemAccentColor, hexToRgbTriplet, idealSymbolColor, resolveEffectiveTheme } from "../ui/theme";
import { accountName, customBgImageLayer, discoverHideInstalled, discoverLoaderSelect, discoverPageSizeSelect, discoverPlatformSelect, discoverSortSelect, discoverVersionSelect, filterInstances, groupInstances, settingsPanelGeneral, settingsPanelHooks, settingsPanelInstall, settingsPanelJava, settingsPanelProfile, settingsPanelShell, settingsPanelTheme, settingsPanelWindow, settingsTabGeneral, settingsTabHooks, settingsTabInstall, settingsTabJava, settingsTabProfile, settingsTabTheme, settingsTabWindow, sortInstances } from "../ui/elements";
import { applyActionButtonIcons, guarded, normalizeStoredWindowSize, openUpgradeFlow, refreshAll, setGlobalActionBusy, setStatus, syncWindowMaxButtonState } from "./core";
import { backend } from "@/compat";
import { clearPanel, createUsageBar, makeActionRow, makeGroup, makeH3, makeInput, makeRow, makeSelect, makeSwitch, makeTextarea, makeToggle, prefersReducedMotion, showLauncherConfirm } from "../ui/controls";
import { cloudSyncStatusText, ensureCloudSyncTimer, runCloudSync, setInstanceWorldsFilter } from "./worldsSync";
import { formatBytes, formatPlaytime, humanizeLoader } from "../util/format";
import { hasPremium, renderProfileImage } from "./accounts";
import { pickImageAsDataUrl } from "../ui/imagePickers";
import { preflightSummaryText } from "./content";
import { refreshPlayitState } from "./multiplayer";
import { state } from "../state";
import { uiState } from "../uiState";
import { getPcTestState, onPcTestChanged, runPcTest, tidyGpuName } from "./fps";

export const FPS_SHARING_HELP =
  "While you play a Modrinth or CurseForge modpack, sends its average FPS with your graphics card, PC score and video settings, so everyone gets FPS estimates before installing a pack. No account, IP address or world names are stored.";

function pcTestHelpText() {
  const { result, running, outcome, error } = getPcTestState();
  if (running) return "Running. Keep the game window in front; it closes by itself in about two minutes.";
  if (outcome === "failed") return "The test didn't finish. Keep the game window in front until it closes by itself, then try again.";
  if (outcome === "error") return `The test could not start: ${error}`;
  const why = "Used to turn other players' FPS into estimates for your PC.";
  if (!result) {
    return `Plays the same one-minute scene in Minecraft 1.21.1 on every PC and measures the FPS. ${why} The first test downloads Minecraft 1.21.1 and Fabric.`;
  }
  const tested = new Date(result.testedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const gpu = result.gpu ? ` · ${tidyGpuName(result.gpu)}` : "";
  return `PC score ${Math.round(result.score).toLocaleString()} · tested ${tested}${gpu}. ${why} Test again after changing your graphics card or drivers.`;
}

// Kept up to date while the test runs, without re-rendering the whole panel.
let pcTestRowParts: { help: HTMLElement; button: HTMLButtonElement } | null = null;
let pcTestListenerAdded = false;

function updatePcTestRow() {
  if (!pcTestRowParts) return;
  const { result, running } = getPcTestState();
  pcTestRowParts.help.textContent = pcTestHelpText();
  pcTestRowParts.button.disabled = running;
  pcTestRowParts.button.textContent = running ? "Testing…" : result ? "Test again" : "Test this PC";
}

function renderPcTestRow() {
  const { row } = makeRow("Test this PC", " ");
  const help = row.querySelector<HTMLElement>(".setHelp")!;
  const actions = document.createElement("div");
  actions.className = "row settingsActions";
  const button = document.createElement("button");
  button.className = "btn";
  button.type = "button";
  button.onclick = () => void runPcTest();
  actions.appendChild(button);
  row.appendChild(actions);
  pcTestRowParts = { help, button };
  if (!pcTestListenerAdded) {
    pcTestListenerAdded = true;
    onPcTestChanged(updatePcTestRow);
  }
  updatePcTestRow();
  return row;
}

export const SETTINGS_PANEL_TRANSITION_MS = 240;

export const SETTINGS_KEY = "fishbattery.settings";

// 2 = the 2026 redesign: cyan accent and 8px corners by default.
const DESIGN_VERSION = 2;
const UI_SCALE_STEPS = [90, 100, 110, 125, 150];

export const defaultSettings: AppSettings = {
  theme: "ocean",
  blur: true,
  accentColor: "#6fd3ff",
  surfaceAlpha: 88,
  cornerRadius: 8,
  borderThickness: 1,
  uiScale: "auto",
  designVersion: DESIGN_VERSION,
  pixelFont: false,
  customBackgroundDataUrl: "",
  updateChannel: "stable",
  showSnapshots: false,
  autoUpdateMods: true,
  defaultMemoryMb: 4096,
  fullscreen: true,
  winW: 854,
  winH: 480,
  jvmArgs: "",
  preLaunch: "",
  postExit: "",
  settingsUpdatedAt: Date.now(),
  cloudSyncEnabled: true,
  cloudSyncAuto: true,
  cloudSyncConflictPolicy: "newer-wins",
  adsConsent: "unknown",
  usageStats: true,
  fpsSharing: "unknown",
  librarySortMode: "recent",
  libraryGroupMode: "type",
  libraryFilterMode: "all",
  instanceContentFilter: "all",
  instanceWorldsFilter: "all",
  logFilterMode: "all",
  discoverKind: "mods",
  discoverPlatform: "all",
  discoverSortMode: "relevance",
  discoverCategory: "all",
  discoverHideInstalled: false,
  discoverVersionLocked: true,
  discoverLoaderLocked: true,
  discoverVersionFilter: "",
  discoverLoaderFilter: "",
  discoverPageSize: 20
};

// Get settings.
export function getSettings(): AppSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {};
    const raw = { ...defaultSettings, ...stored };
    const theme = THEME_ID_SET.has(raw.theme as ThemeId) ? (raw.theme as ThemeId) : defaultSettings.theme;
    // Saved settings without a design version predate the redesign (a fresh install has nothing saved).
    const savedDesignVersion = Object.keys(stored).length ? Number(stored.designVersion) || 1 : DESIGN_VERSION;
    if (savedDesignVersion < 2) {
      // Settings saved before the redesign still hold the old defaults; move those (and only those) to the new ones.
      if (String(raw.accentColor || "").toLowerCase() === "#3ddc84" && (raw.theme === "ocean" || !raw.theme)) {
        raw.accentColor = defaultSettings.accentColor;
      }
      if (Number(raw.cornerRadius) === 12) raw.cornerRadius = defaultSettings.cornerRadius;
    }
    const designVersion = DESIGN_VERSION;
    const uiScale: "auto" | number = UI_SCALE_STEPS.includes(Number(raw.uiScale)) ? Number(raw.uiScale) : "auto";
    const accentColor =
      typeof raw.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(raw.accentColor)
        ? raw.accentColor
        : defaultSettings.accentColor;
    const surfaceAlpha = Math.max(
      70,
      Math.min(98, Number.isFinite(Number(raw.surfaceAlpha)) ? Number(raw.surfaceAlpha) : defaultSettings.surfaceAlpha)
    );
    const customBackgroundDataUrl =
      typeof raw.customBackgroundDataUrl === "string" && /^data:image\//.test(raw.customBackgroundDataUrl)
        ? raw.customBackgroundDataUrl
        : "";
    const cornerRadius = Math.max(
      4,
      Math.min(22, Number.isFinite(Number(raw.cornerRadius)) ? Number(raw.cornerRadius) : defaultSettings.cornerRadius)
    );
    const borderThickness = Math.max(
      1,
      Math.min(3, Number.isFinite(Number(raw.borderThickness)) ? Number(raw.borderThickness) : defaultSettings.borderThickness)
    );
    const pixelFont = !!raw.pixelFont;
    const settingsUpdatedAt = Math.max(
      0,
      Number.isFinite(Number(raw.settingsUpdatedAt)) ? Number(raw.settingsUpdatedAt) : defaultSettings.settingsUpdatedAt
    );
    const cloudSyncEnabled = raw.cloudSyncEnabled !== false;
    const cloudSyncAuto = raw.cloudSyncAuto !== false;
    const cloudSyncConflictPolicy =
      raw.cloudSyncConflictPolicy === "newer-wins" ||
      raw.cloudSyncConflictPolicy === "prefer-local" ||
      raw.cloudSyncConflictPolicy === "prefer-cloud"
        ? raw.cloudSyncConflictPolicy
        : // "ask" is gone: sync merges both devices' instances, so there is nothing to ask.
          "newer-wins";
    const adsConsent =
      raw.adsConsent === "granted" || raw.adsConsent === "denied" ? raw.adsConsent : "unknown";
    const usageStats = raw.usageStats !== false;
    const fpsSharing =
      raw.fpsSharing === "granted" || raw.fpsSharing === "denied" ? raw.fpsSharing : "unknown";
    const librarySortMode = INSTANCE_SORT_MODE_SET.has(raw.librarySortMode as InstanceSortMode)
      ? (raw.librarySortMode as InstanceSortMode)
      : defaultSettings.librarySortMode;
    const libraryGroupMode = INSTANCE_GROUP_MODE_SET.has(raw.libraryGroupMode as InstanceGroupMode)
      ? (raw.libraryGroupMode as InstanceGroupMode)
      : defaultSettings.libraryGroupMode;
    const libraryFilterMode = INSTANCE_FILTER_MODE_SET.has(raw.libraryFilterMode as InstanceFilterMode)
      ? (raw.libraryFilterMode as InstanceFilterMode)
      : defaultSettings.libraryFilterMode;
    const instanceContentFilter = INSTANCE_CONTENT_FILTER_SET.has(raw.instanceContentFilter as InstanceContentFilter)
      ? (raw.instanceContentFilter as InstanceContentFilter)
      : defaultSettings.instanceContentFilter;
    const instanceWorldsFilter = INSTANCE_WORLDS_FILTER_SET.has(raw.instanceWorldsFilter as InstanceWorldsFilter)
      ? (raw.instanceWorldsFilter as InstanceWorldsFilter)
      : defaultSettings.instanceWorldsFilter;
    const logFilterMode = LOG_FILTER_MODE_SET.has(raw.logFilterMode as LogFilterMode)
      ? (raw.logFilterMode as LogFilterMode)
      : defaultSettings.logFilterMode;
    const discoverKind = DISCOVER_KIND_SET.has(raw.discoverKind as DiscoverKind)
      ? (raw.discoverKind as DiscoverKind)
      : defaultSettings.discoverKind;
    const discoverPlatform = DISCOVER_PLATFORM_SET.has(raw.discoverPlatform as DiscoverPlatform)
      ? (raw.discoverPlatform as DiscoverPlatform)
      : defaultSettings.discoverPlatform;
    const discoverSortMode = DISCOVER_SORT_MODE_SET.has(raw.discoverSortMode as DiscoverSortMode)
      ? (raw.discoverSortMode as DiscoverSortMode)
      : defaultSettings.discoverSortMode;
    const discoverCategory =
      typeof raw.discoverCategory === "string" && raw.discoverCategory.trim() ? raw.discoverCategory : "all";
    const discoverHideInstalled = !!raw.discoverHideInstalled;
    const discoverVersionLocked = raw.discoverVersionLocked !== false;
    const discoverLoaderLocked = raw.discoverLoaderLocked !== false;
    const discoverVersionFilter = typeof raw.discoverVersionFilter === "string" ? raw.discoverVersionFilter.trim() : "";
    const discoverLoaderFilter = DISCOVER_LOADER_FILTER_SET.has(raw.discoverLoaderFilter as DiscoverLoaderFilter)
      ? (raw.discoverLoaderFilter as DiscoverLoaderFilter)
      : defaultSettings.discoverLoaderFilter;
    const discoverPageSize = DISCOVER_PAGE_SIZE_SET.has(Number(raw.discoverPageSize))
      ? Number(raw.discoverPageSize)
      : defaultSettings.discoverPageSize;
    const fullscreen = typeof raw.fullscreen === "boolean" ? raw.fullscreen : defaultSettings.fullscreen;
    const winW =
      Number.isFinite(Number(raw.winW)) && Number(raw.winW) > 0 ? Number(raw.winW) : defaultSettings.winW;
    const winH =
      Number.isFinite(Number(raw.winH)) && Number(raw.winH) > 0 ? Number(raw.winH) : defaultSettings.winH;
    return {
      ...raw,
      theme,
      accentColor,
      surfaceAlpha,
      customBackgroundDataUrl,
      cornerRadius,
      borderThickness,
      uiScale,
      designVersion,
      pixelFont,
      fullscreen,
      winW,
      winH,
      settingsUpdatedAt,
      cloudSyncEnabled,
      cloudSyncAuto,
      cloudSyncConflictPolicy,
      adsConsent,
      usageStats,
      fpsSharing,
      librarySortMode,
      libraryGroupMode,
      libraryFilterMode,
      instanceContentFilter,
      instanceWorldsFilter,
      logFilterMode,
      discoverKind,
      discoverPlatform,
      discoverSortMode,
      discoverCategory,
      discoverHideInstalled,
      discoverVersionLocked,
      discoverLoaderLocked,
      discoverVersionFilter,
      discoverLoaderFilter,
      discoverPageSize
    };
  } catch {
    return { ...defaultSettings };
  }
}

// Set settings.
export function setSettings(patch: Partial<AppSettings>, opts?: { touchUpdatedAt?: boolean }) {
  const next = { ...getSettings(), ...patch };
  if (opts?.touchUpdatedAt !== false && !Object.prototype.hasOwnProperty.call(patch, "settingsUpdatedAt")) {
    next.settingsUpdatedAt = Date.now();
  }
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch (err: any) {
    alert(`Could not save setting: ${String(err?.message ?? err)}`);
    return;
  }
  applySettingsToDom(next);
}

// Interface scale. "auto" follows the window size, so the launcher reads the same on a small laptop
// window and a 1440p monitor; a fixed number is the scale in percent.
export function autoUiScale(width: number, height: number): number {
  if (width < 1100 || height < 680) return 0.9;
  if (width >= 2900 && height >= 1600) return 1.6;
  if (width >= 2200 && height >= 1200) return 1.33;
  if (width >= 1600 && height >= 900) return 1.125;
  return 1;
}

let uiScaleResizeBound = false;
function applyUiScale(setting: "auto" | number) {
  const root = document.documentElement;
  const scale = setting === "auto" ? autoUiScale(window.innerWidth, window.innerHeight) : Number(setting) / 100;
  root.style.setProperty("zoom", String(scale));
  root.style.setProperty("--ui-zoom", String(scale));
  root.dataset.uiScale = String(setting);
  if (!uiScaleResizeBound) {
    uiScaleResizeBound = true;
    let frame = 0;
    window.addEventListener("resize", () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (root.dataset.uiScale !== "auto") return;
        const next = String(autoUiScale(window.innerWidth, window.innerHeight));
        root.style.setProperty("zoom", next);
        root.style.setProperty("--ui-zoom", next);
      });
    });
  }
}

// Apply settings to dom.
export function applySettingsToDom(s: AppSettings) {
  const effectiveTheme = resolveEffectiveTheme(s.theme);

  document.documentElement.dataset.theme = effectiveTheme;
  document.documentElement.dataset.themeSource = s.theme;
  document.documentElement.dataset.font = s.pixelFont ? "pixel" : "default";
  document.documentElement.dataset.glass = s.blur ? "1" : "0";
  const hasCustomBackground = !!s.customBackgroundDataUrl;
  const hasOceanThemeBackground = !hasCustomBackground && effectiveTheme === "ocean";
  document.documentElement.dataset.customBg = hasCustomBackground ? "1" : "0";
  document.documentElement.dataset.themeBg = hasOceanThemeBackground ? "1" : "0";
  document.documentElement.style.setProperty("--r12", `${Math.max(4, Math.min(22, s.cornerRadius || 8))}px`);
  document.documentElement.style.setProperty("--r16", `${Math.max(8, Math.min(28, (s.cornerRadius || 8) + 4))}px`);
  document.documentElement.style.setProperty("--stroke-w", `${Math.max(1, Math.min(3, s.borderThickness || 1))}px`);
  const alpha = Math.max(70, Math.min(98, Number(s.surfaceAlpha || 88)));
  document.documentElement.style.setProperty("--surface-alpha", String(alpha / 100));
  const accent =
    s.theme === "system-default" && (!s.accentColor || s.accentColor === defaultSettings.accentColor)
      ? getSystemAccentColor()
      : s.theme === "glass-modern-w11" && (!s.accentColor || s.accentColor === defaultSettings.accentColor)
        ? "#C5E4F2"
        : s.accentColor || defaultSettings.accentColor;
  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--accent-rgb", hexToRgbTriplet(accent));
  // Text on a filled accent button: dark on light accents, light on dark ones.
  document.documentElement.style.setProperty("--accent-ink", idealSymbolColor(accent) === "#101820" ? "#04121c" : "#f4f9fc");
  applyUiScale(s.uiScale);

  const backgroundImage = hasCustomBackground ? s.customBackgroundDataUrl : hasOceanThemeBackground ? OCEAN_THEME_DEFAULT_BG : "";

  if (backgroundImage) {
    customBgImageLayer.src = backgroundImage;
    customBgImageLayer.style.display = "block";
  } else {
    customBgImageLayer.removeAttribute("src");
    customBgImageLayer.style.display = "none";
  }
}

export function applyUiPreferencesFromSettings(s: AppSettings) {
  uiState.instanceSortMode = s.librarySortMode;
  uiState.instanceGroupMode = s.libraryGroupMode;
  uiState.instanceFilterMode = s.libraryFilterMode;
  uiState.discoverPlatform = s.discoverPlatform;
  uiState.discoverSortMode = s.discoverSortMode;
  uiState.discoverCategory = s.discoverCategory || "all";
  uiState.discoverHideInstalledState = !!s.discoverHideInstalled;
  uiState.discoverVersionLocked = s.discoverVersionLocked !== false;
  uiState.discoverLoaderLocked = s.discoverLoaderLocked !== false;
  uiState.discoverVersionFilter = String(s.discoverVersionFilter || "");
  uiState.discoverLoaderFilter = DISCOVER_LOADER_FILTER_SET.has(s.discoverLoaderFilter as DiscoverLoaderFilter)
    ? (s.discoverLoaderFilter as DiscoverLoaderFilter)
    : "";
  uiState.discoverPageSize = DISCOVER_PAGE_SIZE_SET.has(Number(s.discoverPageSize))
    ? Number(s.discoverPageSize)
    : defaultSettings.discoverPageSize;

  sortInstances.value = uiState.instanceSortMode;
  groupInstances.value = uiState.instanceGroupMode;
  filterInstances.value = uiState.instanceFilterMode;

  setInstanceContentFilter(s.instanceContentFilter);
  setInstanceWorldsFilter(s.instanceWorldsFilter);
  setLogFilterMode(s.logFilterMode);
  setDiscoverKind(s.discoverKind);

  discoverPlatformSelect.value = uiState.discoverPlatform;
  discoverSortSelect.value = uiState.discoverSortMode;
  discoverPageSizeSelect.value = String(uiState.discoverPageSize);
  discoverHideInstalled.checked = uiState.discoverHideInstalledState;
  discoverVersionSelect.style.display = uiState.discoverVersionLocked ? "none" : "";
  discoverLoaderSelect.style.display = uiState.discoverLoaderLocked ? "none" : "";
}

export async function applyNativeWindowSettings(s: AppSettings, opts?: { restoreFullscreen?: boolean }) {
  const { width, height } = normalizeStoredWindowSize(s.winW, s.winH);
  const restoreFullscreen = opts?.restoreFullscreen !== false;
  try {
    if (!s.fullscreen) {
      await backend.windowSetSize(width, height);
    }
    if (restoreFullscreen) {
      await backend.windowSetFullscreen(!!s.fullscreen);
    }
    if (!s.fullscreen) {
      await backend.windowSetSize(width, height);
    }
  } catch (err: any) {
    appendLog(`[window] Failed applying window settings: ${String(err?.message ?? err)}`);
  }
  await syncWindowMaxButtonState();
}

export function syncUpdaterBusyBanner() {
  if (!uiState.updaterBusyIntent) return;

  if (uiState.updaterBusyIntent === "download") {
    if (uiState.updaterState.status === "downloading") {
      const pct = Number(uiState.updaterState.progressPercent ?? 0);
      setGlobalActionBusy(true, "Downloading update", `Downloading update... ${pct.toFixed(1)}%`);
      return;
    }
    if (uiState.updaterState.status === "downloaded") {
      uiState.updaterBusyIntent = null;
      setGlobalActionBusy(false);
      return;
    }
    if (uiState.updaterState.status === "error") {
      uiState.updaterBusyIntent = null;
      setGlobalActionBusy(false);
      return;
    }
    setGlobalActionBusy(true, "Downloading update", "Preparing update download...");
    return;
  }

  if (uiState.updaterState.status === "error") {
    uiState.updaterBusyIntent = null;
    setGlobalActionBusy(false);
    return;
  }
  setGlobalActionBusy(true, "Installing update", "Restarting launcher to apply the update...");
}

export function animateSettingsPanelSwap(activePanel: HTMLElement | null) {
  if (!activePanel) return;
  if (prefersReducedMotion()) {
    settingsPanelShell?.classList.remove("settingsPanelAnimating");
    activePanel.classList.remove("setPanelAnimated");
    return;
  }
  settingsPanelShell?.classList.remove("settingsPanelAnimating");
  activePanel.classList.remove("setPanelAnimated");
  void activePanel.offsetWidth;
  settingsPanelShell?.classList.add("settingsPanelAnimating");
  activePanel.classList.add("setPanelAnimated");
  window.setTimeout(() => {
    settingsPanelShell?.classList.remove("settingsPanelAnimating");
    activePanel.classList.remove("setPanelAnimated");
  }, SETTINGS_PANEL_TRANSITION_MS);
}

// ---------------- Settings UI ----------------
// Updater status text.
export function updaterStatusText(s: UpdaterUiState) {
  const msg = s.message?.trim();
  if (msg) return msg;

  if (s.status === "idle") return "Updates not checked yet.";
  if (s.status === "checking") return "Checking for updates...";
  if (s.status === "update-available") return `Update available: v${s.latestVersion ?? "unknown"}`;
  if (s.status === "up-to-date") return "You are up to date.";
  if (s.status === "downloading") return `Downloading update... ${Number(s.progressPercent ?? 0).toFixed(1)}%`;
  if (s.status === "downloaded") return `Update downloaded: v${s.latestVersion ?? "unknown"}`;
  return "Updater error.";
}

// Apply remote synced settings.
export function applyRemoteSyncedSettings(patch: Record<string, unknown> | null | undefined) {
  if (!patch || typeof patch !== "object") return;
  setSettings(patch as Partial<AppSettings>, { touchUpdatedAt: false });
  applyUiPreferencesFromSettings(getSettings());
  void applyNativeWindowSettings(getSettings(), { restoreFullscreen: false });
  ensureCloudSyncTimer();
}

// Render settings panels.
export function renderSettingsPanels() {
  const s = getSettings();
  const premium = hasPremium();
  const currentInstance = getPreferredInstanceContext();
  const panels: Record<SettingsTabId, HTMLElement> = {
    general: settingsPanelGeneral,
    theme: settingsPanelTheme,
    install: settingsPanelInstall,
    window: settingsPanelWindow,
    java: settingsPanelJava,
    hooks: settingsPanelHooks,
    profile: settingsPanelProfile
  };

  if (!premium && PREMIUM_THEMES.has(s.theme)) {
    setSettings({ theme: defaultSettings.theme });
  }

  // General
  clearPanel(settingsPanelGeneral);
  settingsPanelGeneral.appendChild(makeH3("General"));

  {
    const { row } = makeRow("Show snapshots", "Include snapshot versions in the version dropdown.");
    const sw = makeSwitch(s.showSnapshots, (v) =>
      guarded(async () => {
        setSettings({ showSnapshots: v });
        await refreshAll();
      })
    );
    row.appendChild(sw);
    settingsPanelGeneral.appendChild(row);
  }

  {
    const { row } = makeRow("Auto update mods", "When enabled, you can choose to refresh mods after version changes.");
    const sw = makeSwitch(s.autoUpdateMods, (v) => setSettings({ autoUpdateMods: v }));
    row.appendChild(sw);
    settingsPanelGeneral.appendChild(row);
  }

  {
    const { row } = makeRow("Default memory (MB)", "Used when creating new instances.");
    const inp = makeInput(String(s.defaultMemoryMb), "4096", (v) => {
      const n = Math.max(256, Math.min(65536, Number(v || 0)));
      if (!Number.isFinite(n)) return;
      setSettings({ defaultMemoryMb: n });
    });
    (inp as any).type = "number";
    (inp as any).step = "256";
    row.appendChild(inp);
    settingsPanelGeneral.appendChild(row);
  }

  settingsPanelGeneral.appendChild(makeH3("Performance"));
  settingsPanelGeneral.appendChild(renderPcTestRow());

  settingsPanelGeneral.appendChild(makeH3("Privacy"));

  {
    const { row } = makeRow(
      "Share anonymous usage statistics",
      "Sends which features are used (for example launches and new instances), your OS and the launcher version. No account, IP address, device ID or instance names are stored."
    );
    const sw = makeSwitch(s.usageStats, (v) => setSettings({ usageStats: v }));
    row.appendChild(sw);
    settingsPanelGeneral.appendChild(row);
  }

  {
    const { row } = makeRow("Share FPS from modpacks", FPS_SHARING_HELP);
    const sw = makeSwitch(s.fpsSharing === "granted", (v) => setSettings({ fpsSharing: v ? "granted" : "denied" }));
    row.appendChild(sw);
    settingsPanelGeneral.appendChild(row);
  }

  // Theme
  clearPanel(settingsPanelTheme);
  settingsPanelTheme.appendChild(makeH3("Theme"));

  {
    const { row } = makeRow(
      "Base style",
      THEME_BEHAVIOR_TEXT[s.theme] + (premium ? "" : " Premium themes unlock with an upgrade from the account menu.")
    );
    const sel = document.createElement("select");
    sel.className = "setControl";

    const freeGroup = document.createElement("optgroup");
    freeGroup.label = "Free themes";
    const premiumGroup = document.createElement("optgroup");
    premiumGroup.label = "Premium themes";

    for (const option of THEME_OPTIONS) {
      const opt = document.createElement("option");
      opt.value = option.value;
      opt.textContent = option.label;
      if (PREMIUM_THEMES.has(option.value)) {
        premiumGroup.appendChild(opt);
      } else {
        freeGroup.appendChild(opt);
      }
    }

    sel.appendChild(freeGroup);
    sel.appendChild(premiumGroup);
    sel.value = s.theme;
    sel.onchange = async () => {
      const next = sel.value as AppSettings["theme"];
      if (!premium && PREMIUM_THEMES.has(next)) {
        const label = THEME_OPTIONS.find((x) => x.value === next)?.label || "This theme";
        const goUpgrade = await showLauncherConfirm(`${label} is a Premium theme.\n\nOpen upgrade page now?`);
        if (goUpgrade) await openUpgradeFlow();
        sel.value = s.theme;
        return;
      }
      setSettings({ theme: next, accentColor: defaultAccentForTheme(next) });
      renderSettingsPanels();
    };
    row.appendChild(sel);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Accent color", "Applies to interactive accents and highlights.");
    const inp = document.createElement("input");
    inp.type = "color";
    inp.className = "setControl setColorSwatch";
    inp.value = /^#[0-9a-fA-F]{6}$/.test(s.accentColor) ? s.accentColor : defaultSettings.accentColor;
    inp.oninput = () => setSettings({ accentColor: inp.value });
    row.appendChild(inp);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Corner radius", "Adjusts overall roundness.");
    const wrap = document.createElement("div");
    wrap.className = "row";
    wrap.style.justifyContent = "flex-end";
    wrap.style.minWidth = "280px";

    const range = document.createElement("input");
    range.type = "range";
    range.min = "4";
    range.max = "22";
    range.step = "1";
    range.value = String(s.cornerRadius ?? 8);
    range.style.width = "220px";

    const value = document.createElement("span");
    value.className = "muted";
    value.style.fontSize = "12px";
    value.style.minWidth = "48px";
    value.textContent = `${range.value}px`;

    range.oninput = () => {
      const n = Math.max(4, Math.min(22, Number(range.value || 8)));
      value.textContent = `${n}px`;
      setSettings({ cornerRadius: n });
    };

    wrap.appendChild(range);
    wrap.appendChild(value);
    row.appendChild(wrap);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Border thickness", "Controls border weight.");
    const wrap = document.createElement("div");
    wrap.className = "row";
    wrap.style.justifyContent = "flex-end";
    wrap.style.minWidth = "280px";

    const range = document.createElement("input");
    range.type = "range";
    range.min = "1";
    range.max = "3";
    range.step = "1";
    range.value = String(s.borderThickness ?? 1);
    range.style.width = "220px";

    const value = document.createElement("span");
    value.className = "muted";
    value.style.fontSize = "12px";
    value.style.minWidth = "48px";
    value.textContent = `${range.value}px`;

    range.oninput = () => {
      const n = Math.max(1, Math.min(3, Number(range.value || 1)));
      value.textContent = `${n}px`;
      setSettings({ borderThickness: n });
    };

    wrap.appendChild(range);
    wrap.appendChild(value);
    row.appendChild(wrap);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Pixel font", "Optional retro pixel-style UI font.");
    const sw = makeSwitch(s.pixelFont, (v) => setSettings({ pixelFont: v }));
    row.appendChild(sw);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Panel transparency", "Controls panel opacity without reducing readability.");
    const wrap = document.createElement("div");
    wrap.className = "row";
    wrap.style.justifyContent = "flex-end";
    wrap.style.minWidth = "280px";

    const range = document.createElement("input");
    range.type = "range";
    range.min = "70";
    range.max = "98";
    range.step = "1";
    range.value = String(s.surfaceAlpha ?? 88);
    range.style.width = "220px";

    const value = document.createElement("span");
    value.className = "muted";
    value.style.fontSize = "12px";
    value.style.minWidth = "48px";
    value.textContent = `${range.value}%`;

    range.oninput = () => {
      const n = Math.max(70, Math.min(98, Number(range.value || 88)));
      value.textContent = `${n}%`;
      setSettings({ surfaceAlpha: n });
    };

    wrap.appendChild(range);
    wrap.appendChild(value);
    row.appendChild(wrap);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Background blur", "Enable or disable blur on cards and dialogs.");
    const sw = makeSwitch(s.blur, (v) => setSettings({ blur: v }));
    row.appendChild(sw);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Custom background", "Use your own background image behind the launcher.");
    const wrap = document.createElement("div");
    wrap.className = "row";
    wrap.style.justifyContent = "flex-end";

    const pick = document.createElement("button");
    pick.id = "settingsThemePickBackgroundBtn";
    pick.className = "btn";
    pick.textContent = s.customBackgroundDataUrl ? "Replace image" : "Choose image";
    pick.onclick = () =>
      guarded(async () => {
        const dataUrl = await pickImageAsDataUrl();
        if (!dataUrl) return;
        setSettings({ customBackgroundDataUrl: dataUrl });
      });

    const clear = document.createElement("button");
    clear.id = "settingsThemeClearBackgroundBtn";
    clear.className = "btn";
    clear.textContent = "Clear";
    clear.disabled = !s.customBackgroundDataUrl;
    clear.onclick = () => setSettings({ customBackgroundDataUrl: "" });

    wrap.appendChild(pick);
    wrap.appendChild(clear);
    row.appendChild(wrap);
    settingsPanelTheme.appendChild(row);
  }

  {
    const { row } = makeRow("Reset theme", "Restore theme settings to defaults.");
    const btn = document.createElement("button");
    btn.id = "settingsThemeResetBtn";
    btn.className = "btn";
    btn.textContent = "Reset to defaults";
    btn.onclick = () =>
      setSettings({
        theme: defaultSettings.theme,
        blur: defaultSettings.blur,
        accentColor: defaultSettings.accentColor,
        surfaceAlpha: defaultSettings.surfaceAlpha,
        cornerRadius: defaultSettings.cornerRadius,
        borderThickness: defaultSettings.borderThickness,
        pixelFont: defaultSettings.pixelFont,
        customBackgroundDataUrl: defaultSettings.customBackgroundDataUrl
      });
    row.appendChild(btn);
    settingsPanelTheme.appendChild(row);
  }

  // Install (updater)
  {
    const { row: channelRow } = makeRow(
      "Update channel",
      "Stable is recommended. Beta gets pre-release builds early, plus every stable release. " +
        "Switching back to Stable keeps your current version until a newer stable release comes out."
    );
    const channelSelect = makeSelect(
      [
        { value: "stable", label: "Stable (Recommended)" },
        { value: "beta", label: "Beta (Pre-release)" }
      ],
      s.updateChannel,
      (v) =>
        guarded(async () => {
          const channel = v === "beta" ? "beta" : "stable";
          setSettings({ updateChannel: channel });
          await backend.updaterSetChannel(channel);
          renderSettingsPanels();
        })
    );
    channelRow.appendChild(channelSelect);

    const { row: syncEnableRow } = makeRow(
      "Cloud sync",
      "Sync instance metadata, mod lists, packs, JVM options, presets, and theme to your Fishbattery account."
    );
    const syncEnableWrap = document.createElement("div");
    syncEnableWrap.className = "row";
    syncEnableWrap.style.justifyContent = "flex-end";
    syncEnableWrap.style.gap = "8px";
    const syncEnableLabel = document.createElement("span");
    syncEnableLabel.className = "muted";
    syncEnableLabel.style.fontSize = "12px";
    syncEnableLabel.textContent = s.cloudSyncEnabled ? "Enabled" : "Disabled";
    const syncEnableSwitch = makeSwitch(s.cloudSyncEnabled, (v) => {
      setSettings({ cloudSyncEnabled: v });
      ensureCloudSyncTimer();
      renderSettingsPanels();
    });
    syncEnableWrap.appendChild(syncEnableLabel);
    syncEnableWrap.appendChild(syncEnableSwitch);
    syncEnableRow.appendChild(syncEnableWrap);

    const { row: syncAutoRow } = makeRow(
      "Background sync",
      "Automatically sync every 5 minutes while the launcher is open."
    );
    const syncAutoWrap = document.createElement("div");
    syncAutoWrap.className = "row";
    syncAutoWrap.style.justifyContent = "flex-end";
    syncAutoWrap.style.gap = "8px";
    const syncAutoLabel = document.createElement("span");
    syncAutoLabel.className = "muted";
    syncAutoLabel.style.fontSize = "12px";
    syncAutoLabel.textContent = s.cloudSyncAuto ? "On" : "Off";
    const syncAutoSwitch = makeSwitch(s.cloudSyncAuto, (v) => {
      setSettings({ cloudSyncAuto: v });
      ensureCloudSyncTimer();
      renderSettingsPanels();
    });
    syncAutoWrap.appendChild(syncAutoLabel);
    syncAutoWrap.appendChild(syncAutoSwitch);
    syncAutoRow.appendChild(syncAutoWrap);

    const { row: policyRow } = makeRow(
      "Conflict policy",
      "Sync keeps instances from all your devices. When the same instance or your settings changed on two devices, this picks which copy to keep."
    );
    const policySelect = makeSelect(
      [
        { value: "newer-wins", label: "Newer wins" },
        { value: "prefer-local", label: "Always prefer local" },
        { value: "prefer-cloud", label: "Always prefer cloud" }
      ],
      s.cloudSyncConflictPolicy,
      (v) => {
        setSettings({
          cloudSyncConflictPolicy:
            v === "prefer-local" || v === "prefer-cloud" ? v : "newer-wins"
        });
      }
    );
    policyRow.appendChild(policySelect);
    let signInHint: HTMLElement | null = null;
    if (!state.launcherAccount?.activeAccountId) {
      signInHint = document.createElement("div");
      signInHint.className = "setHelp settingsNote";
      signInHint.textContent = "Sign in to your Fishbattery account from the top-right account menu to enable cloud sync.";
    }

    const lastSyncText = uiState.cloudSyncState.lastSyncedAt
      ? new Date(uiState.cloudSyncState.lastSyncedAt).toLocaleString()
      : "never";
    const syncPlanText = hasPremium()
      ? "Premium: up to 10 synced worlds and 40 GB of storage"
      : "Premium includes up to 10 synced worlds and 40 GB of storage";

    const worldSyncCard = document.createElement("div");
    worldSyncCard.className = "setRow";
    worldSyncCard.style.flexDirection = "column";
    worldSyncCard.style.alignItems = "stretch";
    worldSyncCard.style.gap = "10px";

    const worldSyncHeader = document.createElement("div");
    worldSyncHeader.className = "row";
    worldSyncHeader.style.justifyContent = "space-between";
    worldSyncHeader.style.alignItems = "center";
    const worldSyncPlan = document.createElement("div");
    worldSyncPlan.className = "muted";
    worldSyncPlan.style.fontSize = "12px";
    worldSyncPlan.textContent = `Plan: ${uiState.cloudWorldSyncState.summary.planLabel}`;
    worldSyncHeader.append(worldSyncPlan);
    worldSyncCard.appendChild(worldSyncHeader);

    const worldSyncCopy = document.createElement("div");
    worldSyncCopy.className = "setHelp";
    worldSyncCopy.textContent = `${uiState.cloudWorldSyncState.summary.upsellCopy} Pick a world manually from the Worlds tab, then Fishbattery will keep that picked world updated in the cloud every 5 minutes when changes are detected.`;
    worldSyncCard.appendChild(worldSyncCopy);

    if (uiState.cloudWorldSyncState.error) {
      const error = document.createElement("div");
      error.className = "setHelp";
      error.style.color = "#ffb4b4";
      error.textContent = uiState.cloudWorldSyncState.error;
      worldSyncCard.appendChild(error);
    } else if (!uiState.cloudWorldSyncState.configured) {
      const unavailable = document.createElement("div");
      unavailable.className = "setHelp";
      unavailable.textContent = "World sync storage is not configured right now.";
      worldSyncCard.appendChild(unavailable);
    } else {
      const worldsLabel = document.createElement("div");
      worldsLabel.className = "muted";
      worldsLabel.style.fontSize = "12px";
      worldsLabel.textContent = `Worlds used: ${uiState.cloudWorldSyncState.summary.syncedWorldCountUsed} / ${uiState.cloudWorldSyncState.summary.syncedWorldCountLimit}`;
      worldSyncCard.appendChild(worldsLabel);
      worldSyncCard.appendChild(
        createUsageBar(
          uiState.cloudWorldSyncState.summary.syncedWorldCountUsed,
          uiState.cloudWorldSyncState.summary.syncedWorldCountLimit,
          "linear-gradient(90deg, #62c8ff, #2ccf89)"
        )
      );

      const storageLabel = document.createElement("div");
      storageLabel.className = "muted";
      storageLabel.style.fontSize = "12px";
      storageLabel.textContent = `Storage used: ${formatBytes(uiState.cloudWorldSyncState.summary.storageUsedBytes)} / ${formatBytes(uiState.cloudWorldSyncState.summary.storageLimitBytes)}`;
      worldSyncCard.appendChild(storageLabel);
      worldSyncCard.appendChild(
        createUsageBar(
          uiState.cloudWorldSyncState.summary.storageUsedBytes,
          uiState.cloudWorldSyncState.summary.storageLimitBytes,
          "linear-gradient(90deg, #ffcf5a, #ff8b5e)"
        )
      );

      const perWorldLabel = document.createElement("div");
      perWorldLabel.className = "setHelp";
      perWorldLabel.textContent = `Per-world limit: ${formatBytes(uiState.cloudWorldSyncState.summary.perWorldSizeLimitBytes)}.`;
      worldSyncCard.appendChild(perWorldLabel);

      if (uiState.cloudWorldSyncState.summary.uploadsBlocked) {
        const blocked = document.createElement("div");
        blocked.className = "setHelp";
        blocked.style.color = "#ffd49c";
        blocked.textContent =
          uiState.cloudWorldSyncState.summary.uploadsBlockedReason ||
          "Cloud world uploads are blocked until your usage is back within plan limits.";
        worldSyncCard.appendChild(blocked);
      }

      if (
        uiState.cloudWorldSyncState.summary.currentPlan === "free" &&
        (uiState.cloudWorldSyncState.summary.uploadsBlocked ||
          uiState.cloudWorldSyncState.summary.syncedWorldCountUsed >= uiState.cloudWorldSyncState.summary.syncedWorldCountLimit)
      ) {
        const upgradeHint = document.createElement("div");
        upgradeHint.className = "setHelp";
        upgradeHint.textContent = "Upgrade to Premium for up to 10 synced worlds and 40 GB total storage.";
        worldSyncCard.appendChild(upgradeHint);
      }
    }


    const btnCheck = document.createElement("button");
    btnCheck.id = "settingsInstallCheckUpdatesBtn";
    btnCheck.className = "btn";
    btnCheck.textContent = "Check for updates";
    btnCheck.disabled = uiState.updaterState.status === "checking" || uiState.updaterState.status === "downloading";
    btnCheck.onclick = () =>
      guarded(async () => {
        await backend.updaterSetChannel(s.updateChannel);
        await backend.updaterCheck();
      });

    const btnDownload = document.createElement("button");
    btnDownload.id = "settingsInstallDownloadUpdateBtn";
    btnDownload.className = "btn";
    btnDownload.textContent =
      uiState.updaterState.status === "downloading" ? "Downloading..." : "Download update";
    btnDownload.disabled = uiState.updaterState.status !== "update-available";
    btnDownload.onclick = () =>
      guarded(async () => {
        uiState.updaterBusyIntent = "download";
        setGlobalActionBusy(
          true,
          "Downloading update",
          `Preparing update v${uiState.updaterState.latestVersion ?? "unknown"}...`
        );
        await backend.updaterDownload();
      });

    const btnInstall = document.createElement("button");
    btnInstall.id = "settingsInstallRestartBtn";
    btnInstall.className = "btn btnPrimary";
    btnInstall.textContent = "Restart and install";
    btnInstall.disabled = uiState.updaterState.status !== "downloaded";
    btnInstall.onclick = () => {
      uiState.updaterBusyIntent = "install";
      setGlobalActionBusy(
        true,
        "Installing update",
        `Restarting to install v${uiState.updaterState.latestVersion ?? "unknown"}...`
      );
      void backend.updaterInstall();
    };

    const btnSyncNow = document.createElement("button");
    btnSyncNow.id = "settingsInstallSyncNowBtn";
    btnSyncNow.className = "btn";
    btnSyncNow.textContent = "Sync now";
    btnSyncNow.disabled = !s.cloudSyncEnabled || !state.launcherAccount?.activeAccountId;
    btnSyncNow.onclick = () =>
      guarded(async () => {
        await runCloudSync(true);
        renderSettingsPanels();
      });

    const preflightCard = document.createElement("div");
    preflightCard.className = "setRow";

    const preLeft = document.createElement("div");
    preLeft.style.display = "flex";
    preLeft.style.flexDirection = "column";

    const preTitle = document.createElement("div");
    preTitle.className = "setLabel";
    preTitle.textContent = "Startup health check";

    const preSub = document.createElement("div");
    preSub.className = "setHelp";
    preSub.textContent = preflightSummaryText(uiState.preflightState);

    const preMeta = document.createElement("div");
    preMeta.className = "setHelp";
    preMeta.textContent = uiState.preflightState?.ranAt
      ? `Last run: ${new Date(uiState.preflightState.ranAt).toLocaleString()}`
      : "Runs on first launch and can be executed on demand.";

    preLeft.appendChild(preTitle);
    preLeft.appendChild(preSub);
    preLeft.appendChild(preMeta);

    const preActions = document.createElement("div");
    preActions.className = "row";
    preActions.style.justifyContent = "flex-end";

    const btnRunPreflight = document.createElement("button");
    btnRunPreflight.id = "settingsInstallRunHealthBtn";
    btnRunPreflight.className = "btn";
    btnRunPreflight.textContent = "Run health check";
    btnRunPreflight.onclick = () =>
      guarded(async () => {
        uiState.preflightState = await backend.preflightRun();
        appendLog(`[preflight] ${preflightSummaryText(uiState.preflightState)}`);
        renderSettingsPanels();
      });

    preActions.appendChild(btnRunPreflight);
    preflightCard.appendChild(preLeft);
    preflightCard.appendChild(preActions);
    const preflightIssueRows: HTMLElement[] = [];

    if (uiState.preflightState?.checks?.length) {
      for (const c of uiState.preflightState.checks) {
        if (c.severity === "ok") continue;
        const row = document.createElement("div");
        row.className = "setRow";

        const left = document.createElement("div");
        left.style.display = "flex";
        left.style.flexDirection = "column";

        const t = document.createElement("div");
        t.className = "setLabel";
        t.textContent = `${c.title} (${c.severity})`;

        const d = document.createElement("div");
        d.className = "setHelp";
        d.textContent = c.detail;

        left.appendChild(t);
        left.appendChild(d);
        if (c.remediation) {
          const r = document.createElement("div");
          r.className = "setHelp";
          r.textContent = `Suggested fix: ${c.remediation}`;
          left.appendChild(r);
        }

        row.appendChild(left);
        preflightIssueRows.push(row);
      }
    }

    const btnDiagnostics = document.createElement("button");
    btnDiagnostics.id = "settingsInstallExportDiagnosticsBtn";
    btnDiagnostics.className = "btn";
    btnDiagnostics.textContent = "Export diagnostics";
    btnDiagnostics.onclick = () =>
      guarded(async () => {
        const res = await backend.diagnosticsExport();
        if (!res.ok || res.canceled) return;
        appendLog(`[diagnostics] Exported: ${res.path}`);
        alert(`Diagnostics exported:\n${res.path}`);
      });


    const btnGenLock = document.createElement("button");
    btnGenLock.id = "settingsInstallRefreshLockBtn";
    btnGenLock.className = "btn";
    btnGenLock.textContent = "Refresh lockfile";
    btnGenLock.disabled = !currentInstance;
    btnGenLock.onclick = () =>
      guarded(async () => {
        const targetInstanceId = getPreferredInstanceId();
        const targetInstance = getPreferredInstanceContext();
        if (!targetInstanceId || !targetInstance) {
          alert("Select an instance first.");
          renderSettingsPanels();
          return;
        }
        const res = await backend.lockfileGenerate(targetInstanceId);
        appendLog(`[lockfile] Generated for ${targetInstance.name}: ${res.artifacts} artifacts @ ${res.generatedAt}`);
      });

    const btnCheckLock = document.createElement("button");
    btnCheckLock.id = "settingsInstallCheckLockBtn";
    btnCheckLock.className = "btn";
    btnCheckLock.textContent = "Check lock drift";
    btnCheckLock.disabled = !currentInstance;
    btnCheckLock.onclick = () =>
      guarded(async () => {
        const targetInstanceId = getPreferredInstanceId();
        if (!targetInstanceId) {
          alert("Select an instance first.");
          renderSettingsPanels();
          return;
        }
        const drift = await backend.lockfileDrift(targetInstanceId);
        if (drift.clean) {
          appendLog("[lockfile] Drift check: clean.");
          alert("Lockfile drift check: clean.");
          return;
        }
        const summary = drift.issues.map((x) => `${x.id}: ${x.message}`).join("\n");
        appendLog(`[lockfile] Drift check found ${drift.issues.length} issue(s).`);
        alert(`Lockfile drift detected (${drift.issues.length}):\n${summary}`);
      });


    // Grouped by topic, with each button on the row it belongs to.
    const group = makeGroup;
    const actionRow = makeActionRow;

    clearPanel(settingsPanelInstall);
    settingsPanelInstall.append(
      makeH3("Install"),
      group(
        "Updates",
        channelRow,
        actionRow(
          `Version ${uiState.updaterState.currentVersion}`,
          updaterStatusText(uiState.updaterState),
          btnCheck,
          btnDownload,
          btnInstall
        )
      ),
      group(
        "Cloud sync",
        signInHint,
        syncEnableRow,
        syncAutoRow,
        policyRow,
        actionRow(
          `Last synced: ${lastSyncText}`,
          [cloudSyncStatusText(uiState.cloudSyncState), syncPlanText].filter(Boolean).join(" · "),
          btnSyncNow
        )
      ),
      group("World sync storage", worldSyncCard),
      group(
        "Troubleshooting",
        preflightCard,
        ...preflightIssueRows,
        actionRow("Diagnostics", "A zip with logs and settings to attach to a bug report.", btnDiagnostics),
        actionRow(
          "Mod lockfile",
          "Records the exact mod files of the selected instance, to spot changes later.",
          btnGenLock,
          btnCheckLock
        )
      )
    );
  }

  // Window
  clearPanel(settingsPanelWindow);
  settingsPanelWindow.appendChild(makeH3("Window"));
  {
    const { row } = makeRow("Interface scale", "Auto scales the launcher with the window size. Pick a fixed size if text looks too small or too large.");
    const select = document.createElement("select");
    select.className = "setControl";
    for (const [value, label] of [["auto", "Auto"], ...UI_SCALE_STEPS.map((n) => [String(n), `${n}%`])]) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      select.appendChild(opt);
    }
    select.value = String(s.uiScale);
    select.onchange = () => setSettings({ uiScale: select.value === "auto" ? "auto" : Number(select.value) });
    row.appendChild(select);
    settingsPanelWindow.appendChild(row);
  }
  {
    const { row } = makeRow("Fullscreen", "Remember fullscreen for launch. Toggling also applies it right now.");
    const sw = makeToggle(s.fullscreen, async (v) => {
      try {
        const applied = await backend.windowSetFullscreen(v);
        setSettings({ fullscreen: !!applied });
        if (!applied) {
          const latest = getSettings();
          const { width, height } = normalizeStoredWindowSize(latest.winW, latest.winH);
          await backend.windowSetSize(width, height);
        }
        await syncWindowMaxButtonState();
      } catch (err: any) {
        alert(`Could not change fullscreen: ${String(err?.message ?? err)}`);
        renderSettingsPanels();
      }
    });
    row.appendChild(sw);
    settingsPanelWindow.appendChild(row);
  }
  {
    const { row } = makeRow("Window size", "Resize the launcher now and remember the size for future launches.");
    const wrap = document.createElement("div");
    wrap.className = "row settingsActions";

    const { width: normalizedWidth, height: normalizedHeight } = normalizeStoredWindowSize(s.winW, s.winH);

    const w = document.createElement("input");
    w.className = "setControl";
    w.type = "number";
    w.value = String(normalizedWidth);
    w.placeholder = "854";
    w.classList.add("setNumberSmall");
    w.setAttribute("aria-label", "Width");

    const h = document.createElement("input");
    h.className = "setControl";
    h.type = "number";
    h.value = String(normalizedHeight);
    h.placeholder = "480";
    h.classList.add("setNumberSmall");
    h.setAttribute("aria-label", "Height");

    const applyWindowSize = async () => {
      const next = normalizeStoredWindowSize(Number(w.value || 0), Number(h.value || 0));
      w.value = String(next.width);
      h.value = String(next.height);
      setSettings({ winW: next.width, winH: next.height });
      try {
        const fullscreen = await backend.windowIsFullscreen();
        if (fullscreen) {
          setStatus("Saved window size. It will apply after fullscreen is turned off.");
          return;
        }
        await backend.windowSetSize(next.width, next.height);
        await syncWindowMaxButtonState();
      } catch (err: any) {
        alert(`Could not resize window: ${String(err?.message ?? err)}`);
      }
    };

    const applyBtn = document.createElement("button");
    applyBtn.id = "settingsWindowApplySizeBtn";
    applyBtn.className = "btn";
    applyBtn.textContent = "Apply";
    applyBtn.onclick = () => void applyWindowSize();

    w.onkeydown = (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      void applyWindowSize();
    };
    h.onkeydown = (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      void applyWindowSize();
    };
    w.onblur = () => void applyWindowSize();
    h.onblur = () => void applyWindowSize();

    const times = document.createElement("span");
    times.className = "muted";
    times.textContent = "×";
    wrap.append(w, times, h, applyBtn);
    row.appendChild(wrap);
    settingsPanelWindow.appendChild(row);
  }

  // Java
  clearPanel(settingsPanelJava);
  settingsPanelJava.appendChild(makeH3("Java"));
  {
    const { row } = makeRow("JVM arguments", "Example: -XX:+UseG1GC -XX:MaxGCPauseMillis=50");
    const ta = makeTextarea(s.jvmArgs, "-XX:+UseG1GC", (v) => setSettings({ jvmArgs: v }));
    row.appendChild(ta);
    settingsPanelJava.appendChild(row);
  }

  // Hooks
  clearPanel(settingsPanelHooks);
  settingsPanelHooks.appendChild(makeH3("Hooks"));
  {
    const { row } = makeRow("Pre-launch", "Command to run before launching Minecraft.");
    const ta = makeTextarea(s.preLaunch, "echo prelaunch", (v) => setSettings({ preLaunch: v }));
    row.appendChild(ta);
    settingsPanelHooks.appendChild(row);
  }
  {
    const { row } = makeRow("Post-exit", "Command to run after Minecraft exits.");
    const ta = makeTextarea(s.postExit, "echo postexit", (v) => setSettings({ postExit: v }));
    row.appendChild(ta);
    settingsPanelHooks.appendChild(row);
  }

  // Profile
  clearPanel(settingsPanelProfile);
  settingsPanelProfile.appendChild(makeH3("Profile"));
  const loading = document.createElement("div");
  loading.className = "setHelp";
  loading.textContent = "Loading profile summary...";
  settingsPanelProfile.appendChild(loading);

  for (const [panelKey, panelEl] of Object.entries(panels) as Array<[SettingsTabId, HTMLElement]>) {
    const isActive = panelKey === uiState.activeSettingsTab;
    panelEl.style.display = isActive ? "" : "none";
    panelEl.classList.toggle("setPanelActive", isActive);
  }
  applyActionButtonIcons();
}

// Render profile settings panel.
export async function renderProfileSettingsPanel() {
  const token = ++uiState.profileRenderToken;
  clearPanel(settingsPanelProfile);
  settingsPanelProfile.appendChild(makeH3("Profile"));

  const loading = document.createElement("div");
  loading.className = "setHelp";
  loading.textContent = "Collecting aggregated stats...";
  settingsPanelProfile.appendChild(loading);

  try {
    const [summary, visibility] = await Promise.all([backend.profileGetSummary(), backend.profileGetVisibility()]);
    if (token !== uiState.profileRenderToken) return;

    clearPanel(settingsPanelProfile);
    settingsPanelProfile.appendChild(makeH3("Profile"));

    const tierLabel = getLauncherTier();
    const stats = document.createElement("div");
    stats.className = "profileStats";

    const hardwareDetail =
      `${summary.hardware.cpuModel}` + `${summary.hardware.gpuModel ? ` · ${summary.hardware.gpuModel}` : " · GPU unknown"}`;
    const statData: Array<{ title: string; value: string; detail?: string }> = [
      { title: "Playtime", value: formatPlaytime(summary.totals.totalPlaytimeMs) },
      { title: "Installed mods", value: Number(summary.totals.installedMods || 0).toLocaleString() },
      { title: "Subscription", value: tierLabel.charAt(0).toUpperCase() + tierLabel.slice(1) },
      { title: "Hardware", value: `${summary.hardware.cpuCores} cores · ${summary.hardwarePublic.ram}`, detail: hardwareDetail }
    ];

    for (const item of statData) {
      const stat = document.createElement("div");
      stat.className = "profileStat";
      if (item.detail) stat.title = item.detail;
      const t = document.createElement("span");
      t.textContent = item.title;
      const v = document.createElement("strong");
      v.textContent = item.value;
      stat.append(t, v);
      stats.appendChild(stat);
    }

    settingsPanelProfile.appendChild(stats);

    const visibilityRow = makeRow(
      "Public profile",
      "When enabled, share uses a public profile link and only public-safe hardware details."
    );
    const visibilityWrap = document.createElement("div");
    visibilityWrap.className = "row";
    visibilityWrap.style.justifyContent = "flex-end";
    visibilityWrap.style.gap = "8px";
    const visibilityLabel = document.createElement("span");
    visibilityLabel.className = "muted";
    visibilityLabel.style.fontSize = "12px";
    visibilityLabel.textContent = visibility.publicEnabled ? "Public" : "Private";
    const visibilitySwitch = makeSwitch(visibility.publicEnabled, (next) => {
      void guarded(async () => {
        await backend.profileSetVisibility(next);
        await renderProfileSettingsPanel();
      });
    });
    visibilityWrap.appendChild(visibilityLabel);
    visibilityWrap.appendChild(visibilitySwitch);
    visibilityRow.row.appendChild(visibilityWrap);
    settingsPanelProfile.appendChild(visibilityRow.row);

    const shareRow = document.createElement("div");
    shareRow.className = "row profileActions";

    const btnShare = document.createElement("button");
    btnShare.id = "settingsProfileShareBtn";
    btnShare.className = "btn btnPrimary";
    btnShare.textContent = "Share Profile";
    btnShare.onclick = async () => {
      try {
        const publicPayload = {
          generatedAt: summary.generatedAt,
          player: {
            displayName: String(
              state.launcherAccount?.activeAccount?.displayName ||
                accountName.textContent ||
                "Fishbattery Player"
            ),
            tier: tierLabel,
            avatarUrl: state.launcherAccount?.activeAccount?.avatarUrl || null
          },
          totals: {
            playtime: formatPlaytime(summary.totals.totalPlaytimeMs),
            installedMods: summary.totals.installedMods,
            instances: summary.totals.instances,
            sessions: summary.totals.sessions
          },
          activePreset: formatPresetLabel(summary.activeInstance?.presetId),
          hardware: summary.hardwarePublic,
          benchmark: null,
          setups: summary.setups.slice(0, 8).map((setup) => ({
            name: setup.name,
            version: setup.mcVersion,
            loader: setup.loader,
            installedMods: setup.installedMods,
            playtime: formatPlaytime(setup.playtimeMs),
            preset: formatPresetLabel(setup.presetId),
            benchmarkFps: null
          }))
        };
        let profileUrl = "";
        if (visibility.publicEnabled) {
          const published = await backend.profilePublishPublic(publicPayload);
          profileUrl = String(published?.shareUrl || "").trim();
        }
        const publicSnippet =
          `Fishbattery profile: ${formatPlaytime(summary.totals.totalPlaytimeMs)} playtime, ` +
          `${summary.totals.installedMods} installed mods, ` +
          `${summary.hardwarePublic.cpuCores} cores / ${summary.hardwarePublic.ram} RAM.`;
        const payload = visibility.publicEnabled && profileUrl ? `${publicSnippet}\n${profileUrl}` : publicSnippet;
        await navigator.clipboard.writeText(payload);
        appendLog("[profile] Copied share payload to clipboard.");
        alert(visibility.publicEnabled && profileUrl ? "Profile link copied." : "Profile summary copied.");
      } catch (err: any) {
        alert(`Could not share profile right now: ${String(err?.message ?? err)}`);
      }
    };

    const btnExport = document.createElement("button");
    btnExport.id = "settingsProfileExportImageBtn";
    btnExport.className = "btn";
    btnExport.textContent = "Export Image";
    btnExport.onclick = () => {
      const canvas = renderProfileImage(summary, tierLabel);
      if (!canvas) {
        alert("Could not render profile image.");
        return;
      }
      const href = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = href;
      a.download = "fishbattery-profile-summary.png";
      a.click();
      appendLog("[profile] Exported profile summary image.");
    };

    const btnDiscord = document.createElement("button");
    btnDiscord.id = "settingsProfileDiscordBtn";
    btnDiscord.className = "btn";
    btnDiscord.textContent = "Join Discord";
    btnDiscord.onclick = () => {
      void guarded(async () => {
        const ok = await backend.externalOpen(DISCORD_INVITE_URL);
        if (!ok) {
          setStatus("Could not open Discord invite right now.");
          return;
        }
        appendLog(`[community] Opened Discord invite: ${DISCORD_INVITE_URL}`);
      });
    };

    shareRow.appendChild(btnShare);
    shareRow.appendChild(btnExport);
    shareRow.appendChild(btnDiscord);
    // Buttons sit right under the stats they share; the visibility switch follows.
    stats.after(shareRow);

    const setupRows = summary.setups.slice(0, 12);
    if (!setupRows.length) {
      const empty = document.createElement("div");
      empty.className = "setHelp";
      empty.textContent = "No instances created yet.";
      settingsPanelProfile.appendChild(makeGroup("Instances", empty));
    } else {
      const rows = setupRows.map((setup) => {
        const preset = formatPresetLabel(setup.presetId);
        const loader = String(setup.loader || "").toLowerCase();
        const version = `${humanizeLoader(loader)} ${setup.mcVersion}`;
        const bits = [
          version,
          `${Number(setup.installedMods || 0).toLocaleString()} mod${setup.installedMods === 1 ? "" : "s"}`,
          preset && preset !== "None" ? preset : null,
          `${formatPlaytime(setup.playtimeMs)} played`
        ].filter(Boolean);
        return makeRow(setup.name, bits.join(" · ")).row;
      });
      settingsPanelProfile.appendChild(makeGroup("Instances", ...rows));
    }
  } catch (err: any) {
    if (token !== uiState.profileRenderToken) return;
    clearPanel(settingsPanelProfile);
    settingsPanelProfile.appendChild(makeH3("Profile"));
    const failed = document.createElement("div");
    failed.className = "setHelp";
    failed.textContent = `Profile summary failed to load: ${String(err?.message ?? err)}`;
    settingsPanelProfile.appendChild(failed);
  }
  applyActionButtonIcons();
}

// Set settings tab.
export function setSettingsTab(tab: SettingsTabId) {
  const btns: Record<string, HTMLElement> = {
    general: settingsTabGeneral,
    theme: settingsTabTheme,
    install: settingsTabInstall,
    window: settingsTabWindow,
    java: settingsTabJava,
    hooks: settingsTabHooks,
    profile: settingsTabProfile
  };

  const panels: Record<string, HTMLElement> = {
    general: settingsPanelGeneral,
    theme: settingsPanelTheme,
    install: settingsPanelInstall,
    window: settingsPanelWindow,
    java: settingsPanelJava,
    hooks: settingsPanelHooks,
      profile: settingsPanelProfile
  };

  uiState.activeSettingsTab = tab;
  for (const k of Object.keys(btns)) btns[k].classList.toggle("active", k === tab);
  renderSettingsPanels();
  for (const k of Object.keys(panels)) {
    const isActive = k === tab;
    panels[k].style.display = isActive ? "" : "none";
    panels[k].classList.toggle("setPanelActive", isActive);
  }
  animateSettingsPanelSwap(panels[tab]);
  if (tab === "install") {
    void refreshPlayitState(true).then(() => {
      if (settingsTabInstall.classList.contains("active")) renderSettingsPanels();
    });
  }
  if (tab === "profile") {
    void renderProfileSettingsPanel();
  }
}
