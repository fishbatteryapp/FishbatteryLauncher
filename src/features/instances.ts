// Instances: library, create flow, presets per loader, instance page, icons and launching.
import { CATALOG } from "../../shared/modrinthCatalog";
import { CATALOG_ID_SET, GLOBAL_SAFE_FALLBACKS, INSTANCE_PRESETS, InstancePreset, InstancePresetId, LoaderKind, PRESET_MODRINTH_PACK_PROJECTS, PRESET_MOD_FALLBACKS, PRESET_SHARED_FALLBACKS, availablePresetIdsForLoader, resolvePresetVariantForLoader, uniqueCatalogIds } from "../data/instancePresets";
import { CreateFlowStage, DerivedInstanceType, InstanceContentFilter, InstanceContentUpdateState, InstanceFilterMode, InstanceGroupMode, InstanceLaunchVisualState, InstancePageTab, InstanceSortMode, InstanceWorldsFilter, LibrarySurface, ModalTabId, RunningSnapshot } from "../types";
import { HOME_INSTANCE_USAGE_KEY, invalidateHomeData, recordHomeUsage, renderHomeView } from "./home";
import { ICON_ASSETS, setButtonAssetIcon, setIconButtonAsset } from "../ui/icons";
import { PACK_CATALOG } from "../../shared/modrinthPackCatalog";
import { appendLog, renderDebugLogsVisibility, renderLaunchDiagnosis, renderSessionLogs, runLaunchDiagnosis } from "./logs";
import { backend } from "@/compat";
import { btnBrowseInstanceContent, btnCreate, instanceAccount, btnCreateFlowBack, btnCreateImportNow, btnImport, btnImportLocalCurseForgeProfile, btnImportLocalModrinthProfile, btnRefreshLocalCurseForgeProfiles, btnRefreshLocalModrinthProfiles, createCurseForgePanel, createCustomFields, createFilterReleases, createFilterSnapshots, createFlowBadge, createFlowDescription, createFlowIntro, createFlowStepLabel, createFlowTitle, createFlowWorkspace, createLoaderHint, createLoaderType, createLoaderVersion, createModrinthPanel, createProviderImport, createProviderMarketplace, createProviderMarketplaceHelp, createProviderMarketplaceTitle, createSourceATLauncher, createSourceCurseForge, createSourceCustom, createSourceFTB, createSourceField, createSourceHint, createSourceImport, createSourceModrinth, createSourceTechnic, instanceBreadcrumbs, instanceContentResultsLabel, instanceContentSearchInput, instanceContentSearchKind, instanceContentSearchResults, instanceContentSummary, instanceEditBtn, instanceFilterAll, instanceFilterMods, instanceFilterResourcepacks, instanceFilterShaderpacks, instanceFilterUpdates, instanceHeroBadges, instanceHeroIcon, instanceHeroName, instanceHeroSubline, instanceIconHint, instanceIconOffsetX, instanceIconOffsetXValue, instanceIconOffsetY, instanceIconOffsetYValue, instanceIconPreviewFrame, instanceIconPreviewImage, instanceIconPreviewStatus, instanceIconPreviewWrap, instanceIconScale, instanceIconScaleValue, instanceIconTransformControls, instanceInstalledList, instanceInstalledSearch, instanceOpenFolderBtn, instanceOpenWorldFolderBtn, instancePageContent, instancePageLogs, instancePageWorlds, instancePlayBtn, instancePreset, instanceRefreshContentBtn, instanceSyncEnabled, instanceTabContent, instanceTabLogs, instanceTabWorlds, instanceUpdateContentBtn, instanceUploadFilesBtn, instanceUploadFilesDropdown, instanceUploadModsOption, instanceUploadResourcepacksOption, instanceUploadShaderpacksOption, instanceWorldsListPage, instanceWorldsSummary, instancesGrid, libraryResultsMeta, librarySummaryCards, libraryTopbarTools, modalBackdrop, modalBusyDetail, modalBusyOverlay, modalBusyTitle, modalCancel, modalClose, modalCreate, modalPanelDiscover, modalPanelGeneral, modalPanelInstalled, modalTabDiscover, modalTabGeneral, modalTabInstalled, modalTitle, modrinthSearchInput, modrinthSearchResults, newMem, newName, newVersion, optProfile, providerArchiveActions, providerArchiveHelp, providerResultsLabel, providerSearchInput, providerSearchResults, searchInstances, viewDiscover, viewInstance, viewLibrary, windowTopbarPill } from "../ui/elements";
import { compareMcVersions, formatBytes, formatPlaytime, formatRelativeTimestamp, humanizeLoader, titleCaseWords, withTimeout } from "../util/format";
import { fillInstanceAccountDropdown } from "./accounts";
import { getInstanceLocalContentSnapshot, getPrettyName, inferLocalModDescription, isBlockingValidationIssue, maybeOfferRollback, normalizeInstalledProjectKey, pickAndAdd, renderInstanceMods, renderLocalContent } from "./content";
import { getSettings } from "./settings";
import { guarded, setGlobalActionBusy, setStatus, setView, switchContentView, withGlobalActionProgress } from "./core";
import { openDiscoverPage, renderDiscoverPage, runModrinthSearch, runProviderSearch } from "./discover";
import { prefersReducedMotion, showLauncherConfirm } from "../ui/controls";
import { refreshExternalProfiles, renderServerEntries } from "./multiplayer";
import { renderInstanceWorldsPage } from "./worldsSync";
import { renderInteractiveCharacterPreview } from "./skinsCapes";
import { state } from "../state";
import { uiState } from "../uiState";
import { trackEvent } from "./analytics";

export function applyCreateFlowButtonIcons() {
  setButtonAssetIcon(btnCreateFlowBack as HTMLButtonElement | null, ICON_ASSETS.back);
  setButtonAssetIcon(createSourceImport as HTMLButtonElement | null, ICON_ASSETS.download);
  setButtonAssetIcon(btnRefreshLocalModrinthProfiles as HTMLButtonElement | null, ICON_ASSETS.refresh);
  setButtonAssetIcon(btnImportLocalModrinthProfile as HTMLButtonElement | null, ICON_ASSETS.download);
  setButtonAssetIcon(btnRefreshLocalCurseForgeProfiles as HTMLButtonElement | null, ICON_ASSETS.refresh);
  setButtonAssetIcon(btnImportLocalCurseForgeProfile as HTMLButtonElement | null, ICON_ASSETS.download);
  setButtonAssetIcon(btnCreateImportNow as HTMLButtonElement | null, ICON_ASSETS.upload);
}

export const launchingInstanceIds = new Set<string>();

export const instanceContentUpdateStateByInstance = new Map<string, InstanceContentUpdateState>();

export const INSTANCE_SORT_MODE_SET = new Set<InstanceSortMode>(["recent", "name", "version", "loader"]);

export const INSTANCE_GROUP_MODE_SET = new Set<InstanceGroupMode>(["type", "source", "loader", "version", "sync", "none"]);

export const INSTANCE_FILTER_MODE_SET = new Set<InstanceFilterMode>(["all", "custom", "modpack", "imported", "synced", "local-only"]);

export const INSTANCE_CONTENT_FILTER_SET = new Set<InstanceContentFilter>(["all", "mods", "resourcepacks", "shaderpacks", "updates"]);

export const INSTANCE_WORLDS_FILTER_SET = new Set<InstanceWorldsFilter>(["all", "singleplayer", "servers"]);

export function getInstanceDisplayLoader(inst: any): LoaderKind {
  const display = String(inst?.displayLoader || "").trim().toLowerCase();
  if (display === "vanilla" || display === "fabric" || display === "quilt" || display === "forge" || display === "neoforge") {
    return display as LoaderKind;
  }
  return String(inst?.loader || "vanilla").trim().toLowerCase() as LoaderKind;
}

export function instanceSupportsModdedContent(inst: any) {
  if (!inst) return true;
  return getInstanceDisplayLoader(inst) !== "vanilla";
}

export function normalizeInstanceContentFilterForInstance(inst: any, nextFilter: InstanceContentFilter): InstanceContentFilter {
  if (instanceSupportsModdedContent(inst)) return nextFilter;
  if (nextFilter === "mods" || nextFilter === "shaderpacks") return "resourcepacks";
  return nextFilter;
}

export function getEffectiveRuntimeLoader(loaderChoice: string): LoaderKind {
  const normalized = String(loaderChoice || "vanilla").trim().toLowerCase();
  if (normalized === "vanilla") return "vanilla";
  if (normalized === "fabric" || normalized === "quilt" || normalized === "forge" || normalized === "neoforge") {
    return normalized as LoaderKind;
  }
  return "vanilla";
}

export function getPersistedDisplayLoader(loaderChoice: string): LoaderKind | null {
  return String(loaderChoice || "").trim().toLowerCase() === "vanilla" ? "vanilla" : null;
}

// Get selected icon transform payload.
export function getSelectedIconTransformPayload() {
  return {
    scale: Math.max(0.2, Math.min(5, uiState.selectedIconScalePct / 100)),
    offsetXPct: Math.max(-100, Math.min(100, uiState.selectedIconOffsetXPct)),
    offsetYPct: Math.max(-100, Math.min(100, uiState.selectedIconOffsetYPct))
  };
}

// The create dialog's choices, read once before the dialog closes. Installs and imports run in the
// background, and reopening the dialog resets these fields, so the work must not read them later.
export function captureCreateForm() {
  const memory = Number(newMem.value);
  return {
    source: uiState.createSource,
    name: newName.value?.trim() || undefined,
    accountId: (instanceAccount.value || null) as string | null,
    memoryMb: Number.isFinite(memory) && memory > 0 ? memory : 0,
    iconPath: uiState.selectedCreateIconPath,
    iconTransform: getSelectedIconTransformPayload(),
    modrinthPack: uiState.selectedModrinthPack ? { ...uiState.selectedModrinthPack } : null,
    providerPack: uiState.selectedProviderPack ? { ...uiState.selectedProviderPack } : null
  };
}
export type CreateFormSnapshot = ReturnType<typeof captureCreateForm>;

// Render icon transform ui.
export function renderIconTransformUi() {
  instanceIconScale.value = String(uiState.selectedIconScalePct);
  instanceIconScaleValue.textContent = `${uiState.selectedIconScalePct}%`;
  instanceIconOffsetX.value = String(uiState.selectedIconOffsetXPct);
  instanceIconOffsetXValue.textContent = `${uiState.selectedIconOffsetXPct}%`;
  instanceIconOffsetY.value = String(uiState.selectedIconOffsetYPct);
  instanceIconOffsetYValue.textContent = `${uiState.selectedIconOffsetYPct}%`;
  renderIconPreviewTransform();
}

// Reset selected icon transform.
export function resetSelectedIconTransform() {
  uiState.selectedIconScalePct = 100;
  uiState.selectedIconOffsetXPct = 0;
  uiState.selectedIconOffsetYPct = 0;
  renderIconTransformUi();
}

// Set icon preview source.
export function setIconPreviewSource(iconToken: string | null) {
  void setIconPreviewSourceAsync(iconToken);
}

// Set icon preview source async.
export async function setIconPreviewSourceAsync(iconToken: string | null) {
  if (!iconToken) {
    instanceIconPreviewWrap.style.display = "none";
    instanceIconTransformControls.style.display = "none";
    instanceIconPreviewImage.removeAttribute("src");
    instanceIconPreviewStatus.textContent = "Drag image to reposition. Scroll to zoom.";
    uiState.iconPreviewNaturalW = 0;
    uiState.iconPreviewNaturalH = 0;
    return;
  }
  instanceIconPreviewWrap.style.display = "";
  instanceIconTransformControls.style.display = "";
  instanceIconPreviewStatus.textContent = "Loading preview...";
  instanceIconPreviewImage.onload = () => {
    uiState.iconPreviewNaturalW = Number(instanceIconPreviewImage.naturalWidth || 0);
    uiState.iconPreviewNaturalH = Number(instanceIconPreviewImage.naturalHeight || 0);
    instanceIconPreviewStatus.textContent = "Drag image to reposition. Scroll to zoom.";
    instanceIconTransformControls.style.display = "";
    renderIconPreviewTransform();
  };
  instanceIconPreviewImage.onerror = () => {
    instanceIconPreviewStatus.textContent = "Could not load preview for this file.";
    instanceIconTransformControls.style.display = "none";
    instanceIconPreviewImage.removeAttribute("src");
    uiState.iconPreviewNaturalW = 0;
    uiState.iconPreviewNaturalH = 0;
  };
  try {
    const previewDataUrl = await backend.instancesPreviewIconDataUrl(iconToken);
    instanceIconPreviewImage.src = previewDataUrl;
  } catch {
    instanceIconPreviewStatus.textContent = "Could not load preview for this file.";
    instanceIconTransformControls.style.display = "none";
    instanceIconPreviewImage.removeAttribute("src");
    uiState.iconPreviewNaturalW = 0;
    uiState.iconPreviewNaturalH = 0;
  }
  renderIconPreviewTransform();
}

// Get icon preview layout.
export function getIconPreviewLayout() {
  const frame = instanceIconPreviewFrame as HTMLElement;
  const frameW = Math.max(1, frame.clientWidth || 240);
  const frameH = Math.max(1, frame.clientHeight || 240);
  const srcW = Math.max(1, uiState.iconPreviewNaturalW || 1);
  const srcH = Math.max(1, uiState.iconPreviewNaturalH || 1);
  const scale = Math.max(0.2, Math.min(5, uiState.selectedIconScalePct / 100));
  const coverScale = Math.max(frameW / srcW, frameH / srcH) * scale;
  const displayW = srcW * coverScale;
  const displayH = srcH * coverScale;
  const maxShiftX = Math.max(0, (displayW - frameW) / 2);
  const maxShiftY = Math.max(0, (displayH - frameH) / 2);
  const shiftX = (uiState.selectedIconOffsetXPct / 100) * maxShiftX;
  const shiftY = (uiState.selectedIconOffsetYPct / 100) * maxShiftY;
  const left = (frameW - displayW) / 2 + shiftX;
  const top = (frameH - displayH) / 2 + shiftY;
  return { left, top, width: displayW, height: displayH, maxShiftX, maxShiftY };
}

