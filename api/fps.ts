import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

// Mirrors src-tauri/src/fps.rs. One session is one launch of an instance, recorded by the
// Cape Bridge mod while the player was actually playing.
export type FpsSession = {
  startedAt: number;
  endedAt: number;
  activeMs: number;
  avgFps: number;
  low1Fps: number;
  low01Fps: number;
  peakMemoryMb: number;
  width: number;
  height: number;
  gpu: string;
  renderDistance: number | null;
  maxFps: number | null;
  vsync: boolean;
  shaders: boolean;
  capped: boolean;
  memoryMb: number;
  mcVersion: string;
  loader: string;
  packSource: string | null;
  packProjectId: string | null;
  packVersionId: string | null;
  modVersion: string;
  shared: boolean;
};

export type PcTestResult = {
  score: number;
  avgFps: number;
  low1Fps: number;
  gpu: string;
  testedAt: number;
  modVersion: string;
};

export const PC_TEST_INSTANCE_ID = "fishbattery-pc-test";

export async function listFpsSessions(instanceId: string): Promise<FpsSession[]> {
  try {
    const list = (await invoke("fps_sessions_list", { instanceId })) as FpsSession[] | null;
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function markFpsSessionsShared(instanceId: string, endedAt: number[]): Promise<void> {
  await invoke("fps_sessions_mark_shared", { instanceId, endedAt });
}

export async function getPcTestResult(): Promise<PcTestResult | null> {
  try {
    const raw = (await invoke("fps_pc_test_get")) as PcTestResult | null;
    return raw && Number(raw.score) > 0 ? raw : null;
  } catch {
    return null;
  }
}

export async function preparePcTest(): Promise<string> {
  const res = (await invoke("fps_pc_test_prepare")) as { instanceId?: string } | null;
  return String(res?.instanceId || PC_TEST_INSTANCE_ID);
}

export function onFpsSession(cb: (instanceId: string, session: FpsSession) => void) {
  return listen<{ instanceId: string; session: FpsSession }>("fps:session", (event) => {
    if (event.payload?.instanceId && event.payload.session) cb(event.payload.instanceId, event.payload.session);
  });
}

export function onPcTestFinished(cb: (result: PcTestResult | null) => void) {
  return listen<{ ok: boolean; result?: PcTestResult }>("fps:pcTest", (event) => {
    cb(event.payload?.ok && event.payload.result ? event.payload.result : null);
  });
}
