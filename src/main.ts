// FishbatteryLauncher
// Copyright (C) 2026 Fishbattery
// Licensed under GPL v3
//
// Renderer overview:
// - Main UI controller for the launcher window.
// - Wires DOM events, renders views (Library/Capes/Settings), and calls backend IPC via `backend`.
// - To trace behavior, start from element refs at top, then follow `.onclick` handlers and render/update functions.

import "./index.css";
import "./redesign.css";
import { convertFileSrc } from "@tauri-apps/api/core";
import { backend } from "@/compat";
import { getLauncherAccountApiBase } from "@/api/launcherAccount";
import { CATALOG } from "../shared/modrinthCatalog";
import { PACK_CATALOG } from "../shared/modrinthPackCatalog";
import defaultSkinSteve from "./default-skins/steve.png";
import defaultSkinAlex from "./default-skins/alex.png";
import defaultSkinAri from "./default-skins/ari.png";
import defaultSkinEfe from "./default-skins/efe.png";
import defaultSkinKai from "./default-skins/kai.png";
import defaultSkinMakena from "./default-skins/makena.png";
import defaultSkinNoor from "./default-skins/noor.png";
import defaultSkinSunny from "./default-skins/sunny.png";
import defaultSkinZuri from "./default-skins/zuri.png";
import { CATALOG_ID_SET, FABRIC_MAX_FPS_MODS, FABRIC_PVP_MODS, FABRIC_SHADER_MODS, FABRIC_WORLDGEN_MODS, FORGE_MAX_FPS_MODS, FORGE_PVP_MODS, FORGE_SHADER_MODS, FORGE_WORLDGEN_MODS, GLOBAL_SAFE_FALLBACKS, INSTANCE_PRESETS, InstancePreset, InstancePresetId, InstancePresetVariant, InstancePresetVariantBase, LoaderKind, MOD_ALTERNATIVES, McPresetBucket, NEOFORGE_MAX_FPS_MODS, NEOFORGE_PVP_MODS, NEOFORGE_SHADER_MODS, NEOFORGE_WORLDGEN_MODS, PRESET_MODRINTH_PACK_PROJECTS, PRESET_MOD_FALLBACKS, PRESET_SHARED_FALLBACKS, PresetModFallbackChains, QUILT_MAX_FPS_MODS, QUILT_PVP_MODS, QUILT_SHADER_MODS, QUILT_WORLDGEN_MODS, ResolvedPresetVariant, allInstancePresetIds, availablePresetIdsForLoader, materializePresetVariant, resolvePresetMcBucket, resolvePresetVariantForLoader, uniqueCatalogIds, uniqueIds } from "./data/instancePresets";
import { OCEAN_THEME_DEFAULT_BG, PREMIUM_THEMES, THEME_BEHAVIOR_TEXT, THEME_DEFAULT_ACCENT, THEME_ID_SET, THEME_OPTIONS, ThemeId, cssColorToHex, defaultAccentForTheme, getSystemAccentColor, hexToRgbTriplet, idealSymbolColor, resolveEffectiveTheme } from "./ui/theme";
import { ActionButtonIconKey, ICON_ASSETS, JOIN_BUTTON_ICON_PATH, TRASH_ICON_PATH, VANILLA_BUTTON_ICON_DATA_URL, setActionButtonIconKey, setButtonAssetIcon, setButtonIcon, setButtonImageIcon, setIconButtonAsset, setThumbAssetIcon } from "./ui/icons";
import { DIALOG_TRANSITION_MS, clearPanel, createUsageBar, makeH3, makeInput, makeRow, makeSelect, makeSwitch, makeTextarea, makeToggle, prefersReducedMotion, showLauncherAlert, showLauncherConfirm, showLauncherDialog, showLauncherPrompt } from "./ui/controls";
import { compareMcVersions, formatBytes, formatErrorMessage, formatPlaytime, formatRelativeTimestamp, humanizeLoader, normalizeHttpsUrl, redactSensitive, summarizeLogForStatus, titleCaseWords, withTimeout } from "./util/format";
import { buildCapePanelPreviewDataUrl, buildSkinPanelPreviewDataUrl, buildSkinPanelPreviewDataUrlFallback2d, capePreviewCache, characterPreviewHandles, configureCharacterViewer, disposeCharacterPreview, disposeCharacterPreviewsWithin, fetchImageAsDataUrl, getCapeTextureSourceUrl, getCapeViewerTextureSourceUrl, setCapePreviewImage, setSkinPreviewImage, skinDefaultDataUrlCache, skinPreviewCache } from "./ui/characterPreview";
import { normalizeBackgroundImageDataUrl, pickImageAsDataUrl, pickPngTextureDataUrl } from "./ui/imagePickers";
import {
  $, logsEl, statusText, winBtnMin, winBtnMax, winBtnClose, windowTopbar, windowTopbarPill,
  startupSplash, startupSplashTitle, startupSplashDetail, appShell, instancesGrid, searchInstances,
  sortInstances, groupInstances, filterInstances, libraryTopbarTools, libraryResultsMeta, navHome,
  navLibrary, navCapes, navPlayit, navSettings, navFeedback, sidebarCapesPreview, sidebarCapesPreviewHost,
  sidebarSponsored, sidebarSponsoredBy, sidebarSponsoredMedia, sidebarSponsoredFrame,
  sidebarSponsoredMediaImg, sidebarSponsoredTitle, sidebarSponsoredBody, sidebarSponsoredMediaText,
  sidebarSponsoredNote, sidebarSponsoredCta, sidebarSponsoredUpgrade, consentBanner, consentAccept,
  consentReject, consentSettings, viewHome, homePanelRoot, viewLibrary, viewInstance, viewDiscover,
  viewCapes, viewPlayit, viewSettings, capesPanelRoot, playitPanelRoot, instanceBackBtn,
  instanceHeroIcon, instanceHeroName, instanceHeroSubline, instanceHeroBadges, instancePlayBtn,
  instanceOpenFolderBtn, instanceEditBtn, instanceTabContent, instanceTabWorlds, instanceTabLogs,
  instancePageContent, instancePageWorlds, instancePageLogs, instanceInstalledSearch,
  btnBrowseInstanceContent, instanceUploadMenu, instanceUploadFilesBtn,
  instanceUploadFilesDropdown, instanceUploadModsOption, instanceUploadShaderpacksOption,
  instanceUploadResourcepacksOption, instanceFilterAll, instanceFilterMods,
  instanceFilterResourcepacks, instanceFilterShaderpacks, instanceFilterUpdates,
  instanceRefreshContentBtn, instanceUpdateContentBtn, instanceContentSummary,
  instanceInstalledList, instanceWorldsSearch, instanceRefreshWorldsBtn, instanceAddServerBtn,
  instanceOpenWorldFolderBtn, instanceWorldsFilterAll, instanceWorldsFilterSingle,
  instanceWorldsFilterServers, instanceWorldsSummary, instanceWorldsListPage, instanceLogsSearch,
  instanceLogLevelAll, instanceLogLevelInfo, instanceLogLevelWarn, instanceLogLevelError,
  instanceLogLevelDebug, discoverBackBtn, discoverInstanceIcon, discoverInstanceName,
  discoverInstanceSubline, discoverKindMods, discoverKindResourcepacks, discoverKindShaderpacks,
  discoverSearchInput, discoverPlatformSelect, discoverSortSelect, discoverPageSizeSelect,
  discoverResultsMeta, discoverResults, discoverPagination, discoverHideInstalled,
  discoverVersionLock, discoverLoaderLock, discoverVersionSelect, discoverLoaderSelect,
  discoverCategoryList, accountBtn, accountDropdown, accountItems, accountAdd, accountName,
  accountSub, accountAvatarImg, btnQuickLaunchLatestVanilla, btnCreate, btnImport, btnClearLogs,
  btnAnalyzeLogs, btnApplyDiagnosisFix, btnCopyDiagnosisReport, launchDiagnosis,
  settingsTabGeneral, settingsTabTheme, settingsTabInstall, settingsTabWindow, settingsTabJava,
  settingsTabHooks, settingsTabProfile, settingsPanelGeneral, settingsPanelTheme,
  settingsPanelInstall, settingsPanelWindow, settingsPanelJava, settingsPanelHooks,
  settingsPanelProfile, customBgImageLayer, modalBackdrop, modalTitle, modalClose, modalCancel,
  modalCreate, modalBusyOverlay, modalBusyTitle, modalBusyDetail, actionBusyBanner,
  actionBusyTitle, actionBusyDetail, newName, newVersion, newMem, modalUpdateMods,
  modalCompatGuidance, modalUploadLocalMod, modalOpenInstanceFolder, modalInstalledModsSearch,
  modalLocalModsList, btnUploadResourcepack, btnUploadShaderpack, btnOpenInstanceFolder2,
  btnOpenInstanceFolder3, btnImportInstanceArchiveIntoCurrent, btnImportPackArchiveIntoCurrent,
  resourcepacksList, shaderpacksList, instanceAccount, instanceSyncEnabled, instancePreset,
  optProfile, btnOptimizeInstance, btnRestoreOptimization, serverNameInput, serverAddressInput,
  btnSaveServerEntry, serverList, btnExportServerProfile, btnImportServerProfile,
  createSourceCustom, createSourceImport, createSourceModrinth, createSourceCurseForge,
  createSourceTechnic, createSourceATLauncher, createSourceFTB, createSourceHint, createFlowIntro,
  createFlowWorkspace, createFlowStepLabel, createFlowTitle, createFlowBadge,
  createFlowDescription, btnCreateFlowBack, createSourceField, createEntryCustom,
  createEntryModpack, createEntryImport, createProviderImport, createProviderMarketplace,
  createProviderMarketplaceTitle, createProviderMarketplaceHelp, createModrinthPanel,
  createCurseForgePanel, localModrinthProfilesHelp, localModrinthProfilesSelect,
  btnRefreshLocalModrinthProfiles, btnImportLocalModrinthProfile, localCurseForgeProfilesHelp,
  localCurseForgeProfilesSelect, btnRefreshLocalCurseForgeProfiles,
  btnImportLocalCurseForgeProfile, btnRefreshLocalPrismProfiles, btnImportLocalPrismProfile, providerArchiveActions, providerArchiveHelp,
  providerSearchInput, btnProviderSearch, providerResultsLabel, providerSearchResults,
  btnProviderImportArchive, modrinthSearchInput, btnModrinthSearch, modrinthResultsLabel,
  modrinthSearchResults, instanceContentSearchKind, instanceContentSearchInput,
  instanceContentSearchBtn, instanceContentResultsLabel, instanceContentSearchResults,
  instanceModrinthSearchInput, instanceModrinthSearchBtn, instanceModrinthResultsLabel,
  instanceModrinthSearchResults, btnPickInstanceIcon, btnClearInstanceIcon,
  btnResetInstanceIconTransform, instanceIconHint, instanceIconPreviewWrap,
  instanceIconPreviewFrame, instanceIconPreviewStatus, instanceIconPreviewImage,
  instanceIconTransformControls, instanceIconScale, instanceIconScaleValue, instanceIconOffsetX,
  instanceIconOffsetXValue, instanceIconOffsetY, instanceIconOffsetYValue, btnCreateImportNow,
  createCustomFields, createFilterReleases, createFilterSnapshots, createLoaderType,
  createLoaderVersion, createLoaderHint
, pickEl, librarySummaryCards, instanceBreadcrumbs, btnJoinPreferred, settingsPanelShell, modalTabGeneral, modalTabInstalled, modalTabDiscover, modalPanelGeneral, modalPanelInstalled, modalPanelDiscover, modalInstalledHint
} from "./ui/elements";
import { state } from "./state";
import { AppSettings, CloudSyncUiState, CloudWorldSyncItemUi, CloudWorldSyncSummaryUi, CloudWorldSyncUiState, CreateFlowStage, DerivedInstanceType, DiscoverCategoryDef, DiscoverKind, DiscoverLoaderFilter, DiscoverPlatform, DiscoverSortMode, HomeUsageEntry, InstalledDiscoverIndex, InstanceContentFilter, InstanceContentUpdateState, InstanceFilterMode, InstanceGroupMode, InstanceLaunchVisualState, InstancePageTab, InstanceSortMode, InstanceWorldsFilter, LaunchLogEntry, LauncherAuthFormResult, LauncherProfileFormResult, LibrarySurface, LogFilterMode, ModalTabId, MojangDefaultSkin, PlayitTunnelUi, PlayitUiState, RunningSnapshot, SavedSkinEntry, SettingsTabId, SkinUiSelectionState, Skinview3dModule, SponsoredBanner, SponsoredFeedAd, UpdaterUiState } from "./types";
import { uiState } from "./uiState";
import { AD_PRIVACY_URL, hasAdMeasurementConsent, loadSponsoredBannersFromFeed, maybeTrackSponsoredImpression, postLauncherAdEvent, renderConsentBannerState, renderSponsoredBannerState } from "./features/ads";
import { DISCOVER_LOADER_FILTER_SET, renderDiscoverPage, resetDiscoverPaging, runModrinthSearch, runProviderSearch, setDiscoverKind } from "./features/discover";
import { appendLog, logLinesForInstance, renderDebugLogsVisibility, renderLaunchDiagnosis, renderSessionLogs, runLaunchDiagnosis, setLogFilterMode } from "./features/logs";
import { applyActionButtonIcons, bootLauncher, forceRevealStartupShell, guarded, queueTopbarDragMove, saveUiPreferences, setGlobalActionBusy, setStartupProgress, setStatus, setView, stopTopbarDrag, syncWindowMaxButtonState } from "./features/core";
import { applyCreateFlowButtonIcons, applyInstancePreset, buildInstanceOriginPatch, closeModal, ensureFabricApiForFabricInstance, ensureRunningStatusPoll, fillCreateVersionOptions, getEffectiveRuntimeLoader, getIconPreviewLayout, getInstanceDisplayLoader, getLaunchContextInstanceId, getPersistedDisplayLoader, getPreferredInstanceId, getSelectedIconTransformPayload, getSelectedInstance, launchForInstance, openCreateInstanceModal, optimizeActiveModalInstance, quickLaunchLatestVanillaClient, refreshEditedInstanceWorkspace, refreshPresetDropdownAvailability, renderCreateFilterButtons, renderIconTransformUi, renderInstanceInstalledList, renderInstancePage, renderInstances, renderModalInstanceSyncToggle, resetSelectedIconTransform, restoreActiveModalOptimization, runInstanceModrinthContentSearch, setActiveInstanceContentMenu, setCreateFlowStage, setCreateSource, setIconPreviewSource, setInstanceContentFilter, setInstanceLaunchPending, setInstanceTab, setInstanceUploadMenuOpen, setLibrarySurface, setModalTab, updateCreateLoaderUi, updateTopbarRunningPill, withModalProgress } from "./features/instances";
import { applyNativeWindowSettings, applySettingsToDom, applyUiPreferencesFromSettings, getSettings, renderSettingsPanels, setSettings, setSettingsTab, syncUpdaterBusyBanner } from "./features/settings";
import { buildModUpdateSummary, pickAndAdd, renderCompatibilityGuidance, renderInstanceMods, renderLocalContent, runInstanceModrinthModsSearch, runTrackedInstall } from "./features/content";
import { disablePlayitAutoTunnelForInstance, findPreferredServerTarget, handleDetectedLanPort, importSelectedExternalProfile, isPlayitLanWorldClosedLog, parsePlayitLanPortFromLog, refreshExternalProfiles, renderServerEntries, resetPlayitAutoTunnelState } from "./features/multiplayer";
import { renderAccounts } from "./features/accounts";
import { renderInstanceWorldsPage, setInstanceWorldsFilter } from "./features/worldsSync";
import { trackEvent } from "./features/analytics";
import { showFeedbackDialog } from "./features/feedback";