// Render icon preview transform.
export function renderIconPreviewTransform() {
  if (!uiState.selectedCreateIconPath || !uiState.iconPreviewNaturalW || !uiState.iconPreviewNaturalH) return;
  const layout = getIconPreviewLayout();
  instanceIconPreviewImage.style.left = `${layout.left}px`;
  instanceIconPreviewImage.style.top = `${layout.top}px`;
  instanceIconPreviewImage.style.width = `${layout.width}px`;
  instanceIconPreviewImage.style.height = `${layout.height}px`;
}

// Get launcher tier.
export function getLauncherTier(): "free" | "premium" | "founder" {
  const fromStatus = state.launcherSubscription?.tier;
  if (fromStatus === "premium" || fromStatus === "founder") return fromStatus;
  const fromAccount = String(state.launcherAccount?.activeAccount?.subscriptionTier || "").toLowerCase();
  if (fromAccount === "premium" || fromAccount === "founder") return fromAccount;
  return "free";
}

export function setInstanceUploadMenuOpen(open: boolean) {
  instanceUploadFilesDropdown.classList.toggle("open", open);
  instanceUploadFilesBtn.setAttribute("aria-expanded", open ? "true" : "false");
}

export function setActiveInstanceContentMenu(menu: HTMLElement | null, button: HTMLButtonElement | null, open: boolean) {
  if (uiState.activeInstanceContentMenu && uiState.activeInstanceContentMenu !== menu) {
    uiState.activeInstanceContentMenu.classList.remove("open");
  }
  if (uiState.activeInstanceContentMenuButton && uiState.activeInstanceContentMenuButton !== button) {
    uiState.activeInstanceContentMenuButton.setAttribute("aria-expanded", "false");
  }
  if (!menu || !button || !open) {
    if (uiState.activeInstanceContentMenu) uiState.activeInstanceContentMenu.classList.remove("open");
    if (uiState.activeInstanceContentMenuButton) uiState.activeInstanceContentMenuButton.setAttribute("aria-expanded", "false");
    uiState.activeInstanceContentMenu = null;
    uiState.activeInstanceContentMenuButton = null;
    return;
  }
  menu.classList.add("open");
  button.setAttribute("aria-expanded", "true");
  uiState.activeInstanceContentMenu = menu;
  uiState.activeInstanceContentMenuButton = button;
}

export function setModalBusy(visible: boolean, title = "Working...", detail = "Please wait while Fishbattery finishes this action.") {
  if (modalBusyTitle) modalBusyTitle.textContent = title;
  if (modalBusyDetail) modalBusyDetail.textContent = detail;
  if (modalBusyOverlay) modalBusyOverlay.style.display = visible ? "grid" : "none";
  modalClose.toggleAttribute("disabled", visible);
  modalCancel.toggleAttribute("disabled", visible);
  modalCreate.toggleAttribute("disabled", visible);
}

export async function withModalProgress<T>(
  title: string,
  detail: string,
  work: (update?: (nextDetail: string) => void) => Promise<T>
): Promise<T> {
  uiState.modalBusyDepth += 1;
  setModalBusy(true, title, detail);
  setGlobalActionBusy(true, title, detail);
  uiState.globalBusyDepth += 1;
  try {
    return await work((nextDetail) => {
      setModalBusy(true, title, nextDetail);
      setGlobalActionBusy(true, title, nextDetail);
    });
  } finally {
    uiState.modalBusyDepth = Math.max(0, uiState.modalBusyDepth - 1);
    if (uiState.modalBusyDepth === 0) setModalBusy(false);
    uiState.globalBusyDepth = Math.max(0, uiState.globalBusyDepth - 1);
    if (uiState.globalBusyDepth === 0) setGlobalActionBusy(false);
  }
}

export function getLibrarySurfaceView(surface = uiState.librarySurface) {
  if (surface === "instance") return viewInstance;
  if (surface === "discover") return viewDiscover;
  return viewLibrary;
}

export function updateLibraryTopbarToolsVisibility() {
  if (!libraryTopbarTools) return;
  libraryTopbarTools.style.display = uiState.activeView === "library" && uiState.librarySurface === "library" ? "" : "none";
}

export function mountInteractiveTilePreview(
  previewEl: HTMLElement,
  skinSourceUrl: string | null,
  capeSourceUrl: string | null,
  mode: "skin" | "cape" = "skin"
) {
  previewEl.classList.add("capeTilePreviewInteractive");
  previewEl.innerHTML = "";
  previewEl.onclick = (e) => e.stopPropagation();
  previewEl.ondblclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const host = document.createElement("div");
  host.className = "capeMannequinHost capeTilePreviewHost";
  previewEl.appendChild(host);

  void renderInteractiveCharacterPreview(host, skinSourceUrl, capeSourceUrl, mode);
}

// Open modal.
export function openModal(which: ModalTabId = "general") {
  modalBackdrop.setAttribute("aria-hidden", "false");
  modalBackdrop.classList.add("open");
  setModalTab(which);
}

// Close modal.
export function closeModal() {
  modalBackdrop.setAttribute("aria-hidden", "true");
  modalBackdrop.classList.remove("open");
}

export function setCreateFlowBadgeText(text: string, tone: "neutral" | "accent" | "source" = "neutral") {
  createFlowBadge.textContent = text;
  createFlowBadge.className = `instanceBadge ${
    tone === "accent" ? "instanceBadgeAccent" : tone === "source" ? "instanceBadgeSource" : "instanceBadgeNeutral"
  }`;
}

export function updateCreateFlowHeader() {
  if (uiState.modalMode === "edit" && uiState.editInstanceId) {
    const inst = (state.instances?.instances ?? []).find((item: any) => String(item?.id || "") === String(uiState.editInstanceId || "")) ?? null;
    createFlowStepLabel.textContent = "Instance";
    createFlowTitle.textContent = inst?.name || "Instance configuration";
    createFlowDescription.textContent = `${humanizeLoader(getInstanceDisplayLoader(inst))} • Minecraft ${inst?.mcVersion || "unknown"} • ${getInstanceSourceLabel(inst)}`;
    setCreateFlowBadgeText(getInstanceTypeLabel(inst), "neutral");
    return;
  }

  createFlowStepLabel.textContent = "Step 2";
  if (uiState.createSource === "import") {
    createFlowTitle.textContent = "Import instance";
    createFlowDescription.textContent = "Bring in launcher profiles, exported archives, or local pack files without rebuilding the setup manually.";
    setCreateFlowBadgeText("Import", "source");
    return;
  }
  if (uiState.createSource !== "custom") {
    createFlowTitle.textContent = "Modpack base";
    createFlowDescription.textContent = "Browse across Fishbattery-supported providers, compare packs quickly, and create a clean isolated instance.";
    setCreateFlowBadgeText(getInstanceSourceLabel({ sourcePlatform: uiState.createSource }), "source");
    return;
  }
  createFlowTitle.textContent = "Custom setup";
  createFlowDescription.textContent = "Choose a loader, game version, icon, and Fishbattery preset with a low-friction desktop setup flow.";
  setCreateFlowBadgeText("Custom", "neutral");
}

export function setCreateFlowStage(nextStage: CreateFlowStage) {
  uiState.createFlowStage = nextStage;
  const isCreateMode = uiState.modalMode === "create";
  const showIntro = isCreateMode && nextStage === "select";
  if (createFlowIntro) createFlowIntro.style.display = showIntro ? "" : "none";
  if (createFlowWorkspace) createFlowWorkspace.style.display = showIntro ? "none" : "";
  if (!prefersReducedMotion()) {
    const activeSection = showIntro ? createFlowIntro : createFlowWorkspace;
    if (activeSection) {
      activeSection.classList.remove("modalSectionAnimated");
      void activeSection.offsetWidth;
      activeSection.classList.add("modalSectionAnimated");
    }
  }
  if (btnCreateFlowBack) btnCreateFlowBack.style.display = isCreateMode && !showIntro ? "" : "none";
  if (createSourceField) createSourceField.style.display = uiState.modalMode === "edit" ? "none" : showIntro ? "none" : "";
  modalCreate.style.display = showIntro ? "none" : "";
  modalCancel.textContent = showIntro ? "Close" : "Cancel";
  updateCreateFlowHeader();
}

export function editedInstanceLoader(): LoaderKind {
  if (!uiState.editInstanceId) return "fabric";
  const inst = (state.instances?.instances ?? []).find((x: any) => String(x.id) === String(uiState.editInstanceId)) ?? null;
  return getInstanceDisplayLoader(inst);
}

// Set modal tab.
export function setModalTab(which: ModalTabId) {
  if (!modalTabGeneral || !modalPanelGeneral) {
    return;
  }
  const isCreateMode = uiState.modalMode === "create";
  uiState.activeModalTab = "general";

  modalTabGeneral.textContent = isCreateMode ? "Create" : "Edit";
  modalTabGeneral.classList.add("active");
  modalTabGeneral.style.display = "";
  if (modalTabInstalled) modalTabInstalled.style.display = "none";
  if (modalTabDiscover) modalTabDiscover.style.display = "none";

  modalPanelGeneral.style.display = "";
  if (modalPanelInstalled) modalPanelInstalled.style.display = "none";
  if (modalPanelDiscover) modalPanelDiscover.style.display = "none";
}

// Format preset label.
export function formatPresetLabel(presetId: string | null | undefined) {
  const id = String(presetId || "none");
  if (id === "none") return "None";
  const preset = (INSTANCE_PRESETS as Record<string, InstancePreset>)[id];
  return preset?.name || id;
}

export function deriveInstanceSourcePlatform(inst: any): string {
  const explicit = String(inst?.sourcePlatform || inst?.source || "").trim().toLowerCase();
  if (explicit) return explicit;
  const id = String(inst?.id || "").trim().toLowerCase();
  if (id.startsWith("modrinth-")) return "modrinth";
  if (id.startsWith("curseforge-profile-")) return "curseforge";
  if (id.startsWith("modrinth-profile-")) return "modrinth-profile";
  if (id.startsWith("pack-")) return "archive";
  return "fishbattery";
}

export function deriveInstanceType(inst: any): DerivedInstanceType {
  const explicit = String(inst?.libraryType || "").trim().toLowerCase();
  if (explicit === "custom" || explicit === "modpack" || explicit === "imported") {
    return explicit as DerivedInstanceType;
  }
  const source = deriveInstanceSourcePlatform(inst);
  if (source === "modrinth-profile" || source === "curseforge" && String(inst?.id || "").startsWith("curseforge-profile-")) {
    return "imported";
  }
  if (source === "archive") return "modpack";
  if (source === "modrinth" || source === "curseforge" || source === "ftb" || source === "atlauncher" || source === "technic") {
    return "modpack";
  }
  return "custom";
}

export function getInstanceTypeLabel(inst: any) {
  const type = deriveInstanceType(inst);
  if (type === "modpack") return "Modpack";
  if (type === "imported") return "Imported";
  return "Custom";
}

export function getInstanceSourceLabel(inst: any) {
  const explicit = String(inst?.sourceLabel || "").trim();
  if (explicit) return explicit;
  const source = deriveInstanceSourcePlatform(inst);
  if (source === "fishbattery") return "Fishbattery";
  if (source === "modrinth") return "Modrinth";
  if (source === "curseforge") return "CurseForge";
  if (source === "ftb") return "FTB";
  if (source === "atlauncher") return "ATLauncher";
  if (source === "technic") return "Technic";
  if (source === "modrinth-profile") return "Modrinth profile";
  if (source === "curseforge-profile") return "CurseForge profile";
  if (source === "archive") return "Imported archive";
  return titleCaseWords(source);
}

export function buildInstanceOriginPatch(
  libraryType: DerivedInstanceType,
  sourcePlatform: string,
  sourceLabel?: string
) {
  return {
    libraryType,
    sourcePlatform,
    sourceLabel: sourceLabel || titleCaseWords(sourcePlatform)
  };
}

export function getInstanceCreatedMs(inst: any) {
  const created = Number(inst?.createdAt || 0);
  return Number.isFinite(created) ? created : 0;
}

export function matchesInstanceFilter(inst: any) {
  const type = deriveInstanceType(inst);
  if (uiState.instanceFilterMode === "custom") return type === "custom";
  if (uiState.instanceFilterMode === "modpack") return type === "modpack";
  if (uiState.instanceFilterMode === "imported") return type === "imported";
  if (uiState.instanceFilterMode === "synced") return inst?.syncEnabled !== false;
  if (uiState.instanceFilterMode === "local-only") return inst?.syncEnabled === false;
  return true;
}

