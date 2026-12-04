import { invoke } from "@tauri-apps/api/core";
import { requestLauncherAccountAuthed } from "./launcherAccount";

type SyncConflictPolicy = "ask" | "newer-wins" | "prefer-local" | "prefer-cloud";

type CloudSyncSnapshot = {
  settings: Record<string, unknown>;
  activeInstanceId: string | null;
  instances: unknown[];
  modsStateByInstance: Record<string, unknown>;
  packsStateByInstance: Record<string, unknown>;
  // Instance id -> when it was deleted, so a deletion on one device isn't undone by another.
  deletedInstances: Record<string, number>;
  rawUpdatedAt?: number;
  settingsUpdatedAt: number;
  instancesUpdatedAt: number;
  capturedAt: number;
};

type CloudSyncRemote = {
  revision: number;
  updatedAt: number;
  payload: CloudSyncSnapshot;
};

type CloudSyncState = {
  lastSyncedAt: number | null;
  lastStatus: "idle" | "up-to-date" | "pushed" | "pulled" | "conflict" | "error";
  lastError: string | null;
  lastRemoteRevision: number | null;
  lastSnapshotHash: string | null;
  // Fishbattery account the baseline above belongs to.
  accountId?: string | null;
};

type SyncNowInput = {
  settings: Record<string, unknown>;
  policy?: SyncConflictPolicy;
  resolveConflict?: boolean;
  accountId?: string | null;
};

export type SyncNowResult = {
  ok: boolean;
  status: "up-to-date" | "pushed" | "pulled" | "conflict" | "error" | "skipped";
  message: string;
  lastSyncedAt: number | null;
  lastRemoteRevision: number | null;
  settingsPatch?: Record<string, unknown> | null;
  conflict?: {
    localSettingsUpdatedAt: number;
    localInstancesUpdatedAt: number;
    remoteSettingsUpdatedAt: number;
    remoteInstancesUpdatedAt: number;
  };
};

const STATE_KEY = "fishbattery.cloudSyncState";
const DEFAULT_STATE: CloudSyncState = {
  lastSyncedAt: null,
  lastStatus: "idle",
  lastError: null,
  lastRemoteRevision: null,
  lastSnapshotHash: null
};

function readRuntimeOverride(name: string): string {
  const g = globalThis as Record<string, unknown>;
  const direct = g[name];
  if (typeof direct === "string") return direct;
  const envBlob = g.__FISHBATTERY_ENV__;
  if (envBlob && typeof envBlob === "object") {
    const candidate = (envBlob as Record<string, unknown>)[name];
    if (typeof candidate === "string") return candidate;
  }
  return "";
}

function readEnv(name: string): string {
  const runtime = readRuntimeOverride(name).trim();
  if (runtime) return runtime;
  const vite = (import.meta as ImportMeta & { env?: Record<string, unknown> }).env || {};
  const prefixed = String(vite[`VITE_${name}`] ?? "").trim();
  if (prefixed) return prefixed;
  return String(vite[name] ?? "").trim();
}

const PATH_SYNC_STATE = (() => {
  const raw = readEnv("FISHBATTERY_ACCOUNT_SYNC_STATE_PATH") || "/v1/sync/state";
  return raw.startsWith("/") ? raw : `/${raw}`;
})();

function numberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function readLocalSyncState(): CloudSyncState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const state = JSON.parse(raw) as Partial<CloudSyncState>;
    return {
      lastSyncedAt: Number.isFinite(Number(state.lastSyncedAt)) ? Number(state.lastSyncedAt) : null,
      lastStatus:
        state.lastStatus === "up-to-date" ||
        state.lastStatus === "pushed" ||
        state.lastStatus === "pulled" ||
        state.lastStatus === "conflict" ||
        state.lastStatus === "error"
          ? state.lastStatus
          : "idle",
      lastError: state.lastError ? String(state.lastError) : null,
      lastRemoteRevision: Number.isFinite(Number(state.lastRemoteRevision)) ? Number(state.lastRemoteRevision) : null,
      lastSnapshotHash: state.lastSnapshotHash ? String(state.lastSnapshotHash) : null,
      accountId: state.accountId ? String(state.accountId) : null
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function writeLocalSyncState(state: CloudSyncState): void {
  localStorage.setItem(STATE_KEY, JSON.stringify(state));
}

function sanitizeSettings(settings: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = [
    "theme",
    "blur",
    "accentColor",
    "surfaceAlpha",
    "cornerRadius",
    "borderThickness",
    "pixelFont",
    "updateChannel",
    "showSnapshots",
    "autoUpdateMods",
    "jvmArgs",
    "settingsUpdatedAt",
    "cloudSyncEnabled",
    "cloudSyncAuto",
    "cloudSyncConflictPolicy",
    "librarySortMode",
    "libraryGroupMode",
    "libraryFilterMode",
    "instanceContentFilter",
    "instanceWorldsFilter",
    "logFilterMode",
    "discoverKind",
    "discoverPlatform",
    "discoverSortMode",
    "discoverCategory",
    "discoverHideInstalled",
    "discoverVersionLocked",
    "discoverLoaderLocked",
    "discoverVersionFilter",
    "discoverLoaderFilter",
    "discoverPageSize"
  ];
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(settings || {}, key)) out[key] = settings[key];
  }
  return out;
}

async function collectFullLocalSnapshot(settings: Record<string, unknown>): Promise<CloudSyncSnapshot> {
  const settingsPatch = sanitizeSettings(settings || {});
  const settingsUpdatedAt = numberOr(settingsPatch.settingsUpdatedAt, Date.now());
  let instancesPayload: any = null;
  try {
    instancesPayload = await invoke("instances_sync_export");
  } catch {
    instancesPayload = null;
  }

  const instances = Array.isArray(instancesPayload?.instances) ? instancesPayload.instances : [];
  const activeInstanceId =
    instancesPayload?.activeInstanceId == null ? null : String(instancesPayload.activeInstanceId);
  const modsStateByInstance =
    instancesPayload?.modsStateByInstance && typeof instancesPayload.modsStateByInstance === "object"
      ? (instancesPayload.modsStateByInstance as Record<string, unknown>)
      : {};
  const packsStateByInstance =
    instancesPayload?.packsStateByInstance && typeof instancesPayload.packsStateByInstance === "object"
      ? (instancesPayload.packsStateByInstance as Record<string, unknown>)
      : {};
  const rawUpdatedAt = numberOr(instancesPayload?.updatedAt, 0);
  const deletedInstances = readTombstones(instancesPayload?.deletedInstances);

  const inferredInstancesUpdatedAt = Math.max(
    rawUpdatedAt,
    ...instances.map((item: any) =>
      Math.max(
        numberOr(item?.updatedAt, 0),
        numberOr(item?.createdAt, 0),
        numberOr(item?.lastPlayedAt, 0)
      )
    )
  );

  return {
    settings: settingsPatch,
    activeInstanceId,
    instances,
    modsStateByInstance,
    packsStateByInstance,
    deletedInstances,
    rawUpdatedAt,
    settingsUpdatedAt,
    instancesUpdatedAt: inferredInstancesUpdatedAt,
    capturedAt: Date.now()
  };
}

// Deletions older than this are forgotten; a device offline for longer may bring an instance back.
const TOMBSTONE_TTL_MS = 180 * 24 * 60 * 60 * 1000;

function readTombstones(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object") return out;
  for (const [id, at] of Object.entries(value as Record<string, unknown>)) {
    const ts = Number(at);
    if (id && Number.isFinite(ts) && ts > 0) out[id] = ts;
  }
  return out;
}

function instanceId(item: unknown): string {
  return String((item as any)?.id || "").trim();
}

