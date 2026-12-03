// Anonymous usage statistics, sent to the Fishbattery API (POST /v1/analytics/collect).
//
// Each event carries only its name, the OS family, the launcher version and a few whitelisted
// props (loader, Minecraft version, source). No account, instance names, paths or device ID are
// sent and nothing is stored locally; the API counts unique installs with a hash that changes
// daily. Players can turn this off in Settings > General > "Share anonymous usage statistics".
import { getLauncherAccountApiBase } from "@/api/launcherAccount";
import { getSettings } from "./settings";

declare const __APP_VERSION__: string;

const API_BASE_PRIMARY = "https://fishbattery-auth-api-production.up.railway.app";

export type LauncherEventName =
  | "app_open"
  | "instance_create"
  | "instance_launch"
  | "modpack_install"
  | "account_add"
  | "cloud_sync_enable"
  | "upgrade_click";

export type LauncherEventProps = Partial<Record<"loader" | "mc_version" | "source" | "plan" | "method", string>>;

export function hostOs(userAgent = navigator.userAgent): "windows" | "macos" | "linux" | "other" {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "macos";
  if (/Linux|X11/i.test(userAgent)) return "linux";
  return "other";
}

function endpoint(): string {
  // Development builds report to a local API only, so testing doesn't skew the real numbers.
  const base = import.meta.env.DEV ? "http://localhost:3000" : getLauncherAccountApiBase() || API_BASE_PRIMARY;
  return `${base.replace(/\/+$/, "")}/v1/analytics/collect`;
}

export function usageStatsEnabled(): boolean {
  try {
    return getSettings().usageStats !== false;
  } catch {
    return false;
  }
}

export function trackEvent(name: LauncherEventName, props?: LauncherEventProps) {
  if (!usageStatsEnabled()) return;
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(props || {})) {
    const text = String(value ?? "").trim();
    if (text) clean[key] = text.slice(0, 60);
  }
  const body = JSON.stringify({
    source: "launcher",
    name,
    os: hostOs(),
    app_version: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "",
    props: Object.keys(clean).length ? clean : undefined
  });
  try {
    // text/plain keeps it a simple request (no CORS preflight). Failures are ignored on purpose.
    void fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body,
      credentials: "omit",
      keepalive: true
    }).catch(() => {});
  } catch {
    // Statistics must never affect the launcher.
  }
}