export function buildInstanceSearchHaystack(inst: any) {
  return [
    inst?.name,
    inst?.mcVersion,
    humanizeLoader(getInstanceDisplayLoader(inst)),
    getInstanceTypeLabel(inst),
    getInstanceSourceLabel(inst),
    formatPresetLabel(inst?.instancePreset)
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function getInstanceGroupLabel(inst: any, mode: InstanceGroupMode) {
  if (mode === "type") return `${getInstanceTypeLabel(inst)} instances`;
  if (mode === "source") return getInstanceSourceLabel(inst);
  if (mode === "loader") return `${humanizeLoader(getInstanceDisplayLoader(inst))} setups`;
  if (mode === "version") return `Minecraft ${inst?.mcVersion || "Unknown"}`;
  if (mode === "sync") return inst?.syncEnabled === false ? "Local only" : "Cloud sync enabled";
  return "Instances";
}

export function cacheSelectedInstanceSnapshot(instance: any) {
  if (!instance || typeof instance !== "object") {
    uiState.selectedInstanceSnapshot = null;
    return null;
  }
  uiState.selectedInstanceSnapshot = { ...(uiState.selectedInstanceSnapshot || {}), ...instance };
  return uiState.selectedInstanceSnapshot;
}

export function getSelectedInstance() {
  const currentId = String(uiState.selectedInstanceId || "").trim();
  if (!currentId) return uiState.selectedInstanceSnapshot;
  const live = (state.instances?.instances ?? []).find((item: any) => String(item?.id || "") === currentId) ?? null;
  if (live) {
    return cacheSelectedInstanceSnapshot(live);
  }
  if (String(uiState.selectedInstanceSnapshot?.id || "").trim() === currentId) {
    return uiState.selectedInstanceSnapshot;
  }
  return null;
}

export function getInstanceById(instanceId: string | null | undefined) {
  const currentId = String(instanceId || "").trim();
  if (!currentId) return null;
  return (state.instances?.instances ?? []).find((item: any) => String(item?.id || "") === currentId) ?? null;
}

export function getPreferredInstanceContext() {
  return getSelectedInstance() || getInstanceById(uiState.lastLaunchedInstanceId);
}

export function getPreferredInstanceId() {
  const inst = getPreferredInstanceContext();
  const id = String(inst?.id || "").trim();
  return id || null;
}

export function getLaunchContextInstance() {
  return getInstanceById(uiState.lastLaunchedInstanceId) || getSelectedInstance();
}

export function getLaunchContextInstanceId() {
  const inst = getLaunchContextInstance();
  const id = String(inst?.id || "").trim();
  return id || null;
}

export function setLibrarySurface(nextSurface: LibrarySurface) {
  uiState.librarySurface = nextSurface;
  if (uiState.activeView === "library") {
    switchContentView(getLibrarySurfaceView());
  }
  updateLibraryTopbarToolsVisibility();
}

export function setInstanceTab(nextTab: InstancePageTab) {
  uiState.selectedInstanceTab = nextTab;
  instanceTabContent.classList.toggle("active", nextTab === "content");
  instanceTabWorlds.classList.toggle("active", nextTab === "worlds");
  instanceTabLogs.classList.toggle("active", nextTab === "logs");
  instancePageContent.style.display = nextTab === "content" ? "" : "none";
  instancePageWorlds.style.display = nextTab === "worlds" ? "" : "none";
  instancePageLogs.style.display = nextTab === "logs" ? "" : "none";
  renderDebugLogsVisibility();
  if (nextTab === "logs") renderSessionLogs();
}

export function setInstanceContentFilter(nextFilter: InstanceContentFilter) {
  uiState.instanceContentFilter = normalizeInstanceContentFilterForInstance(getSelectedInstance(), nextFilter);
  instanceFilterAll.classList.toggle("active", uiState.instanceContentFilter === "all");
  instanceFilterMods.classList.toggle("active", uiState.instanceContentFilter === "mods");
  instanceFilterResourcepacks.classList.toggle("active", uiState.instanceContentFilter === "resourcepacks");
  instanceFilterShaderpacks.classList.toggle("active", uiState.instanceContentFilter === "shaderpacks");
  instanceFilterUpdates.classList.toggle("active", uiState.instanceContentFilter === "updates");
}

// Ensure running status poll.
export function ensureRunningStatusPoll() {
  if (uiState.runningStatusPollId != null) return;
  // Lightweight running-state refresh used by topbar pill + play/stop affordances.
  uiState.runningStatusPollId = window.setInterval(() => {
    void guarded(async () => {
      const allInstances = state.instances?.instances ?? [];
      if (!allInstances.length) {
        uiState.lastRunningSignature = "";
        updateTopbarRunningPill(0);
        return;
      }
      const runningSnapshot = await getRunningSnapshot(allInstances);
      updateTopbarRunningPill(runningSnapshot.count);
      const stoppedSinceLastPoll = [...uiState.previouslyRunningInstanceIds].some((id) => !runningSnapshot.byId.get(id));
      uiState.previouslyRunningInstanceIds = new Set(
        [...runningSnapshot.byId.entries()].filter(([, running]) => running).map(([id]) => id)
      );
      if (stoppedSinceLastPoll) {
        // The backend saved playtime and last-played time when the game closed.
        try {
          state.instances = await backend.instancesList();
          invalidateHomeData();
          if (uiState.activeView === "library") await renderInstances();
        } catch {
          // Keep the old list; the next full refresh will pick it up.
        }
      }
      const nextSignature = buildRunningSignature(allInstances, runningSnapshot);
      if (nextSignature !== uiState.lastRunningSignature) {
        uiState.lastRunningSignature = nextSignature;
        refreshVisibleLaunchAffordances();
      }
    });
  }, 3000);
}

export const PRESET_AVAILABILITY_CACHE = new Map<string, boolean>();

export function getPresetAvailabilityCacheKey(projectId: string, loader: LoaderKind, mcVersion: string) {
  return `${projectId}|${loader}|${mcVersion}`;
}

export async function hasCompatiblePresetPackUpload(projectId: string, loader: LoaderKind, mcVersion: string): Promise<boolean> {
  const gameVersion = String(mcVersion || "").trim();
  if (!gameVersion || loader === "vanilla") return false;
  const key = getPresetAvailabilityCacheKey(projectId, loader, gameVersion);
  const cached = PRESET_AVAILABILITY_CACHE.get(key);
  if (typeof cached === "boolean") return cached;

  const params = new URLSearchParams();
  params.set("game_versions", JSON.stringify([gameVersion]));
  params.set("loaders", JSON.stringify([loader]));
  const url = `https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version?${params.toString()}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Modrinth lookup failed (${res.status})`);
  const versions = await res.json();
  const ok = Array.isArray(versions) && versions.length > 0;
  PRESET_AVAILABILITY_CACHE.set(key, ok);
  return ok;
}

// Fill instance preset dropdown.
export function fillInstancePresetDropdown(
  selectedId: string | null,
  loader: LoaderKind = "fabric",
  mcVersion = "",
  availability: Partial<Record<Exclude<InstancePresetId, "none">, boolean | null>> = {}
) {
  instancePreset.innerHTML = "";

  const none = document.createElement("option");
  none.value = "none";
  none.textContent = "None (Custom)";
  instancePreset.appendChild(none);

  for (const id of Object.keys(INSTANCE_PRESETS) as Array<Exclude<InstancePresetId, "none">>) {
    const p = INSTANCE_PRESETS[id];
    const opt = document.createElement("option");
    opt.value = id;
    const mappedProject = PRESET_MODRINTH_PACK_PROJECTS[id];
    let disabled = loader === "vanilla";
    let label = p.name;

    if (loader === "vanilla") {
      label = `${p.name} (Not available on vanilla)`;
      disabled = true;
    } else if (!mappedProject) {
      label = `${p.name} (coming soon)`;
      disabled = true;
    } else if (mappedProject) {
      const status = availability[id];
      if (status === null) {
        label = `${p.name} (Checking upload availability...)`;
        disabled = true;
      } else if (status === false) {
        label = `${p.name} (Not uploaded for ${loader} ${mcVersion || "selected version"})`;
        disabled = true;
      }
    }

    opt.textContent = label;
    opt.disabled = disabled;
    instancePreset.appendChild(opt);
  }

  const wanted = (selectedId ?? "none") as InstancePresetId;
  const safe =
    wanted === "none"
      ? "none"
      : availablePresetIdsForLoader(loader).includes(wanted) &&
          !!instancePreset.querySelector(`option[value="${wanted}"]:not([disabled])`)
        ? wanted
        : "none";
  instancePreset.value = safe;
}

export async function refreshPresetDropdownAvailability(
  selectedId: string | null,
  loader: LoaderKind = "fabric",
  mcVersion = ""
) {
  const token = ++uiState.presetAvailabilityRequestToken;
  const availability: Partial<Record<Exclude<InstancePresetId, "none">, boolean | null>> = {};
  for (const id of Object.keys(PRESET_MODRINTH_PACK_PROJECTS) as Array<Exclude<InstancePresetId, "none">>) {
    availability[id] = null;
  }
  fillInstancePresetDropdown(selectedId, loader, mcVersion, availability);

  if (loader === "vanilla") return;
  const gameVersion = String(mcVersion || "").trim();
  if (!gameVersion) {
    for (const id of Object.keys(PRESET_MODRINTH_PACK_PROJECTS) as Array<Exclude<InstancePresetId, "none">>) {
      availability[id] = false;
    }
    fillInstancePresetDropdown(selectedId, loader, mcVersion, availability);
    return;
  }

  const checks = await Promise.all(
    (Object.keys(PRESET_MODRINTH_PACK_PROJECTS) as Array<Exclude<InstancePresetId, "none">>).map(async (id) => {
      const projectId = PRESET_MODRINTH_PACK_PROJECTS[id];
      if (!projectId) return [id, true] as const;
      try {
        const ok = await hasCompatiblePresetPackUpload(projectId, loader, gameVersion);
        return [id, ok] as const;
      } catch {
        // Keep presets selectable if availability check fails due to transient network/API issues.
        return [id, true] as const;
      }
    })
  );

  if (token !== uiState.presetAvailabilityRequestToken) return;
  for (const [id, ok] of checks) availability[id] = ok;
  fillInstancePresetDropdown(selectedId, loader, mcVersion, availability);
}

// Apply instance preset.
export async function applyInstancePreset(instanceId: string, mcVersion: string, loader: LoaderKind, presetId: InstancePresetId) {
  if (presetId === "none") return;
  if (loader === "vanilla") {
    appendLog(`[preset] "${presetId}" is not available on vanilla instances.`);
    return;
  }
  const preset = INSTANCE_PRESETS[presetId];
  if (!preset) return;
  const presetModrinthPackProject = PRESET_MODRINTH_PACK_PROJECTS[presetId as Exclude<InstancePresetId, "none">];
  if (presetModrinthPackProject) {
    const inst =
      (state.instances?.instances ?? []).find((x: any) => String(x.id) === instanceId) ?? null;
    setStatus(`Applying instance preset "${preset.name}"...`);
    try {
      appendLog(`[preset] Selecting "${preset.name}" for instance ${instanceId}.`);
      appendLog(
        `[preset] Applying pack-backed preset "${preset.name}" from Modrinth project "${presetModrinthPackProject}".`
      );
      try {
        await backend.rollbackCreateSnapshot(
          instanceId,
          "instance-preset",
          `Before applying preset ${preset.name}`
        );
      } catch (err: any) {
        appendLog(`[rollback] Snapshot skipped: ${String(err?.message ?? err)}`);
      }

      const applied = await backend.modrinthPacksApplyToInstance(instanceId, {
        projectId: presetModrinthPackProject,
        mcVersion,
        loader,
        requireCompatibility: true,
        memoryMb: Number(inst?.memoryMb ?? 4096)
      });

      await backend.instancesUpdate(instanceId, { instancePreset: presetId });
      appendLog(
        `[preset] Applied "${preset.name}" from Modrinth project "${presetModrinthPackProject}" (${applied.version?.versionNumber ?? "latest"}).`
      );
      await refreshEditedInstanceWorkspace(uiState.activeModalTab);
      return;
    } finally {
      setStatus("");
    }
  }
  const resolved = resolvePresetVariantForLoader(preset, loader, mcVersion);
  if (!resolved) {
    appendLog(`[preset] "${preset.name}" has no usable variant definition.`);
    return;
  }
  const variant = resolved.variant;
  const usesFallback = resolved.sourceLoader !== loader;

  setStatus(`Applying instance preset "${preset.name}"...`);

  try {
    appendLog(`[preset] Selecting "${preset.name}" for instance ${instanceId}.`);
    appendLog(`[preset] Resolved profile bucket: ${resolved.mcBucket} (mc=${mcVersion}, loader=${loader}).`);
    if (usesFallback) {
      appendLog(
        `[preset] Using ${resolved.sourceLoader} preset profile as fallback for loader ${loader}.`
      );
    }
    try {
      await backend.rollbackCreateSnapshot(
        instanceId,
        "instance-preset",
        `Before applying preset ${preset.name}`
      );
    } catch (err: any) {
      appendLog(`[rollback] Snapshot skipped: ${String(err?.message ?? err)}`);
    }

    if (loader !== "vanilla") {
      for (const mod of CATALOG) {
        const requiredForLoader = !!mod.required && (loader === "fabric" || loader === "quilt");
        const shouldEnable = (loader === "fabric" && mod.id === "fabric-api") || requiredForLoader || variant.enableMods.includes(mod.id);
        try {
          await backend.modsSetEnabled(instanceId, mod.id, shouldEnable);
        } catch (err: any) {
          appendLog(`[preset] Failed toggling mod ${mod.id}: ${String(err?.message ?? err)}`);
        }
      }
    }

    for (const pack of PACK_CATALOG) {
      const shouldEnable = !!pack.required || variant.enablePacks.includes(pack.id);
      try {
        await backend.packsSetEnabled(instanceId, pack.id, shouldEnable);
      } catch (err: any) {
        appendLog(`[preset] Failed toggling pack ${pack.id}: ${String(err?.message ?? err)}`);
      }
    }

    await backend.instancesUpdate(instanceId, { memoryMb: variant.memoryMb, instancePreset: presetId });

    // Resolve and install only enabled entries.
    if (loader !== "vanilla") {
      await backend.modsRefresh(instanceId, mcVersion);

      // Preset-specific fallback chain:
      // If a target preset mod is unavailable for this MC version, attempt alternatives.
      const typedPresetId = presetId as Exclude<InstancePresetId, "none">;
      const fallbackChains = PRESET_MOD_FALLBACKS[typedPresetId] ?? {};
      const sharedPool = PRESET_SHARED_FALLBACKS[typedPresetId] ?? [];
      const desiredMods = variant.enableMods.filter((id) => CATALOG_ID_SET.has(id));
      const modsAfterInitialRefresh = await backend.modsList(instanceId);
      const statusById = new Map<string, any>((modsAfterInitialRefresh?.mods || []).map((m: any) => [String(m.id), m]));

      for (const wantedId of desiredMods) {
        const wanted = statusById.get(wantedId);
        if (wanted?.status === "ok") continue;

        const chain = uniqueCatalogIds([
          ...(fallbackChains[wantedId] || []),
          ...sharedPool,
          ...GLOBAL_SAFE_FALLBACKS
        ]).filter((id) => id !== wantedId);
        if (!chain.length) continue;

        appendLog(
          `[preset] ${wantedId} unavailable for ${mcVersion}; trying fallbacks: ${chain.join(", ")}`
        );

        let resolvedFallback: string | null = null;
        for (const candidateId of chain) {
          const known = statusById.get(candidateId);
          // Fast path: already resolved/installed from earlier preset toggles.
          if (known?.status === "ok") {
            resolvedFallback = candidateId;
            break;
          }

          try {
            await backend.modsSetEnabled(instanceId, candidateId, true);
            await backend.modsRefreshSelected(instanceId, mcVersion, [candidateId]);
            const afterCandidate = await backend.modsList(instanceId);
            const candidate = (afterCandidate?.mods || []).find((m: any) => String(m.id) === candidateId);
            if (candidate) statusById.set(candidateId, candidate);
            if (candidate?.status === "ok") {
              resolvedFallback = candidateId;
              break;
            }
          } catch (err: any) {
            appendLog(
              `[preset] Fallback candidate ${candidateId} failed: ${String(err?.message ?? err)}`
            );
          }
        }

        if (resolvedFallback) {
          try {
            await backend.modsSetEnabled(instanceId, wantedId, false);
          } catch {}
          appendLog(`[preset] Replaced ${wantedId} with fallback ${resolvedFallback}.`);
        } else {
          appendLog(`[preset] No compatible fallback found for ${wantedId} on ${mcVersion} (${loader}).`);
        }
      }
    }
    await backend.packsRefresh(instanceId, mcVersion);

    const afterMods = loader !== "vanilla" ? await backend.modsList(instanceId) : { mods: [] as any[] };
    const afterPacks = await backend.packsList(instanceId);

    for (const mod of afterMods?.mods ?? []) {
      const requiredForLoader = !!mod.required && (loader === "fabric" || loader === "quilt");
      const shouldEnable = (loader === "fabric" && mod.id === "fabric-api") || requiredForLoader || variant.enableMods.includes(mod.id);
      if (shouldEnable && mod.status !== "ok") {
        appendLog(`[preset] Mod unavailable for ${mcVersion}: ${mod.name ?? mod.id} (${mod.status})`);
      }
    }
    for (const pack of afterPacks?.items ?? []) {
      const shouldEnable = !!pack.required || variant.enablePacks.includes(pack.id);
      if (shouldEnable && pack.status !== "ok") {
        appendLog(`[preset] Pack unavailable for ${mcVersion}: ${pack.name ?? pack.id} (${pack.status})`);
      }
    }

    appendLog(`[preset] Applied instance preset "${preset.name}" to ${mcVersion}.`);
  } finally {
    setStatus("");
  }
}

// Optimize active modal instance.
export async function optimizeActiveModalInstance() {
  const id = uiState.editInstanceId;
  if (!id) {
    alert("Select an instance first.");
    return;
  }
  const profile = (optProfile.value || "balanced") as "conservative" | "balanced" | "aggressive";
  const preview = await backend.optimizerPreview(profile);
  const yes = await showLauncherConfirm(
    [
      `Optimize instance with profile "${profile}"?`,
      "",
      `Hardware: ${preview.hardware.cpuModel} (${preview.hardware.cpuCores} cores)`,
      `RAM: ${preview.hardware.totalRamMb} MB`,
      preview.hardware.gpuModel ? `GPU: ${preview.hardware.gpuModel}` : "GPU: unknown",
      "",
      `Will set memory: ${preview.memoryMb} MB`,
      `GC: ${preview.gc}`,
      `Will enable mods: ${preview.modsToEnable.join(", ")}`
    ].join("\n")
  );
  if (!yes) return;

  await backend.optimizerApply(id, profile);
  state.instances = await backend.instancesList();
  await renderInstances();
  appendLog(`[optimizer] Applied ${profile} optimization.`);
}

// Restore active modal optimization.
export async function restoreActiveModalOptimization() {
  const id = uiState.editInstanceId;
  if (!id) {
    alert("Select an instance first.");
    return;
  }
  const yes = await showLauncherConfirm("Restore optimizer defaults for this instance?");
  if (!yes) return;
  await backend.optimizerRestore(id);
  state.instances = await backend.instancesList();
  await renderInstances();
  appendLog("[optimizer] Restored optimization defaults.");
}

// Ensure fabric api for fabric instance.
export async function ensureFabricApiForFabricInstance(instanceId: string, mcVersion: string, loader: LoaderKind) {
  if (loader !== "fabric") return;
  const hasFabricApi = CATALOG.some((m) => m.id === "fabric-api");
  if (!hasFabricApi) return;
  try {
    await backend.modsSetEnabled(instanceId, "fabric-api", true);
    await backend.modsRefresh(instanceId, mcVersion);
    appendLog(`[mods] Ensured Fabric API is installed for Fabric instance ${instanceId}.`);
  } catch (err: any) {
    appendLog(`[mods] Failed ensuring Fabric API: ${String(err?.message ?? err)}`);
  }
}

export function syncModalFieldsFromInstance(i: any) {
  newName.value = i.name ?? "";
  newMem.value = String(i.memoryMb ?? 4096);
  newVersion.value = i.mcVersion ?? "";
  const runtimeLoader = String(i.loader || "fabric").trim().toLowerCase();
  createLoaderType.value = getInstanceDisplayLoader(i);
  createLoaderVersion.value =
    runtimeLoader === "fabric"
      ? i.fabricLoaderVersion ?? ""
      : runtimeLoader === "quilt"
        ? i.quiltLoaderVersion ?? ""
        : runtimeLoader === "forge"
          ? i.forgeVersion ?? ""
          : runtimeLoader === "neoforge"
            ? i.neoforgeVersion ?? ""
            : "";
  updateCreateLoaderUi();
  uiState.modalInstanceSyncEnabled = i.syncEnabled !== false;
  renderModalInstanceSyncToggle();
}

export async function refreshEditedInstanceWorkspace(targetTab: ModalTabId = uiState.activeModalTab) {
  if (uiState.modalMode !== "edit" || !uiState.editInstanceId) return null;
  state.instances = await backend.instancesList();
  await renderInstances();
  const inst = (state.instances?.instances ?? []).find((x: any) => String(x.id) === String(uiState.editInstanceId)) ?? null;
  if (!inst) return null;

  syncModalFieldsFromInstance(inst);
  await refreshPresetDropdownAvailability(
    inst.instancePreset ?? "none",
    getInstanceDisplayLoader(inst),
    String(inst.mcVersion || "")
  );
  await fillInstanceAccountDropdown(inst.accountId ?? null);
  await renderServerEntries(inst.id);

  if (targetTab === "installed" || targetTab === "discover") {
    await renderLocalContent(inst.id);
  }
  if (targetTab === "installed" || targetTab === "discover") {
    await renderInstanceMods(inst.id);
  }
  if (targetTab === "discover") {
    await runInstanceModrinthContentSearch(inst.id);
  }
  if (uiState.selectedInstanceId && String(uiState.selectedInstanceId) === String(inst.id)) {
    await renderInstancePage();
    if (uiState.librarySurface === "discover") {
      await renderDiscoverPage();
    }
  }

  return inst;
}

export function renderInstanceIconInto(target: HTMLElement, inst: any, iconData: string | null) {
  const name = String(inst?.name || "Instance");
  const type = deriveInstanceType(inst);
  const src = iconData || fallbackPackIconDataUrl(name, type === "custom" ? "green" : "blue");
  target.innerHTML = "";
  const img = document.createElement("img");
  img.src = src;
  img.alt = `${name} icon`;
  img.style.width = "100%";
  img.style.height = "100%";
  img.style.objectFit = "cover";
  img.style.borderRadius = "inherit";
  target.appendChild(img);
}

export function buildInstanceInstalledEntries(snapshot: Awaited<ReturnType<typeof getInstanceLocalContentSnapshot>>) {
  const entries: Array<{
    kind: "mods" | "resourcepacks" | "shaderpacks";
    name: string;
    size: number;
    title: string;
    description: string;
    author: string | null;
    source: string | null;
    projectId?: string | null;
    enabled: boolean;
    modifiedMs?: number;
    raw: any;
  }> = [];

  for (const item of snapshot.mods) {
    const meta = snapshot.modMetadataByName[String(item.name || "").toLowerCase()] || {};
    entries.push({
      kind: "mods",
      name: item.name,
      size: Number(item.size || 0),
      title: meta?.title || getPrettyName("mods", item.name),
      description: meta?.description || inferLocalModDescription(item.name),
      author: meta?.author || null,
      source: meta?.source === "curseforge" ? "CurseForge" : meta?.source === "modrinth" ? "Modrinth" : null,
      projectId: meta?.projectId || null,
      enabled: !String(item.name || "").endsWith(".disabled"),
      modifiedMs: Number(item.modifiedMs || 0) || undefined,
      raw: item
    });
  }

  for (const kind of ["resourcepacks", "shaderpacks"] as const) {
    for (const item of snapshot[kind]) {
      const meta = snapshot.packMetadataByName[`${kind}:${String(item.name || "").toLowerCase()}`] || {};
      entries.push({
        kind,
        name: item.name,
        size: Number(item.size || 0),
        title: meta?.title || getPrettyName(kind, item.name),
        description:
          meta?.description ||
          (kind === "shaderpacks" ? "Local shader pack scoped to this instance." : "Local resource pack scoped to this instance."),
        author: meta?.author || null,
        source: meta?.source === "modrinth" ? "Modrinth" : null,
        projectId: meta?.projectId || null,
        enabled: !String(item.name || "").endsWith(".disabled"),
        modifiedMs: Number(item.modifiedMs || 0) || undefined,
        raw: item
      });
    }
  }

  const grouped = new Map<string, any>();
  for (const entry of entries) {
    const sourceKey = String(entry.source || "local").toLowerCase();
    const projectKey = String(entry.projectId || "").trim();
    const titleKey = normalizeInstalledProjectKey(entry.title || entry.name);
    const key = projectKey
      ? `${entry.kind}:${sourceKey}:${projectKey}`
      : `${entry.kind}:${sourceKey}:${titleKey}`;
    const current = grouped.get(key);
    if (!current) {
      grouped.set(key, {
        ...entry,
        names: [entry.name],
        duplicateCount: 1
      });
      continue;
    }
    current.names.push(entry.name);
    current.duplicateCount += 1;
    current.size += Number(entry.size || 0);
    current.enabled = current.enabled || entry.enabled;
    current.modifiedMs = Math.max(Number(current.modifiedMs || 0), Number(entry.modifiedMs || 0)) || undefined;
    if (String(entry.description || "").length > String(current.description || "").length) current.description = entry.description;
    if (!current.author && entry.author) current.author = entry.author;
    if (!current.source && entry.source) current.source = entry.source;
    if (!current.projectId && entry.projectId) current.projectId = entry.projectId;
  }

  return Array.from(grouped.values()).sort((a, b) =>
    String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base", numeric: true })
  );
}

export function getDefaultInstanceContentUpdateState(): InstanceContentUpdateState {
  return { status: "idle", items: [], updateableCount: 0 };
}

export function getInstanceContentUpdateState(instanceId: string): InstanceContentUpdateState {
  return instanceContentUpdateStateByInstance.get(instanceId) || getDefaultInstanceContentUpdateState();
}

export function setInstanceUpdateButtonState(instanceId: string) {
  const state = getInstanceContentUpdateState(instanceId);
  const isChecking = state.status === "checking";
  const hasUpdates = state.status === "ready" && state.updateableCount > 0;
  instanceUpdateContentBtn.disabled = !hasUpdates;
  instanceUpdateContentBtn.classList.toggle("btnPrimary", hasUpdates);
  instanceUpdateContentBtn.textContent = isChecking ? "Checking..." : "Update all";
  setButtonAssetIcon(instanceUpdateContentBtn, ICON_ASSETS.download);
}

export function findInstanceContentUpdate(entry: any, state: InstanceContentUpdateState) {
  if (!state.items.length) return null;
  const source = String(entry?.source || "").trim().toLowerCase();
  const projectId = String(entry?.projectId || "").trim();
  if (source && projectId) {
    const byProject = state.items.find(
      (item: any) =>
        String(item?.kind || "") === String(entry?.kind || "") &&
        String(item?.source || "").trim().toLowerCase() === source &&
        String(item?.projectId || "").trim() === projectId
    );
    if (byProject) return byProject;
  }
  const names = new Set((Array.isArray(entry?.names) ? entry.names : [entry?.name]).map((value: any) => String(value || "").toLowerCase()));
  return state.items.find((item: any) =>
    String(item?.kind || "") === String(entry?.kind || "") &&
    (Array.isArray(item?.currentFileNames) ? item.currentFileNames : []).some((value: any) => names.has(String(value || "").toLowerCase()))
  ) || null;
}

export async function refreshInstanceContentUpdateState(instanceId: string, force = false) {
  const current = getInstanceContentUpdateState(instanceId);
  if (!force && (current.status === "checking" || current.status === "ready")) {
    setInstanceUpdateButtonState(instanceId);
    return current;
  }
  instanceContentUpdateStateByInstance.set(instanceId, { status: "checking", items: [], updateableCount: 0 });
  setInstanceUpdateButtonState(instanceId);
  try {
    const result = await withTimeout(
      backend.contentCheckUpdates(instanceId),
      15000,
      `contentCheckUpdates(${instanceId})`
    );
    const nextState: InstanceContentUpdateState = {
      status: "ready",
      items: Array.isArray(result?.items) ? result.items : [],
      updateableCount: Math.max(0, Number(result?.updateableCount || 0) || 0),
      checkedAt: Number(result?.checkedAt || 0) || Date.now()
    };
    instanceContentUpdateStateByInstance.set(instanceId, nextState);
    setInstanceUpdateButtonState(instanceId);
    if (uiState.selectedInstanceId === instanceId && uiState.selectedInstanceTab === "content") {
      void renderInstanceInstalledList(instanceId);
    }
    return nextState;
  } catch (err: any) {
    const failedState: InstanceContentUpdateState = {
      status: "error",
      items: [],
      updateableCount: 0,
      error: String(err?.message ?? err)
    };
    instanceContentUpdateStateByInstance.set(instanceId, failedState);
    setInstanceUpdateButtonState(instanceId);
    appendLog(`[content-updates] Failed checking updates for ${instanceId}: ${failedState.error}`);
    if (uiState.selectedInstanceId === instanceId && uiState.selectedInstanceTab === "content") {
      void renderInstanceInstalledList(instanceId);
    }
    return failedState;
  }
}

export async function applyInstanceContentUpdates(instanceId: string, updates: any[]) {
  const actionable = updates.filter((item) => item?.canUpdate && item?.updateAvailable);
  if (!actionable.length) {
    setStatus("No updates available.");
    return;
  }
  setStatus(`Applying ${actionable.length} content update${actionable.length === 1 ? "" : "s"}...`);
  let appliedCount = 0;
  const failures: string[] = [];
  for (const item of actionable) {
    const kind = String(item?.kind || "") as "mods" | "resourcepacks" | "shaderpacks";
    const source = String(item?.source || "").trim().toLowerCase();
    const projectId = String(item?.projectId || "").trim();
    const latestVersionId = String(item?.latestVersionId || "").trim() || undefined;
    if (!projectId || !kind) continue;
    try {
      let result: any = null;
      if (kind === "mods" && source === "curseforge") {
        result = await backend.curseforgeModsInstall(instanceId, projectId, latestVersionId);
      } else if (kind === "mods") {
        result = await backend.modrinthModsInstall(instanceId, projectId, latestVersionId);
      } else {
        result = await backend.modrinthContentInstall(
          instanceId,
          kind === "shaderpacks" ? "shaderpack" : "resourcepack",
          projectId,
          latestVersionId
        );
      }
      const installedFileName = String(result?.fileName || "").trim();
      for (const currentName of Array.isArray(item?.currentFileNames) ? item.currentFileNames : []) {
        const safeCurrentName = String(currentName || "").trim();
        if (!safeCurrentName || (installedFileName && safeCurrentName === installedFileName)) continue;
        try {
          await backend.contentRemove(instanceId, kind, safeCurrentName);
        } catch {
          // Keep the new install even if an old file cleanup fails.
        }
      }
      appliedCount += 1;
      appendLog(`[content-updates] Updated ${String(item?.title || projectId)} from ${source || "catalog"}.`);
    } catch (err: any) {
      const msg = `${String(item?.title || projectId)}: ${String(err?.message ?? err)}`;
      failures.push(msg);
      appendLog(`[content-updates] ${msg}`);
    }
  }
  instanceContentUpdateStateByInstance.delete(instanceId);
  await renderInstanceInstalledList(instanceId);
  void refreshInstanceContentUpdateState(instanceId, true);
  if (appliedCount > 0) {
    setStatus(`Applied ${appliedCount} content update${appliedCount === 1 ? "" : "s"}.`);
  } else {
    setStatus("No content updates were applied.");
  }
  if (failures.length) {
    alert(`Some updates failed:\n${failures.join("\n")}`);
  }
}

export async function openInstancePage(instance: any, tab: InstancePageTab = "content") {
  uiState.selectedInstanceId = String(instance?.id || "");
  cacheSelectedInstanceSnapshot(instance);
  uiState.selectedInstanceTab = tab;
  setLibrarySurface("instance");
  setView("library");
  await renderInstancePage();
}

export async function renderInstanceInstalledList(instanceId: string) {
  const inst = getSelectedInstance();
  const search = String(instanceInstalledSearch.value || "").trim().toLowerCase();
  const snapshot = await getInstanceLocalContentSnapshot(instanceId, () => {
    if (uiState.selectedInstanceId === instanceId && uiState.librarySurface === "instance") {
      void renderInstanceInstalledList(instanceId);
    }
  });
  const entries = buildInstanceInstalledEntries(snapshot);
  const updatesState = getInstanceContentUpdateState(instanceId);
  const filtered = entries.filter((entry) => {
    const update = findInstanceContentUpdate(entry, updatesState);
    if (uiState.instanceContentFilter !== "all" && uiState.instanceContentFilter !== "updates" && entry.kind !== uiState.instanceContentFilter) {
      return false;
    }
    if (uiState.instanceContentFilter === "updates" && !(update?.canUpdate && update?.updateAvailable)) {
      return false;
    }
    if (!search) return true;
    const haystack = [
      entry.title,
      entry.description,
      entry.author,
      ...(Array.isArray(entry.names) ? entry.names : [entry.name]),
      entry.source,
      update?.latestVersionName
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(search);
  });

  const totalCount = entries.length;
  const kindsCount = {
    mods: entries.filter((entry) => entry.kind === "mods").length,
    resourcepacks: entries.filter((entry) => entry.kind === "resourcepacks").length,
    shaderpacks: entries.filter((entry) => entry.kind === "shaderpacks").length
  };
  const updateSummary =
    updatesState.status === "checking"
      ? "Checking for updates..."
      : updatesState.status === "error"
        ? "Could not check for updates right now."
        : `${updatesState.updateableCount} update${updatesState.updateableCount === 1 ? "" : "s"} available`;
  instanceContentSummary.textContent =
    uiState.instanceContentFilter === "updates"
      ? updatesState.status === "checking"
        ? "Checking installed content for updates..."
        : updatesState.updateableCount > 0
          ? `${filtered.length} update${filtered.length === 1 ? "" : "s"} available for this instance.`
          : "No updates are currently available for this instance."
      : `${filtered.length} of ${totalCount} installed items shown • ${kindsCount.mods} mods • ${kindsCount.resourcepacks} resource packs • ${kindsCount.shaderpacks} shaders • ${updateSummary}`;

  instanceInstalledList.innerHTML = "";
  setActiveInstanceContentMenu(null, null, false);
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "emptyInstances";
    empty.innerHTML =
      uiState.instanceContentFilter === "updates"
        ? updatesState.status === "checking"
          ? "<strong>Checking for updates</strong><p>Fishbattery is looking across the supported platforms for newer compatible files.</p>"
          : "<strong>No updates available</strong><p>Everything installed in this instance is already on the latest compatible build we could find.</p>"
        : "<strong>No installed content matched</strong><p>Try a different search or filter, or browse for new content.</p>";
    instanceInstalledList.appendChild(empty);
    return;
  }

  for (const entry of filtered) {
    const row = document.createElement("div");
    row.className = "instanceInstalledRow";

    const left = document.createElement("div");
    left.className = "instanceInstalledIdentity";

    const thumb = document.createElement("div");
    thumb.className = "instanceInstalledThumb";
    renderInstanceIconInto(thumb, { name: entry.title, libraryType: entry.kind === "mods" ? "custom" : "modpack" }, entry.kind === "mods"
      ? snapshot.modMetadataByName[String(entry.name || "").toLowerCase()]?.iconUrl || null
      : snapshot.packMetadataByName[`${entry.kind}:${String(entry.name || "").toLowerCase()}`]?.iconUrl || null);

    const meta = document.createElement("div");
    meta.className = "instanceInstalledMeta";

    const titleRow = document.createElement("div");
    titleRow.className = "instanceInstalledTitleRow";
    const title = document.createElement("strong");
    title.textContent = entry.title;
    const chip = document.createElement("span");
    chip.className = "instanceBadge instanceBadgeNeutral";
    chip.textContent = entry.kind === "mods" ? "Mod" : entry.kind === "resourcepacks" ? "Resource Pack" : "Shader";
    titleRow.append(title, chip);
    const update = findInstanceContentUpdate(entry, updatesState);
    if (update?.canUpdate && update?.updateAvailable) {
      const updateChip = document.createElement("span");
      updateChip.className = "instanceBadge instanceBadgeAccent";
      updateChip.textContent = "Update available";
      titleRow.appendChild(updateChip);
    }

    const desc = document.createElement("div");
    desc.className = "instanceInstalledDescription";
    desc.textContent = entry.description;

    const sub = document.createElement("div");
    sub.className = "instanceInstalledSubline";
    const subBits = [
      entry.author ? `by ${entry.author}` : null,
      entry.source,
      update?.canUpdate && update?.updateAvailable && update?.latestVersionName ? `Latest ${String(update.latestVersionName)}` : null,
      entry.duplicateCount > 1 ? `${entry.duplicateCount} files` : null,
      formatBytes(entry.size),
      entry.enabled ? "Enabled" : "Disabled"
    ].filter(Boolean);
    sub.textContent = subBits.join(" • ");

    meta.append(titleRow, desc, sub);
    left.append(thumb, meta);

    const right = document.createElement("div");
    right.className = "instanceInstalledActions";

    if (update?.canUpdate && update?.updateAvailable) {
      const updateBtn = document.createElement("button");
      updateBtn.className = "btn btnPrimary";
      updateBtn.textContent = "Update";
      setButtonAssetIcon(updateBtn, ICON_ASSETS.download);
      updateBtn.onclick = () =>
        guarded(async () => {
          await applyInstanceContentUpdates(instanceId, [update]);
          if (uiState.editInstanceId === instanceId) {
            await renderLocalContent(instanceId);
          }
        });
      right.appendChild(updateBtn);
    }

    const toggle = document.createElement("button");
    toggle.className = "btn";
    toggle.textContent = entry.enabled ? "Disable" : "Enable";
    setButtonAssetIcon(toggle, ICON_ASSETS.block);
    toggle.onclick = () =>
      guarded(async () => {
        for (const fileName of Array.isArray(entry.names) ? entry.names : [entry.name]) {
          await backend.contentToggleEnabled(instanceId, entry.kind, fileName, !entry.enabled);
        }
        await renderInstanceInstalledList(instanceId);
        if (uiState.editInstanceId === instanceId) {
          await renderLocalContent(instanceId);
        }
      });

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "iconBtn danger instanceInstalledDeleteBtn";
    deleteBtn.type = "button";
    deleteBtn.setAttribute("aria-label", `Delete ${entry.title}`);
    setIconButtonAsset(deleteBtn, ICON_ASSETS.trash, `Delete ${entry.title}`);
    deleteBtn.onclick = () =>
      guarded(async () => {
        setActiveInstanceContentMenu(null, null, false);
        for (const fileName of Array.isArray(entry.names) ? entry.names : [entry.name]) {
          await backend.contentRemove(instanceId, entry.kind, fileName);
        }
        await renderInstanceInstalledList(instanceId);
        if (uiState.editInstanceId === instanceId) {
          await renderLocalContent(instanceId);
        }
      });

    const menuWrap = document.createElement("div");
    menuWrap.className = "instanceInstalledMenu";

    const menuBtn = document.createElement("button");
    menuBtn.className = "iconBtn instanceInstalledMenuBtn";
    menuBtn.type = "button";
    menuBtn.setAttribute("aria-haspopup", "menu");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-label", `More actions for ${entry.title}`);
    setIconButtonAsset(menuBtn, ICON_ASSETS.dotsVertical, `More actions for ${entry.title}`);

    const menu = document.createElement("div");
    menu.className = "dropdown instanceInstalledMenuDropdown";
    menu.setAttribute("role", "menu");

    const primaryFileName =
      (Array.isArray(entry.names) ? entry.names : [entry.name]).find((name: string) => !String(name || "").endsWith(".disabled")) ||
      (Array.isArray(entry.names) ? entry.names[0] : entry.name);

    const showFileBtn = document.createElement("button");
    showFileBtn.className = "instanceInstalledMenuItem";
    showFileBtn.type = "button";
    showFileBtn.setAttribute("role", "menuitem");
    showFileBtn.textContent = "Show file";
    showFileBtn.onclick = () =>
      guarded(async () => {
        setActiveInstanceContentMenu(null, null, false);
        if (!primaryFileName) return;
        await backend.contentRevealFile(instanceId, entry.kind, primaryFileName);
      });

    menu.append(showFileBtn);
    menuBtn.onclick = (ev) => {
      ev.stopPropagation();
      const isOpen = menu.classList.contains("open");
      setActiveInstanceContentMenu(menu, menuBtn, !isOpen);
    };
    menuWrap.append(menuBtn, menu);

    right.append(toggle, deleteBtn, menuWrap);
    row.append(left, right);
    instanceInstalledList.appendChild(row);
  }
  if (inst && uiState.editInstanceId === inst.id) {
    await renderLocalContent(inst.id);
  }
}

export async function renderInstancePage() {
  const inst = getSelectedInstance();
  if (!inst) {
    setLibrarySurface("library");
    setView("library");
    return;
  }
  const renderGeneration = ++uiState.renderInstancePageGeneration;
  const instanceId = String(inst.id || "");
  const renderTab = uiState.selectedInstanceTab;
  const supportsModdedContent = instanceSupportsModdedContent(inst);
  if (!supportsModdedContent && (uiState.instanceContentFilter === "mods" || uiState.instanceContentFilter === "shaderpacks")) {
    setInstanceContentFilter("resourcepacks");
  }
  instanceFilterMods.style.display = supportsModdedContent ? "" : "none";
  instanceFilterShaderpacks.style.display = supportsModdedContent ? "" : "none";
  instanceUploadModsOption.style.display = supportsModdedContent ? "" : "none";
  instanceUploadShaderpacksOption.style.display = supportsModdedContent ? "" : "none";
  renderInstanceIconInto(instanceHeroIcon, inst, null);
  if (instanceBreadcrumbs) {
    instanceBreadcrumbs.textContent = `Library / ${inst.name || "Instance"} / ${uiState.selectedInstanceTab[0].toUpperCase()}${uiState.selectedInstanceTab.slice(1)}`;
  }
  instanceHeroName.textContent = inst.name || "Instance";
  const playedMs = Number(inst?.playtimeMs || 0);
  const lastPlayed = Number(inst?.lastPlayedAt || 0);
  const playedLabel =
    playedMs > 0
      ? ` • Played ${formatPlaytime(playedMs)}${lastPlayed ? `, last played ${formatRelativeTimestamp(lastPlayed).toLowerCase()}` : ""}`
      : "";
  instanceHeroSubline.textContent = `${humanizeLoader(getInstanceDisplayLoader(inst))} ${inst.mcVersion || "unknown"} • ${getInstanceSourceLabel(inst)}${playedLabel}`;
  instanceHeroBadges.innerHTML = "";
  for (const label of [getInstanceTypeLabel(inst), getInstanceSourceLabel(inst), inst?.syncEnabled === false ? "Local only" : "Cloud sync"]) {
    const badge = document.createElement("span");
    badge.className = "instanceBadge instanceBadgeNeutral";
    badge.textContent = label;
    instanceHeroBadges.appendChild(badge);
  }

  let playState: InstanceLaunchVisualState = getInstanceLaunchVisualState(instanceId);
  const setInstancePlayButtonState = (state: InstanceLaunchVisualState) => {
    playState = state;
    applyInstanceLaunchButtonState(instancePlayBtn, state);
  };
  setInstancePlayButtonState(playState);
  instancePlayBtn.onclick = () =>
    void guarded(async () => {
      if (playState !== "idle") {
        setInstancePlayButtonState("idle");
        try {
          await backend.launchStop(instanceId);
        } catch (err) {
          setInstancePlayButtonState(getInstanceLaunchVisualState(instanceId));
          throw err;
        }
        setInstanceLaunchPending(instanceId, false);
      } else {
        setInstancePlayButtonState("launching");
        try {
          await launchForInstance(inst);
        } catch (err) {
          setInstancePlayButtonState("idle");
          throw err;
        }
      }
      await renderInstances();
      await renderInstancePage();
    });
  instanceOpenFolderBtn.onclick = () => void backend.instancesOpenFolder(instanceId);
  instanceEditBtn.onclick = () => void openInstanceWorkspace(inst, "general");
  btnBrowseInstanceContent.onclick = () => void openDiscoverPage(inst, uiState.discoverKind);
  instanceRefreshContentBtn.onclick = () =>
    void guarded(async () => {
      instanceContentUpdateStateByInstance.delete(instanceId);
      await renderInstanceInstalledList(instanceId);
      void refreshInstanceContentUpdateState(instanceId, true);
    });
  instanceUpdateContentBtn.onclick = () =>
    void guarded(async () => {
      const updateState = getInstanceContentUpdateState(instanceId);
      if (updateState.status !== "ready") {
        await refreshInstanceContentUpdateState(instanceId, true);
      }
      await applyInstanceContentUpdates(instanceId, getInstanceContentUpdateState(instanceId).items);
      await renderInstances();
    });
  instanceUploadFilesBtn.onclick = () => {
    setInstanceUploadMenuOpen(!instanceUploadFilesDropdown.classList.contains("open"));
  };
  instanceUploadModsOption.onclick = () => {
    setInstanceUploadMenuOpen(false);
    uiState.editInstanceId = instanceId;
    void pickAndAdd("mods");
  };
  instanceUploadShaderpacksOption.onclick = () => {
    setInstanceUploadMenuOpen(false);
    uiState.editInstanceId = instanceId;
    void pickAndAdd("shaderpacks");
  };
  instanceUploadResourcepacksOption.onclick = () => {
    setInstanceUploadMenuOpen(false);
    uiState.editInstanceId = instanceId;
    void pickAndAdd("resourcepacks");
  };
  instanceOpenWorldFolderBtn.onclick = () => void backend.instancesOpenSubfolder(instanceId, "saves");

  setInstanceTab(uiState.selectedInstanceTab);
  if (uiState.selectedInstanceTab === "content") {
    instanceContentSummary.textContent = "Loading installed content...";
    instanceInstalledList.innerHTML = "";
    setInstanceUpdateButtonState(instanceId);
  } else if (uiState.selectedInstanceTab === "worlds") {
    instanceWorldsSummary.textContent = "Loading worlds and saved servers...";
    instanceWorldsListPage.innerHTML = "";
  }

  void backend.instancesGetIcon(instanceId)
    .then((iconData) => {
      if (renderGeneration !== uiState.renderInstancePageGeneration) return;
      if (String(uiState.selectedInstanceId || "") !== instanceId || uiState.selectedInstanceTab !== renderTab) return;
      renderInstanceIconInto(instanceHeroIcon, inst, iconData || null);
    })
    .catch(() => {
      // Keep fallback icon when custom icon lookup fails.
    });

  void backend.launchIsRunning(instanceId)
    .then((running) => {
      if (renderGeneration !== uiState.renderInstancePageGeneration) return;
      if (String(uiState.selectedInstanceId || "") !== instanceId) return;
      setInstancePlayButtonState(running ? "running" : getInstanceLaunchVisualState(instanceId));
    })
    .catch(() => {
      if (renderGeneration !== uiState.renderInstancePageGeneration) return;
      if (String(uiState.selectedInstanceId || "") !== instanceId) return;
      setInstancePlayButtonState(getInstanceLaunchVisualState(instanceId));
    });

  if (uiState.selectedInstanceTab === "content") {
    void refreshInstanceContentUpdateState(instanceId).catch(() => {
      setInstanceUpdateButtonState(instanceId);
    });
    void renderInstanceInstalledList(instanceId).catch((err: any) => {
      if (renderGeneration !== uiState.renderInstancePageGeneration) return;
      if (String(uiState.selectedInstanceId || "") !== instanceId) return;
      instanceContentSummary.textContent = "Could not load installed content.";
      instanceInstalledList.innerHTML =
        "<div class=\"emptyInstances\"><strong>Installed content could not be loaded</strong><p>Try Refresh, or reopen the instance page.</p></div>";
      appendLog(`[instance] Installed content failed to load: ${String(err?.message ?? err)}`);
    });
  } else if (uiState.selectedInstanceTab === "worlds") {
    void renderInstanceWorldsPage(inst).catch((err: any) => {
      if (renderGeneration !== uiState.renderInstancePageGeneration) return;
      if (String(uiState.selectedInstanceId || "") !== instanceId) return;
      instanceWorldsSummary.textContent = "Could not load worlds and servers.";
      instanceWorldsListPage.innerHTML =
        "<div class=\"emptyInstances\"><strong>Worlds and servers could not be loaded</strong><p>Try Refresh, or reopen the instance page.</p></div>";
      appendLog(`[instance] Worlds page failed to load: ${String(err?.message ?? err)}`);
    });
  } else {
    renderSessionLogs();
  }
}

// Launch for instance.
export async function launchForInstance(inst: any, serverAddress?: string) {
  const instanceId = String(inst?.id || "").trim();
  let keepLaunchPending = false;
  if (instanceId) {
    uiState.lastLaunchedInstanceId = instanceId;
    setInstanceLaunchPending(instanceId, true);
  }
  try {
    const accounts = state.accounts?.accounts ?? [];
    const accountId = inst.accountId || state.accounts?.activeId || (accounts[0]?.id ?? null);
    if (!accountId) {
      appendLog("[ui] No account selected.", instanceId || null);
      return;
    }

    const s = getSettings();
    const validation = await backend.modsValidate(inst.id);
    const allIssues = validation.issues || [];
    const blockingIssues = allIssues.filter(isBlockingValidationIssue);
    const advisoryIssues = allIssues.filter((issue) => !isBlockingValidationIssue(issue));
    if (blockingIssues.length) {
      const detail = blockingIssues
        .slice(0, 8)
        .map((x) => `- ${x.title}`)
        .join("\n");
      const launchAnyway = await showLauncherConfirm(
        `Critical mod conflicts detected:\n${detail}\n\nUse "Update Mods" or fix duplicates first.\nLaunch anyway?`
      );
      if (!launchAnyway) return;
    } else if ((validation.issues || []).length) {
      appendLog("[validation] Advisory issues detected. Open Mods tab for details.", instanceId || null);
    }

    appendLog(
      serverAddress
        ? `[server] Launching ${inst.name} for ${serverAddress}...`
        : `[ui] Launching ${inst.name}...`,
      instanceId || null
    );
    renderLaunchDiagnosis(null);
    const launchRes = await backend.launch(inst.id, accountId, {
      jvmArgs: inst.jvmArgsOverride || s.jvmArgs,
      preLaunch: s.preLaunch,
      postExit: s.postExit,
      serverAddress
    });
    if (launchRes?.ok) {
      keepLaunchPending = true;
      trackEvent("instance_launch", { loader: String(inst.loader || ""), mc_version: String(inst.mcVersion || "") });
      recordHomeUsage(HOME_INSTANCE_USAGE_KEY, {
        id: String(inst.id || ""),
        label: String(inst.name || "Instance"),
        subtitle: `${humanizeLoader(getInstanceDisplayLoader(inst))} ${inst.mcVersion || "unknown"}`,
        sourceLabel: getInstanceSourceLabel(inst),
        imageUrl: null
      });
      invalidateHomeData();
      if (uiState.activeView === "home") void renderHomeView(true);
    }
    if (!launchRes?.ok) {
      const errText = String(launchRes?.error || "Unknown launch failure");
      appendLog(`[launcher] ${errText}`, instanceId || null);
      setStatus(errText);
      const diag = await runLaunchDiagnosis(inst.id);
      await maybeOfferRollback(inst.id, diag);
    }
  } finally {
    if (instanceId && !keepLaunchPending) {
      setInstanceLaunchPending(instanceId, false);
    }
  }
}

// Run Modrinth search for instance packs tab.
export async function runInstanceModrinthContentSearch(instanceId: string | null) {
  instanceContentSearchResults.innerHTML = "";
  if (!instanceId) {
    instanceContentResultsLabel.textContent = "Select an instance first";
    instanceContentSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    return;
  }

  const inst = (state.instances?.instances ?? []).find((x: any) => x.id === instanceId) ?? null;
  if (!inst) {
    instanceContentResultsLabel.textContent = "Select an instance first";
    instanceContentSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    return;
  }

  const kind = String(instanceContentSearchKind.value || "resourcepack") === "shaderpack" ? "shaderpack" : "resourcepack";
  const q = String(instanceContentSearchInput.value || "").trim();
  const kindLabel = kind === "shaderpack" ? "shader packs" : "resource packs";
  instanceContentResultsLabel.textContent = q ? `Search results for "${q}"` : `Popular ${kindLabel}`;
  instanceContentSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Searching...</div>';

  const data = await backend.modrinthContentSearch(instanceId, kind, q, String(inst.mcVersion || ""), 20);
  const hits = data?.hits ?? [];
  if (!hits.length) {
    instanceContentSearchResults.innerHTML = '<div class="muted" style="font-size:12px">No packs found.</div>';
    return;
  }

  instanceContentSearchResults.innerHTML = "";
  for (const h of hits) {
    const row = document.createElement("div");
    row.className = "modrinthResult";

    const img = document.createElement("img");
    const fallback = fallbackPackIconDataUrl(h.title, "blue");
    img.src = h.iconUrl || fallback;
    img.onerror = () => {
      if (img.src !== fallback) img.src = fallback;
    };
    row.appendChild(img);

    const left = document.createElement("div");
    left.style.display = "flex";
    left.style.flexDirection = "column";
    left.style.flex = "1";

    const title = document.createElement("div");
    title.className = "setLabel";
    title.textContent = h.title || "Unknown pack";
    left.appendChild(title);

    const desc = document.createElement("div");
    desc.className = "setHelp";
    desc.textContent = h.description || "No description.";
    left.appendChild(desc);

    const meta = document.createElement("div");
    meta.className = "setHelp";
    const downloads = Number(h.downloads || 0).toLocaleString();
    const follows = Number(h.follows || 0).toLocaleString();
    meta.textContent = `${h.kind === "shaderpack" ? "Shaderpack" : "Resource pack"} | by ${h.author || "unknown"} | ${downloads} downloads | ${follows} follows`;
    left.appendChild(meta);

    row.appendChild(left);

    const btn = document.createElement("button");
    btn.className = "btn";
    btn.textContent = h.installed ? "Installed" : "Install";
    if (h.installed) {
      btn.disabled = true;
    }
    btn.onclick = () =>
      guarded(async () => {
        btn.disabled = true;
        btn.textContent = "Installing...";
        try {
          const res = await backend.modrinthContentInstall(instanceId, kind, h.projectId, h.latestVersionId || undefined);
          appendLog(`[modrinth-${res.kind}] Installed ${h.title} (${res.versionName || "latest"})`);
          await refreshEditedInstanceWorkspace("discover");
        } catch (err: any) {
          btn.disabled = false;
          btn.textContent = "Install";
          alert(String(err?.message ?? err ?? "Could not install pack"));
        }
      });
    row.appendChild(btn);

    instanceContentSearchResults.appendChild(row);
  }
}

// Get launcher display name.
export function getLauncherDisplayName(a: any) {
  return a?.displayName ?? a?.email ?? a?.id ?? "Launcher account";
}

// ---------------- Instances (card layout) ----------------
export function getInstanceRecentMs(inst: any): number {
  return Math.max(Number(inst?.lastPlayedAt || 0), getInstanceCreatedMs(inst));
}

export function filteredInstances() {
  const q = (searchInstances.value || "").trim().toLowerCase();
  const items = [...(state.instances?.instances ?? [])]
    .filter((inst: any) => matchesInstanceFilter(inst))
    .filter((inst: any) => !q || buildInstanceSearchHaystack(inst).includes(q));

  items.sort((a: any, b: any) => {
    if (uiState.instanceSortMode === "name") {
      return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, { sensitivity: "base", numeric: true });
    }
    if (uiState.instanceSortMode === "version") {
      const versionCompare = compareMcVersions(String(a?.mcVersion || ""), String(b?.mcVersion || ""));
      if (versionCompare !== 0) return versionCompare;
    } else if (uiState.instanceSortMode === "loader") {
      const loaderCompare = humanizeLoader(getInstanceDisplayLoader(a)).localeCompare(humanizeLoader(getInstanceDisplayLoader(b)));
      if (loaderCompare !== 0) return loaderCompare;
    } else {
      // "Recent": most recently played first; never-played instances by creation time.
      const recentCompare = getInstanceRecentMs(b) - getInstanceRecentMs(a);
      if (recentCompare !== 0) return recentCompare;
    }
    return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, { sensitivity: "base", numeric: true });
  });

  return items;
}

