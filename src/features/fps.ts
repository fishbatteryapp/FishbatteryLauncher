// FPS stats and estimates.
//
// The Cape Bridge mod records the frame rate while the player is actually playing (game window in
// front, no menu open, not away), and the backend keeps the sessions per instance (see
// src-tauri/src/fps.rs). This module shows them in the instance's Performance tab, runs "Test this
// PC", and, only when the player turned on "Share FPS from modpacks", sends sessions from
// Modrinth and CurseForge modpacks to the Fishbattery API so everyone gets estimates before
// installing a pack. Sent: the pack, Minecraft version, loader, FPS, play time, video settings,
// graphics card, PC score, memory and a random install ID. No account, IP address or world names.
import { getLauncherAccountApiBase } from "@/api/launcherAccount";
import {
  PC_TEST_INSTANCE_ID,
  type FpsSession,
  type PcTestResult,
  getPcTestResult,
  listFpsSessions,
  markFpsSessionsShared,
  onFpsSession,
  onPcTestFinished,
  preparePcTest
} from "@/api/fps";
import { backend } from "@/compat";
import { state } from "../state";
import { appendLog } from "./logs";
import { getSettings } from "./settings";

declare const __APP_VERSION__: string;

const API_BASE_PRIMARY = "https://fishbattery-auth-api-production.up.railway.app";
const CONTRIBUTOR_KEY = "fishbattery.fps.contributor";
// The API ignores shorter sessions; keep this in step with MIN_ACTIVE_MINUTES there.
const MIN_SHARED_ACTIVE_MS = 5 * 60_000;
const ESTIMATE_CACHE_MS = 10 * 60_000;

export type FpsEstimate = { low: number; high: number; players: number; hours: number; basis: "pc" | "gpu" };

let pcTest: PcTestResult | null = null;
let pcTestRunning = false;
let lastPcTestOutcome: "done" | "failed" | "error" | null = null;
let lastPcTestError = "";
const pcTestListeners = new Set<() => void>();
const sessionListeners = new Set<(instanceId: string) => void>();
const estimateCache = new Map<string, { at: number; value: FpsEstimate | null }>();

function apiBase(): string {
  const base = import.meta.env.DEV ? "http://localhost:3000" : getLauncherAccountApiBase() || API_BASE_PRIMARY;
  return base.replace(/\/+$/, "");
}

export function fpsSharingEnabled(): boolean {
  try {
    return getSettings().fpsSharing === "granted";
  } catch {
    return false;
  }
}

// A random ID for this install, so one player's sessions count as one player. The API stores
// only a salted hash of it.
function contributorId(): string {
  let id = localStorage.getItem(CONTRIBUTOR_KEY) || "";
  if (!/^[A-Za-z0-9-]{16,64}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(CONTRIBUTOR_KEY, id);
  }
  return id;
}

export function isShareable(session: FpsSession): boolean {
  return (
    !session.shared &&
    !session.capped &&
    (session.packSource === "modrinth" || session.packSource === "curseforge") &&
    !!session.packProjectId &&
    session.activeMs >= MIN_SHARED_ACTIVE_MS
  );
}

async function shareSession(instanceId: string, session: FpsSession) {
  if (!fpsSharingEnabled() || !isShareable(session)) return;
  const body = JSON.stringify({
    contributor: contributorId(),
    pack: { source: session.packSource, projectId: session.packProjectId, versionId: session.packVersionId },
    mcVersion: session.mcVersion,
    loader: session.loader,
    avgFps: session.avgFps,
    low1Fps: session.low1Fps || null,
    activeMinutes: session.activeMs / 60_000,
    renderDistance: session.renderDistance,
    maxFps: session.maxFps,
    vsync: session.vsync,
    shaders: session.shaders,
    width: session.width || null,
    height: session.height || null,
    gpu: session.gpu || pcTest?.gpu || null,
    pcScore: pcTest?.score ?? null,
    memoryMb: session.memoryMb || null,
    appVersion: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : null
  });
  try {
    // text/plain keeps it a simple request (no CORS preflight), like usage statistics.
    const res = await fetch(`${apiBase()}/v1/fps/sessions`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body,
      credentials: "omit"
    });
    if (res.ok) await markFpsSessionsShared(instanceId, [session.endedAt]);
  } catch {
    // Sharing must never get in the way; the session stays on this computer.
  }
}

function redecorateLists() {
  for (const list of decoratedLists) void decoratePackEstimates(list);
}

export async function initFps() {
  pcTest = await getPcTestResult();
  if (pcTest) redecorateLists();
  onFpsSession((instanceId, session) => {
    appendLog(`[fps] Session recorded: ${Math.round(session.avgFps)} FPS average over ${Math.round(session.activeMs / 60_000)} min`, instanceId);
    void shareSession(instanceId, session);
    for (const cb of sessionListeners) cb(instanceId);
  }).catch(() => {});
  onPcTestFinished((result) => {
    pcTestRunning = false;
    if (result) {
      pcTest = result;
      estimateCache.clear();
      redecorateLists();
    }
    lastPcTestOutcome = result ? "done" : "failed";
    for (const cb of pcTestListeners) cb();
  }).catch(() => {});
}