uiState.skinview3dModulePromise = null;
applyActionButtonIcons();

// Settings nav + panels

// Modal

setButtonIcon(btnClearInstanceIcon as HTMLButtonElement | null, TRASH_ICON_PATH);
applyCreateFlowButtonIcons();

uiState.activeView = "home";
uiState.renderInstancesGeneration = 0;
uiState.renderInstancePageGeneration = 0;
uiState.renderHomeGeneration = 0;
uiState.homeDataCache = null;
uiState.instanceSortMode = "recent";
uiState.instanceGroupMode = "type";
uiState.instanceFilterMode = "all";
uiState.createFlowStage = "select";
uiState.librarySurface = "library";
uiState.selectedInstanceId = null;
uiState.selectedInstanceSnapshot = null;
uiState.lastLaunchedInstanceId = null;
uiState.selectedInstanceTab = "content";
uiState.instanceContentFilter = "all";
uiState.instanceWorldsFilter = "all";
uiState.logFilterMode = "all";
uiState.activeSettingsTab = "general";
uiState.discoverKind = "mods";
uiState.discoverPlatform = "all";
uiState.discoverSortMode = "relevance";
uiState.discoverCategory = "all";
uiState.discoverHideInstalledState = false;
uiState.discoverVersionLocked = true;
uiState.discoverLoaderLocked = true;
uiState.discoverVersionFilter = "";
uiState.discoverLoaderFilter = "";
uiState.discoverPage = 1;
uiState.discoverPageSize = 20;
uiState.activeInstanceContentMenu = null;
uiState.activeInstanceContentMenuButton = null;
uiState.cloudWorldAutoSyncInFlight = false;
uiState.activeModalTab = "general";
uiState.modalBusyDepth = 0;
uiState.globalBusyDepth = 0;
uiState.localModrinthProfilesCache = [];
uiState.localCurseForgeProfilesCache = [];
uiState.localPrismProfilesCache = [];

uiState.busy = false;
uiState.modalMode = "create";
uiState.editInstanceId = null;
uiState.editServerId = null;
uiState.launchLogBuffer = [];
uiState.startupReady = false;
uiState.startupRevealStarted = false;
uiState.startupEmergencyRevealTimer = null;
uiState.startupDeferredWorkScheduled = false;
uiState.latestDiagnosis = null;
uiState.activeContentView = null;
uiState.contentTransitionToken = 0;

uiState.updaterState = {
  status: "idle",
  currentVersion: "unknown",
  message: "Updates not checked yet.",
  updatedAt: Date.now()
};
uiState.cloudSyncState = {
  lastSyncedAt: null,
  lastStatus: "idle",
  lastError: null,
  lastRemoteRevision: null
};
uiState.cloudWorldSyncState = {
  configured: true,
  loading: false,
  error: null,
  summary: {
    currentPlan: "free",
    subscriptionTier: "free",
    planLabel: "Free",
    syncedWorldCountUsed: 0,
    syncedWorldCountLimit: 1,
    storageUsedBytes: 0,
    storageLimitBytes: 4 * 1024 * 1024 * 1024,
    perWorldSizeLimitBytes: 4 * 1024 * 1024 * 1024,
    uploadsBlocked: false,
    uploadsBlockedReason: null,
    upsellCopy: "Free: Sync 1 world up to 4 GB."
  },
  items: []
};
uiState.playitState = {
  linked: false,
  agentType: "fishbattery-launcher",
  linkedAt: null,
  preferredRegion: null,
  autoTunnelEnabled: false,
  agentRunning: false,
  activeTunnels: [],
  hasSecretKey: false,
  lastError: null
};
uiState.playitSetupCodeDraft = "";
uiState.playitTunnelNameDraft = "";
uiState.playitTunnelPortDraft = "25565";
uiState.playitTunnelModeDraft = "custom-udp";
uiState.playitAutoTunnelBusy = false;
uiState.playitAutoTunnelAttemptKey = "";
uiState.playitAutoTunnelDisableBusy = false;
uiState.cloudSyncIntervalId = null;
uiState.runningStatusPollId = null;
uiState.lastRunningSignature = "";
uiState.previouslyRunningInstanceIds = new Set<string>();
uiState.profileRenderToken = 0;
uiState.launcherSignInPromptShown = false;
uiState.preflightState = null;
uiState.hasAutoCheckedUpdates = false;
uiState.promptedUpdateVersion = null;
uiState.promptedInstallVersion = null;
uiState.accountAvatarWarmupInFlight = false;
uiState.updaterBusyIntent = null;
uiState.createSource = "custom";
uiState.createIncludeReleases = true;
uiState.createIncludeSnapshots = false;
uiState.selectedModrinthPack = null;
uiState.selectedProviderPack = null;
uiState.selectedCreateIconPath = null;
uiState.clearExistingIconOnSave = false;
uiState.selectedIconScalePct = 100;
uiState.selectedIconOffsetXPct = 0;
uiState.selectedIconOffsetYPct = 0;
uiState.iconPreviewDragging = false;
uiState.iconPreviewDragStartX = 0;
uiState.iconPreviewDragStartY = 0;
uiState.iconPreviewDragOriginX = 0;
uiState.startupEmergencyRevealTimer = window.setTimeout(() => {
  forceRevealStartupShell("Emergency startup fallback triggered before normal reveal.");
}, 3500);
uiState.iconPreviewDragOriginY = 0;
uiState.iconPreviewNaturalW = 0;
uiState.iconPreviewNaturalH = 0;
uiState.iconPreviewDragMaxShiftX = 0;
uiState.iconPreviewDragMaxShiftY = 0;
uiState.modalInstanceSyncEnabled = true;
uiState.sponsoredIndex = 0;
uiState.sponsoredBanners = [];
uiState.sponsoredCurrentLink = "";
uiState.sponsoredCurrentEntry = null;
uiState.sponsoredRotateTimer = null;
uiState.sponsoredLastImpressionId = null;