// Last time an instance changed on the device that owns this copy of it.
function instanceEdge(item: unknown): number {
  const it = item as any;
  return Math.max(numberOr(it?.updatedAt, 0), numberOr(it?.lastPlayedAt, 0), numberOr(it?.createdAt, 0));
}

function sortedInstances(list: unknown[]): unknown[] {
  return [...list].sort((a, b) => (instanceId(a) < instanceId(b) ? -1 : instanceId(a) > instanceId(b) ? 1 : 0));
}

// What decides "same state": the active instance is per device, and list order doesn't matter.
function toComparableSnapshot(snapshot: CloudSyncSnapshot) {
  return {
    settings: snapshot.settings && typeof snapshot.settings === "object" ? snapshot.settings : {},
    instances: sortedInstances(Array.isArray(snapshot.instances) ? snapshot.instances : []),
    modsStateByInstance:
      snapshot.modsStateByInstance && typeof snapshot.modsStateByInstance === "object"
        ? snapshot.modsStateByInstance
        : {},
    packsStateByInstance:
      snapshot.packsStateByInstance && typeof snapshot.packsStateByInstance === "object"
        ? snapshot.packsStateByInstance
        : {},
    deletedInstances: readTombstones(snapshot.deletedInstances),
    settingsUpdatedAt: numberOr(snapshot.settingsUpdatedAt, 0)
  };
}

// JSON.stringify with sorted object keys, so equal states always hash the same.
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function hashSnapshot(snapshot: CloudSyncSnapshot): string {
  const str = stableStringify(toComparableSnapshot(snapshot));
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return `h${(hash >>> 0).toString(16)}:${str.length}`;
}

function normalizeRemotePayload(raw: any): CloudSyncSnapshot {
  const p = raw && typeof raw === "object" ? raw : {};
  return {
    settings: (p.settings && typeof p.settings === "object" ? p.settings : {}) as Record<string, unknown>,
    activeInstanceId: p.activeInstanceId == null ? null : String(p.activeInstanceId),
    instances: Array.isArray(p.instances) ? p.instances : [],
    modsStateByInstance:
      p.modsStateByInstance && typeof p.modsStateByInstance === "object" ? p.modsStateByInstance : {},
    packsStateByInstance:
      p.packsStateByInstance && typeof p.packsStateByInstance === "object" ? p.packsStateByInstance : {},
    deletedInstances: readTombstones(p.deletedInstances),
    rawUpdatedAt: numberOr(p.rawUpdatedAt, 0),
    settingsUpdatedAt: numberOr(p.settingsUpdatedAt, 0),
    instancesUpdatedAt: numberOr(p.instancesUpdatedAt, 0),
    capturedAt: numberOr(p.capturedAt, 0)
  };
}

async function fetchRemoteSyncState(): Promise<CloudSyncRemote> {
  const payload = (await requestLauncherAccountAuthed(PATH_SYNC_STATE, { method: "GET" })) as any;
  return {
    revision: numberOr(payload?.revision, 0),
    updatedAt: numberOr(payload?.updatedAt, 0),
    payload: normalizeRemotePayload(payload?.payload)
  };
}

async function pushRemoteSyncState(snapshot: CloudSyncSnapshot, baseRevision: number | null): Promise<CloudSyncRemote> {
  const payload = (await requestLauncherAccountAuthed(PATH_SYNC_STATE, {
    method: "PUT",
    body: { baseRevision, payload: snapshot }
  })) as any;
  return {
    revision: numberOr(payload?.revision, 0),
    updatedAt: numberOr(payload?.updatedAt, Date.now()),
    payload: normalizeRemotePayload(payload?.payload)
  };
}

