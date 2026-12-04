// Worlds and cloud sync: world lists, cloud world sync and version history, settings sync.
import { CloudSyncUiState, CloudWorldSyncItemUi, InstanceWorldsFilter } from "../types";
import { ICON_ASSETS, setActionButtonIconKey, setThumbAssetIcon } from "../ui/icons";
import { appendLog } from "./logs";
import { applyActionButtonIcons, guarded, openUpgradeFlow } from "./core";
import { applyRemoteSyncedSettings, getSettings, renderSettingsPanels } from "./settings";
import { backend } from "@/compat";
import { formatBytes, formatErrorMessage, formatRelativeTimestamp, withTimeout } from "../util/format";
import { instanceWorldsFilterAll, instanceWorldsFilterServers, instanceWorldsFilterSingle, instanceWorldsListPage, instanceWorldsSearch, instanceWorldsSummary } from "../ui/elements";
import { invalidateHomeData, renderHomeView } from "./home";
import { launchForInstance, renderInstanceIconInto, renderInstances } from "./instances";
import { refreshLauncherSubscription, renderAccounts } from "./accounts";
import { showLauncherAlert, showLauncherConfirm } from "../ui/controls";
import { state } from "../state";
import { uiState } from "../uiState";

export const worldsStatusRefreshInFlight = new Set<string>();

export const worldSyncInFlight = new Set<string>();

export const worldSyncRemovalInFlight = new Set<string>();

export function setInstanceWorldsFilter(nextFilter: InstanceWorldsFilter) {
  uiState.instanceWorldsFilter = nextFilter;
  instanceWorldsFilterAll.classList.toggle("active", nextFilter === "all");
  instanceWorldsFilterSingle.classList.toggle("active", nextFilter === "singleplayer");
  instanceWorldsFilterServers.classList.toggle("active", nextFilter === "servers");
}

// Cloud sync status text.
export function cloudSyncStatusText(state: CloudSyncUiState) {
  if (!state) return "Cloud sync has not run yet.";
  if (state.lastStatus === "up-to-date") return "Cloud sync is up to date.";
  if (state.lastStatus === "pushed") return "Local changes were pushed to cloud.";
  if (state.lastStatus === "pulled") return "Cloud changes were applied locally.";
  if (state.lastStatus === "conflict") return "Cloud conflict detected. Resolve manually.";
  if (state.lastStatus === "error") return state.lastError || "Cloud sync failed.";
  return "Cloud sync is idle.";
}

export function findCloudSyncedWorld(instanceId: string, worldId: string): CloudWorldSyncItemUi | null {
  return (
    uiState.cloudWorldSyncState.items.find(
      (item) => String(item.instanceId || "") === String(instanceId || "") && String(item.worldId || "") === String(worldId || "")
    ) || null
  );
}

export function cloudWorldSyncKey(instanceId: string, worldId: string) {
  return `${String(instanceId || "")}::${String(worldId || "")}`;
}

// What this device last exchanged with the cloud for each synced world: the cloud copy's
// timestamp and the local world's timestamp right after the upload or download. Comparing
// against it tells "changed here", "changed on another device" and "changed on both" apart.
type WorldSyncBase = { cloudUpdatedAt: number; localStamp: number };
const WORLD_SYNC_BASE_KEY = "fishbattery.worldSyncBase";
// File times after an extract or copy can be a little off; ignore differences below this.
const WORLD_STAMP_SLACK_MS = 2000;