window.alert = (message?: any) => {
  void showLauncherAlert(String(message ?? ""));
};

// Render capes view.
// "Show my cape to other Fishbattery players" (on by default). Rendered immediately with the
// default and updated once the API answers, so the capes page never waits on it.
uiState.capeSharingCache = null;
uiState.blankSkinDataUrlCache = null;

if (modalTabGeneral) modalTabGeneral.onclick = () => setModalTab("general");
uiState.presetAvailabilityRequestToken = 0;

settingsTabGeneral.onclick = () => setSettingsTab("general");
settingsTabTheme.onclick = () => setSettingsTab("theme");
settingsTabInstall.onclick = () => setSettingsTab("install");
settingsTabWindow.onclick = () => setSettingsTab("window");
settingsTabJava.onclick = () => setSettingsTab("java");
settingsTabHooks.onclick = () => setSettingsTab("hooks");
settingsTabProfile.onclick = () => setSettingsTab("profile");

if (modalInstalledModsSearch) {
  modalInstalledModsSearch.oninput = () => {
    if (uiState.activeModalTab !== "installed" || !uiState.editInstanceId) return;
    void renderLocalContent(uiState.editInstanceId);
  };
}

// Update topbar running pill.
// Download progress of the launch being prepared (null when nothing is downloading).
uiState.launchDownloadProgress = null;
uiState.lastTopbarRunningCount = 0;

sidebarSponsoredCta.onclick = () => {
  const target = String(uiState.sponsoredCurrentLink || "").trim();
  if (!target) return;
  void guarded(async () => {
    const ok = await backend.externalOpen(target);
    if (!ok) {
      setStatus("Could not open sponsor link right now.");
      return;
    }
    appendLog(`[sponsored] Opened: ${target}`);
    if (hasAdMeasurementConsent() && uiState.sponsoredCurrentEntry?.id) {
      void postLauncherAdEvent("click", uiState.sponsoredCurrentEntry.id);
    }
  });
};

sidebarSponsoredUpgrade.onclick = () => {
  const upgradeUrl = "https://fishbattery.app/upgrade";
  void guarded(async () => {
    const ok = await backend.externalOpen(upgradeUrl);
    if (!ok) {
      setStatus("Could not open upgrade page right now.");
      return;
    }
    appendLog(`[sponsored] Opened upgrade page: ${upgradeUrl}`);
  });
};

consentAccept.onclick = () => {
  setSettings({ adsConsent: "granted" });
  renderConsentBannerState();
  void guarded(async () => {
    await loadSponsoredBannersFromFeed();
    await renderSponsoredBannerState();
  });
};

consentReject.onclick = () => {
  setSettings({ adsConsent: "denied" });
  renderConsentBannerState();
};

consentSettings.onclick = () => {
  void guarded(async () => {
    const ok = await backend.externalOpen(AD_PRIVACY_URL);
    if (!ok) {
      setStatus("Could not open privacy policy right now.");
      return;
    }
    appendLog(`[sponsored] Opened privacy policy: ${AD_PRIVACY_URL}`);
  });
};

// ---------------- Event wiring ----------------
// Primary nav and account interactions.
navHome.onclick = () => setView("home");
navLibrary.onclick = () => {
  setLibrarySurface("library");
  setView("library");
};
navCapes.onclick = () => setView("capes");
navPlayit.onclick = () => setView("playit");
navSettings.onclick = () => setView("settings");
navFeedback.onclick = () => void showFeedbackDialog();

accountBtn.onclick = () => accountDropdown.classList.toggle("open");
accountAdd.onclick = () =>
  guarded(async () => {
    try {
      await backend.accountsAdd();
      state.accounts = await backend.accountsList();
      await renderAccounts();
    } catch (err: any) {
      const message = formatErrorMessage(err, "Could not add account.");
      setStatus(message);
      alert(message);
    }
  });

