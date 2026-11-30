// Game and launcher logs: per-instance log buffer, filtering and diagnosis helpers.
import { LogFilterMode } from "../types";
import { backend } from "@/compat";
import { btnApplyDiagnosisFix, instanceLogLevelAll, instanceLogLevelDebug, instanceLogLevelError, instanceLogLevelInfo, instanceLogLevelWarn, instanceLogsSearch, launchDiagnosis, logsEl } from "../ui/elements";
import { setStatus } from "./core";
import { summarizeLogForStatus } from "../util/format";
import { uiState } from "../uiState";

export const LOG_FILTER_MODE_SET = new Set<LogFilterMode>(["all", "info", "warn", "error", "debug"]);

export const LAUNCH_LOG_LIMIT = 3000;

// ---------------- Utilities ----------------
// Lines for one instance (its game output plus launcher-wide messages).
export function logLinesForInstance(instanceId: string | null): string[] {
  return uiState.launchLogBuffer
    .filter((entry) => !instanceId || entry.instanceId === null || entry.instanceId === instanceId)
    .map((entry) => entry.line);
}

export function appendLog(line: string, instanceId: string | null = null) {
  uiState.launchLogBuffer.push({ instanceId, line });
  if (uiState.launchLogBuffer.length > LAUNCH_LOG_LIMIT) {
    uiState.launchLogBuffer = uiState.launchLogBuffer.slice(uiState.launchLogBuffer.length - LAUNCH_LOG_LIMIT);
  }
  renderSessionLogs();
  const status = summarizeLogForStatus(line);
  if (status) setStatus(status);
}

export function renderSessionLogs() {
  if (!logsEl) return;
  const query = String(instanceLogsSearch?.value || "").trim().toLowerCase();
  const visible = logLinesForInstance(uiState.selectedInstanceId).filter((line) => {
    const lower = String(line || "").toLowerCase();
    if (query && !lower.includes(query)) return false;
    if (uiState.logFilterMode === "all") return true;
    if (uiState.logFilterMode === "error") return /\berror\b|\bfailed\b|\bexception\b/.test(lower);
    if (uiState.logFilterMode === "warn") return /\bwarn\b|\bwarning\b/.test(lower);
    if (uiState.logFilterMode === "debug") return /\bdebug\b|\btrace\b/.test(lower);
    if (uiState.logFilterMode === "info") {
      return !/\berror\b|\bfailed\b|\bexception\b|\bwarn\b|\bwarning\b|\bdebug\b|\btrace\b/.test(lower);
    }
    return true;
  });
  logsEl.textContent = visible.join("\n");
  logsEl.scrollTop = logsEl.scrollHeight;
}

// Render debug logs visibility.
export function renderDebugLogsVisibility() {
  logsEl.style.display = uiState.selectedInstanceTab === "logs" ? "" : "none";
  renderSessionLogs();
}

// Render launch diagnosis.
export function renderLaunchDiagnosis(diag: any | null) {
  uiState.latestDiagnosis = diag;
  if (!diag) {
    launchDiagnosis.style.display = "none";
    launchDiagnosis.textContent = "";
    btnApplyDiagnosisFix.disabled = true;
    return;
  }

  const lines = [
    `Diagnosis: ${diag.summary}`,
    ...(diag.details ?? []).map((x: string) => `- ${x}`),
    ...(diag.recommendedActions ?? []).map((x: string) => `Action: ${x}`)
  ];
  launchDiagnosis.textContent = lines.join("\n");
  launchDiagnosis.style.display = "";
  btnApplyDiagnosisFix.disabled = !diag.canAutoFix || !diag.fixAction || diag.fixAction === "none";
}

// Run launch diagnosis.
export async function runLaunchDiagnosis(instanceId: string | null) {
  if (!instanceId) return null;
  const instanceLines = uiState.launchLogBuffer.filter((entry) => entry.instanceId === instanceId).map((entry) => entry.line);
  const diag = await backend.launchDiagnose(instanceId, instanceLines);
  renderLaunchDiagnosis(diag);
  appendLog(`[diagnostics] ${diag.summary}`, instanceId);
  return diag;
}

export function setLogFilterMode(nextFilter: LogFilterMode) {
  uiState.logFilterMode = nextFilter;
  instanceLogLevelAll.classList.toggle("active", nextFilter === "all");
  instanceLogLevelInfo.classList.toggle("active", nextFilter === "info");
  instanceLogLevelWarn.classList.toggle("active", nextFilter === "warn");
  instanceLogLevelError.classList.toggle("active", nextFilter === "error");
  instanceLogLevelDebug.classList.toggle("active", nextFilter === "debug");
}