export function renderLibrarySummaryCards(visibleItems: any[], allItems: any[], runningCount: number) {
  if (!librarySummaryCards) return;
  const total = allItems.length;
  const custom = allItems.filter((inst: any) => deriveInstanceType(inst) === "custom").length;
  const modpacks = allItems.filter((inst: any) => deriveInstanceType(inst) === "modpack").length;
  const localOnly = allItems.filter((inst: any) => inst?.syncEnabled === false).length;
  const cards = [
    {
      label: "Visible instances",
      value: String(visibleItems.length),
      detail: `${total} total in library`
    },
    {
      label: "Running now",
      value: String(runningCount),
      detail: `${custom} custom setups`
    },
    {
      label: "Modpack-based",
      value: String(modpacks),
      detail: `${allItems.length - modpacks - custom} imported`
    },
    {
      label: "Local-only",
      value: String(localOnly),
      detail: `${Math.max(0, total - localOnly)} sync enabled`
    }
  ];
  librarySummaryCards.innerHTML = cards
    .map(
      (card) => `
        <article class="librarySummaryCard">
          <span>${card.label}</span>
          <strong>${card.value}</strong>
          <small>${card.detail}</small>
        </article>
      `
    )
    .join("");
}

export function renderLibraryResultsMeta(visibleItems: any[]) {
  if (!libraryResultsMeta) return;
  const groupLabel =
    uiState.instanceGroupMode === "none"
      ? "Ungrouped"
      : uiState.instanceGroupMode === "type"
      ? "Grouped by type"
      : uiState.instanceGroupMode === "source"
      ? "Grouped by source"
      : uiState.instanceGroupMode === "loader"
      ? "Grouped by loader"
      : uiState.instanceGroupMode === "version"
      ? "Grouped by Minecraft version"
      : "Grouped by sync state";
  const sortLabel =
    uiState.instanceSortMode === "recent"
      ? "newest first"
      : uiState.instanceSortMode === "name"
      ? "name"
      : uiState.instanceSortMode === "version"
      ? "version"
      : "loader";
  libraryResultsMeta.textContent = `${visibleItems.length} instance${visibleItems.length === 1 ? "" : "s"} shown • ${groupLabel} • Sorted by ${sortLabel}`;
}

