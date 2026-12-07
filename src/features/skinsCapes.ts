// Skins and capes: official and launcher capes, saved skins, previews and the Skin & Capes view.
import { ICON_ASSETS, setButtonAssetIcon } from "../ui/icons";
import { MojangDefaultSkin, SavedSkinEntry, SkinUiSelectionState } from "../types";
import { backend } from "@/compat";
import { invoke } from "@tauri-apps/api/core";
import { capesPanelRoot, sidebarCapesPreview, sidebarCapesPreviewHost, viewCapes } from "../ui/elements";
import { characterPreviewHandles, configureCharacterViewer, disposeCharacterPreview, disposeCharacterPreviewsWithin, fetchImageAsDataUrl, getCapeTextureSourceUrl, setCapePreviewImage } from "../ui/characterPreview";
import defaultSkinAlex from "../default-skins/alex.png";
import defaultSkinAri from "../default-skins/ari.png";
import defaultSkinEfe from "../default-skins/efe.png";
import defaultSkinKai from "../default-skins/kai.png";
import defaultSkinMakena from "../default-skins/makena.png";
import defaultSkinNoor from "../default-skins/noor.png";
import defaultSkinSteve from "../default-skins/steve.png";
import defaultSkinSunny from "../default-skins/sunny.png";
import defaultSkinZuri from "../default-skins/zuri.png";
import { getAccountLabel, hasPremium } from "./accounts";
import { guarded, setStatus } from "./core";
import { invalidateHomeData, recordHomeUsage } from "./home";
import { makeRow, makeSwitch, showLauncherAlert, showLauncherConfirm, showLauncherPrompt } from "../ui/controls";
import { mountInteractiveTilePreview } from "./instances";
import { pickPngTextureDataUrl } from "../ui/imagePickers";
import { state } from "../state";
import { uiState } from "../uiState";

export function loadSkinview3d() {
  if (!uiState.skinview3dModulePromise) {
    uiState.skinview3dModulePromise = import("skinview3d");
  }
  return uiState.skinview3dModulePromise;
}

export const MOJANG_DEFAULT_SKINS: MojangDefaultSkin[] = [
  { key: "steve", name: "Steve", variant: "CLASSIC", sourceUrl: defaultSkinSteve },
  { key: "alex", name: "Alex", variant: "SLIM", sourceUrl: defaultSkinAlex },
  { key: "zuri", name: "Zuri", variant: "CLASSIC", sourceUrl: defaultSkinZuri },
  { key: "sunny", name: "Sunny", variant: "SLIM", sourceUrl: defaultSkinSunny },
  { key: "noor", name: "Noor", variant: "CLASSIC", sourceUrl: defaultSkinNoor },
  { key: "makena", name: "Makena", variant: "SLIM", sourceUrl: defaultSkinMakena },
  { key: "kai", name: "Kai", variant: "CLASSIC", sourceUrl: defaultSkinKai },
  { key: "efe", name: "Efe", variant: "SLIM", sourceUrl: defaultSkinEfe },
  { key: "ari", name: "Ari", variant: "CLASSIC", sourceUrl: defaultSkinAri }
];

export const SKIN_UI_SELECTION_KEY = "fishbattery.skin-ui-selection.v1";

export const SAVED_SKINS_KEY = "fishbattery.saved-skins.v1";

export const OFFICIAL_CAPE_STATE_CACHE_KEY = "fishbattery.official-capes-cache.v1";

export const HOME_SKIN_USAGE_KEY = "fishbattery.home-skin-usage.v1";

export const HOME_CAPE_USAGE_KEY = "fishbattery.home-cape-usage.v1";

export function readSkinUiSelectionMap(): Record<string, SkinUiSelectionState> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SKIN_UI_SELECTION_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeSkinUiSelectionMap(map: Record<string, SkinUiSelectionState>) {
  try {
    localStorage.setItem(SKIN_UI_SELECTION_KEY, JSON.stringify(map));
  } catch {}
}

export function getSkinUiSelection(accountId: string): SkinUiSelectionState {
  const map = readSkinUiSelectionMap();
  const hit = map[accountId];
  if (!hit || typeof hit !== "object") return { mode: "saved", defaultSkinIds: {} };
  return {
    mode: hit.mode === "default" ? "default" : "saved",
    defaultKey: typeof hit.defaultKey === "string" ? hit.defaultKey : undefined,
    defaultSkinIds: hit.defaultSkinIds && typeof hit.defaultSkinIds === "object" ? hit.defaultSkinIds : {},
    activeSavedId: typeof hit.activeSavedId === "string" ? hit.activeSavedId : undefined
  };
}

export function setSkinUiSelection(accountId: string, patch: Partial<SkinUiSelectionState>) {
  if (!accountId) return;
  const map = readSkinUiSelectionMap();
  const current = getSkinUiSelection(accountId);
  map[accountId] = {
    ...current,
    ...patch,
    defaultSkinIds: {
      ...(current.defaultSkinIds || {}),
      ...(patch.defaultSkinIds || {})
    }
  };
  writeSkinUiSelectionMap(map);
}

export function readSavedSkinsMap(): Record<string, SavedSkinEntry[]> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVED_SKINS_KEY) || "{}");
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}

export function writeSavedSkinsMap(map: Record<string, SavedSkinEntry[]>) {
  try {
    localStorage.setItem(SAVED_SKINS_KEY, JSON.stringify(map));
  } catch {}
}

export function getSavedSkins(accountId: string): SavedSkinEntry[] {
  if (!accountId) return [];
  const map = readSavedSkinsMap();
  const arr = map[accountId];
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x) => ({
      id: String(x?.id || "").trim(),
      name: String(x?.name || "").trim() || "Skin",
      variant: String(x?.variant || "").toUpperCase() === "SLIM" ? "SLIM" : "CLASSIC",
      dataUrl: String(x?.dataUrl || "").trim(),
      createdAt: Number(x?.createdAt || 0)
    }))
    .filter((x) => !!x.id && /^data:image\/png;base64,/i.test(x.dataUrl));
}