// Writes the merged instance list on this device. Throws if that fails, so a sync never
// records state it didn't apply.
async function applyMergedSnapshot(snapshot: CloudSyncSnapshot): Promise<void> {
  await invoke("instances_sync_import", {
    payload: {
      activeInstanceId: snapshot.activeInstanceId,
      instances: Array.isArray(snapshot.instances) ? snapshot.instances : [],
      modsStateByInstance: snapshot.modsStateByInstance || {},
      packsStateByInstance: snapshot.packsStateByInstance || {},
      deletedInstances: snapshot.deletedInstances || {},
      updatedAt: Date.now()
    }
  });
}

// Merges this device's state with the cloud's. Instances are merged one by one: an instance
// only one side has is kept (unless the other side deleted it later), and when both have it the
// newer copy wins, or the policy's side for prefer-local / prefer-cloud. Settings are taken as a
// whole from one side the same way. A tie goes to the cloud, so devices settle on one state.
export function mergeSyncSnapshots(
  local: CloudSyncSnapshot,
  remote: CloudSyncSnapshot,
  options: { policy?: SyncConflictPolicy; firstSync?: boolean; now?: number } = {}
): CloudSyncSnapshot {
  const policy = options.policy || "newer-wins";
  const now = options.now ?? Date.now();

  const tombstones: Record<string, number> = {};
  for (const source of [readTombstones(remote.deletedInstances), readTombstones(local.deletedInstances)]) {
    for (const [id, at] of Object.entries(source)) {
      if (now - at > TOMBSTONE_TTL_MS) continue;
      tombstones[id] = Math.max(tombstones[id] || 0, at);
    }
  }

  const localById = new Map<string, unknown>();
  for (const item of local.instances || []) if (instanceId(item)) localById.set(instanceId(item), item);
  const remoteById = new Map<string, unknown>();
  for (const item of remote.instances || []) if (instanceId(item)) remoteById.set(instanceId(item), item);

  const instances: unknown[] = [];
  const modsStateByInstance: Record<string, unknown> = {};
  const packsStateByInstance: Record<string, unknown> = {};
  for (const id of new Set([...remoteById.keys(), ...localById.keys()])) {
    const l = localById.get(id);
    const r = remoteById.get(id);
    let useLocal: boolean;
    if (l && !r) useLocal = true;
    else if (r && !l) useLocal = false;
    else if (policy === "prefer-local") useLocal = true;
    else if (policy === "prefer-cloud") useLocal = false;
    else useLocal = instanceEdge(l) > instanceEdge(r);
    const winner = useLocal ? l : r;
    if (tombstones[id] && tombstones[id] >= instanceEdge(winner)) continue;
    // Brought back (or edited) after a deletion elsewhere: it is alive again.
    delete tombstones[id];
    instances.push(winner);
    const side = useLocal ? local : remote;
    const other = useLocal ? remote : local;
    const mods = side.modsStateByInstance?.[id] ?? other.modsStateByInstance?.[id];
    const packs = side.packsStateByInstance?.[id] ?? other.packsStateByInstance?.[id];
    if (mods !== undefined) modsStateByInstance[id] = mods;
    if (packs !== undefined) packsStateByInstance[id] = packs;
  }

  const remoteHasSettings = Object.keys(remote.settings || {}).length > 0;
  let settingsFromLocal: boolean;
  if (!remoteHasSettings) settingsFromLocal = true;
  // A device's first sync takes the cloud's settings: its own are usually just defaults.
  else if (options.firstSync) settingsFromLocal = false;
  else if (policy === "prefer-local") settingsFromLocal = true;
  else if (policy === "prefer-cloud") settingsFromLocal = false;
  else settingsFromLocal = numberOr(local.settingsUpdatedAt, 0) > numberOr(remote.settingsUpdatedAt, 0);
  const settingsSide = settingsFromLocal ? local : remote;

  const keptIds = new Set(instances.map(instanceId));
  const activeInstanceId =
    local.activeInstanceId && keptIds.has(local.activeInstanceId)
      ? local.activeInstanceId
      : instances.length
        ? instanceId(instances[0])
        : null;

  return {
    settings: settingsSide.settings || {},
    activeInstanceId,
    instances,
    modsStateByInstance,
    packsStateByInstance,
    deletedInstances: tombstones,
    settingsUpdatedAt: numberOr(settingsSide.settingsUpdatedAt, 0),
    instancesUpdatedAt: Math.max(0, ...instances.map(instanceEdge)),
    capturedAt: now
  };
}

