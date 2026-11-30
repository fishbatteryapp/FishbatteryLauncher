// Formatting and text helpers with no UI or launcher state.

export function formatErrorMessage(err: unknown, fallback = "Something went wrong."): string {
  if (!err) return fallback;
  if (typeof err === "string") {
    const trimmed = err.trim();
    return trimmed || fallback;
  }
  if (err instanceof Error) {
    const trimmed = String(err.message || "").trim();
    return trimmed || fallback;
  }
  if (typeof err === "object") {
    const record = err as Record<string, unknown>;
    for (const key of ["message", "error", "details", "cause"]) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
      if (value && typeof value === "object") {
        const nested = formatErrorMessage(value, "");
        if (nested) return nested;
      }
    }
    try {
      const serialized = JSON.stringify(err);
      if (serialized && serialized !== "{}") return serialized;
    } catch {
      // Ignore serialization failures.
    }
  }
  return String(err) || fallback;
}

export function normalizeHttpsUrl(raw: string): string | null {
  const value = String(raw || "").trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer = 0;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      })
    ]);
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

// Summarize log for status.
export function summarizeLogForStatus(line: string) {
  const raw = String(line || "").trim();
  if (!raw) return "";
  if (/^\s*at\s+\S+/.test(raw)) return "";
  const cleaned = raw.replace(/^\[[^\]]+\]\s*/, "").trim();
  if (!cleaned) return "";
  if (cleaned.length > 180) return "";
  return cleaned;
}

// Redact sensitive.
export function redactSensitive(text: string) {
  return String(text || "")
    .replace(/\bgho_[A-Za-z0-9_]+\b/g, "gho_[REDACTED]")
    .replace(/\bghp_[A-Za-z0-9_]+\b/g, "ghp_[REDACTED]")
    .replace(/\baccess[_-]?token[\"'=: ]+[A-Za-z0-9._-]+/gi, "access_token=[REDACTED]")
    .replace(/\bbearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
}

// Format bytes.
export function formatBytes(n: number) {
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const rounded = i === 0 ? `${Math.round(v)}` : `${v.toFixed(1)}`;
  return `${rounded} ${units[i]}`;
}

// Format playtime.
export function formatPlaytime(ms: number) {
  const totalMinutes = Math.max(0, Math.floor(Number(ms || 0) / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m`;
  if (hours < 24) return `${hours}h ${minutes}m`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return `${days}d ${remHours}h`;
}

export function humanizeLoader(loader: string | null | undefined) {
  const normalized = String(loader || "vanilla").trim().toLowerCase();
  if (normalized === "neoforge") return "NeoForge";
  if (normalized === "forge") return "Forge";
  if (normalized === "fabric") return "Fabric";
  if (normalized === "quilt") return "Quilt";
  return "Vanilla";
}

export function titleCaseWords(text: string) {
  return String(text || "")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatRelativeTimestamp(epochMs: number) {
  if (!epochMs) return "Unknown date";
  const deltaMs = Math.max(0, Date.now() - epochMs);
  const minutes = Math.floor(deltaMs / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(months / 12);
  return `${years}y ago`;
}

export function compareMcVersions(a: string, b: string) {
  const parse = (value: string) =>
    String(value || "")
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map((part) => Number(part));
  const left = parse(a);
  const right = parse(b);
  const max = Math.max(left.length, right.length);
  for (let index = 0; index < max; index += 1) {
    const l = left[index] ?? 0;
    const r = right[index] ?? 0;
    if (l !== r) return r - l;
  }
  return String(b || "").localeCompare(String(a || ""), undefined, { numeric: true, sensitivity: "base" });
}