export function onFpsSessionsChanged(cb: (instanceId: string) => void) {
  sessionListeners.add(cb);
}

export function onPcTestChanged(cb: () => void) {
  pcTestListeners.add(cb);
}

// ---------------- Test this PC ----------------

export function getPcTestState() {
  return { result: pcTest, running: pcTestRunning, outcome: lastPcTestOutcome, error: lastPcTestError };
}

export async function runPcTest() {
  if (pcTestRunning) return;
  const accounts = state.accounts?.accounts ?? [];
  const accountId = state.accounts?.activeId || accounts[0]?.id || null;
  pcTestRunning = true;
  lastPcTestOutcome = null;
  lastPcTestError = "";
  for (const cb of pcTestListeners) cb();
  try {
    if (!accountId) throw new Error("Add a Minecraft account first.");
    const instanceId = await preparePcTest();
    const res = await backend.launch(instanceId, accountId, { pcTest: true });
    if (!res?.ok) throw new Error(String(res?.error || "The test could not start."));
    appendLog("[fps] PC test started", PC_TEST_INSTANCE_ID);
    // The result arrives with the fps:pcTest event when the game closes.
  } catch (err: any) {
    pcTestRunning = false;
    lastPcTestOutcome = "error";
    lastPcTestError = String(err?.message ?? err);
    appendLog(`[fps] PC test failed: ${lastPcTestError}`);
    for (const cb of pcTestListeners) cb();
  }
}

// ---------------- Estimates ----------------

export function packKey(source: string, projectId: string) {
  return `${source}:${projectId}`;
}

/** Estimates for this PC, by pack key. Needs a PC test: without one there is nothing to scale by. */
export async function fetchFpsEstimates(keys: string[]): Promise<Map<string, FpsEstimate | null>> {
  const out = new Map<string, FpsEstimate | null>();
  if (!pcTest) return out;
  const now = Date.now();
  const missing: string[] = [];
  for (const key of new Set(keys)) {
    const hit = estimateCache.get(key);
    if (hit && now - hit.at < ESTIMATE_CACHE_MS) out.set(key, hit.value);
    else missing.push(key);
  }
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    const params = new URLSearchParams({ packs: chunk.join(","), pcScore: String(pcTest.score) });
    if (pcTest.gpu) params.set("gpu", pcTest.gpu);
    try {
      const res = await fetch(`${apiBase()}/v1/fps/estimates?${params}`, { credentials: "omit" });
      if (!res.ok) continue;
      const data = (await res.json()) as { estimates?: Record<string, FpsEstimate | null> };
      for (const key of chunk) {
        const value = data.estimates?.[key] ?? null;
        estimateCache.set(key, { at: now, value });
        out.set(key, value);
      }
    } catch {
      // No estimates is fine; the browser works the same without them.
    }
  }
  return out;
}

export function formatEstimate(e: FpsEstimate) {
  return e.low === e.high ? `About ${e.low} FPS` : `About ${e.low}–${e.high} FPS`;
}

/**
 * Adds "About X–Y FPS on your PC · from N players" under each pack in a browser list. Each row's
 * `data-fps-pack` holds the pack key; the line goes after the row's `[data-fps-anchor]`.
 */
const decoratedLists = new Set<HTMLElement>();

export async function decoratePackEstimates(container: HTMLElement) {
  // Lists can render before the PC test result has loaded; they are filled in once it has.
  decoratedLists.add(container);
  if (!pcTest) return;
  const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-fps-pack]"));
  if (!rows.length) return;
  const estimates = await fetchFpsEstimates(rows.map((r) => r.dataset.fpsPack || ""));
  for (const row of rows) {
    if (!row.isConnected) continue;
    const key = row.dataset.fpsPack || "";
    if (!estimates.has(key)) continue;
    const e = estimates.get(key) ?? null;
    row.querySelector(".packEstimate")?.remove();
    const line = document.createElement("div");
    line.className = "packEstimate" + (e ? "" : " none");
    if (e) {
      line.textContent = `${formatEstimate(e)} on your PC `;
      const from = document.createElement("span");
      from.textContent = `· from ${e.players} players`;
      line.appendChild(from);
    } else {
      line.textContent = "No FPS estimate yet";
    }
    (row.querySelector("[data-fps-anchor]") || row).after(line);
  }
}

// ---------------- Performance tab ----------------

export function fpsRecordingSupported(inst: any) {
  const loader = String(inst?.loader || "").toLowerCase();
  if (!["fabric", "quilt", "neoforge", "forge"].includes(loader)) return false;
  const [major, minor] = String(inst?.mcVersion || "").split(".").map((x) => Number(x) || 0);
  return (major === 1 && minor >= 16) || major >= 26;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function formatWhen(ms: number, now = new Date()) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `Today, ${time}`;
  if (sameDay(d, yesterday)) return `Yesterday, ${time}`;
  const date = d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" })
  });
  return `${date}, ${time}`;
}