searchInstances.oninput = () => renderInstances();
sortInstances.onchange = () => {
  uiState.instanceSortMode = (sortInstances.value || "recent") as InstanceSortMode;
  saveUiPreferences({ librarySortMode: uiState.instanceSortMode });
  void renderInstances();
};
groupInstances.onchange = () => {
  uiState.instanceGroupMode = (groupInstances.value || "type") as InstanceGroupMode;
  saveUiPreferences({ libraryGroupMode: uiState.instanceGroupMode });
  void renderInstances();
};
filterInstances.onchange = () => {
  uiState.instanceFilterMode = (filterInstances.value || "all") as InstanceFilterMode;
  saveUiPreferences({ libraryFilterMode: uiState.instanceFilterMode });
  void renderInstances();
};
instanceBackBtn.onclick = () => {
  setLibrarySurface("library");
  setView("library");
};
discoverBackBtn.onclick = () => {
  setLibrarySurface("instance");
  setView("library");
  void renderInstancePage();
};
instanceTabContent.onclick = () => {
  setInstanceTab("content");
  void renderInstancePage();
};
instanceTabWorlds.onclick = () => {
  setInstanceTab("worlds");
  void renderInstancePage();
};
instanceTabLogs.onclick = () => {
  setInstanceTab("logs");
  void renderInstancePage();
};
instanceInstalledSearch.oninput = () => {
  const inst = getSelectedInstance();
  if (!inst) return;
  void renderInstanceInstalledList(inst.id);
};
instanceWorldsSearch.oninput = () => {
  const inst = getSelectedInstance();
  if (!inst) return;
  void renderInstanceWorldsPage(inst);
};
instanceLogsSearch.oninput = () => renderSessionLogs();
instanceFilterAll.onclick = () => {
  setInstanceContentFilter("all");
  saveUiPreferences({ instanceContentFilter: uiState.instanceContentFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceInstalledList(inst.id);
};
instanceFilterMods.onclick = () => {
  setInstanceContentFilter("mods");
  saveUiPreferences({ instanceContentFilter: uiState.instanceContentFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceInstalledList(inst.id);
};
instanceFilterResourcepacks.onclick = () => {
  setInstanceContentFilter("resourcepacks");
  saveUiPreferences({ instanceContentFilter: uiState.instanceContentFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceInstalledList(inst.id);
};
instanceFilterShaderpacks.onclick = () => {
  setInstanceContentFilter("shaderpacks");
  saveUiPreferences({ instanceContentFilter: uiState.instanceContentFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceInstalledList(inst.id);
};
instanceFilterUpdates.onclick = () => {
  setInstanceContentFilter("updates");
  saveUiPreferences({ instanceContentFilter: uiState.instanceContentFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceInstalledList(inst.id);
};
instanceWorldsFilterAll.onclick = () => {
  setInstanceWorldsFilter("all");
  saveUiPreferences({ instanceWorldsFilter: uiState.instanceWorldsFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceWorldsPage(inst);
};
instanceWorldsFilterSingle.onclick = () => {
  setInstanceWorldsFilter("singleplayer");
  saveUiPreferences({ instanceWorldsFilter: uiState.instanceWorldsFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceWorldsPage(inst);
};
instanceWorldsFilterServers.onclick = () => {
  setInstanceWorldsFilter("servers");
  saveUiPreferences({ instanceWorldsFilter: uiState.instanceWorldsFilter });
  const inst = getSelectedInstance();
  if (inst) void renderInstanceWorldsPage(inst);
};
instanceLogLevelAll.onclick = () => {
  setLogFilterMode("all");
  saveUiPreferences({ logFilterMode: uiState.logFilterMode });
  renderSessionLogs();
};
instanceLogLevelInfo.onclick = () => {
  setLogFilterMode("info");
  saveUiPreferences({ logFilterMode: uiState.logFilterMode });
  renderSessionLogs();
};
instanceLogLevelWarn.onclick = () => {
  setLogFilterMode("warn");
  saveUiPreferences({ logFilterMode: uiState.logFilterMode });
  renderSessionLogs();
};
instanceLogLevelError.onclick = () => {
  setLogFilterMode("error");
  saveUiPreferences({ logFilterMode: uiState.logFilterMode });
  renderSessionLogs();
};
instanceLogLevelDebug.onclick = () => {
  setLogFilterMode("debug");
  saveUiPreferences({ logFilterMode: uiState.logFilterMode });
  renderSessionLogs();
};
discoverKindMods.onclick = () => {
  setDiscoverKind("mods");
  saveUiPreferences({ discoverKind: uiState.discoverKind, discoverCategory: uiState.discoverCategory });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverKindResourcepacks.onclick = () => {
  setDiscoverKind("resourcepacks");
  uiState.discoverPlatform = "modrinth";
  saveUiPreferences({ discoverKind: uiState.discoverKind, discoverPlatform: uiState.discoverPlatform, discoverCategory: uiState.discoverCategory });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverKindShaderpacks.onclick = () => {
  setDiscoverKind("shaderpacks");
  uiState.discoverPlatform = "modrinth";
  saveUiPreferences({ discoverKind: uiState.discoverKind, discoverPlatform: uiState.discoverPlatform, discoverCategory: uiState.discoverCategory });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverPlatformSelect.onchange = () => {
  uiState.discoverPlatform = (discoverPlatformSelect.value || "all") as DiscoverPlatform;
  saveUiPreferences({ discoverPlatform: uiState.discoverPlatform });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverSearchInput.onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverSearchInput.oninput = () => {
  window.clearTimeout((discoverSearchInput as any)._debounceTimer);
  (discoverSearchInput as any)._debounceTimer = window.setTimeout(() => {
    resetDiscoverPaging();
    void renderDiscoverPage();
  }, 180);
};
discoverSortSelect.onchange = () => {
  uiState.discoverSortMode = (discoverSortSelect.value || "relevance") as DiscoverSortMode;
  saveUiPreferences({ discoverSortMode: uiState.discoverSortMode });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverPageSizeSelect.onchange = () => {
  uiState.discoverPageSize = Math.max(20, Math.min(30, Number(discoverPageSizeSelect.value || 20))) || 20;
  saveUiPreferences({ discoverPageSize: uiState.discoverPageSize });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverHideInstalled.onchange = () => {
  uiState.discoverHideInstalledState = discoverHideInstalled.checked;
  saveUiPreferences({ discoverHideInstalled: uiState.discoverHideInstalledState });
  void renderDiscoverPage();
};
discoverVersionSelect.onchange = () => {
  uiState.discoverVersionFilter = String(discoverVersionSelect.value || "");
  saveUiPreferences({ discoverVersionFilter: uiState.discoverVersionFilter });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
discoverLoaderSelect.onchange = () => {
  uiState.discoverLoaderFilter = DISCOVER_LOADER_FILTER_SET.has(discoverLoaderSelect.value as DiscoverLoaderFilter)
    ? (discoverLoaderSelect.value as DiscoverLoaderFilter)
    : "";
  saveUiPreferences({ discoverLoaderFilter: uiState.discoverLoaderFilter });
  resetDiscoverPaging();
  void renderDiscoverPage();
};
instanceRefreshWorldsBtn.onclick = () => {
  const inst = getSelectedInstance();
  if (!inst) return;
  void guarded(async () => {
    await backend.serversRefreshStatus(inst.id, true);
    await renderInstanceWorldsPage(inst);
  });
};
instanceAddServerBtn.onclick = () => {
  const inst = getSelectedInstance();
  if (!inst) return;
  void guarded(async () => {
    const name = await showLauncherPrompt("Server name", "", "Add saved server");
    if (!name) return;
    const address = await showLauncherPrompt("Server address", "", "Add saved server");
    if (!address) return;
    await backend.serversUpsert(inst.id, {
      name: name.trim(),
      address: address.trim()
    });
    await renderInstanceWorldsPage(inst);
  });
};
// Create modal filters never allow both release/snapshot toggles to be off.
createFilterReleases.onclick = () => {
  uiState.createIncludeReleases = !uiState.createIncludeReleases;
  if (!uiState.createIncludeReleases && !uiState.createIncludeSnapshots) uiState.createIncludeSnapshots = true;
  renderCreateFilterButtons();
  fillCreateVersionOptions();
  void refreshPresetDropdownAvailability(
    instancePreset.value || "none",
    (createLoaderType.value || "fabric") as LoaderKind,
    newVersion.value || ""
  );
};
createFilterSnapshots.onclick = () => {
  uiState.createIncludeSnapshots = !uiState.createIncludeSnapshots;
  if (!uiState.createIncludeReleases && !uiState.createIncludeSnapshots) uiState.createIncludeReleases = true;
  renderCreateFilterButtons();
  fillCreateVersionOptions();
  void refreshPresetDropdownAvailability(
    instancePreset.value || "none",
    (createLoaderType.value || "fabric") as LoaderKind,
    newVersion.value || ""
  );
};
createLoaderType.onchange = () => {
  // Loader selection drives both loader-version input affordance and preset availability.
  updateCreateLoaderUi();
  void refreshPresetDropdownAvailability(
    instancePreset.value || "none",
    (createLoaderType.value || "fabric") as LoaderKind,
    newVersion.value || ""
  );
};
newVersion.onchange = () => {
  void refreshPresetDropdownAvailability(
    instancePreset.value || "none",
    (createLoaderType.value || "fabric") as LoaderKind,
    newVersion.value || ""
  );
};
instanceSyncEnabled.onclick = () => {
  uiState.modalInstanceSyncEnabled = !uiState.modalInstanceSyncEnabled;
  renderModalInstanceSyncToggle();
};
createSourceCustom.onclick = () => setCreateSource("custom");
createSourceImport.onclick = () => setCreateSource("import");
createSourceModrinth.onclick = () => setCreateSource("modrinth");
createSourceCurseForge.onclick = () => setCreateSource("curseforge");
createSourceTechnic.onclick = () => setCreateSource("technic");
createSourceATLauncher.onclick = () => setCreateSource("atlauncher");
createSourceFTB.onclick = () => setCreateSource("ftb");
createEntryCustom.onclick = () => {
  setCreateSource("custom");
  setCreateFlowStage("details");
};
createEntryModpack.onclick = () => {
  setCreateSource("modrinth");
  setCreateFlowStage("details");
};
createEntryImport.onclick = () => {
  setCreateSource("import");
  setCreateFlowStage("details");
};
btnCreateFlowBack.onclick = () => setCreateFlowStage("select");
btnModrinthSearch.onclick = () =>
  guarded(async () => {
    await runModrinthSearch();
  });
modrinthSearchInput.onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  void guarded(async () => runModrinthSearch());
};
instanceModrinthSearchBtn.onclick = () =>
  guarded(async () => {
    await runInstanceModrinthModsSearch(uiState.editInstanceId);
  });
instanceModrinthSearchInput.onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  void guarded(async () => runInstanceModrinthModsSearch(uiState.editInstanceId));
};
instanceContentSearchBtn.onclick = () =>
  guarded(async () => {
    await runInstanceModrinthContentSearch(uiState.editInstanceId);
  });
instanceContentSearchInput.onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  void guarded(async () => runInstanceModrinthContentSearch(uiState.editInstanceId));
};
instanceContentSearchKind.onchange = () =>
  void guarded(async () => {
    await runInstanceModrinthContentSearch(uiState.editInstanceId);
  });
btnProviderSearch.onclick = () =>
  guarded(async () => {
    await runProviderSearch();
  });
providerSearchInput.onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  void guarded(async () => runProviderSearch());
};
btnCreateImportNow.onclick = () =>
  guarded(async () => {
    await withModalProgress("Importing modpack", "Selecting archive...", async (update) => {
      // Fast-path import button in create modal.
      const res = await backend.instancesImport();
      if (!res.ok || res.canceled) return;
      trackEvent("modpack_install", { source: "archive", loader: String(res.instance?.loader || "") });
      if (res.instance?.id && res.instance?.mcVersion && res.instance?.loader) {
        update?.("Preparing loader/runtime...");
        await ensureFabricApiForFabricInstance(res.instance.id, res.instance.mcVersion, res.instance.loader as LoaderKind);
      }
      if (res.instance?.id) {
        await backend.instancesUpdate(res.instance.id, buildInstanceOriginPatch("imported", "archive", "Imported archive"));
      }
      if (uiState.selectedCreateIconPath && res.instance?.id) {
        update?.("Applying icon...");
        try {
          await backend.instancesSetIconFromFile(res.instance.id, uiState.selectedCreateIconPath, getSelectedIconTransformPayload());
        } catch (err: any) {
          appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
        }
      }
      update?.("Refreshing library...");
      state.instances = await backend.instancesList();
      await renderInstances();
      appendLog(`[instance] Imported "${res.instance?.name ?? "instance"}"`);
      closeModal();
    });
  });
btnProviderImportArchive.onclick = () =>
  guarded(async () => {
    // Provider archive import path (CurseForge/Technic/ATLauncher/FTB).
    const provider =
      uiState.createSource === "curseforge" || uiState.createSource === "technic" || uiState.createSource === "atlauncher" || uiState.createSource === "ftb"
        ? uiState.createSource
        : "auto";
    const res = await backend.packArchiveImport({
      provider,
      defaults: {
        name: newName.value?.trim() || undefined,
        mcVersion: newVersion.value || undefined,
        accountId: instanceAccount.value || null,
        memoryMb: Number(newMem.value || 6144)
      }
    });
    if (!res.ok || res.canceled) return;
    trackEvent("modpack_install", { source: provider, loader: String(res.result?.instance?.loader || "") });
    if (res.result?.instance?.id) {
      await backend.instancesUpdate(
        res.result.instance.id,
        buildInstanceOriginPatch(
          provider === "auto" ? "imported" : "modpack",
          provider === "auto" ? "archive" : provider,
          provider === "auto" ? "Imported archive" : titleCaseWords(provider)
        )
      );
      // Prefer user-selected icon override; fallback to provider icon/fallback badge.
      if (uiState.selectedCreateIconPath) {
        try {
          await backend.instancesSetIconFromFile(
            res.result.instance.id,
            uiState.selectedCreateIconPath,
            getSelectedIconTransformPayload()
          );
        } catch (err: any) {
          appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
        }
      } else if (uiState.selectedProviderPack?.iconUrl) {
        try {
          await backend.instancesSetIconFromUrl(res.result.instance.id, uiState.selectedProviderPack.iconUrl);
        } catch {
          await backend.instancesSetIconFallback(res.result.instance.id, uiState.selectedProviderPack.name || "Pack", "blue");
        }
      } else {
        await backend.instancesSetIconFallback(
          res.result.instance.id,
          uiState.selectedProviderPack?.name || res.result.instance?.name || "Pack",
          "blue"
        );
      }
    }
    state.instances = await backend.instancesList();
    await renderInstances();
    appendLog(
      `[pack-import] ${provider} -> ${res.result.detectedFormat}: "${res.result.instance?.name}" (${(res.result.notes || []).join(" | ")})`
    );
    closeModal();
  });

btnRefreshLocalModrinthProfiles.onclick = () =>
  guarded(async () => {
    await refreshExternalProfiles("modrinth");
  });

btnRefreshLocalCurseForgeProfiles.onclick = () =>
  guarded(async () => {
    await refreshExternalProfiles("curseforge");
  });

btnImportLocalModrinthProfile.onclick = () =>
  guarded(async () => {
    await importSelectedExternalProfile("modrinth");
  });

btnImportLocalCurseForgeProfile.onclick = () =>
  guarded(async () => {
    await importSelectedExternalProfile("curseforge");
  });

btnRefreshLocalPrismProfiles.onclick = () =>
  guarded(async () => {
    await refreshExternalProfiles("prism");
  });

btnImportLocalPrismProfile.onclick = () =>
  guarded(async () => {
    await importSelectedExternalProfile("prism");
  });
btnImportInstanceArchiveIntoCurrent.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId) return;
    await withModalProgress("Importing into instance", "Selecting archive...", async (update) => {
      const res = await backend.instancesImportInto(uiState.editInstanceId);
      if (!res.ok || res.canceled) return;
      update?.("Refreshing current instance...");
      await refreshEditedInstanceWorkspace("installed");
      if (res.importKind === "pack") {
        appendLog(
          `[pack-import] Applied ${res.detectedFormat ?? "archive"} archive into "${res.instance?.name ?? "instance"}".`
        );
      } else {
        appendLog(`[instance-import] Merged "${res.instance?.name ?? "instance export"}" into current instance.`);
      }
      if (res.lockfileApplied) {
        appendLog(
          `[lockfile] Applied during merge: ${res.lockfileResult?.appliedMods ?? 0} mods, ${res.lockfileResult?.appliedPacks ?? 0} packs.`
        );
      }
    });
  });
btnImportPackArchiveIntoCurrent.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId) return;
    await withModalProgress("Applying pack archive", "Selecting archive...", async (update) => {
      const res = await backend.packArchiveApplyToInstance(uiState.editInstanceId, { provider: "auto" });
      if (!res.ok || res.canceled) return;
      update?.("Refreshing current instance...");
      await refreshEditedInstanceWorkspace("installed");
      appendLog(
        `[pack-import] Applied ${res.result.detectedFormat} archive into "${res.result.instance?.name ?? "instance"}" (${(res.result.notes || []).join(" | ")})`
      );
    });
  });
btnPickInstanceIcon.onclick = () =>
  guarded(async () => {
    const picked = await backend.instancesPickIcon();
    if (!picked) return;
    uiState.selectedCreateIconPath = picked;
    uiState.clearExistingIconOnSave = false;
    instanceIconHint.textContent = "Custom icon selected.";
    setIconPreviewSource(uiState.selectedCreateIconPath);
  });
btnClearInstanceIcon.onclick = () => {
  uiState.selectedCreateIconPath = null;
  uiState.clearExistingIconOnSave = true;
  instanceIconHint.textContent = "Icon will be cleared on save.";
  setIconPreviewSource(null);
};
btnResetInstanceIconTransform.onclick = () => {
  resetSelectedIconTransform();
};
instanceIconScale.oninput = () => {
  uiState.selectedIconScalePct = Number(instanceIconScale.value || 100);
  renderIconTransformUi();
};
instanceIconOffsetX.oninput = () => {
  uiState.selectedIconOffsetXPct = Number(instanceIconOffsetX.value || 0);
  renderIconTransformUi();
};
instanceIconOffsetY.oninput = () => {
  uiState.selectedIconOffsetYPct = Number(instanceIconOffsetY.value || 0);
  renderIconTransformUi();
};
instanceIconPreviewFrame.onmousedown = (ev: MouseEvent) => {
  if (!uiState.selectedCreateIconPath || ev.button !== 0) return;
  uiState.iconPreviewDragging = true;
  uiState.iconPreviewDragStartX = ev.clientX;
  uiState.iconPreviewDragStartY = ev.clientY;
  uiState.iconPreviewDragOriginX = uiState.selectedIconOffsetXPct;
  uiState.iconPreviewDragOriginY = uiState.selectedIconOffsetYPct;
  const layout = getIconPreviewLayout();
  uiState.iconPreviewDragMaxShiftX = layout.maxShiftX;
  uiState.iconPreviewDragMaxShiftY = layout.maxShiftY;
  (instanceIconPreviewFrame as HTMLElement).style.cursor = "grabbing";
  ev.preventDefault();
};
window.addEventListener("mousemove", (ev) => {
  if (!uiState.iconPreviewDragging) return;
  // Convert drag delta into percentage offsets so transform is resolution-independent.
  const dx = ev.clientX - uiState.iconPreviewDragStartX;
  const dy = ev.clientY - uiState.iconPreviewDragStartY;
  const nextX =
    uiState.iconPreviewDragMaxShiftX > 0
      ? uiState.iconPreviewDragOriginX + (dx / uiState.iconPreviewDragMaxShiftX) * 100
      : uiState.iconPreviewDragOriginX;
  const nextY =
    uiState.iconPreviewDragMaxShiftY > 0
      ? uiState.iconPreviewDragOriginY + (dy / uiState.iconPreviewDragMaxShiftY) * 100
      : uiState.iconPreviewDragOriginY;
  uiState.selectedIconOffsetXPct = Math.max(-100, Math.min(100, Math.round(nextX)));
  uiState.selectedIconOffsetYPct = Math.max(-100, Math.min(100, Math.round(nextY)));
  renderIconTransformUi();
});
window.addEventListener("mouseup", () => {
  if (!uiState.iconPreviewDragging) return;
  uiState.iconPreviewDragging = false;
  (instanceIconPreviewFrame as HTMLElement).style.cursor = "grab";
});
instanceIconPreviewFrame.onwheel = (ev: WheelEvent) => {
  if (!uiState.selectedCreateIconPath) return;
  // Zoom in/out preview to compose icon crop before save.
  ev.preventDefault();
  const delta = ev.deltaY < 0 ? 4 : -4;
  uiState.selectedIconScalePct = Math.max(50, Math.min(250, uiState.selectedIconScalePct + delta));
  renderIconTransformUi();
};

btnCreate.onclick = async () => {
  await openCreateInstanceModal("custom", "select");
};

btnImport.onclick = () =>
  guarded(async () => {
    await openCreateInstanceModal("import", "details");
  });

btnQuickLaunchLatestVanilla.onclick = () =>
  guarded(async () => {
    await quickLaunchLatestVanillaClient();
  });

modalClose.onclick = closeModal;
modalCancel.onclick = closeModal;

modalCreate.onclick = () =>
  guarded(async () => {
    if (uiState.modalMode === "create") {
      // Source-specific create flow.
      if (uiState.createSource === "import") {
        await withModalProgress("Importing modpack", "Selecting archive...", async (update) => {
          const res = await backend.instancesImport();
          if (!res.ok || res.canceled) return;
          trackEvent("modpack_install", { source: "archive", loader: String(res.instance?.loader || "") });
          if (res.instance?.id && res.instance?.mcVersion && res.instance?.loader) {
            update?.("Preparing loader/runtime...");
            await ensureFabricApiForFabricInstance(res.instance.id, res.instance.mcVersion, res.instance.loader as LoaderKind);
          }
          if (res.instance?.id) {
            await backend.instancesUpdate(res.instance.id, buildInstanceOriginPatch("imported", "archive", "Imported archive"));
          }
          if (uiState.selectedCreateIconPath && res.instance?.id) {
            update?.("Applying icon...");
            try {
              await backend.instancesSetIconFromFile(
                res.instance.id,
                uiState.selectedCreateIconPath,
                getSelectedIconTransformPayload()
              );
            } catch (err: any) {
              appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
            }
          }
          update?.("Refreshing library...");
          state.instances = await backend.instancesList();
          await renderInstances();
          appendLog(`[instance] Imported "${res.instance?.name ?? "instance"}"`);
          closeModal();
        });
        return;
      }

      if (
        uiState.createSource === "modrinth" ||
        uiState.createSource === "curseforge" ||
        uiState.createSource === "technic" ||
        uiState.createSource === "atlauncher" ||
        uiState.createSource === "ftb"
      ) {
        if (uiState.createSource !== "modrinth") {
          if (!uiState.selectedProviderPack?.id) {
            alert("Select a pack from search results first.");
            return;
          }
          if (uiState.createSource === "technic") {
            alert(
              `${uiState.createSource.toUpperCase()} direct install is not available in this build.\nUse "Import pack archive" below to install from a local provider export.`
            );
            return;
          }
          closeModal();
          const installed = await runTrackedInstall(
            `Installing ${uiState.selectedProviderPack.name}`,
            async (update) => {
              update("Creating instance");
              const installed = await backend.providerPacksInstall(uiState.createSource, uiState.selectedProviderPack.id, {
                name: newName.value?.trim() || undefined,
                accountId: instanceAccount.value || null,
                memoryMb: Number(newMem.value || 6144)
              });
              if (installed?.instance?.id && installed.instance?.mcVersion && installed.instance?.loader) {
                update("Preparing loader/runtime");
                await ensureFabricApiForFabricInstance(
                  installed.instance.id,
                  installed.instance.mcVersion,
                  installed.instance.loader as LoaderKind
                );
              }
              if (installed?.instance?.id) {
                trackEvent("modpack_install", { source: String(uiState.createSource), loader: String(installed.instance?.loader || "") });
                await backend.instancesUpdate(
                  installed.instance.id,
                  buildInstanceOriginPatch("modpack", uiState.createSource, titleCaseWords(uiState.createSource))
                );
                update("Applying icon");
                if (uiState.selectedCreateIconPath) {
                  try {
                    await backend.instancesSetIconFromFile(
                      installed.instance.id,
                      uiState.selectedCreateIconPath,
                      getSelectedIconTransformPayload()
                    );
                  } catch (err: any) {
                    appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
                  }
                } else if (uiState.selectedProviderPack?.iconUrl) {
                  try {
                    await backend.instancesSetIconFromUrl(installed.instance.id, uiState.selectedProviderPack.iconUrl);
                  } catch {
                    await backend.instancesSetIconFallback(installed.instance.id, uiState.selectedProviderPack.name || "Pack", "blue");
                  }
                } else {
                  await backend.instancesSetIconFallback(installed.instance.id, uiState.selectedProviderPack.name || "Pack", "blue");
                }
              }
              update("Refreshing library");
              return installed;
            }
          );
          state.instances = await backend.instancesList();
          await renderInstances();
          appendLog(`[provider] Installed ${uiState.createSource} pack "${installed.instance?.name}" (${(installed.notes || []).join(" | ")})`);
          return;
        }
        // Modrinth catalog install flow.
        if (!uiState.selectedModrinthPack) {
          alert("Select a Modrinth pack first.");
          return;
        }
        closeModal();
        const res = await runTrackedInstall(
          `Installing ${uiState.selectedModrinthPack.title}`,
          async (update) => {
            update("Creating instance");
            const res = await backend.modrinthPacksInstall({
              projectId: uiState.selectedModrinthPack.projectId,
              versionId: uiState.selectedModrinthPack.latestVersionId || undefined,
              nameOverride: newName.value?.trim() || uiState.selectedModrinthPack.title,
              accountId: instanceAccount.value || null,
              memoryMb: Number(newMem.value || 6144)
            });
            if (res.instance?.id && res.instance?.mcVersion && res.instance?.loader) {
              update("Preparing loader/runtime");
              await ensureFabricApiForFabricInstance(res.instance.id, res.instance.mcVersion, res.instance.loader as LoaderKind);
            }
            if (res.instance?.id) {
              trackEvent("modpack_install", { source: "modrinth", loader: String(res.instance?.loader || "") });
              await backend.instancesUpdate(res.instance.id, buildInstanceOriginPatch("modpack", "modrinth", "Modrinth"));
              update("Applying icon");
              if (uiState.selectedCreateIconPath) {
                try {
                  await backend.instancesSetIconFromFile(
                    res.instance.id,
                    uiState.selectedCreateIconPath,
                    getSelectedIconTransformPayload()
                  );
                } catch (err: any) {
                  appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
                }
              } else if (uiState.selectedModrinthPack.iconUrl) {
                try {
                  await backend.instancesSetIconFromUrl(res.instance.id, uiState.selectedModrinthPack.iconUrl);
                } catch (err: any) {
                  appendLog(`[icon] Failed downloading pack icon: ${String(err?.message ?? err)}`);
                  await backend.instancesSetIconFallback(res.instance.id, uiState.selectedModrinthPack.title, "blue");
                }
              } else {
                await backend.instancesSetIconFallback(res.instance.id, uiState.selectedModrinthPack.title, "blue");
              }
            }
            update("Refreshing library");
            return res;
          }
        );
        state.instances = await backend.instancesList();
        await renderInstances();
        appendLog(
          `[modrinth] Installed "${uiState.selectedModrinthPack.title}" as "${res.instance?.name}" (${res.version?.versionNumber ?? "latest"}).`
        );
        return;
      }

      await withModalProgress("Creating instance", "Preparing configuration...", async (update) => {
        const id = crypto.randomUUID();
        const mcVersion = newVersion.value;
        const loaderChoice = String(createLoaderType.value || "fabric");
        const loader = getEffectiveRuntimeLoader(loaderChoice);
        const displayLoader = getPersistedDisplayLoader(loaderChoice);
        const selectedPreset = (instancePreset.value || "none") as InstancePresetId;
        const presetModrinthPackProject =
          selectedPreset !== "none"
            ? PRESET_MODRINTH_PACK_PROJECTS[selectedPreset as Exclude<InstancePresetId, "none">]
            : undefined;

        if (!mcVersion) {
          alert("Select a Minecraft version first.");
          return;
        }
        if (!["vanilla", "fabric", "quilt", "forge", "neoforge"].includes(loaderChoice)) {
          alert(`Unsupported loader: ${loaderChoice}`);
          return;
        }
        if (presetModrinthPackProject) {
          closeModal();
          const presetMeta = selectedPreset !== "none" ? INSTANCE_PRESETS[selectedPreset as Exclude<InstancePresetId, "none">] : null;
          const presetLabel = presetMeta?.name || selectedPreset;
          const res = await runTrackedInstall(
            `Installing ${presetLabel}`,
            async (update) => {
              update("Creating instance from Modrinth preset pack");
              const created = await backend.modrinthPacksInstall({
                projectId: presetModrinthPackProject,
                mcVersion,
                loader: loader as "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
                requireCompatibility: true,
                nameOverride: newName.value?.trim() || presetLabel,
                accountId: instanceAccount.value || null,
                memoryMb: Number(newMem.value || 4096)
              });
              if (created.instance?.id) {
                trackEvent("instance_create", { loader: String(loader), mc_version: String(mcVersion), source: "preset" });
                await backend.instancesUpdate(created.instance.id, {
                  ...buildInstanceOriginPatch("custom", "fishbattery", "Fishbattery preset"),
                  accountId: instanceAccount.value || null,
                  memoryMb: Number(newMem.value || 4096),
                  instancePreset: selectedPreset,
                  syncEnabled: uiState.modalInstanceSyncEnabled,
                  displayLoader: displayLoader
                });
              }
              if (created.instance?.id && created.instance?.mcVersion && created.instance?.loader) {
                update("Preparing loader/runtime");
                await ensureFabricApiForFabricInstance(
                  created.instance.id,
                  created.instance.mcVersion,
                  created.instance.loader as LoaderKind
                );
              }
              if (created.instance?.id) {
                update("Applying icon");
                if (uiState.selectedCreateIconPath) {
                  try {
                    await backend.instancesSetIconFromFile(
                      created.instance.id,
                      uiState.selectedCreateIconPath,
                      getSelectedIconTransformPayload()
                    );
                  } catch (err: any) {
                    appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
                  }
                } else {
                  await backend.instancesSetIconFallback(created.instance.id, presetLabel, "green");
                }
              }
              update("Refreshing library");
              return created;
            }
          );
          state.instances = await backend.instancesList();
          await renderInstances();
          appendLog(
            `[preset] Installed "${presetLabel}" from Modrinth project "${presetModrinthPackProject}" as "${res.instance?.name ?? "instance"}".`
          );
          return;
        }

        const cfg = {
          id,
          name: newName.value?.trim() || "New Instance",
          mcVersion,
          loader: loader as "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
          displayLoader: displayLoader,
          fabricLoaderVersion: undefined as string | undefined,
          quiltLoaderVersion: undefined as string | undefined,
          forgeVersion: undefined as string | undefined,
          neoforgeVersion: undefined as string | undefined,
          memoryMb: Number(newMem.value || 4096),
          accountId: instanceAccount.value || null,
          instancePreset: selectedPreset,
          syncEnabled: uiState.modalInstanceSyncEnabled,
          ...buildInstanceOriginPatch("custom", "fishbattery", "Fishbattery")
        };

        if (loader !== "vanilla") {
          update?.(`Resolving ${loader} loader...`);
          setStatus(`Resolving ${loader} loader...`);
          const resolved = (createLoaderVersion.value || "").trim() || (await backend.loaderPickVersion(loader as any, mcVersion)) || "";
          if (loader === "fabric") cfg.fabricLoaderVersion = resolved;
          if (loader === "quilt") cfg.quiltLoaderVersion = resolved;
          if (loader === "forge") cfg.forgeVersion = resolved;
          if (loader === "neoforge") cfg.neoforgeVersion = resolved;
        }

        update?.("Creating instance files...");
        setStatus("Creating instance...");
        await backend.instancesCreate(cfg);
        trackEvent("instance_create", { loader: String(loader), mc_version: String(mcVersion), source: "custom" });

        if (uiState.selectedCreateIconPath) {
          update?.("Applying icon...");
          try {
            await backend.instancesSetIconFromFile(id, uiState.selectedCreateIconPath, getSelectedIconTransformPayload());
          } catch (err: any) {
            appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
          }
        } else {
          await backend.instancesSetIconFallback(id, cfg.name || "Instance", "green");
        }

        update?.(`Preparing ${loader} runtime...`);
        setStatus(`Preparing ${loader}...`);
        await backend.loaderInstall(
          id,
          mcVersion,
          loader as any,
          loader === "fabric"
            ? cfg.fabricLoaderVersion
            : loader === "quilt"
              ? cfg.quiltLoaderVersion
              : loader === "forge"
                ? cfg.forgeVersion
                : loader === "neoforge"
                  ? cfg.neoforgeVersion
                  : undefined
        );
        await ensureFabricApiForFabricInstance(id, mcVersion, loader as LoaderKind);

        if (selectedPreset !== "none") {
          update?.("Applying preset...");
          await applyInstancePreset(id, mcVersion, loader as LoaderKind, selectedPreset);
        }

        update?.("Refreshing library...");
        setStatus("");
        state.instances = await backend.instancesList();
        await renderInstances();
        closeModal();
      });
      return;
    }

    if (uiState.modalMode === "edit" && uiState.editInstanceId) {
      // Existing instance edit flow.
      await withModalProgress("Saving instance", "Writing instance settings...", async (update) => {
        const selectedPreset = (instancePreset.value || "none") as InstancePresetId;
        const inst = (state.instances?.instances ?? []).find((x: any) => x.id === uiState.editInstanceId) ?? null;
        const nextLoaderChoice = String(createLoaderType.value || getInstanceDisplayLoader(inst) || "fabric");
        if (!["vanilla", "fabric", "quilt", "forge", "neoforge"].includes(nextLoaderChoice)) {
          alert(`Unsupported loader: ${nextLoaderChoice}`);
          return;
        }
        const nextLoader = getEffectiveRuntimeLoader(nextLoaderChoice);
        const nextDisplayLoader = getPersistedDisplayLoader(nextLoaderChoice);
        const nextVersion = newVersion.value || inst?.mcVersion;
        if (!nextVersion) {
          alert("Select a Minecraft version first.");
          return;
        }

        let nextFabricLoaderVersion: string | undefined = undefined;
        let nextQuiltLoaderVersion: string | undefined = undefined;
        let nextForgeVersion: string | undefined = undefined;
        let nextNeoForgeVersion: string | undefined = undefined;
        if (nextLoader !== "vanilla") {
          update?.(`Resolving ${nextLoader} loader...`);
          const resolved = (createLoaderVersion.value || "").trim() || (await backend.loaderPickVersion(nextLoader as any, nextVersion)) || "";
          if (nextLoader === "fabric") nextFabricLoaderVersion = resolved;
          if (nextLoader === "quilt") nextQuiltLoaderVersion = resolved;
          if (nextLoader === "forge") nextForgeVersion = resolved;
          if (nextLoader === "neoforge") nextNeoForgeVersion = resolved;
        }

        await backend.instancesUpdate(uiState.editInstanceId, {
          name: newName.value?.trim() || "Instance",
          mcVersion: nextVersion,
          loader: nextLoader,
          displayLoader: nextDisplayLoader,
          fabricLoaderVersion: nextFabricLoaderVersion,
          quiltLoaderVersion: nextQuiltLoaderVersion,
          forgeVersion: nextForgeVersion,
          neoforgeVersion: nextNeoForgeVersion,
          memoryMb: Number(newMem.value || 4096),
          accountId: instanceAccount.value || null,
          instancePreset: selectedPreset,
          syncEnabled: uiState.modalInstanceSyncEnabled
        });

        if (uiState.selectedCreateIconPath) {
          update?.("Applying icon...");
          try {
            await backend.instancesSetIconFromFile(
              uiState.editInstanceId,
              uiState.selectedCreateIconPath,
              getSelectedIconTransformPayload()
            );
          } catch (err: any) {
            appendLog(`[icon] Failed applying selected icon: ${String(err?.message ?? err)}`);
          }
        } else if (uiState.clearExistingIconOnSave) {
          await backend.instancesClearIcon(uiState.editInstanceId);
        }

        update?.(`Preparing ${nextLoader} runtime...`);
        setStatus(`Preparing ${nextLoader}...`);
        await backend.loaderInstall(
          uiState.editInstanceId,
          nextVersion,
          nextLoader as any,
          nextLoader === "fabric"
            ? nextFabricLoaderVersion
            : nextLoader === "quilt"
              ? nextQuiltLoaderVersion
              : nextLoader === "forge"
                ? nextForgeVersion
                : nextLoader === "neoforge"
                  ? nextNeoForgeVersion
                  : undefined
        );
        await ensureFabricApiForFabricInstance(uiState.editInstanceId, nextVersion, nextLoader as LoaderKind);

        if (inst && selectedPreset !== "none") {
          update?.("Applying preset...");
          await applyInstancePreset(uiState.editInstanceId, nextVersion, nextLoader as LoaderKind, selectedPreset);
        }
        update?.("Refreshing library...");
        setStatus("");
        state.instances = await backend.instancesList();
        await renderInstances();
        closeModal();
      });
    }
  });

btnJoinPreferred?.addEventListener("click", () =>
  guarded(async () => {
    const target = await findPreferredServerTarget();
    if (!target) {
      alert("No preferred server configured on any instance yet.");
      return;
    }

    await launchForInstance(target.instance, String(target.server.address || "").trim());
  })
);

btnClearLogs.onclick = () => {
  // Clear the open instance's log (everything when no instance is open).
  uiState.launchLogBuffer = uiState.selectedInstanceId
    ? uiState.launchLogBuffer.filter((entry) => entry.instanceId !== null && entry.instanceId !== uiState.selectedInstanceId)
    : [];
  renderLaunchDiagnosis(null);
  setStatus("");
  renderSessionLogs();
};
btnAnalyzeLogs.onclick = () =>
  guarded(async () => {
    const targetInstanceId = getPreferredInstanceId();
    await runLaunchDiagnosis(targetInstanceId);
  });

btnApplyDiagnosisFix.onclick = () =>
  guarded(async () => {
    const active = getPreferredInstanceId();
    if (!active || !uiState.latestDiagnosis?.fixAction || uiState.latestDiagnosis.fixAction === "none") return;
    const result = await backend.launchApplyFix(active, uiState.latestDiagnosis.fixAction);
    appendLog(`[diagnostics] ${result.message}`);
    await runLaunchDiagnosis(active);
  });

btnCopyDiagnosisReport.onclick = () =>
  guarded(async () => {
    const active = getPreferredInstanceId();
    const diag = uiState.latestDiagnosis;
    const lines = logLinesForInstance(uiState.selectedInstanceId).slice(-120);
    const report = [
      "# Fishbattery Diagnostic Report",
      `Generated: ${new Date().toISOString()}`,
      `Instance: ${String(active || "none")}`,
      `Diagnosis code: ${String(diag?.code || "none")}`,
      `Severity: ${String(diag?.severity || "unknown")}`,
      `Summary: ${String(diag?.summary || "No diagnosis available")}`,
      `Fix action: ${String(diag?.fixAction || "none")}`,
      "",
      "## Details",
      ...((diag?.details || []).map((x: string) => `- ${x}`) || []),
      "",
      "## Recommended Actions",
      ...((diag?.recommendedActions || []).map((x: string) => `- ${x}`) || []),
      "",
      "## Recent Logs",
      "```text",
      ...lines,
      "```"
    ].join("\n");

    const safe = redactSensitive(report);
    try {
      await navigator.clipboard.writeText(safe);
      appendLog("[diagnostics] Copied redacted diagnostic report to clipboard.");
    } catch (err: any) {
      appendLog(`[diagnostics] Copy failed: ${String(err?.message ?? err)}`);
    }
  });

btnOptimizeInstance.onclick = () => guarded(async () => optimizeActiveModalInstance());
btnRestoreOptimization.onclick = () => guarded(async () => restoreActiveModalOptimization());
btnSaveServerEntry.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId || uiState.modalMode !== "edit") {
      alert("Save the instance first, then add servers.");
      return;
    }

    const name = serverNameInput.value.trim();
    const address = serverAddressInput.value.trim();
    if (!name || !address) {
      alert("Server name and address are required.");
      return;
    }

    await backend.serversUpsert(uiState.editInstanceId, {
      id: uiState.editServerId ?? undefined,
      name,
      address
    });

    uiState.editServerId = null;
    serverNameInput.value = "";
    serverAddressInput.value = "";
    await renderServerEntries(uiState.editInstanceId);
  });

btnExportServerProfile.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId || uiState.modalMode !== "edit") {
      alert("Open an existing instance first.");
      return;
    }
    const data = await backend.serversList(uiState.editInstanceId);
    const selected = data.servers.find((x: any) => x.id === data.preferredServerId) ?? data.servers[0];
    if (!selected) {
      alert("Add at least one server first.");
      return;
    }

    const res = await backend.serversExportProfile(uiState.editInstanceId, selected.id);
    if (!res.ok || res.canceled) return;
    appendLog(`[server-profile] Exported ${selected.name}: ${res.path}`);
  });

btnImportServerProfile.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId || uiState.modalMode !== "edit") {
      alert("Open an existing instance first.");
      return;
    }
    const res = await backend.serversImportProfile(uiState.editInstanceId);
    if (!res.ok || res.canceled) return;
    state.instances = await backend.instancesList();
    await renderInstances();
    await renderServerEntries(uiState.editInstanceId);
    appendLog(`[server-profile] Imported profile for ${res.result?.server?.name ?? "server"}.`);
    if (res.result?.lockfile) {
      appendLog(
        `[lockfile] Applied from server profile: ${res.result.lockfile.appliedMods} mods, ${res.result.lockfile.appliedPacks} packs.`
      );
      if (res.result.lockfile.issues?.length) {
        appendLog(`[lockfile] Server profile lock issues: ${res.result.lockfile.issues.join(" | ")}`);
      }
    }
  });

modalUpdateMods.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId) return;
    const inst = (state.instances?.instances ?? []).find((x: any) => x.id === uiState.editInstanceId) ?? null;
    if (!inst) return;
    let bridgeUpdated = false;
    try {
      const bridgeRes = await backend.modsSyncBridge(inst.id, inst.mcVersion);
      bridgeUpdated = !!bridgeRes?.installed;
      if (bridgeUpdated) {
        appendLog(`[mods] Updated cape bridge to latest (${bridgeRes.assetName ?? "bridge asset"}).`);
      }
    } catch (err: any) {
      appendLog(`[mods] Cape bridge sync skipped: ${String(err?.message ?? err)}`);
    }
    setStatus("Analyzing mod updates...");
    const plan = await backend.modsPlanRefresh(inst.id, inst.mcVersion);
    if (!plan?.updates?.length) {
      setStatus("");
      if (bridgeUpdated) {
        appendLog("[mods] Smart update: bridge updated; no catalog mod updates found.");
        await renderInstanceMods(inst.id);
        await renderCompatibilityGuidance(inst.id);
        alert("Cape bridge updated to latest. No other mod updates available.");
        return;
      }
      appendLog("[mods] Smart update: no compatible updates found.");
      if (plan?.blocked?.length) {
        alert(`No applicable updates.\nBlocked mods: ${plan.blocked.map((x: any) => x.id).join(", ")}`);
      } else {
        alert("No mod updates available.");
      }
      return;
    }

    const summary = buildModUpdateSummary(plan);
    const choiceRaw = await showLauncherPrompt(
      `${summary}\n\nChoose action:\n- all\n- individual\n- skip`,
      "all"
    );
    const choice = String(choiceRaw || "skip").trim().toLowerCase();
    if (choice === "skip") {
      setStatus("");
      appendLog("[mods] Smart update skipped by user.");
      return;
    }

    let selectedIds: string[] = [];
    if (choice === "individual") {
      const suggested = plan.updates.map((u: any) => u.id).slice(0, 5).join(",");
      const rawIds = await showLauncherPrompt("Enter mod IDs to update (comma-separated).", suggested);
      selectedIds = String(rawIds || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      const valid = new Set(plan.updates.map((u: any) => String(u.id)));
      selectedIds = selectedIds.filter((x) => valid.has(x));
      if (!selectedIds.length) {
        setStatus("");
        alert("No valid mod IDs selected.");
        return;
      }
    }

    setStatus("Applying mod updates...");
    try {
      await backend.rollbackCreateSnapshot(inst.id, "mods-refresh", "Before manual mods refresh");
    } catch (err: any) {
      appendLog(`[rollback] Snapshot skipped: ${String(err?.message ?? err)}`);
    }
    try {
      if (choice === "individual") {
        await backend.modsRefreshSelected(inst.id, inst.mcVersion, selectedIds);
        appendLog(`[mods] Updated selected mods: ${selectedIds.join(", ")}`);
      } else {
        await backend.modsRefresh(inst.id, inst.mcVersion);
        appendLog("[mods] Updated all eligible mods.");
      }
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      const doRollback = await showLauncherConfirm(`Mod update failed:\n${msg}\n\nRestore latest snapshot now?`);
      if (doRollback) {
        await backend.rollbackRestoreLatest(inst.id);
        appendLog("[rollback] Restored latest snapshot after update failure.");
      }
      throw err;
    }
    await renderInstanceMods(inst.id);
    await renderLocalContent(inst.id);
    const v = await backend.modsValidate(inst.id);
    appendLog(`[validation] After refresh: ${v.summary} (${v.issues.length} issues)`);
    if (v.summary === "critical") {
      const dup = v.issues.filter((x: any) => x.code === "duplicate-mod-id").length;
      if (dup > 0) {
        const fix = await showLauncherConfirm(`Detected ${dup} duplicate mod conflict(s). Auto-fix duplicates now?`);
        if (fix) {
          const r = await backend.modsFixDuplicates(inst.id);
          appendLog(`[validation] Removed duplicates: ${r.removed.join(", ") || "none"}`);
        }
      }
    }
    setStatus("");
  });