export function buildRunningSignature(instances: any[], snapshot: RunningSnapshot): string {
  if (!instances.length) return "";
  return instances
    .map((inst) => {
      const id = String(inst?.id || "").trim();
      if (!id) return "";
      return `${id}:${snapshot.byId.get(id) ? "1" : "0"}`;
    })
    .filter(Boolean)
    .join("|");
}

export function updateTopbarRunningPill(runningCount: number) {
  if (!windowTopbarPill) return;
  uiState.lastTopbarRunningCount = runningCount;
  const progress = uiState.launchDownloadProgress;
  if (progress && progress.total > 0 && progress.done < progress.total) {
    const pct = Math.floor((progress.done / progress.total) * 100);
    const stageLabel = progress.stage === "asset" ? "assets" : progress.stage === "library" ? "libraries" : "files";
    windowTopbarPill.classList.add("isDownloading");
    windowTopbarPill.style.setProperty("--progress", `${pct}%`);
    windowTopbarPill.textContent =
      `Downloading ${stageLabel} ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()} (${pct}%)`;
    return;
  }
  windowTopbarPill.classList.remove("isDownloading");
  windowTopbarPill.style.removeProperty("--progress");
  if (runningCount <= 0) {
    windowTopbarPill.textContent = "No instances running";
    return;
  }
  windowTopbarPill.textContent = runningCount === 1 ? "1 instance running" : `${runningCount} instances running`;
}