export async function cloudSyncGetState() {
  return readLocalSyncState();
}

function isRevisionConflict(err: unknown): boolean {
  const e = err as { statusCode?: unknown; message?: unknown };
  return Number(e?.statusCode || 0) === 409 || String(e?.message || "").includes("sync_conflict");
}

export async function cloudSyncSyncNow(input: SyncNowInput): Promise<SyncNowResult> {
  const stored = readLocalSyncState();
  const accountId = input?.accountId ? String(input.accountId) : null;
  // A different account than last time has a different cloud state: start a fresh baseline.
  const meta: CloudSyncState =
    accountId && stored.accountId && stored.accountId !== accountId
      ? { ...DEFAULT_STATE, accountId }
      : { ...stored, accountId: accountId ?? stored.accountId ?? null };
  const firstSync = meta.lastRemoteRevision == null;
  // "ask" no longer needs a prompt: merging keeps both devices' instances, so the newer copy wins.
  const policy: SyncConflictPolicy = input?.policy && input.policy !== "ask" ? input.policy : "newer-wins";
  try {
    const localSnapshot = await collectFullLocalSnapshot(input?.settings || {});
    const localHash = hashSnapshot(localSnapshot);
    let remote = await fetchRemoteSyncState();

    for (let attempt = 0; ; attempt += 1) {
      const merged = mergeSyncSnapshots(localSnapshot, remote.payload, { policy, firstSync });
      const mergedHash = hashSnapshot(merged);
      const changesLocal = mergedHash !== localHash;
      const changesRemote = mergedHash !== hashSnapshot(remote.payload);

      if (changesLocal) await applyMergedSnapshot(merged);

      let revision = remote.revision;
      if (changesRemote) {
        try {
          revision = (await pushRemoteSyncState(merged, remote.revision)).revision;
        } catch (err) {
          // Another device synced in between: merge again on top of what it wrote.
          if (attempt < 2 && isRevisionConflict(err)) {
            remote = await fetchRemoteSyncState();
            continue;
          }
          throw err;
        }
      }

      const status: SyncNowResult["status"] = changesLocal ? "pulled" : changesRemote ? "pushed" : "up-to-date";
      const next: CloudSyncState = {
        ...meta,
        lastSyncedAt: Date.now(),
        lastStatus: status === "pulled" || status === "pushed" ? status : "up-to-date",
        lastError: null,
        lastRemoteRevision: revision,
        lastSnapshotHash: mergedHash
      };
      writeLocalSyncState(next);
      const message =
        changesLocal && changesRemote
          ? "Merged this device's changes with the cloud."
          : changesLocal
            ? "Pulled the latest changes from the cloud."
            : changesRemote
              ? "Uploaded this device's changes to the cloud."
              : "Cloud sync is up to date.";
      return {
        ok: true,
        status,
        message,
        lastSyncedAt: next.lastSyncedAt,
        lastRemoteRevision: next.lastRemoteRevision,
        settingsPatch: changesLocal ? sanitizeSettings(merged.settings || {}) : null
      };
    }
  } catch (err: unknown) {
    const msg = String((err as Error)?.message || err || "Sync failed");
    const next: CloudSyncState = { ...meta, lastStatus: "error", lastError: msg };
    writeLocalSyncState(next);
    return {
      ok: false,
      status: "error",
      message: msg,
      lastSyncedAt: next.lastSyncedAt,
      lastRemoteRevision: next.lastRemoteRevision
    };
  }
}