modalUploadLocalMod.onclick = () => guarded(async () => pickAndAdd("mods"));

modalOpenInstanceFolder.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId) return;
    await backend.instancesOpenSubfolder(uiState.editInstanceId, "mods");
  });

btnUploadResourcepack.onclick = () => guarded(async () => pickAndAdd("resourcepacks"));
btnUploadShaderpack.onclick = () => guarded(async () => pickAndAdd("shaderpacks"));

btnOpenInstanceFolder2.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId) return;
    await backend.instancesOpenSubfolder(uiState.editInstanceId, "resourcepacks");
  });

btnOpenInstanceFolder3.onclick = () =>
  guarded(async () => {
    if (!uiState.editInstanceId) return;
    await backend.instancesOpenSubfolder(uiState.editInstanceId, "shaderpacks");
  });

backend.onLaunchProgress((progress) => {
  const done = Math.max(0, Number(progress?.done || 0));
  const total = Math.max(0, Number(progress?.total || 0));
  uiState.launchDownloadProgress =
    total > 0 && done < total
      ? { instanceId: String(progress?.instanceId || ""), stage: String(progress?.stage || ""), done, total }
      : null;
  updateTopbarRunningPill(uiState.lastTopbarRunningCount);
});

backend.onLaunchLog((entry) => {
  const line = entry.line;
  appendLog(line, entry.instanceId);
  // The backend tags lines with their instance; fall back to the last launched one for
  // untagged launcher-wide messages.
  const active = entry.instanceId || getLaunchContextInstanceId();
  const lower = String(line || "").toLowerCase();
  const detectedPort = parsePlayitLanPortFromLog(line);
  if (detectedPort > 0) {
    void handleDetectedLanPort(detectedPort);
  }
  if (active && isPlayitLanWorldClosedLog(line)) {
    void disablePlayitAutoTunnelForInstance(String(active), "world closed");
  }
  if (lower.includes("[launcher] launch command:") || lower.includes("[launcher] launching")) {
    resetPlayitAutoTunnelState();
  }
  if (lower.includes("[launcher] game exited")) {
    if (active) {
      setInstanceLaunchPending(String(active), false);
      void disablePlayitAutoTunnelForInstance(String(active), "game exited");
    }
    resetPlayitAutoTunnelState();
  }
  if (
    active &&
    (lower.includes("launch failed") ||
      lower.includes("launch preparation failed") ||
      lower.includes("installer failed") ||
      lower.includes("completed without profile") ||
      lower.includes("modresolutionexception") ||
      lower.includes("duplicate") ||
      lower.includes("unsupportedclassversionerror"))
  ) {
    // Run diagnostics automatically when common failure signatures appear in logs.
    void runLaunchDiagnosis(active);
  }
});
backend.onUpdaterEvent(async (evt) => {
  uiState.updaterState = evt;
  syncUpdaterBusyBanner();
  if (settingsTabInstall.classList.contains("active")) {
    renderSettingsPanels();
  }
  const msg = String(evt?.message ?? "");
  const isDevNoopMsg =
    msg === "Update checks are disabled in development builds." ||
    msg === "Update downloads are disabled in development builds.";
  if (msg && !isDevNoopMsg) appendLog(`[updater] ${msg}`);

  if (evt?.status === "update-available") {
    // Prompt at most once per version during a renderer session.
    const v = String(evt.latestVersion ?? "");
    if (v && uiState.promptedUpdateVersion !== v) {
      uiState.promptedUpdateVersion = v;
      const yes = await showLauncherConfirm(`Update v${v} is available. Download now?`);
      if (yes) {
        uiState.updaterBusyIntent = "download";
        setGlobalActionBusy(true, "Downloading update", `Preparing update v${v}...`);
        void backend.updaterDownload();
      }
    }
  }

  if (evt?.status === "downloaded") {
    const v = String(evt.latestVersion ?? "");
    if (v && uiState.promptedInstallVersion !== v) {
      uiState.promptedInstallVersion = v;
      const yes = await showLauncherConfirm(`Update v${v} downloaded. Restart now to install?`);
      if (yes) {
        uiState.updaterBusyIntent = "install";
        setGlobalActionBusy(true, "Installing update", `Restarting to install v${v}...`);
        void backend.updaterInstall();
      }
    }
  }
});