// Get running snapshot.
export async function getRunningSnapshot(instances: any[]): Promise<RunningSnapshot> {
  const byId = new Map<string, boolean>();
  if (!instances.length) return { count: 0, byId };

  const checks = await Promise.all(
    instances.map(async (inst) => {
      const id = String(inst?.id || "").trim();
      if (!id) return { id, running: false };
      try {
        return { id, running: !!(await backend.launchIsRunning(id)) };
      } catch {
        return { id, running: false };
      }
    })
  );

  let count = 0;
  for (const check of checks) {
    if (!check.id) continue;
    byId.set(check.id, check.running);
    if (check.running) {
      launchingInstanceIds.delete(check.id);
      count += 1;
    }
  }
  return { count, byId };
}

export function getInstanceLaunchVisualState(instanceId: string, snapshot?: RunningSnapshot | null): InstanceLaunchVisualState {
  const id = String(instanceId || "").trim();
  if (!id) return "idle";
  if (snapshot?.byId.get(id)) return "running";
  if (launchingInstanceIds.has(id)) return "launching";
  return "idle";
}

export function applyInstanceLaunchButtonState(
  btn: HTMLButtonElement | null,
  state: InstanceLaunchVisualState,
  idleLabel = "Play",
  idleIcon = ICON_ASSETS.play
) {
  if (!btn) return;
  const active = state !== "idle";
  btn.dataset.baseLabel = active ? "Stop" : idleLabel;
  btn.classList.toggle("btnPrimary", !active);
  btn.classList.toggle("btnDanger", active);
  btn.classList.toggle("isLaunching", state === "launching");
  btn.classList.toggle("isRunning", state === "running");
  btn.setAttribute("aria-busy", state === "launching" ? "true" : "false");
  setButtonAssetIcon(btn, active ? ICON_ASSETS.stop : idleIcon);
}

