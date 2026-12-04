// App shell: start-up reveal, view switching, status line, busy/progress state, window drag and refreshAll.
import { ActionButtonIconKey, ICON_ASSETS, JOIN_BUTTON_ICON_PATH, setActionButtonIconKey, setButtonAssetIcon, setButtonIcon } from "../ui/icons";
import { AppSettings } from "../types";
import { SETTINGS_KEY, defaultSettings, getSettings, renderSettingsPanels } from "./settings";
import { actionBusyBanner, actionBusyDetail, actionBusyTitle, appShell, btnAnalyzeLogs, btnApplyDiagnosisFix, btnBrowseInstanceContent, btnClearLogs, btnCopyDiagnosisReport, btnCreate, btnImport, btnJoinPreferred, btnQuickLaunchLatestVanilla, discoverBackBtn, instanceAddServerBtn, instanceBackBtn, instanceEditBtn, instanceOpenFolderBtn, instanceOpenWorldFolderBtn, instancePlayBtn, instanceRefreshContentBtn, instanceRefreshWorldsBtn, instanceUpdateContentBtn, instanceUploadFilesBtn, navCapes, navHome, navFeedback, navLibrary, navPlayit, navSettings, sidebarCapesPreview, startupSplash, startupSplashDetail, startupSplashTitle, statusText, viewCapes, viewDiscover, viewHome, viewInstance, viewLibrary, viewPlayit, viewSettings, winBtnMax, windowTopbar } from "../ui/elements";
import { appendLog } from "./logs";
import { backend } from "@/compat";
import { cssColorToHex, idealSymbolColor } from "../ui/theme";
import { ensureCloudSyncTimer, runCloudSync } from "./worldsSync";
import { ensureSponsoredRotation, loadSponsoredBannersFromFeed, renderConsentBannerState, renderSponsoredBannerState } from "./ads";
import { getLibrarySurfaceView, renderInstances, updateLibraryTopbarToolsVisibility } from "./instances";
import { prefersReducedMotion } from "../ui/controls";
import { preflightSummaryText } from "./content";
import { promptLauncherSignInOnStartup, refreshLauncherSubscription, renderAccounts } from "./accounts";
import { refreshPlayitState, renderPlayitPanel } from "./multiplayer";
import { refreshSidebarCharacterPreview, renderCapesView } from "./skinsCapes";
import { renderHomeView } from "./home";
import { state } from "../state";
import { uiState } from "../uiState";
import { trackEvent } from "./analytics";

// Small DOM helper (keeps your current style)

// --- Core UI refs (IDs must match index.html) ---

export const contentViews = [viewHome, viewLibrary, viewInstance, viewDiscover, viewCapes, viewPlayit, viewSettings].filter(Boolean) as HTMLElement[];

export const STARTUP_REVEAL_TIMEOUT_MS = 2500;