export function setSavedSkins(accountId: string, skins: SavedSkinEntry[]) {
  if (!accountId) return;
  const map = readSavedSkinsMap();
  map[accountId] = skins;
  writeSavedSkinsMap(map);
}

export function readOfficialCapeStateCacheMap(): Record<string, any> {
  try {
    const parsed = JSON.parse(localStorage.getItem(OFFICIAL_CAPE_STATE_CACHE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeOfficialCapeStateCacheMap(map: Record<string, any>) {
  try {
    localStorage.setItem(OFFICIAL_CAPE_STATE_CACHE_KEY, JSON.stringify(map));
  } catch {}
}

export function getOfficialCapeStateCache(accountId: string): any | null {
  if (!accountId) return null;
  const map = readOfficialCapeStateCacheMap();
  const hit = map[accountId];
  return hit && typeof hit === "object" ? hit : null;
}

export function setOfficialCapeStateCache(accountId: string, state: any) {
  if (!accountId || !state || typeof state !== "object") return;
  const map = readOfficialCapeStateCacheMap();
  map[accountId] = state;
  writeOfficialCapeStateCacheMap(map);
}

// Local cape tier label.
export function localCapeTierLabel(tier: "free" | "premium" | "founder" | "referral" | "beta") {
  if (tier === "founder") return "Founder";
  if (tier === "referral") return "Referral";
  if (tier === "beta") return "Beta";
  if (tier === "premium") return "Premium";
  return "Free";
}

export async function renderSidebarCharacterPreview(
  skinSourceUrl: string | null,
  capeSourceUrl: string | null,
  mode: "skin" | "cape" = "skin"
) {
  if (!sidebarCapesPreview || !sidebarCapesPreviewHost) return;
  sidebarCapesPreview.style.display = "";
  await renderInteractiveCharacterPreview(sidebarCapesPreviewHost, skinSourceUrl, capeSourceUrl, mode);
}

// The selected Fishbattery cape's texture for the 3D previews, as a data URL from the backend
// (it downloads the cape when needed; the webview can't load the cached file directly).
const capeViewerTextures = new Map<string, string>();

async function localCapeViewerTexture(item: any): Promise<string | null> {
  if (!item) return null;
  const inline = String(item.fileDataUrl || "").trim();
  if (inline) return inline;
  const id = String(item.id || "");
  if (id && !capeViewerTextures.has(id)) {
    try {
      const dataUrl = (await invoke("capes_local_texture", { capeId: id })) as string | null;
      if (dataUrl) capeViewerTextures.set(id, dataUrl);
    } catch {
      // Falls back to the download URL below.
    }
  }
  return capeViewerTextures.get(id) ?? getCapeTextureSourceUrl(item);
}

export async function refreshSidebarCharacterPreview(forceRefreshOfficial = false) {
  if (!sidebarCapesPreview || !sidebarCapesPreviewHost) return;
  sidebarCapesPreview.style.display = "";

  const accounts = state.accounts?.accounts ?? [];
  const activeId = state.accounts?.activeId ?? null;
  const activeMc = accounts.find((a: any) => a.id === activeId) ?? accounts[0] ?? null;
  const activeMcId = String(activeMc?.id || "");

  let localCapeCatalog: { items?: Array<{ id: string; previewDataUrl?: string | null }> } | null = null;
  try {
    localCapeCatalog = await backend.capesListLocal();
  } catch {
    localCapeCatalog = null;
  }

  let selectedLocalCapeId = "";
  if (activeMcId) {
    try {
      const sel = await backend.capesGetLocalSelection(activeMcId);
      selectedLocalCapeId = String(sel?.capeId || "");
    } catch {
      selectedLocalCapeId = "";
    }
  }

  let capeState:
    | {
        skinUrl: string | null;
        skinDataUrl: string | null;
        activeCapeId: string | null;
        capes: Array<{
          id: string;
          url: string;
          previewDataUrl: string | null;
        }>;
      }
    | null = null;
  if (activeMcId) {
    try {
      capeState = await backend.capesListOfficial(activeMcId, forceRefreshOfficial);
      setOfficialCapeStateCache(activeMcId, capeState);
    } catch {
      capeState = getOfficialCapeStateCache(activeMcId);
    }
  }

  const activeLocalCape = (localCapeCatalog?.items || []).find((x: any) => x.id === selectedLocalCapeId) ?? null;
  const activeOfficialCape =
    capeState?.activeCapeId && capeState?.capes?.length
      ? capeState.capes.find((x) => x.id === capeState?.activeCapeId) ?? null
      : null;
  const capeSource = (await localCapeViewerTexture(activeLocalCape)) ?? (activeOfficialCape?.url || null);
  const skinSource = capeState?.skinDataUrl || capeState?.skinUrl || null;
  await renderSidebarCharacterPreview(skinSource, capeSource);
}

export function capeSharingHelpText(profiles: string[]) {
  const base = "Players using Fishbattery see your launcher cape in-game.";
  return profiles.length
    ? `${base} Linked Minecraft profiles: ${profiles.join(", ")}.`
    : `${base} Your Minecraft profile is linked automatically the next time you launch.`;
}

export function buildCapeSharingRow() {
  const cached = uiState.capeSharingCache;
  const { row, left } = makeRow(
    "Show my cape to other Fishbattery players",
    capeSharingHelpText(cached?.profiles ?? [])
  );
  row.style.marginTop = "10px";
  const help = left.querySelector(".setHelp") as HTMLElement | null;
  let busy = false;
  const sw = makeSwitch(cached?.enabled ?? true, (enabled) => {
    if (busy) return;
    busy = true;
    void backend
      .launcherAccountSetCapeSharing(enabled)
      .then((next: any) => {
        uiState.capeSharingCache = {
          enabled: next.enabled,
          profiles: (next.minecraftProfiles || []).map((p: any) => p.name || p.uuid)
        };
        if (help) help.textContent = capeSharingHelpText(uiState.capeSharingCache.profiles);
        setStatus(enabled ? "Other Fishbattery players can now see your cape." : "Your cape is now hidden from other players.");
      })
      .catch((err: unknown) => {
        // Put the switch back so it shows what the server actually has.
        const input = sw.querySelector("input") as HTMLInputElement | null;
        if (input && input.checked === enabled) input.click();
        setStatus(`Could not update cape sharing: ${String((err as Error)?.message || err)}`);
      })
      .finally(() => {
        busy = false;
      });
  });
  row.appendChild(sw);

  void backend
    .launcherAccountGetCapeSharing()
    .then((current: any) => {
      uiState.capeSharingCache = {
        enabled: current.enabled,
        profiles: (current.minecraftProfiles || []).map((p: any) => p.name || p.uuid)
      };
      if (help) help.textContent = capeSharingHelpText(uiState.capeSharingCache.profiles);
      const input = sw.querySelector("input") as HTMLInputElement | null;
      if (input && input.checked !== current.enabled) {
        busy = true; // reflect the server state without saving it back
        input.click();
        busy = false;
      }
    })
    .catch(() => {
      // Older API or offline: keep the default and let a toggle report any error.
    });
  return row;
}

export async function renderCapesView(forceRefresh = false, officialStateOverride: any | null = null) {
  const previousScrollTop = viewCapes.scrollTop || 0;
  disposeCharacterPreviewsWithin(capesPanelRoot);
  capesPanelRoot.innerHTML = "";
  const shell = document.createElement("div");
  shell.className = "capeChooser";
  capesPanelRoot.appendChild(shell);

  const strip = document.createElement("div");
  strip.className = "capeStripLabel";
  strip.textContent = "Choose your cape";
  shell.appendChild(strip);

  const section = document.createElement("div");
  section.className = "capeSection";
  shell.appendChild(section);

  const heading = document.createElement("div");
  heading.className = "capeSectionHeading";
  heading.textContent = "Owned capes";
  section.appendChild(heading);

  const loadingRow = document.createElement("div");
  loadingRow.className = "setHelp";
  loadingRow.style.marginTop = "10px";
  loadingRow.textContent = "Loading cape and skin data...";
  section.appendChild(loadingRow);

  const accounts = state.accounts?.accounts ?? [];
  const activeId = state.accounts?.activeId ?? null;
  const activeMc = accounts.find((a: any) => a.id === activeId) ?? accounts[0] ?? null;
  const activeMcId = String(activeMc?.id || "");
  const localCapeCatalog = await backend.capesListLocal();
  let selectedLocalCapeId = "";
  if (activeMcId) {
    try {
      const sel = await backend.capesGetLocalSelection(activeMcId);
      selectedLocalCapeId = String(sel?.capeId || "");
    } catch {
      selectedLocalCapeId = "";
    }
  }

  section.innerHTML = "";

  const headingReady = document.createElement("div");
  headingReady.className = "capeSectionHeading";
  headingReady.textContent = "Owned capes";
  section.appendChild(headingReady);

  const sub = document.createElement("div");
  sub.className = "capeSectionSub";
  sub.textContent = activeMc
    ? `Official Minecraft capes for ${getAccountLabel(activeMc)}.`
    : "Add and select a Minecraft account to manage official capes.";
  section.appendChild(sub);

  if (activeMc) {
    const actions = document.createElement("div");
    actions.className = "row";
    actions.style.justifyContent = "flex-end";
    actions.style.marginTop = "8px";
    const btnRefresh = document.createElement("button");
    btnRefresh.className = "btn";
    btnRefresh.textContent = "Refresh";
    btnRefresh.onclick = () => guarded(async () => renderCapesView(true));
    actions.appendChild(btnRefresh);
    section.appendChild(actions);
  }

  if (!activeMc) {
    const note = document.createElement("div");
    note.className = "setHelp";
    note.style.marginTop = "12px";
    note.textContent = "Official capes are unavailable until a Minecraft account is selected.";
    section.appendChild(note);
  }

  let capeState:
    | {
        accountId: string;
        username: string;
        skinUrl: string | null;
        skinDataUrl: string | null;
        skins: Array<{
          id: string;
          url: string;
          variant: "CLASSIC" | "SLIM";
          alias: string | null;
          state: string;
          active: boolean;
          previewDataUrl: string | null;
        }>;
        activeSkinId: string | null;
        activeCapeId: string | null;
        capes: Array<{
          id: string;
          name: string;
          url: string;
          previewDataUrl: string | null;
          state: string;
          active: boolean;
        }>;
      }
    | null = null;
  let officialLoadError: string | null = null;
  if (activeMcId) {
    if (officialStateOverride) {
      capeState = officialStateOverride;
      setOfficialCapeStateCache(activeMcId, capeState);
    } else {
      try {
        capeState = await backend.capesListOfficial(activeMcId, forceRefresh);
        setOfficialCapeStateCache(activeMcId, capeState);
      } catch (err: any) {
        // One quick retry helps with transient Minecraft API hiccups.
        try {
          await new Promise((resolve) => setTimeout(resolve, 250));
          capeState = await backend.capesListOfficial(activeMcId, true);
          setOfficialCapeStateCache(activeMcId, capeState);
        } catch (retryErr: any) {
          officialLoadError = String(retryErr?.message || retryErr || err?.message || err || "Unknown error");
          const cached = getOfficialCapeStateCache(activeMcId);
          if (cached) {
            capeState = cached;
          }
        }
      }
    }
  }

  if (officialLoadError) {
    const row = document.createElement("div");
    row.className = "setRow";
    row.style.marginTop = "12px";
    const left = document.createElement("div");
    left.style.display = "flex";
    left.style.flexDirection = "column";
    const title = document.createElement("div");
    title.className = "setLabel";
    title.textContent = capeState ? "Official skins/capes temporarily unavailable (showing cached data)" : "Could not load official capes";
    const help = document.createElement("div");
    help.className = "setHelp";
    help.textContent = officialLoadError;
    left.appendChild(title);
    left.appendChild(help);
    row.appendChild(left);
    section.appendChild(row);
  }

  // Current player preview (skin + cape), similar to Minecraft launcher.
  const activeLocalCape = (localCapeCatalog?.items || []).find((x: any) => x.id === selectedLocalCapeId) ?? null;
  const activeOfficialCape =
    capeState?.activeCapeId && capeState?.capes?.length
      ? capeState.capes.find((x) => x.id === capeState?.activeCapeId) ?? null
      : null;
  const mannequinCapeTextureSource = (await localCapeViewerTexture(activeLocalCape)) ?? (activeOfficialCape?.url || null);
  const mannequinSkinSource = capeState?.skinDataUrl || capeState?.skinUrl || null;
  await renderSidebarCharacterPreview(mannequinSkinSource, mannequinCapeTextureSource);

  const buildTile = (cfg: {
    label: string;
    imageUrl: string | null;
    active: boolean;
    onSelect: () => Promise<void> | void;
    subLabel?: string;
    previewMode?: "skin" | "cape";
    interactivePreview?: {
      skinSourceUrl: string | null;
      capeSourceUrl: string | null;
    };
  }) => {
    const tile = document.createElement("button");
    tile.className = `capeTile${cfg.active ? " active" : ""}`;
    tile.type = "button";
    let selecting = false;
    tile.onclick = async () => {
      if (selecting) return;
      selecting = true;
      try {
        await cfg.onSelect();
      } catch (err: any) {
        await showLauncherAlert(String(err?.message ?? err ?? "Could not select cape"));
      } finally {
        selecting = false;
      }
    };

    const preview = document.createElement("div");
    preview.className = "capeTilePreview";
    const canUseInteractivePreview =
      cfg.previewMode === "cape"
        ? false
        : !!cfg.interactivePreview?.skinSourceUrl;
    if (cfg.active && canUseInteractivePreview) {
      mountInteractiveTilePreview(
        preview,
        cfg.interactivePreview.skinSourceUrl,
        cfg.interactivePreview.capeSourceUrl,
        cfg.previewMode || "skin"
      );
    } else if (cfg.imageUrl) {
      const img = document.createElement("img");
      img.className = cfg.previewMode === "cape" ? "capeTileImg" : "capeRenderImg";
      img.onerror = () => {
        img.remove();
        const ghost = document.createElement("div");
        ghost.className = "capeTileGhost";
        preview.appendChild(ghost);
      };
      if (cfg.previewMode === "cape") {
        void setCapePreviewImage(img, cfg.imageUrl);
      } else {
        img.src = cfg.imageUrl;
      }
      img.alt = `${cfg.label} cape`;
      preview.appendChild(img);
    } else {
      const ghost = document.createElement("div");
      ghost.className = "capeTileGhost";
      preview.appendChild(ghost);
    }

    const footer = document.createElement("div");
    footer.className = "capeTileFooter";
    const dot = document.createElement("span");
    dot.className = `capeTileDot${cfg.active ? " on" : ""}`;
    const text = document.createElement("span");
    text.className = "capeTileLabel";
    text.textContent = cfg.label;
    footer.appendChild(dot);
    footer.appendChild(text);
    if (cfg.subLabel) {
      const subText = document.createElement("small");
      subText.className = "capeTileSub";
      subText.textContent = cfg.subLabel;
      footer.appendChild(subText);
    }

    tile.appendChild(preview);
    tile.appendChild(footer);
    return {
      tile,
      setActive(active: boolean) {
        tile.classList.toggle("active", active);
        dot.classList.toggle("on", active);
      }
    };
  };

  if (capeState) {
    const grid = document.createElement("div");
    grid.className = "capeGrid";
    section.appendChild(grid);

    const officialTiles: Array<{ capeId: string | null; setActive: (active: boolean) => void }> = [];
    const setOfficialSelection = (activeCapeId: string | null) => {
      for (const entry of officialTiles) entry.setActive(entry.capeId === activeCapeId);
    };

    const noneTile = buildTile({
        label: "No Cape",
        imageUrl: null,
        active: !capeState.activeCapeId,
        previewMode: "cape",
        interactivePreview: {
          skinSourceUrl: mannequinSkinSource,
          capeSourceUrl: null
        },
        onSelect: async () => {
          const nextState = await backend.capesSetOfficialActive(activeMcId, null);
          setOfficialCapeStateCache(activeMcId, nextState);
          capeState = nextState;
          setOfficialSelection(nextState.activeCapeId ?? null);
          await renderCapesView(false, nextState);
        }
      });
    officialTiles.push({ capeId: null, setActive: noneTile.setActive });
    grid.appendChild(noneTile.tile);

    for (const item of capeState.capes) {
      const tile = buildTile({
          label: item.name,
          imageUrl: item.previewDataUrl || null,
          active: !!item.active,
          previewMode: "cape",
          interactivePreview: {
            skinSourceUrl: mannequinSkinSource,
            capeSourceUrl: item.url || null
          },
        onSelect: async () => {
          const nextState = await backend.capesSetOfficialActive(activeMcId, item.id);
          setOfficialCapeStateCache(activeMcId, nextState);
          recordHomeUsage(HOME_CAPE_USAGE_KEY, {
            id: `official:${item.id}`,
            label: item.name || "Official cape",
            subtitle: "Minecraft",
            imageUrl: item.previewDataUrl || item.url || null,
            sourceLabel: "Official"
          });
          invalidateHomeData();
          capeState = nextState;
          setOfficialSelection(nextState.activeCapeId ?? null);
          await renderCapesView(false, nextState);
        }
        });
      officialTiles.push({ capeId: item.id, setActive: tile.setActive });
      grid.appendChild(tile.tile);
    }
  }

  const localSection = document.createElement("div");
  localSection.className = "capeSection";
  localSection.style.marginTop = "14px";
  shell.appendChild(localSection);

  const localHeading = document.createElement("div");
  localHeading.className = "capeSectionHeading";
  localHeading.textContent = "Fishbattery capes";
  localSection.appendChild(localHeading);

  const localSub = document.createElement("div");
  localSub.className = "capeSectionSub";
  localSub.textContent = hasPremium()
    ? "Launcher cape catalog from your Fishbattery cloud account, plus one custom Premium cape upload per Minecraft account."
    : "Launcher cape catalog from your Fishbattery cloud account.";
  localSection.appendChild(localSub);

  if (state.launcherAccount?.activeAccountId) {
    localSection.appendChild(buildCapeSharingRow());
  }

  if (activeMcId && hasPremium()) {
    const localActions = document.createElement("div");
    localActions.className = "row";
    localActions.style.justifyContent = "flex-end";
    localActions.style.marginTop = "8px";
    const hasCustomCape = (localCapeCatalog?.items || []).some(
      (item: any) => item?.source === "custom" && String(item?.accountId || "") === activeMcId
    );
    const btnUploadCustomCape = document.createElement("button");
    btnUploadCustomCape.className = "btn";
    btnUploadCustomCape.type = "button";
    btnUploadCustomCape.textContent = hasCustomCape ? "Replace custom cape" : "Upload custom cape";
    setButtonAssetIcon(btnUploadCustomCape, ICON_ASSETS.upload);
    btnUploadCustomCape.onclick = () =>
      void guarded(async () => {
        const imageDataUrl = await pickPngTextureDataUrl();
        if (!imageDataUrl) return;
        await backend.capesUploadLocalCustom(activeMcId, imageDataUrl);
        setStatus("Custom launcher cape uploaded and selected.");
        await renderCapesView(false);
      });
    localActions.appendChild(btnUploadCustomCape);
    localSection.appendChild(localActions);
  }

  const localGrid = document.createElement("div");
  localGrid.className = "capeGrid";
  localSection.appendChild(localGrid);

  const sortedLocalItems = [...(localCapeCatalog?.items || [])]
    .filter((item: any) => item?.source !== "custom" || !item?.accountId || String(item.accountId) === activeMcId)
    .sort((a: any, b: any) => {
    const sourceRank = (item: any) => (item?.source === "custom" ? -1 : 0);
    const sourceOrder = sourceRank(a) - sourceRank(b);
    if (sourceOrder !== 0) return sourceOrder;
    const rank = (tier: "free" | "premium" | "founder" | "referral" | "beta") =>
      tier === "free" ? 0 : tier === "referral" || tier === "beta" ? 1 : tier === "premium" ? 2 : 3;
    const tierOrder = rank(a.tier) - rank(b.tier);
    if (tierOrder !== 0) return tierOrder;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });

  if (!sortedLocalItems.length) {
    const localEmpty = document.createElement("div");
    localEmpty.className = "setHelp";
    localEmpty.style.marginTop = "12px";
    localEmpty.textContent = "No launcher capes are available for your account right now.";
    localSection.appendChild(localEmpty);
  } else {
    const localTiles: Array<{ capeId: string | null; setActive: (active: boolean) => void }> = [];
    const setLocalSelection = (activeCapeId: string | null) => {
      selectedLocalCapeId = activeCapeId ?? "";
      for (const entry of localTiles) entry.setActive(entry.capeId === activeCapeId);
    };

    const noLocalTile = buildTile({
        label: "No Fishbattery Cape",
        imageUrl: null,
        active: !selectedLocalCapeId,
        previewMode: "cape",
        interactivePreview: {
          skinSourceUrl: mannequinSkinSource,
          capeSourceUrl: null
        },
        onSelect: async () => {
          if (activeMcId) await backend.capesSetLocalSelection(activeMcId, null);
          setLocalSelection(null);
          setStatus("Launcher cape selection cleared.");
          await renderCapesView(false, capeState);
        }
      });
    localTiles.push({ capeId: null, setActive: noLocalTile.setActive });
    localGrid.appendChild(noLocalTile.tile);
    for (const localItem of sortedLocalItems) {
      const tile = buildTile({
          label: localItem.name,
          imageUrl: localItem.previewDataUrl || null,
          active: selectedLocalCapeId === localItem.id,
          previewMode: "cape",
          interactivePreview: {
            skinSourceUrl: mannequinSkinSource,
            capeSourceUrl: getCapeTextureSourceUrl(localItem)
          },
          subLabel:
            localItem.source === "custom"
              ? `${localCapeTierLabel(localItem.tier)} • Custom`
              : localCapeTierLabel(localItem.tier),
        onSelect: async () => {
          if (activeMcId) await backend.capesSetLocalSelection(activeMcId, localItem.id);
          recordHomeUsage(HOME_CAPE_USAGE_KEY, {
            id: `local:${localItem.id}`,
            label: localItem.name || "Fishbattery cape",
            subtitle: localCapeTierLabel(localItem.tier),
            imageUrl: localItem.previewDataUrl || null,
            sourceLabel: "Fishbattery"
          });
          invalidateHomeData();
          setLocalSelection(localItem.id);
          setStatus(`Selected launcher ${localItem.tier} cape: ${localItem.name}`);
          await renderCapesView(false, capeState);
        }
        });
      localTiles.push({ capeId: localItem.id, setActive: tile.setActive });
      localGrid.appendChild(tile.tile);
    }
  }

  if (capeState && activeMcId) {
    const skinSection = document.createElement("div");
    skinSection.className = "capeSection";
    skinSection.style.marginTop = "14px";
    shell.appendChild(skinSection);

    const skinHeading = document.createElement("div");
    skinHeading.className = "capeSectionHeading";
    skinHeading.textContent = "Skins";
    skinSection.appendChild(skinHeading);

    const skinSub = document.createElement("div");
    skinSub.className = "capeSectionSub";
    skinSub.textContent = "Pick one active source: your saved skins or Mojang default skins.";
    skinSection.appendChild(skinSub);

    const savedHeading = document.createElement("div");
    savedHeading.className = "capeSectionHeading";
    savedHeading.style.marginTop = "8px";
    savedHeading.textContent = "Saved skins";
    skinSection.appendChild(savedHeading);

    const savedSub = document.createElement("div");
    savedSub.className = "capeSectionSub";
    savedSub.textContent =
      "Upload one or more PNG files. Selecting a saved skin deactivates default mode. Rename with button or double-click.";
    skinSection.appendChild(savedSub);

    const savedSkinGrid = document.createElement("div");
    savedSkinGrid.className = "capeGrid skinGrid";
    skinSection.appendChild(savedSkinGrid);

    const defaultsHeading = document.createElement("div");
    defaultsHeading.className = "capeSectionHeading";
    defaultsHeading.style.marginTop = "14px";
    defaultsHeading.textContent = "Default Mojang skins";
    skinSection.appendChild(defaultsHeading);

    const defaultsSub = document.createElement("div");
    defaultsSub.className = "capeSectionSub";
    defaultsSub.textContent = "Selecting a default skin switches the active source to defaults.";
    skinSection.appendChild(defaultsSub);

    const defaultSkinGrid = document.createElement("div");
    defaultSkinGrid.className = "capeGrid skinGrid";
    skinSection.appendChild(defaultSkinGrid);

    const skinUiSelection = getSkinUiSelection(activeMcId);
    const selectionMode = skinUiSelection.mode === "default" ? "default" : "saved";
    const savedSkins = getSavedSkins(activeMcId);
    const activeSavedSkin = savedSkins.find((skin) => skin.id === skinUiSelection.activeSavedId) ?? null;
    const activeDefaultSkin =
      selectionMode === "default" ? MOJANG_DEFAULT_SKINS.find((def) => def.key === skinUiSelection.defaultKey) ?? null : null;
    const currentSkinLabel =
      activeSavedSkin?.name || activeDefaultSkin?.name || capeState.skins.find((item) => item.active)?.alias || "Active skin";
    const currentSkinSource = activeSavedSkin?.dataUrl || activeDefaultSkin?.sourceUrl || mannequinSkinSource;

    const skinUploadInput = document.createElement("input");
    skinUploadInput.type = "file";
    skinUploadInput.accept = "image/png";
    skinUploadInput.multiple = true;
    skinUploadInput.style.display = "none";
    skinUploadInput.onchange = () =>
      guarded(async () => {
        const files = Array.from(skinUploadInput.files || []);
        if (!files.length) return;
        const saved = getSavedSkins(activeMcId);
        let uploaded = 0;
        const now = Date.now();
        for (const file of files) {
          const isPng = file.type === "image/png" || /\.png$/i.test(file.name || "");
          if (!isPng) continue;
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(typeof fr.result === "string" ? fr.result : "");
            fr.onerror = () => reject(fr.error || new Error("Could not read skin file"));
            fr.readAsDataURL(file);
          });
          if (!/^data:image\/png;base64,/i.test(dataUrl)) continue;
          const variant: "CLASSIC" | "SLIM" = /(alex|slim)/i.test(file.name) ? "SLIM" : "CLASSIC";
          const baseName = String(file.name || "Skin")
            .replace(/\.png$/i, "")
            .replace(/[_-]+/g, " ")
            .trim();
          saved.push({
            id: `saved-${now}-${uploaded + 1}`,
            name: baseName || `Skin ${saved.length + 1}`,
            variant,
            dataUrl,
            createdAt: now + uploaded
          });
          uploaded += 1;
        }
        if (!uploaded) {
          alert("No PNG skin files were uploaded.");
          return;
        }
        setSavedSkins(activeMcId, saved);
        setStatus(uploaded === 1 ? "Saved 1 skin to launcher library." : `Saved ${uploaded} skins to launcher library.`);
        await renderCapesView(false, capeState);
      });
    skinSection.appendChild(skinUploadInput);

    const addSkinTile = document.createElement("button");
    addSkinTile.type = "button";
    addSkinTile.className = "capeTile skinAddTile";
    addSkinTile.innerHTML = `
      <div class="skinAddInner">
        <div class="skinAddPlus">+</div>
        <div class="skinAddLabel">Add skin(s)</div>
      </div>
    `;
    addSkinTile.onclick = () => skinUploadInput.click();
    savedSkinGrid.appendChild(addSkinTile);

    const officialSkins = Array.isArray(capeState.skins) ? capeState.skins : [];
    savedSkins.forEach((skin, idx) => {
      const tile = document.createElement("button");
      const isActive = selectionMode === "saved" && skinUiSelection.activeSavedId === skin.id;
      tile.className = `capeTile skinTile${isActive ? " active" : ""}`;
      tile.type = "button";
      const runRename = async () => {
        const nextName = await showLauncherPrompt("Rename skin", skin.name || `Skin ${idx + 1}`);
        if (nextName == null) return;
        const trimmed = String(nextName).trim();
        if (!trimmed) return;
        const updated = savedSkins.map((s) => (s.id === skin.id ? { ...s, name: trimmed } : s));
        setSavedSkins(activeMcId, updated);
        void renderCapesView(false);
      };
      tile.onclick = async () => {
        try {
          const nextState = await backend.skinsUploadOfficial(activeMcId, skin.dataUrl, skin.variant);
          setOfficialCapeStateCache(activeMcId, nextState);
          setSkinUiSelection(activeMcId, { mode: "saved", defaultKey: undefined, activeSavedId: skin.id });
          recordHomeUsage(HOME_SKIN_USAGE_KEY, {
            id: `saved:${skin.id}`,
            label: skin.name || `Skin ${idx + 1}`,
            subtitle: skin.variant === "SLIM" ? "Slim" : "Classic",
            imageUrl: skin.dataUrl
          });
          invalidateHomeData();
          setStatus(`Selected skin: ${skin.name || `Skin ${idx + 1}`}`);
          await renderCapesView(false, nextState);
        } catch (err: any) {
          await showLauncherAlert(String(err?.message ?? err ?? "Could not select skin"));
        }
      };
      tile.ondblclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runRename();
      };

      const preview = document.createElement("div");
      preview.className = "capeTilePreview skinTilePreview";
      if (isActive) {
        mountInteractiveTilePreview(preview, skin.dataUrl, mannequinCapeTextureSource);
      } else {
        const img = document.createElement("img");
        img.className = "skinTileImg capeRenderImg";
        img.alt = skin.name || `Skin ${idx + 1}`;
        void setCharacterRenderImage(img, skin.dataUrl, mannequinCapeTextureSource, "skin");
        preview.appendChild(img);
      }

      const footer = document.createElement("div");
      footer.className = "capeTileFooter";
      const dot = document.createElement("span");
      dot.className = `capeTileDot${isActive ? " on" : ""}`;
      const text = document.createElement("span");
      text.className = "capeTileLabel";
      text.textContent = skin.name || `Skin ${idx + 1}`;
      const subText = document.createElement("small");
      subText.className = "capeTileSub";
      subText.textContent = skin.variant === "SLIM" ? "Slim" : "Classic";
      footer.append(dot, text, subText);

      const actions = document.createElement("div");
      actions.className = "row";
      actions.style.justifyContent = "flex-end";
      actions.style.gap = "6px";
      actions.style.padding = "0 8px 8px";

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "btn";
      renameBtn.textContent = "Rename";
      renameBtn.style.padding = "4px 8px";
      renameBtn.style.fontSize = "11px";
      renameBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runRename();
      };
      actions.appendChild(renameBtn);

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn";
      deleteBtn.textContent = "Delete";
      deleteBtn.style.padding = "4px 8px";
      deleteBtn.style.fontSize = "11px";
      deleteBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const ok = await showLauncherConfirm(`Delete saved skin "${skin.name || `Skin ${idx + 1}`}"?`);
        if (!ok) return;
        const updated = savedSkins.filter((s) => s.id !== skin.id);
        setSavedSkins(activeMcId, updated);
        if (skinUiSelection.activeSavedId === skin.id) {
          setSkinUiSelection(activeMcId, { activeSavedId: undefined });
        }
        void renderCapesView(false);
      };
      actions.appendChild(deleteBtn);

      tile.append(preview, footer, actions);
      savedSkinGrid.appendChild(tile);
    });

    MOJANG_DEFAULT_SKINS.forEach((def) => {
      const tile = document.createElement("button");
      const isActive = selectionMode === "default" && skinUiSelection.defaultKey === def.key;
      tile.className = `capeTile skinTile skinDefaultTile${isActive ? " active" : ""}`;
      tile.type = "button";
      tile.onclick = async () => {
        try {
          const currentMap = getSkinUiSelection(activeMcId);
          const knownSkinId = currentMap.defaultSkinIds?.[def.key];
          let nextState: any = null;
          if (knownSkinId && officialSkins.some((s) => s.id === knownSkinId)) {
            nextState = await backend.skinsSetOfficialActive(activeMcId, knownSkinId);
          } else {
            const dataUrl = await fetchImageAsDataUrl(def.sourceUrl);
            nextState = await backend.skinsUploadOfficial(activeMcId, dataUrl, def.variant);
            const activeSkinId = String(nextState?.activeSkinId || "").trim();
            if (activeSkinId) {
              setSkinUiSelection(activeMcId, {
                defaultSkinIds: { [def.key]: activeSkinId }
              });
            }
          }
          if (nextState) {
            setOfficialCapeStateCache(activeMcId, nextState);
          }
          setSkinUiSelection(activeMcId, { mode: "default", defaultKey: def.key, activeSavedId: undefined });
          recordHomeUsage(HOME_SKIN_USAGE_KEY, {
            id: `default:${def.key}`,
            label: def.name,
            subtitle: def.variant === "SLIM" ? "Slim" : "Classic",
            imageUrl: def.sourceUrl
          });
          invalidateHomeData();
          setStatus(`Selected default skin: ${def.name}`);
          await renderCapesView(false, nextState);
        } catch (err: any) {
          await showLauncherAlert(String(err?.message ?? err ?? "Could not select default skin"));
        }
      };

      const preview = document.createElement("div");
      preview.className = "capeTilePreview skinTilePreview";
      if (isActive) {
        mountInteractiveTilePreview(preview, def.sourceUrl, mannequinCapeTextureSource);
      } else {
        const img = document.createElement("img");
        img.className = "skinTileImg capeRenderImg";
        img.alt = `${def.name} default skin`;
        void setCharacterRenderImage(img, def.sourceUrl, mannequinCapeTextureSource, "skin");
        preview.appendChild(img);
      }

      const footer = document.createElement("div");
      footer.className = "capeTileFooter";
      const dot = document.createElement("span");
      dot.className = `capeTileDot${isActive ? " on" : ""}`;
      const text = document.createElement("span");
      text.className = "capeTileLabel";
      text.textContent = def.name;
      const subText = document.createElement("small");
      subText.className = "capeTileSub";
      subText.textContent = def.variant === "SLIM" ? "Slim" : "Classic";
      footer.append(dot, text, subText);

      tile.append(preview, footer);
      defaultSkinGrid.appendChild(tile);
    });
  }

  requestAnimationFrame(() => {
    viewCapes.scrollTo({ top: previousScrollTop });
  });

}