export function formatActive(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function formatMemory(mb: number) {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function fpsLimitText(s: FpsSession) {
  if (s.vsync) return "VSync on";
  if (s.maxFps && s.maxFps < 260) return `FPS limit ${s.maxFps}`;
  return "No FPS limit";
}

/** Graphics card names as drivers report them, without the trademark and bus noise. */
export function tidyGpuName(name: string) {
  return String(name || "")
    .replace(/\(R\)|\(TM\)|®|™/gi, "")
    .replace(/\/PCIe\/SSE2.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export async function renderPerformanceTab(root: HTMLElement, inst: any, isCurrent: () => boolean) {
  const instanceId = String(inst?.id || "");
  const sessions = await listFpsSessions(instanceId);
  if (!isCurrent()) return;
  root.innerHTML = "";

  const intro = el("div", "benchIntro");
  const p = el("p");
  const lead = el("strong", undefined, "Your FPS in this instance.");
  p.append(lead, " Recorded while you play, with the game window in front and no menu open.");
  if (!fpsRecordingSupported(inst)) {
    p.append(" FPS is recorded in Fabric, Quilt, NeoForge and Forge instances for Minecraft 1.16 and newer.");
  }
  intro.appendChild(p);
  root.appendChild(intro);

  const source = String(inst?.packSource || "");
  const projectId = String(inst?.packProjectId || "");
  if ((source === "modrinth" || source === "curseforge") && projectId) {
    if (pcTest) {
      void fetchFpsEstimates([packKey(source, projectId)]).then((map) => {
        const e = map.get(packKey(source, projectId));
        if (!e || !isCurrent() || !p.isConnected) return;
        p.append(" Players with PCs like yours get ");
        p.appendChild(el("strong", undefined, formatEstimate(e).replace(/^About/, "about")));
        p.append(` in this pack (from ${e.players} players).`);
      });
    }
  }

  if (!sessions.length) {
    const empty = el("div", "benchEmpty");
    empty.appendChild(el("strong", undefined, "No sessions yet"));
    empty.appendChild(
      el(
        "p",
        undefined,
        fpsRecordingSupported(inst)
          ? "Play for a minute or more and your FPS shows up here."
          : "This instance can't record FPS yet."
      )
    );
    root.appendChild(empty);
    return;
  }

  const [last, ...earlier] = sessions;
  const latest = el("div", "benchLatest");
  const head = el("div", "benchLatestHead");
  head.append(el("h3", undefined, "Last session"), el("span", undefined, `${formatWhen(last.endedAt)} · ${formatActive(last.activeMs)}`));
  const stats = el("div", "benchStats");
  const stat = (value: string, label: string) => {
    const box = el("div", "benchStat");
    box.append(el("b", undefined, value), el("span", undefined, label));
    return box;
  };
  stats.append(stat(String(Math.round(last.avgFps)), "Average FPS"), stat(last.low1Fps ? String(Math.round(last.low1Fps)) : "–", "1% low"));
  if (last.peakMemoryMb) stats.appendChild(stat(formatMemory(last.peakMemoryMb), "Peak memory"));
  const meta = [
    last.renderDistance ? `Render distance ${last.renderDistance}` : "",
    fpsLimitText(last),
    last.shaders ? "Shaders on" : "Shaders off",
    last.width && last.height ? `${last.width}×${last.height}` : ""
  ].filter(Boolean);
  latest.append(head, stats, el("div", "benchMeta", meta.join(" · ")));
  if (last.capped) {
    latest.appendChild(el("div", "benchMeta", "The game sat at your FPS limit, so this shows the limit rather than what your PC can do."));
  }
  root.appendChild(latest);

  if (!earlier.length) return;
  const history = el("div", "benchHistory");
  history.appendChild(el("h3", undefined, "Earlier sessions"));
  const table = el("table", "benchTable");
  const thead = el("thead");
  const hr = el("tr");
  for (const [label, num] of [["When", false], ["Played", true], ["Average", true], ["1% low", true], ["Render distance", true], ["Shaders", false]] as const) {
    hr.appendChild(el("th", num ? "num" : undefined, label));
  }
  thead.appendChild(hr);
  const tbody = el("tbody");
  for (const s of earlier) {
    const tr = el("tr");
    tr.append(
      el("td", undefined, formatWhen(s.endedAt)),
      el("td", "num", formatActive(s.activeMs)),
      el("td", "num", `${Math.round(s.avgFps)} FPS`),
      el("td", "num", s.low1Fps ? `${Math.round(s.low1Fps)} FPS` : "–"),
      el("td", "num", s.renderDistance ? String(s.renderDistance) : "–"),
      el("td", undefined, `${s.shaders ? "On" : "Off"}${s.capped ? ` · ${s.vsync ? "held by VSync" : `capped at ${s.maxFps}`}` : ""}`)
    );
    tbody.appendChild(tr);
  }
  table.append(thead, tbody);
  history.appendChild(table);
  root.appendChild(history);
}