export function applyActionButtonIcons() {
  const setDynamicButtonIcon = (id: string, iconKey: ActionButtonIconKey) => {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (!btn) return;
    setActionButtonIconKey(btn, iconKey);
  };
  setButtonAssetIcon(btnQuickLaunchLatestVanilla as HTMLButtonElement, ICON_ASSETS.play);
  setButtonAssetIcon(navHome as HTMLButtonElement, ICON_ASSETS.home);
  setButtonAssetIcon(btnCreate, ICON_ASSETS.plus);
  setButtonAssetIcon(btnImport, ICON_ASSETS.download);
  setButtonIcon(btnJoinPreferred, JOIN_BUTTON_ICON_PATH);
  setButtonAssetIcon(btnAnalyzeLogs as HTMLButtonElement, ICON_ASSETS.warning);
  setButtonAssetIcon(btnApplyDiagnosisFix, ICON_ASSETS.hammer);
  setButtonAssetIcon(btnCopyDiagnosisReport, ICON_ASSETS.copy);
  setButtonAssetIcon(btnClearLogs as HTMLButtonElement, ICON_ASSETS.trash);
  setButtonAssetIcon(instanceBackBtn, ICON_ASSETS.back);
  setButtonAssetIcon(discoverBackBtn, ICON_ASSETS.back);
  setButtonAssetIcon(instancePlayBtn, ICON_ASSETS.play);
  setButtonAssetIcon(btnBrowseInstanceContent, ICON_ASSETS.browse);
  setButtonAssetIcon(instanceOpenFolderBtn, ICON_ASSETS.folder);
  setButtonAssetIcon(instanceEditBtn, ICON_ASSETS.gear);
  setButtonAssetIcon(instanceUploadFilesBtn, ICON_ASSETS.upload);
  setButtonAssetIcon(instanceRefreshContentBtn, ICON_ASSETS.refresh);
  setButtonAssetIcon(instanceUpdateContentBtn, ICON_ASSETS.download);
  setButtonAssetIcon(instanceRefreshWorldsBtn, ICON_ASSETS.refresh);
  setButtonAssetIcon(instanceAddServerBtn, ICON_ASSETS.plus);
  setButtonAssetIcon(instanceOpenWorldFolderBtn, ICON_ASSETS.folder);
  setButtonAssetIcon(navLibrary as HTMLButtonElement, ICON_ASSETS.library);
  setButtonAssetIcon(navCapes as HTMLButtonElement, ICON_ASSETS.capes);
  setButtonAssetIcon(navPlayit as HTMLButtonElement, ICON_ASSETS.multiplayer);
  setButtonAssetIcon(navSettings as HTMLButtonElement, ICON_ASSETS.gear);
  setButtonAssetIcon(navFeedback as HTMLButtonElement, ICON_ASSETS.feedback);
  setDynamicButtonIcon("settingsThemePickBackgroundBtn", "upload");
  setDynamicButtonIcon("settingsThemeClearBackgroundBtn", "trash");
  setDynamicButtonIcon("settingsThemeResetBtn", "refresh");
  setDynamicButtonIcon("settingsInstallCheckUpdatesBtn", "refresh");
  setDynamicButtonIcon("settingsInstallDownloadUpdateBtn", "download");
  setDynamicButtonIcon("settingsInstallRestartBtn", "forward");
  setDynamicButtonIcon("settingsInstallSyncNowBtn", "cloudSync");
  setDynamicButtonIcon("settingsInstallRunHealthBtn", "warning");
  setDynamicButtonIcon("settingsInstallExportDiagnosticsBtn", "download");
  setDynamicButtonIcon("settingsInstallRefreshLockBtn", "refresh");
  setDynamicButtonIcon("settingsInstallCheckLockBtn", "warning");
  setDynamicButtonIcon("settingsWindowApplySizeBtn", "forward");
  setDynamicButtonIcon("settingsProfileShareBtn", "copy");
  setDynamicButtonIcon("settingsProfileExportImageBtn", "download");
  setDynamicButtonIcon("settingsProfileDiscordBtn", "discord");
  setDynamicButtonIcon("settingsPlayitSetupCodeBtn", "web");
  setDynamicButtonIcon("settingsPlayitManageBtn", "web");
  document.querySelectorAll("button[data-icon-key]").forEach((node) => {
    const btn = node as HTMLButtonElement;
    const iconKey = String(btn.dataset.iconKey || "") as ActionButtonIconKey;
    if (!iconKey) return;
    if (iconKey === "join") {
      setButtonIcon(btn, JOIN_BUTTON_ICON_PATH);
      return;
    }
    const iconSrc = ICON_ASSETS[iconKey as keyof typeof ICON_ASSETS];
    if (iconSrc) setButtonAssetIcon(btn, iconSrc);
  });
}

export const CONTENT_TRANSITION_MS = 220;

// Open upgrade flow.
export async function openUpgradeFlow() {
  const opened = await backend.launcherAccountOpenUpgradePage();
  if (!opened) {
    alert("Upgrade page could not be opened. Check FISHBATTERY_UPGRADE_URL or BILLING_UPGRADE_URL.");
  }
}