export const characterRenderCache = new Map<string, string | null>();

export function getBlankSkinDataUrl() {
  if (uiState.blankSkinDataUrlCache) return uiState.blankSkinDataUrlCache;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  uiState.blankSkinDataUrlCache = canvas.toDataURL("image/png");
  return uiState.blankSkinDataUrlCache;
}

export async function buildCharacterRenderDataUrl(
  skinSourceUrl: string | null,
  capeSourceUrl: string | null,
  mode: "skin" | "cape"
): Promise<string | null> {
  const skinSrc = String(skinSourceUrl || "").trim();
  const capeSrc = String(capeSourceUrl || "").trim();
  const cacheKey = `${mode}|${skinSrc}|${capeSrc}`;
  if (characterRenderCache.has(cacheKey)) return characterRenderCache.get(cacheKey) ?? null;
  if (mode === "skin" && !skinSrc) return null;
  if (mode === "cape" && !capeSrc) return null;

  const canvas = document.createElement("canvas");
  canvas.width = mode === "cape" ? 160 : 176;
  canvas.height = mode === "cape" ? 156 : 176;
  const skinview3d = await loadSkinview3d();
  const viewer = new skinview3d.SkinViewer({
    canvas,
    width: canvas.width,
    height: canvas.height,
    preserveDrawingBuffer: true,
    renderPaused: true
  });

  try {
    if (mode === "skin") {
      await viewer.loadSkin(skinSrc);
      if (capeSrc) {
        try {
          await viewer.loadCape(capeSrc, { backEquipment: "cape" });
        } catch {}
      }
    } else {
      await viewer.loadSkin(getBlankSkinDataUrl(), { model: "default" });
      await viewer.loadCape(capeSrc, { backEquipment: "cape" });
      if (viewer.playerObject?.skin) viewer.playerObject.skin.visible = false;
    }
    configureCharacterViewer(viewer, mode);
    viewer.render();
    const dataUrl = canvas.toDataURL("image/png");
    characterRenderCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    characterRenderCache.set(cacheKey, null);
    return null;
  } finally {
    try {
      viewer.dispose();
    } catch {}
  }
}