// Close account dropdown when clicking outside
document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (!t) return;
  if (!accountDropdown.classList.contains("open")) return;
  if (accountDropdown.contains(t)) return;
  if (accountBtn.contains(t)) return;
  accountDropdown.classList.remove("open");
});

document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (!t) return;
  if (!instanceUploadFilesDropdown.classList.contains("open")) return;
  if (instanceUploadMenu.contains(t)) return;
  setInstanceUploadMenuOpen(false);
});

document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (!t) return;
  if (!uiState.activeInstanceContentMenu || !uiState.activeInstanceContentMenuButton) return;
  if (uiState.activeInstanceContentMenu.contains(t) || uiState.activeInstanceContentMenuButton.contains(t)) return;
  setActiveInstanceContentMenu(null, null, false);
});

winBtnMin.onclick = () => {
  void backend.windowMinimize();
};

uiState.topbarDragActive = false;
uiState.topbarDragPointerId = null;
uiState.topbarDragAnchorRatio = 0.5;
uiState.topbarDragNeedsRestore = false;
uiState.topbarDragMoveQueued = null;
uiState.topbarDragMoveInFlight = false;

winBtnMax.onclick = async () => {
  await backend.windowToggleMaximize();
  await syncWindowMaxButtonState();
};

winBtnClose.onclick = () => {
  void backend.windowClose();
};