export function saveUiPreferences(patch: Partial<AppSettings>) {
  const next = { ...getSettings(), ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch (err: any) {
    alert(`Could not save setting: ${String(err?.message ?? err)}`);
  }
}

export function normalizeStoredWindowSize(width: number, height: number) {
  return {
    width: Math.max(480, Math.min(3840, Number(width || defaultSettings.winW) || defaultSettings.winW)),
    height: Math.max(360, Math.min(2160, Number(height || defaultSettings.winH) || defaultSettings.winH))
  };
}

export function scheduleDeferredStartupTask(
  label: string,
  task: () => Promise<void> | void,
  delayMs = 0
) {
  window.setTimeout(() => {
    void Promise.resolve()
      .then(task)
      .catch((err: any) => {
        appendLog(`[startup] ${label} failed: ${String(err?.message ?? err)}`);
      });
  }, delayMs);
}

export function setStartupProgress(detail: string, title = "Launching launcher") {
  if (startupSplashTitle) startupSplashTitle.textContent = title;
  if (startupSplashDetail) startupSplashDetail.textContent = detail;
}

export function forceRevealStartupShell(reason?: string) {
  if (uiState.startupRevealStarted) return;
  uiState.startupRevealStarted = true;
  uiState.startupReady = true;
  if (reason) {
    appendLog(`[startup] ${reason}`);
  }
  windowTopbar.classList.remove("appStartupHidden");
  windowTopbar.classList.add("appStartupReady");
  windowTopbar.setAttribute("aria-hidden", "false");
  appShell.classList.remove("appStartupHidden");
  appShell.classList.add("appStartupReady");
  appShell.setAttribute("aria-hidden", "false");
  startupSplash.classList.add("is-hidden");
  startupSplash.style.display = "none";
}

// Set status.
export function setStatus(text: string) {
  statusText.textContent = text || "";
  if (!uiState.startupReady && text) {
    const detail = text === "Loading..." ? "Preparing your library and services..." : text;
    setStartupProgress(detail);
  }
}

export async function revealStartupShell() {
  if (uiState.startupRevealStarted) return;
  uiState.startupRevealStarted = true;
  uiState.startupReady = true;
  if (uiState.startupEmergencyRevealTimer != null) {
    window.clearTimeout(uiState.startupEmergencyRevealTimer);
    uiState.startupEmergencyRevealTimer = null;
  }
  setStartupProgress("Your launcher is ready.");
  windowTopbar.classList.remove("appStartupHidden");
  windowTopbar.classList.add("appStartupReady");
  windowTopbar.setAttribute("aria-hidden", "false");
  appShell.classList.remove("appStartupHidden");
  appShell.classList.add("appStartupReady");
  appShell.setAttribute("aria-hidden", "false");
  startupSplash.classList.add("is-hidden");
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  try {
    await backend.windowShow();
  } catch (err: any) {
    appendLog(`[startup] windowShow failed: ${String(err?.message ?? err)}`);
  }
  window.setTimeout(() => {
    startupSplash.style.display = "none";
  }, 320);
}

export function setGlobalActionBusy(visible: boolean, title = "Working...", detail = "Please wait while Fishbattery finishes this action.") {
  if (actionBusyTitle) actionBusyTitle.textContent = title;
  if (actionBusyDetail) actionBusyDetail.textContent = detail;
  if (actionBusyBanner) actionBusyBanner.style.display = visible ? "flex" : "none";
}

export async function withGlobalActionProgress<T>(
  title: string,
  detail: string,
  work: (update?: (nextDetail: string) => void) => Promise<T>
): Promise<T> {
  uiState.globalBusyDepth += 1;
  setGlobalActionBusy(true, title, detail);
  try {
    return await work((nextDetail) => setGlobalActionBusy(true, title, nextDetail));
  } finally {
    uiState.globalBusyDepth = Math.max(0, uiState.globalBusyDepth - 1);
    if (uiState.globalBusyDepth === 0) setGlobalActionBusy(false);
  }
}

// Guarded: one user action at a time. A long action (an install or import) calls releaseGuard()
// once its dialog has closed, so the rest of the launcher is usable while it runs.
let guardToken = 0;
export async function guarded(fn: () => Promise<void>) {
  if (uiState.busy) return;
  uiState.busy = true;
  const token = ++guardToken;
  void renderSponsoredBannerState();
  renderConsentBannerState();
  try {
    await fn();
  } finally {
    if (token === guardToken) {
      uiState.busy = false;
      void renderSponsoredBannerState();
      renderConsentBannerState();
    }
  }
}

export function releaseGuard() {
  if (!uiState.busy) return;
  guardToken += 1;
  uiState.busy = false;
  void renderSponsoredBannerState();
  renderConsentBannerState();
}

export function getContentViewForPage(which: "home" | "library" | "capes" | "playit" | "settings") {
  if (which === "home") return viewHome;
  if (which === "library") return getLibrarySurfaceView();
  if (which === "capes") return viewCapes;
  if (which === "playit") return viewPlayit;
  return viewSettings;
}

export function switchContentView(nextView: HTMLElement | null, immediate = false) {
  if (!nextView) return;

  const currentView =
    uiState.activeContentView && uiState.activeContentView.style.display !== "none"
      ? uiState.activeContentView
      : contentViews.find((view) => view.style.display !== "none") || null;

  if (!currentView || currentView === nextView || immediate || prefersReducedMotion()) {
    uiState.contentTransitionToken += 1;
    for (const view of contentViews) {
      const isActive = view === nextView;
      view.style.display = isActive ? "" : "none";
      view.classList.toggle("contentPanelActive", isActive);
      view.classList.remove("contentPanelEntering", "contentPanelLeaving");
      view.setAttribute("aria-hidden", isActive ? "false" : "true");
    }
    uiState.activeContentView = nextView;
    return;
  }

  const token = ++uiState.contentTransitionToken;
  uiState.activeContentView = nextView;

  nextView.style.display = "";
  nextView.setAttribute("aria-hidden", "false");
  nextView.classList.remove("contentPanelLeaving");
  nextView.classList.add("contentPanelEntering");

  currentView.style.display = "";
  currentView.classList.remove("contentPanelEntering");
  currentView.classList.add("contentPanelActive", "contentPanelLeaving");

  for (const view of contentViews) {
    if (view !== currentView && view !== nextView) {
      view.style.display = "none";
      view.classList.remove("contentPanelActive", "contentPanelEntering", "contentPanelLeaving");
      view.setAttribute("aria-hidden", "true");
    }
  }

  void nextView.offsetWidth;
  window.requestAnimationFrame(() => {
    if (token !== uiState.contentTransitionToken) return;
    nextView.classList.add("contentPanelActive");
    nextView.classList.remove("contentPanelEntering");
    currentView.classList.remove("contentPanelActive");
  });

  window.setTimeout(() => {
    if (token !== uiState.contentTransitionToken) return;
    currentView.style.display = "none";
    currentView.classList.remove("contentPanelLeaving");
    currentView.setAttribute("aria-hidden", "true");
    nextView.classList.add("contentPanelActive");
    nextView.classList.remove("contentPanelEntering", "contentPanelLeaving");
  }, CONTENT_TRANSITION_MS);
}

// Set view.
export function setView(which: "home" | "library" | "capes" | "playit" | "settings") {
  uiState.activeView = which;
  switchContentView(getContentViewForPage(which), !uiState.activeContentView);
  updateLibraryTopbarToolsVisibility();
  navHome.classList.toggle("active", which === "home");
  navLibrary.classList.toggle("active", which === "library");
  navCapes.classList.toggle("active", which === "capes");
  navPlayit.classList.toggle("active", which === "playit");
  navSettings.classList.toggle("active", which === "settings");
  if (sidebarCapesPreview) sidebarCapesPreview.style.display = "";
  if (which === "home") void renderHomeView();
  if (which === "capes") void renderCapesView();
  if (which === "playit") {
    renderPlayitPanel();
    void refreshPlayitState(true).then(() => renderPlayitPanel());
  }
}

// ---------------- Data refresh ----------------
export function queueDeferredStartupWork() {
  if (uiState.startupDeferredWorkScheduled) return;
  uiState.startupDeferredWorkScheduled = true;

  scheduleDeferredStartupTask("subscription refresh", async () => {
    await refreshLauncherSubscription();
    await renderAccounts();
  }, 20);

  scheduleDeferredStartupTask("home quick actions", async () => {
    await renderHomeView(true);
  }, 40);

  scheduleDeferredStartupTask("library render", async () => {
    await renderInstances();
  }, 80);

  if (window.innerWidth > 860) {
    scheduleDeferredStartupTask("sidebar preview", async () => {
      await refreshSidebarCharacterPreview(false);
    }, 140);
  }

  scheduleDeferredStartupTask("sponsored surfaces", async () => {
    await loadSponsoredBannersFromFeed();
    await renderSponsoredBannerState();
    ensureSponsoredRotation();
  }, 220);

  scheduleDeferredStartupTask("consent banner", () => {
    renderConsentBannerState();
    ensureCloudSyncTimer();
  }, 40);

  if (!uiState.preflightState) {
    scheduleDeferredStartupTask("preflight", async () => {
      uiState.preflightState = await backend.preflightRun();
      appendLog(`[preflight] ${preflightSummaryText(uiState.preflightState)}`);
    }, 260);
  }

  if (!uiState.hasAutoCheckedUpdates) {
    uiState.hasAutoCheckedUpdates = true;
    scheduleDeferredStartupTask("update check", async () => {
      await backend.updaterCheck();
    }, 320);
  }

  if (getSettings().cloudSyncEnabled && state.launcherAccount?.activeAccountId) {
    scheduleDeferredStartupTask("initial cloud sync", async () => {
      await runCloudSync(false);
      renderSettingsPanels();
    }, 420);
  }

  if (uiState.activeView === "capes") {
    scheduleDeferredStartupTask("capes view", async () => {
      await renderCapesView(false);
    }, 120);
  }
}

export async function refreshAll() {
  setStatus("Loading...");
  setStartupProgress("Checking versions, accounts, and services...");

  const s = getSettings();

  await Promise.allSettled([
    (async () => {
      try {
        const manifest = await backend.versionsList();
        state.versions = manifest?.versions ?? [];
      } catch (err: any) {
        state.versions = [];
        appendLog(`[startup] versionsList failed: ${String(err?.message ?? err)}`);
      }
    })(),
    (async () => {
      try {
        await backend.updaterSetChannel(s.updateChannel);
      } catch (err: any) {
        appendLog(`[startup] updaterSetChannel failed: ${String(err?.message ?? err)}`);
      }
    })(),
    (async () => {
      try {
        state.accounts = await backend.accountsList();
      } catch (err: any) {
        state.accounts = { activeId: null, accounts: [] };
        appendLog(`[startup] accountsList failed: ${String(err?.message ?? err)}`);
      }
    })(),
    (async () => {
      try {
        state.launcherAccount = await backend.launcherAccountGetState();
      } catch (err: any) {
        state.launcherAccount = {
          configured: false,
          signedIn: false,
          activeAccountId: null,
          activeAccount: null,
          accounts: [],
          updatedAt: null,
          error: String(err?.message ?? err ?? "Failed to load launcher account state")
        };
      }
    })(),
    (async () => {
      try {
        const remoteSyncState = await backend.cloudSyncGetState();
        uiState.cloudSyncState = {
          lastSyncedAt: remoteSyncState?.lastSyncedAt ?? null,
          lastStatus: remoteSyncState?.lastStatus ?? "idle",
          lastError: remoteSyncState?.lastError ?? null,
          lastRemoteRevision: remoteSyncState?.lastRemoteRevision ?? null
        };
      } catch {
        uiState.cloudSyncState = {
          lastSyncedAt: null,
          lastStatus: "error",
          lastError: "Could not load cloud sync state.",
          lastRemoteRevision: null
        };
      }
    })(),
    (async () => {
      await refreshPlayitState(true);
    })(),
    (async () => {
      try {
        state.instances = await backend.instancesList();
      } catch (err: any) {
        state.instances = { activeInstanceId: null, instances: [] };
        appendLog(`[startup] instancesList failed: ${String(err?.message ?? err)}`);
      }
    })(),
    (async () => {
      try {
        uiState.updaterState = await backend.updaterGetState();
      } catch (err: any) {
        appendLog(`[startup] updaterGetState failed: ${String(err?.message ?? err)}`);
      }
    })(),
    (async () => {
      try {
        uiState.preflightState = await backend.preflightGetLast();
      } catch (err: any) {
        uiState.preflightState = null;
        appendLog(`[startup] preflightGetLast failed: ${String(err?.message ?? err)}`);
      }
    })()
  ]);

  setStartupProgress("Rendering quick actions...");
  await renderAccounts();
  renderConsentBannerState();
  queueDeferredStartupWork();
  setStatus("");

  const syncTitleBar = () => {
    const computed = getComputedStyle(document.documentElement);
    const bgRaw = computed.getPropertyValue("--bg");
    const bgHex = cssColorToHex(bgRaw) || "#071525";
    const symbols = idealSymbolColor(bgHex);
    void backend.windowSetTitleBarTheme(bgHex, symbols);
  };

  syncTitleBar();
  // Re-sync after style recalculation so native caption area always matches active theme.
  requestAnimationFrame(syncTitleBar);
}

export async function bootLauncher() {
  let timedOut = false;
  const refreshPromise = refreshAll().catch((err: any) => {
    appendLog(`[startup] refreshAll failed: ${String(err?.message ?? err)}`);
  });
  try {
    await Promise.race([
      refreshPromise,
      new Promise<void>((resolve) => {
        window.setTimeout(() => {
          timedOut = true;
          resolve();
        }, STARTUP_REVEAL_TIMEOUT_MS);
      })
    ]);
  } finally {
    if (timedOut) {
      appendLog(`[startup] Revealing shell after ${STARTUP_REVEAL_TIMEOUT_MS}ms timeout`);
    }
    await revealStartupShell();
  }
  trackEvent("app_open");
  await refreshPromise;
  void promptLauncherSignInOnStartup();
}

// Queue topbar drag move.
export function queueTopbarDragMove(cursorX: number, cursorY: number) {
  uiState.topbarDragMoveQueued = { cursorX, cursorY };
  if (uiState.topbarDragMoveInFlight) return;
  uiState.topbarDragMoveInFlight = true;

  void (async () => {
    // Collapse high-frequency pointer moves into one async drain loop.
    while (uiState.topbarDragMoveQueued && uiState.topbarDragActive) {
      const next = uiState.topbarDragMoveQueued;
      uiState.topbarDragMoveQueued = null;
      if (!next) break;

      if (uiState.topbarDragNeedsRestore) {
        // Restore from maximized first so drag can continue with a normal window frame.
        const restored = await backend.windowDragRestore(next.cursorX, next.cursorY, uiState.topbarDragAnchorRatio);
        if (restored) {
          uiState.topbarDragNeedsRestore = false;
          await syncWindowMaxButtonState();
          continue;
        }
      }

      await backend.windowDragMove(next.cursorX, next.cursorY, uiState.topbarDragAnchorRatio);
    }
    uiState.topbarDragMoveInFlight = false;
  })();
}

// Stop topbar drag.
export async function stopTopbarDrag(cursorY?: number) {
  if (!uiState.topbarDragActive) return;
  uiState.topbarDragActive = false;
  uiState.topbarDragMoveQueued = null;

  if (cursorY != null) {
    // Delegates snap/maximize behavior (drag-to-top / edges) to native window handling.
    await backend.windowDragEnd(cursorY);
  }
  await syncWindowMaxButtonState();
}

// Sync window max button state.
export async function syncWindowMaxButtonState() {
  const maximized = await backend.windowIsMaximized();
  winBtnMax.classList.toggle("is-maximized", !!maximized);

  let fullscreen = false;
  try {
    fullscreen = !!(await backend.windowIsFullscreen());
  } catch {
    fullscreen = false;
  }
  document.documentElement.dataset.windowFullscreen = fullscreen ? "1" : "0";
}