function readWorldSyncBases(): Record<string, WorldSyncBase> {
  try {
    const parsed = JSON.parse(localStorage.getItem(WORLD_SYNC_BASE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function worldStamp(world: any): number {
  return Math.max(Number(world?.lastPlayedAt || 0), Number(world?.updatedAt || 0), Number(world?.createdAt || 0));
}

function cloudStamp(cloudItem: any): number {
  return Math.max(Number(cloudItem?.updatedAt || 0), Number(cloudItem?.lastSyncedAt || 0));
}

function worldSyncBaseFor(cloudItem: CloudWorldSyncItemUi): WorldSyncBase | undefined {
  return readWorldSyncBases()[cloudWorldSyncKey(String(cloudItem.instanceId || ""), String(cloudItem.worldId || ""))];
}

function recordWorldSyncBase(instanceId: string, worldId: string, base: WorldSyncBase) {
  const bases = readWorldSyncBases();
  bases[cloudWorldSyncKey(instanceId, worldId)] = base;
  try {
    localStorage.setItem(WORLD_SYNC_BASE_KEY, JSON.stringify(bases));
  } catch {}
}

// Reads the world's timestamp after a download, so the fresh files don't count as a local change.
async function recordWorldDownloaded(instanceId: string, worldId: string, cloudItem: any) {
  try {
    const listed = await backend.instanceWorldsList(instanceId);
    const world = (Array.isArray(listed?.worlds) ? listed.worlds : []).find(
      (w: any) => String(w?.id || w?.folderName || "") === worldId
    );
    if (world) recordWorldSyncBase(instanceId, worldId, { cloudUpdatedAt: cloudStamp(cloudItem), localStamp: worldStamp(world) });
  } catch {}
}

// "upload": only this device changed it. "conflict": it changed here and on another device
// since this device last synced it, so uploading would overwrite the other device's progress.
export function worldSyncAction(world: any, cloudItem: CloudWorldSyncItemUi | null): "upload" | "skip" | "conflict" {
  if (!cloudItem) return "upload";
  const base = worldSyncBaseFor(cloudItem);
  if (!base) return isWorldTimestampSynced(world, cloudItem) ? "skip" : "upload";
  const changedHere = worldStamp(world) > base.localStamp + WORLD_STAMP_SLACK_MS;
  const changedInCloud = cloudStamp(cloudItem) > base.cloudUpdatedAt;
  if (!changedHere) return "skip";
  return changedInCloud ? "conflict" : "upload";
}

export function isWorldFullySyncedToCloud(world: any, cloudItem: CloudWorldSyncItemUi | null) {
  if (!cloudItem) return false;
  const base = worldSyncBaseFor(cloudItem);
  if (base) {
    return worldStamp(world) <= base.localStamp + WORLD_STAMP_SLACK_MS && cloudStamp(cloudItem) <= base.cloudUpdatedAt;
  }
  return isWorldTimestampSynced(world, cloudItem);
}

// Fallback for worlds synced before this device kept a record: compare timestamps.
function isWorldTimestampSynced(world: any, cloudItem: CloudWorldSyncItemUi) {
  const localTimestamp = Math.max(
    Number(world?.lastPlayedAt || 0),
    Number(world?.updatedAt || 0),
    Number(world?.createdAt || 0)
  );
  const cloudTimestamp = Math.max(Number(cloudItem?.updatedAt || 0), Number(cloudItem?.lastSyncedAt || 0));
  return localTimestamp > 0 && cloudTimestamp > 0 && localTimestamp <= cloudTimestamp;
}

export async function refreshCloudWorldSyncState() {
  if (!state.launcherAccount?.activeAccountId) {
    uiState.cloudWorldSyncState = {
      ...uiState.cloudWorldSyncState,
      loading: false,
      error: null,
      items: [],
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
      }
    };
    invalidateHomeData();
    return;
  }
  uiState.cloudWorldSyncState.loading = true;
  try {
    const next = await backend.cloudWorldSyncGetState();
    uiState.cloudWorldSyncState = {
      configured: next?.configured !== false,
      loading: false,
      error: null,
      summary: next?.summary || uiState.cloudWorldSyncState.summary,
      items: Array.isArray(next?.items) ? next.items : []
    };
    invalidateHomeData();
  } catch (err: any) {
    uiState.cloudWorldSyncState = {
      ...uiState.cloudWorldSyncState,
      loading: false,
      error: String(err?.message ?? err ?? "Could not load world sync usage.")
    };
  }
}

// Run cloud sync.
export async function runCloudSync(manual: boolean, forcedPolicy?: "prefer-local" | "prefer-cloud") {
  const s = getSettings();
  if (!s.cloudSyncEnabled) return;
  if (!state.launcherAccount?.activeAccountId) return;

  // Sync merges instances from both sides; the policy decides which copy wins when an
  // instance or the settings changed on both.
  const policy = forcedPolicy || s.cloudSyncConflictPolicy || "ask";
  const result = await backend.cloudSyncSyncNow({
    settings: getSettings() as unknown as Record<string, unknown>,
    policy,
    resolveConflict: !!forcedPolicy,
    accountId: String(state.launcherAccount.activeAccountId)
  });

  uiState.cloudSyncState = {
    lastSyncedAt: result.lastSyncedAt ?? uiState.cloudSyncState.lastSyncedAt,
    lastStatus:
      result.status === "pushed" || result.status === "pulled" || result.status === "up-to-date"
        ? result.status
        : result.status === "conflict"
          ? "conflict"
          : "error",
    lastError: result.status === "error" ? result.message : result.status === "conflict" ? result.message : null,
    lastRemoteRevision: result.lastRemoteRevision ?? uiState.cloudSyncState.lastRemoteRevision
  };

  if (result.status === "pulled" && result.settingsPatch) {
    // Apply cloud-delivered settings immediately and refresh instance cards.
    applyRemoteSyncedSettings(result.settingsPatch);
    state.instances = await backend.instancesList();
    await renderInstances();
  }

  if (result.status === "error") {
    const syncErr = String(result.message || "").toLowerCase();
    if (
      syncErr.includes("invalid token") ||
      syncErr.includes("jwt") ||
      syncErr.includes("not signed in") ||
      syncErr.includes("session expired")
    ) {
      try {
        state.launcherAccount = await backend.launcherAccountGetState();
        await refreshLauncherSubscription();
        await renderAccounts();
      } catch {}
    }
  }

  if (manual) {
    const stamp = uiState.cloudSyncState.lastSyncedAt
      ? new Date(uiState.cloudSyncState.lastSyncedAt).toLocaleString()
      : "never";
    await showLauncherAlert(`Cloud sync: ${result.message}\nLast sync: ${stamp}`);
  }
}

// Turn a world-sync error from the backend into a sentence for the user.
// Rust errors look like "worldSyncDownloadAndExtract: close Minecraft ..."; drop the command prefix.
export function worldSyncErrorText(err: unknown): string {
  const raw = formatErrorMessage(err, "Something went wrong.");
  const stripped = raw.replace(/^[a-zA-Z]+:\s*/, "").trim() || raw;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

export async function syncWorldToCloud(inst: any, world: any, options?: { silent?: boolean }) {
  if (!state.launcherAccount?.activeAccountId) {
    await showLauncherAlert("Sign in to your Fishbattery account to sync worlds.");
    return;
  }
  const instanceId = String(inst?.id || "");
  const worldId = String(world?.id || world?.folderName || "");
  const syncKey = cloudWorldSyncKey(instanceId, worldId);
  worldSyncInFlight.add(syncKey);
  try {
    if (uiState.selectedInstanceId === instanceId && uiState.selectedInstanceTab === "worlds") {
      await renderInstanceWorldsPage(inst);
    }
    let result: any;
    try {
      result = await backend.cloudWorldSyncUploadWorld({
        instanceId,
        worldId,
        worldName: String(world?.name || world?.folderName || "World")
      });
    } catch (err: unknown) {
      // Auto-sync logs its own failures; manual syncs tell the user.
      if (options?.silent) throw err;
      await showLauncherAlert(`Could not sync "${String(world?.name || worldId)}": ${worldSyncErrorText(err)}`);
      return;
    }
    uiState.cloudWorldSyncState.summary = result.summary;
    recordWorldSyncBase(instanceId, worldId, {
      cloudUpdatedAt: result.item ? cloudStamp(result.item) : Date.now(),
      localStamp: worldStamp(world)
    });
    await refreshCloudWorldSyncState();
    await renderSettingsPanels();
    if (uiState.selectedInstanceId === instanceId && uiState.selectedInstanceTab === "worlds") {
      await renderInstanceWorldsPage(inst);
    }
    if (!options?.silent) {
      await showLauncherAlert(result.message);
    }
  } finally {
    worldSyncInFlight.delete(syncKey);
    if (uiState.selectedInstanceId === instanceId && uiState.selectedInstanceTab === "worlds") {
      await renderInstanceWorldsPage(inst);
    }
  }
}

// Auto-sync never overwrites a world that also changed on another device; it says so once per
// launcher run and leaves the choice to the world's Sync and Download buttons.
const worldConflictsReported = new Set<string>();
async function reportWorldSyncConflict(item: CloudWorldSyncItemUi) {
  const key = cloudWorldSyncKey(String(item.instanceId || ""), String(item.worldId || ""));
  appendLog(`[cloud-world-sync] ${key} changed on this device and on another device; not uploading.`);
  if (worldConflictsReported.has(key)) return;
  worldConflictsReported.add(key);
  await showLauncherAlert(
    `"${item.worldName || item.worldId || "A world"}" changed on this device and on another device since it last synced.\n\nAuto-sync didn't upload it, so nothing was overwritten. In the instance's Worlds tab, use Sync to keep this device's copy, or Download to take the cloud copy (your local copy is kept as a backup).`
  );
}

export async function autoSyncPickedWorldsIfNeeded() {
  if (uiState.cloudWorldAutoSyncInFlight) return;
  if (!getSettings().cloudSyncEnabled || !getSettings().cloudSyncAuto) return;
  if (!state.launcherAccount?.activeAccountId) return;
  if (!uiState.cloudWorldSyncState.configured) return;
  if (uiState.cloudWorldSyncState.summary.uploadsBlocked) return;
  if (!uiState.cloudWorldSyncState.items.length) return;

  uiState.cloudWorldAutoSyncInFlight = true;
  try {
    await refreshCloudWorldSyncState();
    const byInstance = new Map<string, CloudWorldSyncItemUi[]>();
    for (const item of uiState.cloudWorldSyncState.items) {
      const instanceId = String(item.instanceId || "").trim();
      if (!instanceId) continue;
      const list = byInstance.get(instanceId) || [];
      list.push(item);
      byInstance.set(instanceId, list);
    }

    for (const [instanceId, pickedWorlds] of byInstance) {
      let localWorldsState: any = null;
      try {
        localWorldsState = await backend.instanceWorldsList(instanceId);
      } catch (err: any) {
        appendLog(`[cloud-world-sync] Could not inspect local worlds for ${instanceId}: ${String(err?.message ?? err)}`);
        continue;
      }
      const localWorlds = Array.isArray(localWorldsState?.worlds) ? localWorldsState.worlds : [];
      const inst =
        state.instances?.instances?.find((entry: any) => String(entry?.id || "") === instanceId) || { id: instanceId };

      // Minecraft writes to its worlds while running; sync this instance after the game closes.
      try {
        if (await backend.launchIsRunning(instanceId)) continue;
      } catch {
        // If we can't tell, let the backend decide (it refuses uploads for running instances).
      }

      for (const picked of pickedWorlds) {
        const localWorld =
          localWorlds.find(
            (world: any) => String(world?.id || world?.folderName || "") === String(picked.worldId || "")
          ) || null;
        if (!localWorld) continue;
        const action = worldSyncAction(localWorld, picked);
        if (action === "skip") continue;
        if (action === "conflict") {
          await reportWorldSyncConflict(picked);
          continue;
        }
        try {
          await syncWorldToCloud(inst, localWorld, { silent: true });
        } catch (err: any) {
          appendLog(
            `[cloud-world-sync] Auto-sync failed for ${instanceId}/${String(picked.worldId || "")}: ${String(err?.message ?? err)}`
          );
        }
      }
    }
  } finally {
    uiState.cloudWorldAutoSyncInFlight = false;
  }
}

export async function removeCloudSyncedWorld(item: CloudWorldSyncItemUi, inst?: any) {
  const confirmed = await showLauncherConfirm(
    `Remove sync for "${item.worldName || item.worldId || "this world"}"?\n\nThis keeps the local world on this device, deletes the cloud copy from Fishbattery, and frees up cloud storage for another world.`
  );
  if (!confirmed) return;
  const instanceId = String(item.instanceId || inst?.id || "");
  const worldId = String(item.worldId || "");
  const syncKey = cloudWorldSyncKey(instanceId, worldId);
  worldSyncRemovalInFlight.add(syncKey);
  try {
    if (inst && uiState.selectedInstanceId === String(inst?.id || "") && uiState.selectedInstanceTab === "worlds") {
      await renderInstanceWorldsPage(inst);
    }
    invalidateHomeData();
    if (uiState.activeView === "home") await renderHomeView(true);
    const result = await backend.cloudWorldSyncRemoveWorld(String(item.id || ""));
    uiState.cloudWorldSyncState.summary = result.summary;
    await refreshCloudWorldSyncState();
    await renderSettingsPanels();
    invalidateHomeData();
    if (uiState.activeView === "home") await renderHomeView(true);
    if (inst && uiState.selectedInstanceId === String(inst?.id || "") && uiState.selectedInstanceTab === "worlds") {
      await renderInstanceWorldsPage(inst);
    }
    await showLauncherAlert(result.message);
  } finally {
    worldSyncRemovalInFlight.delete(syncKey);
    if (inst && uiState.selectedInstanceId === String(inst?.id || "") && uiState.selectedInstanceTab === "worlds") {
      await renderInstanceWorldsPage(inst);
    }
    invalidateHomeData();
    if (uiState.activeView === "home") void renderHomeView(true);
  }
}

// Version history of a synced world (Premium keeps the last few cloud uploads).
// Each version can be downloaded onto this device (the local copy is kept as a backup) or
// made the cloud copy for every device (reversible: the replaced copy becomes a version).
export async function showWorldVersionsDialog(item: CloudWorldSyncItemUi, inst: any) {
  const worldLabel = item.worldName || item.worldId || "World";
  const perWorld = Number(uiState.cloudWorldSyncState.summary.previousVersionsPerWorld || 0);
  if (perWorld <= 0) {
    const upgrade = await showLauncherConfirm(
      `Version history is a Premium feature.\n\nPremium keeps the last 4 cloud uploads of each synced world, so you can roll back a bad sync.`
    );
    if (upgrade) await openUpgradeFlow();
    return;
  }

  let listing: { previousVersionsPerWorld: number; versions: Array<{ id: string; uploadedAt: number; compressedSizeBytes: number }> };
  try {
    listing = await backend.cloudWorldSyncListVersions(String(item.id || ""));
  } catch (err: unknown) {
    await showLauncherAlert(`Could not load versions of "${worldLabel}": ${worldSyncErrorText(err)}`);
    return;
  }

  await new Promise<void>((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "launcherDialogBackdrop";
    const panel = document.createElement("div");
    panel.className = "launcherDialog worldVersionsDialog";
    const heading = document.createElement("h3");
    heading.className = "launcherDialogTitle";
    heading.textContent = `Versions of "${worldLabel}"`;
    const intro = document.createElement("p");
    intro.className = "launcherDialogBody";
    intro.textContent = listing.versions.length
      ? `Current cloud copy: ${formatRelativeTimestamp(Number(item.lastSyncedAt || item.updatedAt || 0))}. ` +
        `Earlier uploads (the last ${listing.previousVersionsPerWorld} are kept):`
      : "No earlier uploads yet. Each time this world syncs again, the previous cloud copy is kept here.";
    const list = document.createElement("div");
    list.className = "worldVersionsList";

    let finished = false;
    const close = () => {
      if (finished) return;
      finished = true;
      document.removeEventListener("keydown", onKeyDown);
      backdrop.remove();
      resolve();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") close();
    };

    for (const version of listing.versions) {
      const row = document.createElement("div");
      row.className = "worldVersionRow";
      const label = document.createElement("div");
      label.className = "worldVersionLabel";
      const when = new Date(Number(version.uploadedAt || 0));
      label.textContent = `${when.toLocaleString()} • ${formatBytes(Number(version.compressedSizeBytes || 0))}`;

      const downloadBtn = document.createElement("button");
      downloadBtn.className = "btn";
      downloadBtn.textContent = "Download here";
      downloadBtn.title = "Replace the copy on this device. Your current local copy is kept as a backup.";
      downloadBtn.onclick = async () => {
        const ok = await showLauncherConfirm(
          `Replace "${worldLabel}" on this device with the version from ${when.toLocaleString()}?\n\nYour current local copy is moved to a backup folder, not deleted.`
        );
        if (!ok) return;
        close();
        try {
          const result = await backend.cloudWorldSyncDownloadVersion({
            syncWorldId: String(item.id || ""),
            versionId: version.id,
            instanceId: String(inst?.id || item.instanceId || ""),
            worldId: String(item.worldId || "")
          });
          await recordWorldDownloaded(String(inst?.id || item.instanceId || ""), String(item.worldId || ""), item);
          if (uiState.selectedInstanceId === String(inst?.id || "") && uiState.selectedInstanceTab === "worlds") {
            await renderInstanceWorldsPage(inst);
          }
          await showLauncherAlert(
            result.backupPath
              ? `Restored "${worldLabel}" on this device.\n\nYour previous copy was saved to:\n${result.backupPath}`
              : `Restored "${worldLabel}" on this device.`
          );
        } catch (err: unknown) {
          await showLauncherAlert(`Could not restore "${worldLabel}": ${worldSyncErrorText(err)}`);
        }
      };

      const restoreBtn = document.createElement("button");
      restoreBtn.className = "btn btnPrimary";
      restoreBtn.textContent = "Use everywhere";
      restoreBtn.title = "Make this the cloud copy that all your devices sync.";
      restoreBtn.onclick = async () => {
        const ok = await showLauncherConfirm(
          `Make the version from ${when.toLocaleString()} the cloud copy of "${worldLabel}"?\n\n` +
            `Your other devices will download it the next time they sync this world. ` +
            `The current cloud copy is kept as a version, so you can switch back.`
        );
        if (!ok) return;
        close();
        try {
          const result = await backend.cloudWorldSyncRestoreVersion(String(item.id || ""), version.id);
          uiState.cloudWorldSyncState.summary = result.summary;
          await refreshCloudWorldSyncState();
          if (uiState.selectedInstanceId === String(inst?.id || "") && uiState.selectedInstanceTab === "worlds") {
            await renderInstanceWorldsPage(inst);
          }
          await showLauncherAlert(result.message);
        } catch (err: unknown) {
          await showLauncherAlert(`Could not restore "${worldLabel}": ${worldSyncErrorText(err)}`);
        }
      };

      const actions = document.createElement("div");
      actions.className = "row";
      actions.style.gap = "8px";
      actions.append(downloadBtn, restoreBtn);
      row.append(label, actions);
      list.appendChild(row);
    }

    const footer = document.createElement("div");
    footer.className = "row launcherDialogActions";
    const closeBtn = document.createElement("button");
    closeBtn.className = "btn";
    closeBtn.textContent = "Close";
    closeBtn.onclick = close;
    footer.appendChild(closeBtn);

    panel.append(heading, intro, list, footer);
    backdrop.appendChild(panel);
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) close();
    });
    document.addEventListener("keydown", onKeyDown);
    document.body.appendChild(backdrop);
    window.requestAnimationFrame(() => backdrop.classList.add("open"));
    closeBtn.focus();
  });
}

export async function downloadCloudSyncedWorld(item: CloudWorldSyncItemUi, inst: any, overwriteExisting: boolean) {
  const worldLabel = item.worldName || item.worldId || "World";
  let result: any;
  try {
    result = await backend.cloudWorldSyncDownloadWorld({
      syncWorldId: String(item.id || ""),
      instanceId: String(inst?.id || ""),
      worldId: String(item.worldId || ""),
      overwriteExisting
    });
  } catch (err: unknown) {
    const message = worldSyncErrorText(err);
    if (!overwriteExisting && /already exists/i.test(message)) {
      const replace = await showLauncherConfirm(
        `"${worldLabel}" already exists on this device.\n\nReplace it with the cloud copy? Your current copy is moved to a backup folder, not deleted.`
      );
      if (replace) await downloadCloudSyncedWorld(item, inst, true);
      return;
    }
    await showLauncherAlert(`Could not download "${worldLabel}": ${message}`);
    return;
  }
  await recordWorldDownloaded(String(inst?.id || ""), String(item.worldId || ""), item);
  if (uiState.selectedInstanceId === String(inst?.id || "") && uiState.selectedInstanceTab === "worlds") {
    await renderInstanceWorldsPage(inst);
  }
  const backupPath = String(result?.backupPath || "").trim();
  await showLauncherAlert(
    backupPath
      ? `Downloaded "${worldLabel}" from cloud sync.\n\nYour previous copy was saved to:\n${backupPath}`
      : `Downloaded "${worldLabel}" from cloud sync.`
  );
}

// Ensure cloud sync timer.
export function ensureCloudSyncTimer() {
  if (uiState.cloudSyncIntervalId != null) {
    window.clearInterval(uiState.cloudSyncIntervalId);
    uiState.cloudSyncIntervalId = null;
  }
  const s = getSettings();
  if (!s.cloudSyncEnabled || !s.cloudSyncAuto) return;
  // Periodic background sync (5 min cadence) keeps settings/instances fresh across devices.
  uiState.cloudSyncIntervalId = window.setInterval(() => {
    void guarded(async () => {
      await runCloudSync(false);
      await autoSyncPickedWorldsIfNeeded();
      renderSettingsPanels();
    });
  }, 5 * 60 * 1000);
}

export async function renderInstanceWorldsPage(inst: any) {
  const search = String(instanceWorldsSearch.value || "").trim().toLowerCase();
  const worldsState = await withTimeout(
    backend.instanceWorldsList(inst.id),
    4000,
    `instanceWorldsList(${String(inst?.id || "")})`
  ).catch(() => ({ worlds: [], savesPath: "" }));
  const worlds = Array.isArray(worldsState?.worlds) ? worldsState.worlds : [];
  const syncedWorldsForInstance = uiState.cloudWorldSyncState.items.filter(
    (item) => String(item.instanceId || "") === String(inst?.id || "")
  );
  const data = await withTimeout(backend.serversList(inst.id), 4000, `serversList(${String(inst?.id || "")})`).catch(
    () => ({ servers: [], preferredServerId: null })
  );
  const servers = Array.isArray(data?.servers) ? data.servers : [];
  const filteredWorlds = worlds.filter((world: any) => {
    if (uiState.instanceWorldsFilter === "servers") return false;
    const haystack = [world.name, world.folderName, world.path].filter(Boolean).join(" ").toLowerCase();
    return !search || haystack.includes(search);
  });
  const filteredServers = servers.filter((server: any) => {
    if (uiState.instanceWorldsFilter === "singleplayer") return false;
    const haystack = [server.name, server.address, server.notes].filter(Boolean).join(" ").toLowerCase();
    return !search || haystack.includes(search);
  });
  const remoteOnlyWorlds = syncedWorldsForInstance.filter((item) => {
    const existsLocally = worlds.some(
      (world: any) => String(world?.id || world?.folderName || "") === String(item.worldId || "")
    );
    if (existsLocally) return false;
    if (uiState.instanceWorldsFilter === "servers") return false;
    const haystack = [item.worldName, item.worldId].filter(Boolean).join(" ").toLowerCase();
    return !search || haystack.includes(search);
  });

  instanceWorldsSummary.textContent =
    `${filteredWorlds.length} world${filteredWorlds.length === 1 ? "" : "s"} • ${filteredServers.length} saved server${filteredServers.length === 1 ? "" : "s"} • ${syncedWorldsForInstance.length} cloud sync item${syncedWorldsForInstance.length === 1 ? "" : "s"}.`;
  instanceWorldsListPage.innerHTML = "";

  for (const world of filteredWorlds) {
    const cloudItem = findCloudSyncedWorld(String(inst?.id || ""), String(world?.id || world?.folderName || ""));
    const syncKey = cloudWorldSyncKey(String(inst?.id || ""), String(world?.id || world?.folderName || ""));
    const isSyncing = worldSyncInFlight.has(syncKey);
    const isRemovingSync = worldSyncRemovalInFlight.has(syncKey);
    const isSynced = isWorldFullySyncedToCloud(world, cloudItem);
    const row = document.createElement("div");
    row.className = "instanceWorldRow";

    const identity = document.createElement("div");
    identity.className = "instanceWorldIdentity";

    const thumb = document.createElement("div");
    thumb.className = "instanceWorldThumb instanceWorldThumbSingle";
    if (world.iconDataUrl) {
      renderInstanceIconInto(thumb, { name: world.name, libraryType: "custom" }, world.iconDataUrl);
    } else {
      setThumbAssetIcon(thumb, ICON_ASSETS.folder, "Singleplayer world");
    }

    const meta = document.createElement("div");
    meta.className = "instanceWorldMeta";
    const title = document.createElement("strong");
    title.textContent = world.name || world.folderName || "World";
    const desc = document.createElement("div");
    desc.className = "instanceInstalledDescription";
    desc.textContent = `Folder: ${world.folderName || world.name || "world"}`;
    const sub = document.createElement("div");
    sub.className = "instanceInstalledSubline";
    const subBits = [
      `Singleplayer world`,
      formatRelativeTimestamp(Number(world.lastPlayedAt || 0)),
      cloudItem
        ? `${isWorldFullySyncedToCloud(world, cloudItem) ? "Synced to cloud" : "Cloud sync needs update"} • ${formatBytes(Number(cloudItem.compressedSizeBytes || 0))}`
        : "Local only"
    ].filter(Boolean);
    sub.textContent = subBits.join(" • ");
    meta.append(title, desc, sub);
    identity.append(thumb, meta);

    const actions = document.createElement("div");
    actions.className = "instanceInstalledActions";
    const openBtn = document.createElement("button");
    openBtn.className = "btn";
    openBtn.textContent = "Open folder";
    setActionButtonIconKey(openBtn, "folder");
    openBtn.onclick = () => void backend.instanceWorldOpenFolder(inst.id, String(world.id || world.folderName || ""));
    actions.appendChild(openBtn);
    const syncBtn = document.createElement("button");
    syncBtn.className = cloudItem && !isSynced ? "btn" : "btn btnPrimary";
    syncBtn.textContent = isSyncing
      ? "Syncing..."
      : isSynced
        ? "Synced to cloud"
        : cloudItem
          ? "Update cloud sync"
          : "Sync to cloud";
    setActionButtonIconKey(syncBtn, "cloudSync");
    syncBtn.disabled =
      isSyncing ||
      isRemovingSync ||
      isSynced ||
      !state.launcherAccount?.activeAccountId ||
      !uiState.cloudWorldSyncState.configured ||
      uiState.cloudWorldSyncState.loading ||
      uiState.cloudWorldSyncState.summary.uploadsBlocked;
    syncBtn.title = uiState.cloudWorldSyncState.summary.uploadsBlockedReason || "";
    syncBtn.onclick = () =>
      void guarded(async () => {
        await syncWorldToCloud(inst, world);
      });
    actions.appendChild(syncBtn);
    if (cloudItem) {
      const versionsBtn = document.createElement("button");
      versionsBtn.className = "btn";
      versionsBtn.textContent = "Versions";
      versionsBtn.title = "Earlier cloud uploads of this world";
      versionsBtn.disabled = isRemovingSync;
      versionsBtn.onclick = () =>
        void guarded(async () => {
          await showWorldVersionsDialog(cloudItem, inst);
        });
      actions.appendChild(versionsBtn);

      const removeBtn = document.createElement("button");
      removeBtn.className = "btn btnDanger";
      removeBtn.textContent = isRemovingSync ? "Removing..." : "Remove sync";
      setActionButtonIconKey(removeBtn, "trash");
      removeBtn.disabled = isRemovingSync;
      removeBtn.onclick = () =>
        void guarded(async () => {
          await removeCloudSyncedWorld(cloudItem, inst);
        });
      actions.appendChild(removeBtn);
    }
    row.append(identity, actions);
    instanceWorldsListPage.appendChild(row);
  }

  for (const item of remoteOnlyWorlds) {
    const row = document.createElement("div");
    row.className = "instanceWorldRow";

    const identity = document.createElement("div");
    identity.className = "instanceWorldIdentity";

    const thumb = document.createElement("div");
    thumb.className = "instanceWorldThumb instanceWorldThumbSingle";
    setThumbAssetIcon(thumb, ICON_ASSETS.cloudSync, "Cloud-synced world");

    const meta = document.createElement("div");
    meta.className = "instanceWorldMeta";
    const title = document.createElement("strong");
    title.textContent = item.worldName || item.worldId || "Cloud world";
    const desc = document.createElement("div");
    desc.className = "instanceInstalledDescription";
    desc.textContent = "Stored in cloud sync. Download it to use it on this device.";
    const sub = document.createElement("div");
    sub.className = "instanceInstalledSubline";
    sub.textContent = `Cloud-synced world • ${formatBytes(Number(item.compressedSizeBytes || 0))} • ${formatRelativeTimestamp(Number(item.updatedAt || item.lastSyncedAt || 0))}`;
    meta.append(title, desc, sub);
    identity.append(thumb, meta);

    const actions = document.createElement("div");
    actions.className = "instanceInstalledActions";
    const remoteSyncKey = cloudWorldSyncKey(String(item.instanceId || inst?.id || ""), String(item.worldId || ""));
    const isRemovingSync = worldSyncRemovalInFlight.has(remoteSyncKey);

    const downloadBtn = document.createElement("button");
    downloadBtn.className = "btn btnPrimary";
    downloadBtn.textContent = "Download";
    setActionButtonIconKey(downloadBtn, "download");
    downloadBtn.disabled = isRemovingSync;
    downloadBtn.onclick = () =>
      void guarded(async () => {
        await downloadCloudSyncedWorld(item, inst, false);
      });
    actions.appendChild(downloadBtn);

    const removeBtn = document.createElement("button");
    removeBtn.className = "btn btnDanger";
    removeBtn.textContent = isRemovingSync ? "Removing..." : "Remove sync";
    setActionButtonIconKey(removeBtn, "trash");
    removeBtn.disabled = isRemovingSync;
    removeBtn.onclick = () =>
      void guarded(async () => {
        await removeCloudSyncedWorld(item, inst);
      });
    actions.appendChild(removeBtn);

    row.append(identity, actions);
    instanceWorldsListPage.appendChild(row);
  }

  for (const server of filteredServers) {
    const row = document.createElement("div");
    row.className = "instanceWorldRow";

    const identity = document.createElement("div");
    identity.className = "instanceWorldIdentity";

    const thumb = document.createElement("div");
    thumb.className = "instanceWorldThumb";
    if (server.iconDataUrl) {
      renderInstanceIconInto(thumb, { name: server.name || server.address || "Server", libraryType: "modpack" }, server.iconDataUrl);
    } else {
      setThumbAssetIcon(thumb, ICON_ASSETS.multiplayer, "Server");
    }

    const meta = document.createElement("div");
    meta.className = "instanceWorldMeta";
    const title = document.createElement("strong");
    title.textContent = server.name || server.address || "Server";
    const desc = document.createElement("div");
    desc.className = "instanceInstalledDescription";
    desc.textContent =
      String(server.statusMotd || "").trim() ||
      server.notes ||
      server.address ||
      "Saved server";
    const sub = document.createElement("div");
    sub.className = "instanceInstalledSubline";
    const serverBits = [
      data.preferredServerId === server.id ? "Preferred server" : "Saved server",
      Number(server.statusPlayerCount || 0) > 0
        ? `${Number(server.statusPlayerCount || 0).toLocaleString()} online`
        : server.statusOnline === true
          ? "Online"
          : server.statusOnline === false
            ? "Offline"
            : null,
      server.statusVersion ? String(server.statusVersion) : null,
      formatRelativeTimestamp(Number(server.statusCheckedAt || server.updatedAt || server.createdAt || 0))
    ].filter(Boolean);
    sub.textContent = serverBits.join(" • ");
    meta.append(title, desc, sub);
    identity.append(thumb, meta);

    const actions = document.createElement("div");
    actions.className = "instanceInstalledActions";

    const joinBtn = document.createElement("button");
    joinBtn.className = "btn btnPrimary";
    joinBtn.textContent = "Join";
    setActionButtonIconKey(joinBtn, "join");
    joinBtn.onclick = () => void guarded(async () => launchForInstance(inst, String(server.address || "").trim()));

    const preferBtn = document.createElement("button");
    preferBtn.className = "btn";
    preferBtn.textContent = data.preferredServerId === server.id ? "Preferred" : "Set preferred";
    setActionButtonIconKey(preferBtn, "preferred");
    preferBtn.onclick = () =>
      void guarded(async () => {
        await backend.serversSetPreferred(inst.id, server.id);
        await renderInstanceWorldsPage(inst);
      });

    actions.append(joinBtn, preferBtn);
    row.append(identity, actions);
    instanceWorldsListPage.appendChild(row);
  }

  applyActionButtonIcons();

  if (!instanceWorldsListPage.childElementCount) {
    const empty = document.createElement("div");
    empty.className = "emptyInstances";
    empty.innerHTML = "<strong>No worlds or servers matched</strong><p>Open the instance folder to add saves, or save a server for quick joins.</p>";
    instanceWorldsListPage.appendChild(empty);
  }

  if (servers.length && !worldsStatusRefreshInFlight.has(inst.id)) {
    worldsStatusRefreshInFlight.add(inst.id);
    void backend
      .serversRefreshStatus(inst.id, false)
      .then(() => {
        if (uiState.selectedInstanceId === inst.id && uiState.selectedInstanceTab === "worlds") {
          void renderInstanceWorldsPage(inst);
        }
      })
      .finally(() => {
        worldsStatusRefreshInFlight.delete(inst.id);
      });
  }
}