export function refreshVisibleLaunchAffordances(instanceId?: string) {
  if (uiState.activeView === "home") {
    void renderHomeView(true);
  }
  if (uiState.activeView !== "library") return;
  if (uiState.librarySurface === "library") {
    void renderInstances();
    return;
  }
  if (!instanceId || String(uiState.selectedInstanceId || "") === String(instanceId || "")) {
    void renderInstancePage();
  }
}

export function setInstanceLaunchPending(instanceId: string, pending: boolean) {
  const id = String(instanceId || "").trim();
  if (!id) return;
  const changed = pending ? !launchingInstanceIds.has(id) : launchingInstanceIds.delete(id);
  if (pending) launchingInstanceIds.add(id);
  if (!changed) return;
  refreshVisibleLaunchAffordances(id);
}

// Open instance editor/workspace with a selected tab.
export async function openInstanceWorkspace(
  i: any,
  initialTab: ModalTabId = "general"
) {
  uiState.modalMode = "edit";
  uiState.editInstanceId = i.id;
  modalTitle.textContent = i.name ?? "Instance workspace";
  uiState.createIncludeReleases = true;
  uiState.createIncludeSnapshots = true;
  renderCreateFilterButtons();
  fillCreateVersionOptions();
  syncModalFieldsFromInstance(i);
  setCreateSource("custom");
  createSourceCustom.toggleAttribute("disabled", true);
  createSourceImport.toggleAttribute("disabled", true);
  createSourceModrinth.toggleAttribute("disabled", true);
  createSourceCurseForge.toggleAttribute("disabled", true);
  createSourceTechnic.toggleAttribute("disabled", true);
  createSourceATLauncher.toggleAttribute("disabled", true);
  createSourceFTB.toggleAttribute("disabled", true);
  uiState.selectedCreateIconPath = null;
  uiState.clearExistingIconOnSave = false;
  instanceIconHint.textContent = "Keep existing icon unless you pick a new one.";
  setIconPreviewSource(null);
  resetSelectedIconTransform();
  await refreshPresetDropdownAvailability(
    i.instancePreset ?? "none",
    (i.loader ?? "fabric") as LoaderKind,
    String(i.mcVersion || "")
  );
  await fillInstanceAccountDropdown(i.accountId ?? null);
  await renderServerEntries(i.id);

  const resolvedInitialTab: ModalTabId = "general";

  openModal(resolvedInitialTab);
  setCreateFlowStage("details");
}

