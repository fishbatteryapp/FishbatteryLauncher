import { invoke } from "@tauri-apps/api/core";
import { requestLauncherAccountAuthed } from "./launcherAccount";

type ProfileVisibilityState = {
  publicEnabled: boolean;
  updatedAt: number;
};

// Mirrors src-tauri/src/playtime.rs (recorded by the backend when a game session ends).
type PlaytimeState = {
  totalMs: number;
  sessions: number;
  lastPlayedAt: number | null;
  instances: Record<string, { totalMs: number; sessions: number; lastPlayedAt: number | null }>;
};

const VISIBILITY_KEY = "fishbattery.profile.visibility";

function defaultVisibilityState(): ProfileVisibilityState {
  return { publicEnabled: false, updatedAt: Date.now() };
}

function readVisibilityState(): ProfileVisibilityState {
  try {
    const raw = localStorage.getItem(VISIBILITY_KEY);
    if (!raw) return defaultVisibilityState();
    const parsed = JSON.parse(raw) as Partial<ProfileVisibilityState>;
    return {
      publicEnabled: !!parsed.publicEnabled,
      updatedAt: Number.isFinite(Number(parsed.updatedAt)) ? Number(parsed.updatedAt) : Date.now()
    };
  } catch {
    return defaultVisibilityState();
  }
}
function writeVisibilityState(state: ProfileVisibilityState): void {
  localStorage.setItem(VISIBILITY_KEY, JSON.stringify(state));
}

async function readPlaytimeState(): Promise<PlaytimeState> {
  try {
    const raw = (await invoke("playtime_get")) as Partial<PlaytimeState> | null;
    return {
      totalMs: Math.max(0, Number(raw?.totalMs || 0)),
      sessions: Math.max(0, Number(raw?.sessions || 0)),
      lastPlayedAt: Number.isFinite(Number(raw?.lastPlayedAt)) && Number(raw?.lastPlayedAt) > 0 ? Number(raw?.lastPlayedAt) : null,
      instances: raw?.instances && typeof raw.instances === "object" ? (raw.instances as PlaytimeState["instances"]) : {}
    };
  } catch {
    return { totalMs: 0, sessions: 0, lastPlayedAt: null, instances: {} };
  }
}

function toPublicRamLabel(totalRamMb: number) {
  const gb = Math.max(1, Math.round(totalRamMb / 1024));
  return `${gb} GB`;
}

function detectHardwareSummary() {
  const cores = Number((navigator as any)?.hardwareConcurrency || 0);
  const memGb = Number((navigator as any)?.deviceMemory || 0);
  const totalRamMb = memGb > 0 ? Math.round(memGb * 1024) : 8192;
  return {
    cpuModel: "Detected by client",
    cpuCores: cores > 0 ? cores : 4,
    totalRamMb,
    gpuModel: null as string | null
  };
}

export async function profileGetVisibility() {
  return readVisibilityState();
}

export async function profileSetVisibility(publicEnabled: boolean) {
  const next: ProfileVisibilityState = {
    publicEnabled: !!publicEnabled,
    updatedAt: Date.now()
  };
  writeVisibilityState(next);
  return next;
}

export async function profileGetSummary() {
  const [playtime, instancesDb, modCounts] = await Promise.all([
    readPlaytimeState(),
    invoke("instances_list").catch(() => null) as Promise<any>,
    invoke("instances_mod_counts").catch(() => ({})) as Promise<Record<string, number>>
  ]);
  const visibility = readVisibilityState();
  const hw = detectHardwareSummary();
  const instances: any[] = Array.isArray(instancesDb?.instances) ? instancesDb.instances : [];
  const counts = modCounts && typeof modCounts === "object" ? modCounts : {};

  // One entry per instance, most-played first.
  const setups = instances
    .map((inst) => {
      const id = String(inst?.id || "");
      const stats = playtime.instances[id];
      return {
        id,
        name: String(inst?.name || "Instance"),
        mcVersion: String(inst?.mcVersion || "unknown"),
        loader: String(inst?.loader || "vanilla"),
        presetId: inst?.presetId ?? null,
        installedMods: Math.max(0, Number(counts[id] || 0)),
        playtimeMs: Math.max(0, Number(stats?.totalMs ?? inst?.playtimeMs ?? 0)),
        sessions: Math.max(0, Number(stats?.sessions ?? inst?.playSessions ?? 0)),
        lastPlayedAt: Number(stats?.lastPlayedAt ?? inst?.lastPlayedAt ?? 0) || null,
        latestBenchmark: null
      };
    })
    .sort((a, b) => b.playtimeMs - a.playtimeMs || (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0));

  const activeInstanceId = instancesDb?.activeInstanceId == null ? null : String(instancesDb.activeInstanceId);
  const activeInstance = setups.find((setup) => setup.id === activeInstanceId) || null;

  return {
    generatedAt: new Date().toISOString(),
    activeInstanceId,
    activeInstance,
    totals: {
      instances: instances.length,
      installedMods: setups.reduce((sum, setup) => sum + setup.installedMods, 0),
      totalPlaytimeMs: playtime.totalMs,
      sessions: playtime.sessions,
      lastPlayedAt: playtime.lastPlayedAt
    },
    hardware: {
      cpuModel: hw.cpuModel,
      cpuCores: hw.cpuCores,
      totalRamMb: hw.totalRamMb,
      gpuModel: hw.gpuModel
    },
    hardwarePublic: {
      cpuCores: hw.cpuCores,
      ram: toPublicRamLabel(hw.totalRamMb),
      gpu: hw.gpuModel ? "Detected" : "Unknown"
    },
    latestBenchmark: null,
    bestBenchmark: null,
    setups,
    visibility
  };
}

export async function profilePublishPublic(payload: unknown): Promise<{
  shareId: string;
  publicEnabled: boolean;
  updatedAt: number;
  shareUrl: string;
}> {
  const visibility = readVisibilityState();
  if (!visibility.publicEnabled) {
    throw new Error("Public profile is disabled. Enable it before sharing a public link.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Profile payload must be an object.");
  }

  const serialized = JSON.stringify(payload);
  if (!serialized || serialized === "{}") {
    throw new Error("Profile payload is empty.");
  }
  if (serialized.length > 200_000) {
    throw new Error("Profile payload is too large to publish.");
  }

  const normalizedPayload = JSON.parse(serialized) as Record<string, unknown>;
  const response = (await requestLauncherAccountAuthed("/v1/profile/public/publish", {
    method: "POST",
    body: {
      publicEnabled: true,
      payload: normalizedPayload
    }
  })) as any;
  const shareId = String(response?.shareId || "").trim();
  const shareUrl = String(response?.shareUrl || "").trim();
  const updatedAt = Number(response?.updatedAt || 0);
  const publicEnabled = !!response?.publicEnabled;
  if (!shareId || !shareUrl) throw new Error("Profile publish did not return a valid share link.");
  return {
    shareId,
    publicEnabled,
    updatedAt,
    shareUrl
  };
}