windowTopbar.addEventListener("dblclick", (ev) => {
  const t = ev.target as HTMLElement | null;
  if (t?.closest(".windowTopbarBtn")) return;
  void (async () => {
    await backend.windowToggleMaximize();
    await syncWindowMaxButtonState();
  })();
});

windowTopbar.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0) return;
  const t = ev.target as HTMLElement | null;
  if (t?.closest(".windowTopbarBtn")) return;

  const rect = windowTopbar.getBoundingClientRect();
  if (rect.width <= 0) return;

  uiState.topbarDragActive = true;
  uiState.topbarDragPointerId = ev.pointerId;
  uiState.topbarDragNeedsRestore = winBtnMax.classList.contains("is-maximized");
  uiState.topbarDragAnchorRatio = Math.max(0.05, Math.min(0.95, (ev.clientX - rect.left) / rect.width));
  uiState.topbarDragMoveQueued = null;
  ev.preventDefault();
});

window.addEventListener("pointermove", (ev) => {
  if (!uiState.topbarDragActive) return;
  if (uiState.topbarDragPointerId != null && ev.pointerId !== uiState.topbarDragPointerId) return;
  if (ev.buttons === 0) {
    uiState.topbarDragPointerId = null;
    void stopTopbarDrag(ev.clientY);
    return;
  }
  queueTopbarDragMove(ev.clientX, ev.clientY);
});