// Render instances.
export async function renderInstances() {
  invalidateHomeData();
  const generation = ++uiState.renderInstancesGeneration;
  const items = filteredInstances();
  const highlightedId = String(uiState.selectedInstanceId || "").trim() || null;
  const allInstances = state.instances?.instances ?? [];
  const runningSnapshot = await getRunningSnapshot(allInstances);
  if (generation !== uiState.renderInstancesGeneration) return;
  uiState.lastRunningSignature = buildRunningSignature(allInstances, runningSnapshot);
  updateTopbarRunningPill(runningSnapshot.count);
  renderLibrarySummaryCards(items, allInstances, runningSnapshot.count);
  renderLibraryResultsMeta(items);

  if (!items.length) {
    if (generation !== uiState.renderInstancesGeneration) return;
    instancesGrid.innerHTML = "";
    const empty = document.createElement("div");
    empty.className = "emptyInstances";
    const hasFilters = !!(searchInstances.value || "").trim() || uiState.instanceFilterMode !== "all";
    empty.innerHTML = `
      <strong>${hasFilters ? "No matching instances" : "No instances yet"}</strong>
      <p>${hasFilters ? "Try a different search, grouping, or filter." : "Create your first instance or import a modpack to get started."}</p>
      <div class="emptyInstancesActions">
        <button id="emptyCreateInstance" class="btn btnPrimary" type="button">Create Instance</button>
        <button id="emptyImportInstance" class="btn" type="button">Import Modpack</button>
      </div>
    `;
    instancesGrid.appendChild(empty);
    const emptyCreateInstance = empty.querySelector("#emptyCreateInstance") as HTMLButtonElement | null;
    const emptyImportInstance = empty.querySelector("#emptyImportInstance") as HTMLButtonElement | null;
    if (emptyCreateInstance) emptyCreateInstance.onclick = () => btnCreate.click();
    if (emptyImportInstance) emptyImportInstance.onclick = () => btnImport.click();
    return;
  }

  const icons = new Map<string, string | null>();
  await Promise.all(
    items.map(async (i: any) => {
      try {
        icons.set(i.id, await backend.instancesGetIcon(i.id));
      } catch {
        icons.set(i.id, null);
      }
    })
  );
  if (generation !== uiState.renderInstancesGeneration) return;

  const createInstanceCard = (i: any) => {
    const card = document.createElement("div");
    const instanceType = deriveInstanceType(i);
    const instanceId = String(i.id || "");
    const launchState = getInstanceLaunchVisualState(instanceId, runningSnapshot);
    const isLaunchActive = launchState !== "idle";
    const displayLoader = getInstanceDisplayLoader(i);
    const humanLoader = humanizeLoader(displayLoader);
    const sourceLabel = getInstanceSourceLabel(i);
    card.className = `card instanceCard instanceCard--compact instanceCard--${instanceType}`;
    card.style.cursor = "pointer";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Open ${i.name ?? "instance"} page`);
    card.onclick = () => {
      void openInstancePage(i, "content");
    };
    card.onkeydown = (ev: KeyboardEvent) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      ev.preventDefault();
      void openInstancePage(i, "content");
    };
    card.classList.toggle("active", String(i.id || "") === String(highlightedId || ""));
    card.classList.toggle("running", launchState === "running");
    card.classList.toggle("launching", launchState === "launching");

    const inner = document.createElement("div");
    inner.className = "cardInner instanceCardInner";

    const thumb = document.createElement("div");
    thumb.className = "thumb instanceThumb";
    const iconData = icons.get(i.id) || null;
    const icon = document.createElement("img");
    icon.src =
      iconData ||
      fallbackPackIconDataUrl(i.name || "Instance", instanceType === "custom" ? "green" : "blue");
    icon.alt = `${i.name ?? "Instance"} icon`;
    icon.style.width = "100%";
    icon.style.height = "100%";
    icon.style.objectFit = "cover";
    icon.style.borderRadius = "16px";
    thumb.appendChild(icon);

    const meta = document.createElement("div");
    meta.className = "cardMeta instanceCardMeta";

    const titleRow = document.createElement("div");
    titleRow.className = "instanceCardTitleRow";

    const title = document.createElement("strong");
    title.textContent = i.name ?? "Instance";
    title.title = i.name ?? "Instance";
    titleRow.appendChild(title);

    if (isLaunchActive) {
      const chip = document.createElement("span");
      chip.className = `instanceStatusChip ${
        launchState === "launching" ? "instanceStatusChipLaunching" : "instanceStatusChipRunning"
      }`;
      chip.textContent = launchState === "launching" ? "Launching" : "Running";
      titleRow.appendChild(chip);
    }

    const badges = document.createElement("div");
    badges.className = "badges instanceBadgeRow";
    const badgeDefs: Array<{ label: string; className: string }> = [];
    if (sourceLabel !== "Fishbattery") badgeDefs.push({ label: sourceLabel, className: "instanceBadgeSource" });
    else if (instanceType !== "custom") badgeDefs.push({ label: getInstanceTypeLabel(i), className: "instanceBadgeNeutral" });
    for (const badgeInfo of badgeDefs) {
      const badge = document.createElement("span");
      badge.className = `instanceBadge ${badgeInfo.className}`;
      badge.textContent = badgeInfo.label;
      badges.appendChild(badge);
    }

    const subtext = document.createElement("small");
    subtext.className = "instanceSubtext";
    const metaBits = [`${humanLoader} ${i.mcVersion ?? "unknown"}`];
    if (i?.syncEnabled === false) metaBits.push("Local only");
    subtext.textContent = metaBits.join(" • ");

    meta.appendChild(titleRow);
    meta.appendChild(subtext);
    if (badgeDefs.length) meta.appendChild(badges);

    const actions = document.createElement("div");
    actions.className = "cardActions instanceCardActions";

    const btnPlay = document.createElement("button");
    btnPlay.className = "instanceHoverPlay";
    applyInstanceLaunchButtonState(btnPlay, launchState);
    btnPlay.onclick = async (ev) => {
      ev.stopPropagation();
      if (getInstanceLaunchVisualState(instanceId, runningSnapshot) !== "idle") {
        await backend.launchStop(i.id);
        refreshVisibleLaunchAffordances(instanceId);
      } else {
        await launchForInstance(i);
      }
      await renderInstances();
      if (uiState.selectedInstanceId === i.id && uiState.librarySurface !== "library") await renderInstancePage();
    };

    const btnMore = document.createElement("button");
    btnMore.className = "iconBtn instanceHoverMore";
    btnMore.type = "button";
    btnMore.title = "Instance settings";
    btnMore.setAttribute("aria-label", `Open settings for ${i.name ?? "instance"}`);
    setIconButtonAsset(btnMore, ICON_ASSETS.gear, `Open settings for ${i.name ?? "instance"}`);
    btnMore.onclick = async (ev) => {
      ev.stopPropagation();
      await openInstanceWorkspace(i, "general");
    };

    const btnDelete = document.createElement("button");
    btnDelete.className = "iconBtn danger instanceHoverMore instanceDeleteBtn";
    btnDelete.type = "button";
    btnDelete.title = "Delete instance";
    btnDelete.setAttribute("aria-label", `Delete ${i.name ?? "instance"}`);
    setIconButtonAsset(btnDelete, ICON_ASSETS.trash, `Delete ${i.name ?? "instance"}`);
    btnDelete.onclick = async (ev) => {
      ev.stopPropagation();
      const yes = await showLauncherConfirm(`Delete instance "${i.name ?? "Instance"}"?`);
      if (!yes) return;
      await backend.instancesRemove(i.id);
      if (String(uiState.selectedInstanceId || "") === String(i.id)) {
        uiState.selectedInstanceId = null;
        uiState.selectedInstanceSnapshot = null;
        setLibrarySurface("library");
        setView("library");
      }
      if (String(uiState.lastLaunchedInstanceId || "") === String(i.id)) {
        uiState.lastLaunchedInstanceId = null;
      }
      state.instances = await backend.instancesList();
      await renderInstances();
    };

    actions.append(btnPlay, btnDelete, btnMore);
    inner.appendChild(thumb);
    inner.appendChild(meta);
    inner.appendChild(actions);

    card.appendChild(inner);
    return card;
  };

  const nextContent = document.createDocumentFragment();
  if (uiState.instanceGroupMode === "none") {
    for (const instance of items) {
      nextContent.appendChild(createInstanceCard(instance));
    }
  } else {
    const grouped = new Map<string, any[]>();
    for (const instance of items) {
      const label = getInstanceGroupLabel(instance, uiState.instanceGroupMode);
      if (!grouped.has(label)) grouped.set(label, []);
      grouped.get(label)!.push(instance);
    }

    const sortedGroups = Array.from(grouped.entries()).sort(([left], [right]) => {
      if (uiState.instanceGroupMode === "type") {
        const order = ["Custom instances", "Modpack instances", "Imported instances"];
        return order.indexOf(left) - order.indexOf(right);
      }
      if (uiState.instanceGroupMode === "sync") {
        const order = ["Cloud sync enabled", "Local only"];
        return order.indexOf(left) - order.indexOf(right);
      }
      if (uiState.instanceGroupMode === "version") {
        return compareMcVersions(left.replace("Minecraft ", ""), right.replace("Minecraft ", ""));
      }
      return left.localeCompare(right, undefined, { sensitivity: "base", numeric: true });
    });

    for (const [label, groupItems] of sortedGroups) {
      const group = document.createElement("section");
      group.className = "instanceGroup";

      const header = document.createElement("div");
      header.className = "instanceGroupHeader";
      const titleWrap = document.createElement("div");
      titleWrap.className = "instanceGroupHeading";
      const title = document.createElement("strong");
      title.textContent = label;
      const count = document.createElement("span");
      count.className = "instanceGroupCount";
      count.textContent = `${groupItems.length} item${groupItems.length === 1 ? "" : "s"}`;
      titleWrap.append(title, count);
      const line = document.createElement("div");
      line.className = "instanceGroupLine";
      header.append(titleWrap, line);

      const grid = document.createElement("div");
      grid.className = "grid instanceGroupGrid";
      for (const instance of groupItems) {
        grid.appendChild(createInstanceCard(instance));
      }

      group.append(header, grid);
      nextContent.appendChild(group);
    }
  }
  if (generation !== uiState.renderInstancesGeneration) return;
  instancesGrid.innerHTML = "";
  instancesGrid.appendChild(nextContent);
  if (uiState.selectedInstanceId && uiState.librarySurface === "instance") {
    await renderInstancePage();
  } else if (uiState.selectedInstanceId && uiState.librarySurface === "discover") {
    await renderDiscoverPage();
  }
}

// Fill create version options.
export function fillCreateVersionOptions() {
  const includeReleases = uiState.createIncludeReleases;
  const includeSnapshots = uiState.createIncludeSnapshots;
  const current = newVersion.value;

  newVersion.innerHTML = "";
  const versions = (state.versions ?? []).filter((v: any) => {
    if (v?.type === "release") return includeReleases;
    return includeSnapshots;
  });

  for (const v of versions) {
    const opt = document.createElement("option");
    opt.value = v.id;
    opt.textContent = `${v.id}${v.type === "release" ? "" : ` (${v.type})`}`;
    newVersion.appendChild(opt);
  }

  if (current && versions.some((v: any) => v.id === current)) {
    newVersion.value = current;
  }
}

// Render create filter buttons.
export function renderCreateFilterButtons() {
  createFilterReleases.classList.toggle("active", uiState.createIncludeReleases);
  createFilterSnapshots.classList.toggle("active", uiState.createIncludeSnapshots);
}

// Update create loader ui.
export function updateCreateLoaderUi() {
  const loader = String(createLoaderType.value || "fabric");
  if (loader === "fabric" || loader === "quilt" || loader === "forge" || loader === "neoforge") {
    createLoaderVersion.disabled = false;
    createLoaderVersion.placeholder = "Auto (recommended)";
    createLoaderHint.textContent = `Auto-picked for ${loader} from official metadata.`;
    return;
  }

  createLoaderVersion.value = "";
  createLoaderVersion.disabled = true;
  if (loader === "vanilla") {
    createLoaderHint.textContent = "Launches as true vanilla Minecraft with no mod loader.";
    return;
  }
  createLoaderHint.textContent = "Select a supported loader.";
}

export function getLatestReleaseVersionId() {
  const latestListedRelease = (state.versions ?? []).find((v: any) => v?.type === "release" && String(v?.id || "").trim());
  return String(latestListedRelease?.id || "").trim();
}

export function getUniqueInstanceName(baseName: string) {
  const normalizedBase = String(baseName || "New Instance").trim() || "New Instance";
  const existing = new Set(
    (state.instances?.instances ?? [])
      .map((inst: any) => String(inst?.name || "").trim().toLowerCase())
      .filter((name: string) => !!name)
  );
  if (!existing.has(normalizedBase.toLowerCase())) return normalizedBase;
  let suffix = 2;
  while (existing.has(`${normalizedBase} ${suffix}`.toLowerCase())) suffix += 1;
  return `${normalizedBase} ${suffix}`;
}

export async function quickLaunchLatestVanillaClient() {
  await withGlobalActionProgress("Launching latest version", "Resolving latest release...", async (update) => {
    let mcVersion = getLatestReleaseVersionId();
    if (!mcVersion) {
      const manifest = await backend.versionsList();
      state.versions = manifest?.versions ?? state.versions ?? [];
      mcVersion = String(manifest?.latest?.release || getLatestReleaseVersionId() || "").trim();
    }
    if (!mcVersion) {
      throw new Error("Could not determine the latest Minecraft release.");
    }

    const id = crypto.randomUUID();
    const name = getUniqueInstanceName(`Vanilla ${mcVersion}`);
    const memoryMb = Number(getSettings().defaultMemoryMb ?? 4096);

    update?.("Creating instance...");
    await backend.instancesCreate({
      id,
      name,
      mcVersion,
      loader: "vanilla",
      memoryMb,
      accountId: null,
      instancePreset: "none",
      syncEnabled: true
    });

    update?.("Preparing runtime...");
    await backend.loaderInstall(id, mcVersion, "vanilla");
    trackEvent("instance_create", { loader: "vanilla", mc_version: mcVersion, source: "quick" });
    await backend.instancesSetIconFallback(id, name, "green");

    update?.("Refreshing library...");
    state.instances = await backend.instancesList();
    await renderInstances();

    const created =
      (state.instances?.instances ?? []).find((inst: any) => String(inst?.id || "") === id) ??
      ({
        id,
        name,
        mcVersion,
        loader: "vanilla",
        memoryMb,
        accountId: null
      } as any);

    appendLog(`[quick-launch] Created ${name} on Minecraft ${mcVersion} using the vanilla runtime.`);

    update?.("Launching Minecraft...");
    await launchForInstance(created);
  });
}

// Render modal instance sync toggle.
export function renderModalInstanceSyncToggle() {
  instanceSyncEnabled.classList.toggle("active", uiState.modalInstanceSyncEnabled);
  instanceSyncEnabled.textContent = uiState.modalInstanceSyncEnabled ? "Enabled" : "Disabled";
}

// Set create source.
export function setCreateSource(next: "custom" | "import" | "modrinth" | "curseforge" | "technic" | "atlauncher" | "ftb") {
  uiState.createSource = next;
  const isCustom = next === "custom";
  const isImport = next === "import";
  const isMarket = next === "modrinth" || next === "curseforge" || next === "technic" || next === "atlauncher" || next === "ftb";
  const isTechnicArchiveOnly = next === "technic";

  createSourceCustom.classList.toggle("btnPrimary", next === "custom");
  createSourceImport.classList.toggle("btnPrimary", next === "import");
  createSourceModrinth.classList.toggle("btnPrimary", next === "modrinth");
  createSourceCurseForge.classList.toggle("btnPrimary", next === "curseforge");
  createSourceTechnic.classList.toggle("btnPrimary", next === "technic");
  createSourceATLauncher.classList.toggle("btnPrimary", next === "atlauncher");
  createSourceFTB.classList.toggle("btnPrimary", next === "ftb");

  createSourceCustom.classList.toggle("btn", true);
  createSourceImport.classList.toggle("btn", true);
  createSourceModrinth.classList.toggle("btn", true);
  createSourceCurseForge.classList.toggle("btn", true);
  createSourceTechnic.classList.toggle("btn", true);
  createSourceATLauncher.classList.toggle("btn", true);
  createSourceFTB.classList.toggle("btn", true);

  createCustomFields.style.display = isCustom ? "" : "none";
  createProviderImport.style.display = isImport ? "" : "none";
  createProviderMarketplace.style.display = isMarket ? "" : "none";
  const isArchiveProvider = next === "curseforge" || next === "technic";
  createModrinthPanel.style.display = next === "modrinth" ? "" : "none";
  createCurseForgePanel.style.display = next === "modrinth" ? "none" : "";
  providerSearchInput.parentElement!.style.display = isTechnicArchiveOnly ? "none" : "";
  providerResultsLabel.style.display = isTechnicArchiveOnly ? "none" : "";
  providerSearchResults.style.display = isTechnicArchiveOnly ? "none" : "";
  if (uiState.modalMode === "edit") modalCreate.textContent = "Save";
  else modalCreate.textContent = isCustom ? "Create" : isImport ? "Import" : "Install";

  if (isCustom) {
    createSourceHint.textContent = "Build a custom instance with manual version + loader selection.";
    updateCreateFlowHeader();
    return;
  }
  if (isImport) {
    createSourceHint.textContent = "Import an existing instance/pack archive.";
    updateCreateFlowHeader();
    void guarded(async () => {
      await Promise.all([
        refreshExternalProfiles("modrinth"),
        refreshExternalProfiles("curseforge"),
        refreshExternalProfiles("prism")
      ]);
    });
    return;
  }
  createProviderMarketplaceTitle.textContent =
    next === "modrinth"
      ? "Modrinth modpack browser"
      : next === "curseforge"
        ? "CurseForge pack browser"
        : next === "technic"
          ? "Technic pack browser"
          : next === "atlauncher"
            ? "ATLauncher pack browser"
            : "FTB pack browser";
  createProviderMarketplaceHelp.textContent =
    next === "modrinth"
      ? "Browse and install Modrinth modpacks into a new isolated instance."
      : isTechnicArchiveOnly
        ? "Technic packs can only be imported from a local archive in this build."
      : isArchiveProvider
        ? "Search and import provider pack archives into a new isolated instance."
        : "Search and install directly from provider catalog.";
  createSourceHint.textContent =
    next === "modrinth"
      ? "Search Modrinth and install directly to a new instance."
      : isTechnicArchiveOnly
        ? "Import a local Technic export/archive into a new instance."
      : isArchiveProvider
        ? "Select a provider archive (.zip/.mrpack) and import it into a new instance."
        : "Search and install directly from provider catalog.";
  if (isArchiveProvider) {
    providerArchiveHelp.textContent = `Import ${next.toUpperCase()} archive and create a new instance.`;
  }
  providerArchiveActions.style.display = isArchiveProvider ? "" : "none";
  if (isTechnicArchiveOnly) {
    uiState.selectedProviderPack = null;
    providerSearchResults.innerHTML =
      '<div class="muted" style="font-size:12px">Technic browse is not available. Use "Import pack archive" below.</div>';
    return;
  }
  if (next === "atlauncher" || next === "ftb" || isArchiveProvider) {
    void guarded(async () => {
      await runProviderSearch();
    });
  }
  if (next === "modrinth") {
    void guarded(async () => {
      await runModrinthSearch();
    });
  }
  if (next === "curseforge") {
    void guarded(async () => {
      await runProviderSearch();
    });
  }
  updateCreateFlowHeader();
}

// Fallback pack icon data url.
export function fallbackPackIconDataUrl(_label: string, _theme: "blue" | "green" = "blue") {
  // Neutral tile with a block outline, used when an instance has no icon of its own.
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">` +
    `<rect width="96" height="96" fill="#142330"/>` +
    `<rect x=".5" y=".5" width="95" height="95" fill="none" stroke="rgba(234,244,248,.14)"/>` +
    `<g transform="translate(28 26)" fill="none" stroke="#a6b8c3" stroke-width="3" stroke-linejoin="round">` +
    `<path d="M20 2 38 11 20 20 2 11z"/><path d="M2 11v22l18 9V20M38 11v22l-18 9"/></g>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export async function openCreateInstanceModal(
  initialSource: "custom" | "import" | "modrinth" | "curseforge" | "technic" | "atlauncher" | "ftb" = "custom",
  initialStage: CreateFlowStage = "select"
) {
  uiState.modalMode = "create";
  uiState.editInstanceId = null;
  uiState.editServerId = null;
  modalTitle.textContent = "Create an instance";
  newName.value = "";
  newMem.value = String(getSettings().defaultMemoryMb ?? 4096);
  fillInstancePresetDropdown("none", "fabric", "");
  uiState.createIncludeReleases = true;
  uiState.createIncludeSnapshots = false;
  renderCreateFilterButtons();
  fillCreateVersionOptions();
  createLoaderType.value = "vanilla";
  createLoaderVersion.value = "";
  updateCreateLoaderUi();
  await refreshPresetDropdownAvailability("none", "vanilla", newVersion.value || "");
  setCreateSource("custom");
  uiState.selectedModrinthPack = null;
  uiState.selectedProviderPack = null;
  uiState.modalInstanceSyncEnabled = true;
  renderModalInstanceSyncToggle();
  uiState.selectedCreateIconPath = null;
  uiState.clearExistingIconOnSave = false;
  resetSelectedIconTransform();
  instanceIconHint.textContent = "No custom icon selected.";
  setIconPreviewSource(null);
  modrinthSearchInput.value = "";
  modrinthSearchResults.innerHTML = "";
  providerSearchInput.value = "";
  providerSearchResults.innerHTML = "";
  createSourceCustom.removeAttribute("disabled");
  createSourceImport.removeAttribute("disabled");
  createSourceModrinth.removeAttribute("disabled");
  createSourceCurseForge.removeAttribute("disabled");
  createSourceTechnic.removeAttribute("disabled");
  createSourceATLauncher.removeAttribute("disabled");
  createSourceFTB.removeAttribute("disabled");

  await fillInstanceAccountDropdown(null);
  await renderServerEntries(null);
  setCreateSource(initialSource);
  openModal();
  setCreateFlowStage(initialStage);
}