export async function setCharacterRenderImage(
  imgEl: HTMLImageElement,
  skinSourceUrl: string | null,
  capeSourceUrl: string | null,
  mode: "skin" | "cape"
) {
  const preview = await buildCharacterRenderDataUrl(skinSourceUrl, capeSourceUrl, mode);
  if (preview) {
    imgEl.src = preview;
    return;
  }
  imgEl.src = mode === "cape" ? String(capeSourceUrl || "") : String(skinSourceUrl || "");
}

// Render interactive character preview.
export async function renderInteractiveCharacterPreview(
  hostEl: HTMLElement,
  skinSourceUrl: string | null,
  capeSourceUrl: string | null,
  mode: "skin" | "cape" = "skin"
) {
  disposeCharacterPreview(hostEl);
  hostEl.innerHTML = "";

  const skinSrc = String(skinSourceUrl || "").trim();
  const capeSrc = String(capeSourceUrl || "").trim();
  if ((mode === "skin" && !skinSrc) || (mode === "cape" && !capeSrc)) {
    const empty = document.createElement("div");
    empty.className = "capeMannequinEmpty";
    empty.textContent = mode === "cape" ? "No cape" : "No skin";
    hostEl.appendChild(empty);
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "capeMannequinCanvas";
  hostEl.appendChild(canvas);

  const width = Math.max(96, hostEl.clientWidth || 96);
  const height = Math.max(128, hostEl.clientHeight || 128);
  const skinview3d = await loadSkinview3d();
  const viewer = new skinview3d.SkinViewer({
    canvas,
    width,
    height
  });

  try {
    if (mode === "skin") {
      await viewer.loadSkin(skinSrc);
      try {
        if (capeSrc) {
          await viewer.loadCape(capeSrc, { backEquipment: "cape" });
          if (viewer.playerObject?.cape) viewer.playerObject.cape.visible = true;
        } else if (viewer.playerObject?.cape) {
          viewer.playerObject.cape.visible = false;
        }
      } catch (err) {
        console.warn("Cape preview load failed, continuing without cape", err);
        if (viewer.playerObject?.cape) viewer.playerObject.cape.visible = false;
      }
    } else {
      await viewer.loadSkin(getBlankSkinDataUrl(), { model: "default" });
      await viewer.loadCape(capeSrc, { backEquipment: "cape" });
      if (viewer.playerObject?.skin) viewer.playerObject.skin.visible = false;
    }
    configureCharacterViewer(viewer, mode);
    // Grid tiles are about square, so step back to leave room above the head and below the feet.
    if (mode === "skin" && hostEl.classList.contains("capeTilePreviewHost")) {
      viewer.camera.position.set(0, 0, 64);
      viewer.controls.update();
    }
    // The host is often measured before it is on screen (0x0, so the fallback size above).
    // Follow its real size so the model is framed correctly instead of cropped.
    const resize = new ResizeObserver(() => {
      const w = Math.round(hostEl.clientWidth);
      const h = Math.round(hostEl.clientHeight);
      if (w > 0 && h > 0 && (w !== viewer.width || h !== viewer.height)) viewer.setSize(w, h);
    });
    resize.observe(hostEl);
    characterPreviewHandles.set(hostEl, { viewer, controls: viewer.controls, resize });
  } catch (err) {
    console.error("Character preview failed", err);
    disposeCharacterPreview(hostEl);
    hostEl.innerHTML = "";
    const fail = document.createElement("div");
    fail.className = "capeMannequinEmpty";
    fail.textContent = "Preview unavailable";
    hostEl.appendChild(fail);
  }
}

export async function appendCharacterPreviewRow(
  parentEl: HTMLElement,
  cfg: {
    title: string;
    text: string;
    help: string;
    skinSourceUrl: string | null;
    capeSourceUrl: string | null;
    mode?: "skin" | "cape";
  }
) {
  const row = document.createElement("div");
  row.className = "capeMannequinRow";

  const stage = document.createElement("div");
  stage.className = "capeMannequinStage";
  const host = document.createElement("div");
  host.className = "capeMannequinHost";
  stage.appendChild(host);

  const meta = document.createElement("div");
  meta.className = "capeMannequinMeta";
  const title = document.createElement("div");
  title.className = "capeMannequinTitle";
  title.textContent = cfg.title;
  const text = document.createElement("div");
  text.className = "capeMannequinText";
  text.textContent = cfg.text;
  const help = document.createElement("div");
  help.className = "capeMannequinHelp";
  help.textContent = cfg.help;
  meta.append(title, text, help);

  row.append(stage, meta);
  parentEl.appendChild(row);
  await renderInteractiveCharacterPreview(host, cfg.skinSourceUrl, cfg.capeSourceUrl, cfg.mode || "skin");
}

// Fallback avatar data url.
export function fallbackAvatarDataUrl(label: string) {
  const txt =
    String(label || "?")
      .trim()
      .slice(0, 1)
      .toUpperCase() || "?";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#124e3a"/><stop offset="100%" stop-color="#1d8d67"/></linearGradient></defs>` +
    `<rect width="96" height="96" rx="18" fill="url(#g)"/>` +
    `<text x="50%" y="56%" text-anchor="middle" dominant-baseline="middle" font-family="Segoe UI, Arial" font-size="46" font-weight="700" fill="#e6fff5">${txt}</text>` +
    `</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