window.addEventListener("pointerup", (ev) => {
  if (!uiState.topbarDragActive) return;
  if (uiState.topbarDragPointerId != null && ev.pointerId !== uiState.topbarDragPointerId) return;
  uiState.topbarDragPointerId = null;
  void stopTopbarDrag(ev.clientY);
});

window.addEventListener("pointercancel", () => {
  if (!uiState.topbarDragActive) return;
  uiState.topbarDragPointerId = null;
  void stopTopbarDrag();
});

window.addEventListener("blur", () => {
  if (!uiState.topbarDragActive) return;
  uiState.topbarDragPointerId = null;
  void stopTopbarDrag();
});

window.addEventListener("resize", () => {
  void syncWindowMaxButtonState();
});
window.addEventListener("focus", () => {
  void syncWindowMaxButtonState();
  maybeTrackSponsoredImpression(uiState.sponsoredCurrentEntry);
});
document.addEventListener("visibilitychange", () => {
  maybeTrackSponsoredImpression(uiState.sponsoredCurrentEntry);
});
void syncWindowMaxButtonState();

// Initial
uiState.startupEmergencyRevealTimer = window.setTimeout(() => {
  forceRevealStartupShell("Emergency startup fallback triggered before normal reveal.");
}, 3500);

window.addEventListener("error", (event) => {
  const message = String(event.error?.message || event.message || "Unknown startup error");
  setStartupProgress(message, "Startup error");
  forceRevealStartupShell(`Renderer error: ${message}`);
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  const message =
    typeof reason === "string"
      ? reason
      : String(reason?.message || reason || "Unhandled startup rejection");
  setStartupProgress(message, "Startup error");
  forceRevealStartupShell(`Unhandled rejection: ${message}`);
});

const initialSettings = getSettings();
applySettingsToDom(initialSettings);
applyUiPreferencesFromSettings(initialSettings);
void applyNativeWindowSettings(initialSettings);
setSettingsTab("general");
renderModalInstanceSyncToggle();
renderIconTransformUi();
setIconPreviewSource(null);
setLibrarySurface("library");
setView("home");
setInstanceTab("content");
renderDebugLogsVisibility();
void bootLauncher();
ensureRunningStatusPoll();

if (window.matchMedia) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const rerenderThemeFromSystem = () => {
    const s = getSettings();
    if (s.theme === "system-default" || s.theme === "time-of-day") {
      applySettingsToDom(s);
    }
  };
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", rerenderThemeFromSystem);
  } else if (typeof media.addListener === "function") {
    media.addListener(rerenderThemeFromSystem);
  }
}

// Sidebar brand line: the release channel and version, e.g. "Beta 0.8".
declare const __APP_VERSION__: string;
{
  const brandVersion = document.getElementById("brandVersion");
  const version = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
  const [, major = "", minor = "", pre = ""] = version.match(/^(\d+)\.(\d+)\.\d+(?:-([a-z]+))?/i) || [];
  if (brandVersion && major) {
    const channel = pre ? pre.charAt(0).toUpperCase() + pre.slice(1).toLowerCase() : "Version";
    brandVersion.textContent = `${channel} ${major}.${minor}`;
  }
}
