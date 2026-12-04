// Installed content: local mods/resource packs/shaders, updates, compatibility and rollback.
import { CATALOG } from "../../shared/modrinthCatalog";
import { INSTANCE_PRESETS, InstancePresetId, LoaderKind, MOD_ALTERNATIVES, resolvePresetVariantForLoader } from "../data/instancePresets";
import { PACK_CATALOG } from "../../shared/modrinthPackCatalog";
import { appendLog } from "./logs";
import { applyInstancePreset, fallbackPackIconDataUrl, refreshEditedInstanceWorkspace, renderInstances } from "./instances";
import { backend } from "@/compat";
import { formatBytes, withTimeout } from "../util/format";
import { guarded, releaseGuard, setStatus, withGlobalActionProgress } from "./core";
import { instanceModrinthResultsLabel, instanceModrinthSearchInput, instanceModrinthSearchResults, modalCompatGuidance, modalInstalledHint, modalInstalledModsSearch, modalLocalModsList, resourcepacksList, shaderpacksList } from "../ui/elements";
import { showLauncherConfirm } from "../ui/controls";
import { state } from "../state";
import { uiState } from "../uiState";

export async function runTrackedInstall<T>(
  title: string,
  work: (update: (stage: string) => void) => Promise<T>
): Promise<T> {
  // Installs run in the background: progress shows in the banner and other actions stay available.
  releaseGuard();
  return withGlobalActionProgress(title, "Starting...", async (showProgress) => {
    const startedAt = Date.now();
    let lastHeartbeatBucket = -1;
    let warnedSlow = false;
    let currentStage = "Starting";

    const update = (stage: string) => {
      currentStage = stage;
      const msg = `${title}: ${stage}`;
      setStatus(msg);
      showProgress?.(stage);
      appendLog(`[install] ${stage}`);
    };

    setStatus(`${title}...`);
    appendLog(`[install] ${title}`);

    const timer = window.setInterval(() => {
      const elapsedSec = Math.max(1, Math.floor((Date.now() - startedAt) / 1000));
      const heartbeatBucket = Math.floor(elapsedSec / 20);
      const slow = elapsedSec >= 90;
      const stageWithElapsed = `${currentStage} (${elapsedSec}s)`;
      setStatus(
        slow
          ? `${title}: ${stageWithElapsed} (taking longer than usual)`
          : `${title}: ${stageWithElapsed}`
      );
      showProgress?.(
        slow ? `${stageWithElapsed} • taking longer than usual` : stageWithElapsed
      );
      if (heartbeatBucket > lastHeartbeatBucket) {
        lastHeartbeatBucket = heartbeatBucket;
        appendLog(`[install] Still working... ${elapsedSec}s elapsed.`);
      }
      if (slow && !warnedSlow) {
        warnedSlow = true;
        appendLog(
          "[install] This is taking longer than usual. Check network/API availability if it stays on this step."
        );
      }
    }, 5000);

    try {
      const result = await work(update);
      const elapsedSec = Math.max(1, Math.floor((Date.now() - startedAt) / 1000));
      appendLog(`[install] Completed in ${elapsedSec}s.`);
      return result;
    } finally {
      window.clearInterval(timer);
      setStatus("");
    }
  });
}

// Describe rollback reason.
export function describeRollbackReason(reason: string) {
  if (reason === "instance-preset") return "instance preset apply";
  if (reason === "mods-refresh") return "mods refresh";
  if (reason === "packs-refresh") return "packs refresh";
  return "manual change";
}

// Maybe offer rollback.
export async function maybeOfferRollback(instanceId: string, diag: any | null) {
  if (!diag || diag.severity !== "critical") return;
  const latest = await backend.rollbackGetLatest(instanceId);
  if (!latest) return;

  const stamp = new Date(Number(latest.createdAt || Date.now())).toLocaleString();
  const reason = describeRollbackReason(String(latest.reason || ""));
  const yes = await showLauncherConfirm(
    `A critical launch issue was detected.\n\nRollback to last-known-good snapshot from ${stamp} (${reason})?`
  );
  if (!yes) return;

  await backend.rollbackRestoreLatest(instanceId);
  state.instances = await backend.instancesList();
  await renderInstances();
  appendLog(`[rollback] Restored snapshot from ${stamp} (${reason}).`);
}

// ---------------- Simple display names (catalog id__filename) ----------------
export function getPrettyName(kind: "mods" | "resourcepacks" | "shaderpacks", fileName: string) {
  const clean = fileName.replace(/\.disabled$/, "");
  const parts = clean.split("__");

  if (parts.length > 1) {
    const id = parts[0];

    if (kind === "mods") {
      const found = CATALOG.find((m) => m.id === id);
      if (found) return found.name;
    } else {
      const found = PACK_CATALOG.find((p) => p.id === id);
      if (found) return found.name;
    }
  }

  // fallback: nicer filename
  return clean
    .replace(/\.jar$/, "")
    .replace(/\.zip$/, "")
    .replace(/_/g, " ");
}

export function inferLocalModDescription(fileName: string) {
  const clean = fileName.replace(/\.disabled$/, "");
  const parts = clean.split("__");
  if (parts.length > 1) {
    const id = parts[0];
    const found = CATALOG.find((m) => m.id === id);
    if (found) {
      return `Managed mod (${id})`;
    }
  }
  return "Local .jar mod file";
}

// ---------------- Local file list (enable/disable + remove) ----------------
export function renderFileList(
  el: HTMLElement,
  kind: "mods" | "resourcepacks" | "shaderpacks",
  items: Array<{ name: string; size: number }>,
  onRemove: (name: string) => void,
  onToggleEnabled?: (name: string, enable: boolean) => void,
  options?: {
    modMetadataByName?: Record<
      string,
      {
        title?: string;
        description?: string;
        iconUrl?: string | null;
        author?: string | null;
        source?: "modrinth" | "curseforge";
      }
    >;
    packMetadataByName?: Record<
      string,
      {
        title?: string;
        description?: string;
        iconUrl?: string | null;
        author?: string | null;
        source?: "modrinth";
      }
    >;
    searchQuery?: string;
  }
) {
  el.innerHTML = "";

  const query = String(options?.searchQuery || "").trim().toLowerCase();
  const sortedItems = [...(items || [])].sort((a, b) => {
    const getDisplayName = (item: { name: string }) => {
      if (kind === "mods") {
        const meta = options?.modMetadataByName?.[item.name.toLowerCase()];
        return String(meta?.title || getPrettyName("mods", item.name)).toLowerCase();
      }
      const meta = options?.packMetadataByName?.[`${kind}:${item.name.toLowerCase()}`];
      return String(meta?.title || getPrettyName(kind, item.name)).toLowerCase();
    };
    return getDisplayName(a).localeCompare(getDisplayName(b), undefined, { sensitivity: "base" });
  });
  const visibleItems = sortedItems.filter((item) => {
    if (!query) return true;
    if (kind === "mods") {
      const meta = options?.modMetadataByName?.[item.name.toLowerCase()];
      const haystack = [meta?.title, getPrettyName("mods", item.name), item.name, meta?.author, meta?.description]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    }
    const meta = options?.packMetadataByName?.[`${kind}:${item.name.toLowerCase()}`];
    const haystack = [meta?.title, getPrettyName(kind, item.name), item.name, meta?.author, meta?.description]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });

  if (!items?.length) {
    el.innerHTML = '<div class="muted" style="font-size:12px">Nothing installed.</div>';
    return;
  }
  if (!visibleItems.length) {
    el.innerHTML = '<div class="muted" style="font-size:12px">No installed mods match your search.</div>';
    return;
  }

  for (const it of visibleItems) {
    const isDisabled = it.name.endsWith(".disabled");

    if (kind === "mods") {
      const row = document.createElement("div");
      row.className = "modrinthResult";
      const meta = options?.modMetadataByName?.[it.name.toLowerCase()];

      const icon = document.createElement("img");
      const cleanName = getPrettyName("mods", it.name);
      icon.src = meta?.iconUrl || fallbackPackIconDataUrl(cleanName, "green");
      icon.alt = "";
      row.appendChild(icon);

      const left = document.createElement("div");
      left.style.display = "flex";
      left.style.flexDirection = "column";
      left.style.flex = "1";

      const nameEl = document.createElement("div");
      nameEl.className = "setLabel";
      nameEl.textContent = meta?.title || cleanName;

      const desc = document.createElement("div");
      desc.className = "setHelp";
      desc.textContent = meta?.description || inferLocalModDescription(it.name);

      const sub = document.createElement("div");
      sub.className = "setHelp";
      const sourceLabel = meta?.source === "curseforge" ? "CurseForge" : meta?.source === "modrinth" ? "Modrinth" : null;
      const authorLabel = meta?.author ? `by ${meta.author}` : null;
      const metaBits = [authorLabel, sourceLabel].filter(Boolean).join(" | ");
      sub.textContent = `${formatBytes(it.size)}${isDisabled ? " | Disabled" : " | Enabled"}${metaBits ? ` | ${metaBits}` : ""}`;

      left.appendChild(nameEl);
      left.appendChild(desc);
      left.appendChild(sub);
      row.appendChild(left);

      const right = document.createElement("div");
      right.className = "row";
      right.style.justifyContent = "flex-end";
      right.style.gap = "8px";

      if (onToggleEnabled) {
        const toggle = document.createElement("button");
        toggle.className = "btn";
        toggle.textContent = isDisabled ? "Enable" : "Disable";
        toggle.onclick = () => onToggleEnabled(it.name, isDisabled);
        right.appendChild(toggle);
      }

      const remove = document.createElement("button");
      remove.className = "btn";
      remove.textContent = "Remove";
      remove.onclick = () => onRemove(it.name);
      right.appendChild(remove);

      row.appendChild(right);
      el.appendChild(row);
      continue;
    }

    const row = document.createElement("div");
    row.className = "modrinthResult";
    const packMetaKey = `${kind}:${it.name.toLowerCase()}`;
    const packMeta = options?.packMetadataByName?.[packMetaKey];

    const icon = document.createElement("img");
    const cleanPackName = getPrettyName(kind, it.name);
    icon.src = packMeta?.iconUrl || fallbackPackIconDataUrl(cleanPackName, "blue");
    icon.alt = "";
    row.appendChild(icon);

    const left = document.createElement("div");
    left.style.display = "flex";
    left.style.flexDirection = "column";
    left.style.flex = "1";

    const nameEl = document.createElement("div");
    nameEl.className = "setLabel";
    nameEl.textContent = packMeta?.title || cleanPackName;

    const desc = document.createElement("div");
    desc.className = "setHelp";
    desc.textContent = packMeta?.description || (kind === "shaderpacks" ? "Local shader pack (.zip)" : "Local resource pack (.zip)");

    const sub = document.createElement("div");
    sub.className = "setHelp";
    const metaBits = [packMeta?.author ? `by ${packMeta.author}` : null, packMeta?.source ? "Modrinth" : null]
      .filter(Boolean)
      .join(" | ");
    sub.textContent = `${formatBytes(it.size)}${isDisabled ? " | Disabled" : " | Enabled"}${metaBits ? ` | ${metaBits}` : ""}`;

    left.appendChild(nameEl);
    left.appendChild(desc);
    left.appendChild(sub);

    const right = document.createElement("div");
    right.className = "row";
    right.style.justifyContent = "flex-end";
    right.style.gap = "8px";

    if (onToggleEnabled) {
      const toggle = document.createElement("button");
      toggle.className = "btn";
      toggle.textContent = isDisabled ? "Enable" : "Disable";
      toggle.onclick = () => onToggleEnabled(it.name, isDisabled);
      right.appendChild(toggle);
    }

    const remove = document.createElement("button");
    remove.className = "btn";
    remove.textContent = "Remove";
    remove.onclick = () => onRemove(it.name);
    right.appendChild(remove);

    row.appendChild(left);
    row.appendChild(right);
    el.appendChild(row);
  }
}

// Preflight summary text.
export function preflightSummaryText(p: any) {
  if (!p) return "No preflight run yet.";
  if (p.summary === "healthy") return "Preflight healthy.";
  if (p.summary === "warnings") return "Preflight completed with warnings.";
  return "Preflight detected critical issues.";
}

// onLateMetadata runs if mod names and icons were still loading when the list had to be shown
// (a first visit to a big pack): the backend caches them, so a re-render then has them all.
export async function getInstanceLocalContentSnapshot(instanceId: string, onLateMetadata?: () => void) {
  const [modsRes, rpsRes, spsRes] = await Promise.allSettled([
    withTimeout(backend.contentList(instanceId, "mods"), 4000, `contentList(mods:${instanceId})`),
    withTimeout(backend.contentList(instanceId, "resourcepacks"), 4000, `contentList(resourcepacks:${instanceId})`),
    withTimeout(backend.contentList(instanceId, "shaderpacks"), 4000, `contentList(shaderpacks:${instanceId})`)
  ]);
  for (const [kind, result] of [
    ["mods", modsRes],
    ["resourcepacks", rpsRes],
    ["shaderpacks", spsRes]
  ] as const) {
    if (result.status === "rejected") {
      appendLog(`[content] ${kind} list failed for ${instanceId}: ${String(result.reason?.message ?? result.reason)}`);
    }
  }
  const toList = (res: PromiseSettledResult<any>) => {
    if (res.status !== "fulfilled") return [] as Array<{ name: string; size: number; modifiedMs?: number }>;
    const value = res.value;
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.items)) return value.items;
    return [] as Array<{ name: string; size: number; modifiedMs?: number }>;
  };
  const mods = toList(modsRes);
  const resourcepacks = toList(rpsRes);
  const shaderpacks = toList(spsRes);

  let modMetadataByName: Record<string, any> = {};
  let packMetadataByName: Record<string, any> = {};

  if (mods.length) {
    const metaRequest = backend.localModsMetadata(instanceId, mods.map((m: any) => String(m?.name || "")));
    try {
      const metaRes = await withTimeout(metaRequest, 3500, `localModsMetadata(${instanceId})`);
      const rows = Array.isArray(metaRes?.items) ? metaRes.items : [];
      modMetadataByName = rows.reduce((acc: Record<string, any>, row: any) => {
        const key = String(row?.fileName || "").toLowerCase();
        if (!key) return acc;
        acc[key] = row;
        return acc;
      }, {});
    } catch (err: any) {
      if (onLateMetadata) {
        void Promise.resolve(metaRequest).then(() => onLateMetadata(), () => {});
      } else {
        appendLog(`[mods-metadata] Failed fetching metadata: ${String(err?.message ?? err)}`);
      }
    }
  }

  const loadPackMetadata = async (kind: "resourcepacks" | "shaderpacks", rows: Array<{ name: string }>) => {
    if (!rows.length) return;
    try {
      const res = await withTimeout(
        backend.localPacksMetadata(instanceId, kind, rows.map((r: any) => String(r?.name || ""))),
        3500,
        `localPacksMetadata(${kind}:${instanceId})`
      );
      const items = Array.isArray(res?.items) ? res.items : [];
      for (const item of items) {
        const key = `${kind}:${String(item?.fileName || "").toLowerCase()}`;
        packMetadataByName[key] = item;
      }
    } catch (err: any) {
      appendLog(`[packs-metadata] Failed fetching ${kind} metadata: ${String(err?.message ?? err)}`);
    }
  };
  await Promise.all([loadPackMetadata("resourcepacks", resourcepacks as any), loadPackMetadata("shaderpacks", shaderpacks as any)]);

  return { mods, resourcepacks, shaderpacks, modMetadataByName, packMetadataByName };
}

export function normalizeInstalledProjectKey(value: string | null | undefined) {
  return String(value || "")
    .toLowerCase()
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\([^)]+\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------- Local content (mods/resourcepacks/shaderpacks uploads) ----------------
export async function renderLocalContent(instanceId: string | null) {
  const can = uiState.modalMode === "edit" && !!instanceId;
  if (!can) {
    if (modalLocalModsList) modalLocalModsList.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    if (resourcepacksList) resourcepacksList.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    if (shaderpacksList) shaderpacksList.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    return;
  }

  const [modsRes, rpsRes, spsRes] = await Promise.allSettled([
    backend.contentList(instanceId, "mods"),
    backend.contentList(instanceId, "resourcepacks"),
    backend.contentList(instanceId, "shaderpacks")
  ]);
  const toList = (res: PromiseSettledResult<any>) => {
    if (res.status !== "fulfilled") return [] as Array<{ name: string; size: number; modifiedMs?: number }>;
    const value = res.value;
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.items)) return value.items;
    return [] as Array<{ name: string; size: number; modifiedMs?: number }>;
  };
  const mods = toList(modsRes);
  const rps = toList(rpsRes);
  const sps = toList(spsRes);
  let modMetadataByName: Record<
    string,
    {
      title?: string;
      description?: string;
      iconUrl?: string | null;
      author?: string | null;
      source?: "modrinth" | "curseforge";
    }
  > = {};
  let packMetadataByName: Record<
    string,
    {
      title?: string;
      description?: string;
      iconUrl?: string | null;
      author?: string | null;
      source?: "modrinth";
    }
  > = {};
  if (modsRes.status === "rejected") appendLog(`[content] Failed loading mods folder: ${String(modsRes.reason)}`);
  if (rpsRes.status === "rejected") appendLog(`[content] Failed loading resourcepacks folder: ${String(rpsRes.reason)}`);
  if (spsRes.status === "rejected") appendLog(`[content] Failed loading shaderpacks folder: ${String(spsRes.reason)}`);
  if (mods.length) {
    try {
      const metaRes = await backend.localModsMetadata(instanceId, mods.map((m: any) => String(m?.name || "")));
      const rows = Array.isArray(metaRes?.items) ? metaRes.items : [];
      modMetadataByName = rows.reduce(
        (acc: Record<string, any>, row: any) => {
          const key = String(row?.fileName || "").toLowerCase();
          if (!key) return acc;
          acc[key] = {
            title: row?.title || undefined,
            description: row?.description || undefined,
            iconUrl: row?.iconUrl || null,
            author: row?.author || null,
            source: row?.source === "curseforge" ? "curseforge" : row?.source === "modrinth" ? "modrinth" : undefined
          };
          return acc;
        },
        {}
      );
    } catch (err: any) {
      appendLog(`[mods-metadata] Failed fetching metadata: ${String(err?.message ?? err)}`);
    }
  }
  const loadPackMetadata = async (kind: "resourcepacks" | "shaderpacks", rows: Array<{ name: string }>) => {
    if (!rows.length) return;
    try {
      const res = await backend.localPacksMetadata(instanceId, kind, rows.map((r: any) => String(r?.name || "")));
      const items = Array.isArray(res?.items) ? res.items : [];
      for (const item of items) {
        const key = `${kind}:${String(item?.fileName || "").toLowerCase()}`;
        if (!key.endsWith(":")) {
          packMetadataByName[key] = {
            title: item?.title || undefined,
            description: item?.description || undefined,
            iconUrl: item?.iconUrl || null,
            author: item?.author || null,
            source: item?.source === "modrinth" ? "modrinth" : undefined
          };
        }
      }
    } catch (err: any) {
      appendLog(`[packs-metadata] Failed fetching ${kind} metadata: ${String(err?.message ?? err)}`);
    }
  };
  await Promise.all([loadPackMetadata("resourcepacks", rps as any), loadPackMetadata("shaderpacks", sps as any)]);

  const removeFn = async (kind: "resourcepacks" | "shaderpacks", name: string) => {
    await backend.contentRemove(instanceId, kind, name);
    await renderLocalContent(instanceId);
  };

  renderFileList(
    modalLocalModsList,
    "mods",
    mods,
    async (name) => {
      await backend.contentRemove(instanceId, "mods", name);
      await renderLocalContent(instanceId);
    },
    async (name, shouldEnable) => {
      await backend.contentToggleEnabled(instanceId, "mods", name, shouldEnable);
      await renderLocalContent(instanceId);
      await renderInstanceMods(instanceId);
    },
    {
      modMetadataByName,
      searchQuery: modalInstalledModsSearch?.value || ""
    }
  );

  renderFileList(
    resourcepacksList,
    "resourcepacks",
    rps,
    async (name) => removeFn("resourcepacks", name),
    async (name, shouldEnable) => {
      await backend.contentToggleEnabled(instanceId, "resourcepacks", name, shouldEnable);
      await renderLocalContent(instanceId);
    },
    { packMetadataByName }
  );

  renderFileList(
    shaderpacksList,
    "shaderpacks",
    sps,
    async (name) => removeFn("shaderpacks", name),
    async (name, shouldEnable) => {
      await backend.contentToggleEnabled(instanceId, "shaderpacks", name, shouldEnable);
      await renderLocalContent(instanceId);
    },
    { packMetadataByName }
  );
}

// Pick and add.
export async function pickAndAdd(kind: "mods" | "resourcepacks" | "shaderpacks") {
  if (!uiState.editInstanceId) return;
  const files = await backend.contentPickFiles(kind);
  if (!files?.length) return;

  const res = await backend.contentAdd(uiState.editInstanceId, kind, files);
  const failed = (res ?? []).filter((x: any) => !x.ok);
  if (failed.length) {
    appendLog(`[content] Some files failed: ${failed.map((f: any) => `${f.name}: ${f.error}`).join(" | ")}`);
  }

  await refreshEditedInstanceWorkspace(uiState.activeModalTab);
  if (kind === "mods") {
    const v = await backend.modsValidate(uiState.editInstanceId);
    appendLog(`[validation] After add: ${v.summary} (${v.issues.length} issues)`);
  }
}

// Get mod compatibility reason.
export function getModCompatibilityReason(mod: any, mcVersion: string, loader: LoaderKind) {
  if (mod?.status === "ok") return null;
  if (mod?.status === "unavailable") {
    const loaderLabel = loader === "vanilla" ? "loader-neutral" : loader;
    return `No compatible ${loaderLabel} build for Minecraft ${mcVersion} on Modrinth.`;
  }
  const err = String(mod?.resolved?.error ?? "").trim();
  if (err) return err;
  return `Compatibility check failed for Minecraft ${mcVersion}.`;
}

// Validation issue suggestions.
export function validationIssueSuggestions(issue: any) {
  const code = String(issue?.code || "");
  const mods = Array.isArray(issue?.modIds) ? issue.modIds : [];
  if (code === "duplicate-mod-id") {
    return ["Use \"Fix duplicates\" to remove older duplicate jars."];
  }
  if (code === "missing-dependency") {
    const dep = mods[1];
    return [
      dep ? `Install/resolve dependency: ${dep}.` : "Resolve missing dependencies with mod refresh.",
      "Click \"Refresh mods\" to pull compatible dependency versions."
    ];
  }
  if (code === "incompatible-minecraft") {
    return [
      "Switch to a compatible Minecraft version or refresh to compatible builds.",
      "Try an instance preset combo known for this version."
    ];
  }
  if (code === "known-conflict") {
    return [
      "Disable one side of the conflict pair.",
      "Use suggested preset combo to avoid conflicting stacks."
    ];
  }
  if (code === "loader-mismatch") {
    return ["Remove non-Fabric jars from the mods folder."];
  }
  return [];
}

// Is blocking validation issue.
export function isBlockingValidationIssue(issue: any) {
  const code = String(issue?.code || "");
  const severity = String(issue?.severity || "");
  if (severity !== "critical") return false;
  if (code === "duplicate-mod-id" || code === "missing-dependency") return false;
  return true;
}

// Build mod update summary.
export function buildModUpdateSummary(plan: any) {
  const lines: string[] = [];
  lines.push(`Smart update analysis (${new Date(plan?.checkedAt || Date.now()).toLocaleString()})`);
  lines.push(
    `Updates: ${plan?.updates?.length || 0}  [Safe: ${plan?.counts?.safe || 0}, Caution: ${plan?.counts?.caution || 0}, Breaking: ${plan?.counts?.breaking || 0}]`
  );
  if (plan?.blocked?.length) lines.push(`Blocked: ${plan.blocked.length}`);
  lines.push("");
  for (const u of (plan?.updates || []).slice(0, 12)) {
    const sev = String(u?.severity || "safe").toUpperCase();
    lines.push(`[${sev}] ${u?.id}: ${u?.fromVersion || "none"} -> ${u?.toVersion || "unknown"}`);
    if (u?.reason) lines.push(`  reason: ${u.reason}`);
    if (u?.dependencyAdded?.length) lines.push(`  deps+: ${u.dependencyAdded.join(", ")}`);
    if (u?.dependencyRemoved?.length) lines.push(`  deps-: ${u.dependencyRemoved.join(", ")}`);
    if (u?.changelog) lines.push(`  changelog: ${String(u.changelog).slice(0, 180)}`);
  }
  if ((plan?.updates?.length || 0) > 12) lines.push(`...and ${plan.updates.length - 12} more`);
  if (plan?.blocked?.length) {
    lines.push("");
    lines.push("Blocked mods:");
    for (const b of plan.blocked.slice(0, 8)) lines.push(`- ${b.id}: ${b.reason}`);
  }
  return lines.join("\n");
}

// Render compatibility guidance.
export async function renderCompatibilityGuidance(instanceId: string | null) {
  modalCompatGuidance.innerHTML = "";
  if (!instanceId) return;

  const inst = (state.instances?.instances ?? []).find((x: any) => x.id === instanceId) ?? null;
  if (!inst) return;
  const loaderKind = String(inst.loader || "vanilla") as LoaderKind;
  const isCatalogLoader = loaderKind !== "vanilla";
  const isFabricLikeLoader = loaderKind === "fabric" || loaderKind === "quilt";

  const res = await backend.modsList(instanceId);
  const mods = res?.mods ?? [];
  const byId = new Map<string, any>(mods.map((m: any) => [m.id, m]));

  const heading = document.createElement("div");
  heading.className = "muted";
  heading.style.fontSize = "12px";
  heading.style.marginBottom = "8px";
  heading.textContent = `Compatibility assistant (${inst.loader}, ${inst.mcVersion})`;
  modalCompatGuidance.appendChild(heading);

  if (!isFabricLikeLoader) {
    const note = document.createElement("div");
    note.className = "setHelp";
    note.style.marginBottom = "8px";
    note.textContent = "Detailed dependency validation is currently Fabric/Quilt focused. Presets still apply loader-aware mod + pack profiles.";
    modalCompatGuidance.appendChild(note);
  }

  const validation = isFabricLikeLoader
    ? await backend.modsValidate(instanceId)
    : { summary: "no-issues", issues: [] as any[] };
  const allIssues = validation.issues || [];
  const blockingIssues = allIssues.filter(isBlockingValidationIssue);
  const advisoryIssues = allIssues.filter((issue) => !isBlockingValidationIssue(issue));
  const hasBlockingIssues = blockingIssues.length > 0;
  const valCard = document.createElement("div");
  valCard.className = "setRow";
  valCard.style.marginBottom = "8px";

  const valLeft = document.createElement("div");
  valLeft.style.display = "flex";
  valLeft.style.flexDirection = "column";

  const valTitle = document.createElement("div");
  valTitle.className = "setLabel";
  valTitle.textContent =
    hasBlockingIssues
      ? "Validation: blocking conflicts"
      : allIssues.length === 0
      ? "Validation: no issues"
      : "Validation: advisory notes";

  const valSub = document.createElement("div");
  valSub.className = "setHelp";
  if (hasBlockingIssues) {
    valSub.textContent = blockingIssues.slice(0, 3).map((x) => x.title).join(" � ");
  } else if (advisoryIssues.length) {
    valSub.textContent = `${advisoryIssues.length} non-blocking advisory note(s). Minecraft can still launch normally.`;
  } else {
    valSub.textContent = "All clear.";
  }
  valLeft.appendChild(valTitle);
  valLeft.appendChild(valSub);

  const valActions = document.createElement("div");
  valActions.className = "row";
  valActions.style.justifyContent = "flex-end";
  valActions.style.gap = "8px";

  const btnRecheck = document.createElement("button");
  btnRecheck.className = "btn";
  btnRecheck.textContent = "Re-check";
  btnRecheck.onclick = () =>
    guarded(async () => {
      await renderCompatibilityGuidance(instanceId);
    });
  valActions.appendChild(btnRecheck);

  if (isCatalogLoader) {
    const btnFixDup = document.createElement("button");
    btnFixDup.className = "btn";
    btnFixDup.textContent = "Fix duplicates";
    btnFixDup.onclick = () =>
      guarded(async () => {
        const res = await backend.modsFixDuplicates(instanceId);
        appendLog(`[validation] Removed duplicate jars: ${res.removed.join(", ") || "none"}`);
        await renderCompatibilityGuidance(instanceId);
        await renderInstanceMods(instanceId);
        await renderLocalContent(instanceId);
      });
    valActions.appendChild(btnFixDup);
  }

  valCard.appendChild(valLeft);
  valCard.appendChild(valActions);
  modalCompatGuidance.appendChild(valCard);

  const issuesToRender = hasBlockingIssues ? blockingIssues : [];
  if (issuesToRender.length) {
    for (const issue of issuesToRender) {
      const row = document.createElement("div");
      row.className = "setRow";
      row.style.marginBottom = "8px";

      const left = document.createElement("div");
      left.style.display = "flex";
      left.style.flexDirection = "column";

      const title = document.createElement("div");
      title.className = "setLabel";
      title.textContent = `${issue.severity === "critical" ? "Critical" : "Warning"}: ${issue.title}`;

      const detail = document.createElement("div");
      detail.className = "setHelp";
      detail.textContent = issue.detail || "";

      left.appendChild(title);
      left.appendChild(detail);

      if (Array.isArray(issue.modIds) && issue.modIds.length) {
        const rel = document.createElement("div");
        rel.className = "setHelp";
        rel.textContent =
          issue.code === "missing-dependency" && issue.modIds.length >= 2
            ? `Dependency path: ${issue.modIds[0]} -> ${issue.modIds[1]}`
            : issue.code === "known-conflict" && issue.modIds.length >= 2
              ? `Conflict path: ${issue.modIds[0]} x ${issue.modIds[1]}`
              : `Affected mods: ${issue.modIds.join(", ")}`;
        left.appendChild(rel);
      }

      const suggestions = validationIssueSuggestions(issue);
      if (suggestions.length) {
        const sug = document.createElement("div");
        sug.className = "setHelp";
        sug.textContent = `Suggested: ${suggestions.join(" ")}`;
        left.appendChild(sug);
      }

      if (Array.isArray(issue.modIds) && issue.modIds.length) {
        const alt = MOD_ALTERNATIVES[issue.modIds[0]];
        if (alt?.length) {
          const altLine = document.createElement("div");
          altLine.className = "setHelp";
          altLine.textContent = `Alternatives: ${alt.join(" | ")}`;
          left.appendChild(altLine);
        }
      }

      const right = document.createElement("div");
      right.className = "row";
      right.style.justifyContent = "flex-end";
      right.style.gap = "8px";

      if (issue.code === "duplicate-mod-id") {
        const btn = document.createElement("button");
        btn.className = "btn";
        btn.textContent = "Fix duplicates";
        btn.onclick = () =>
          guarded(async () => {
            const r = await backend.modsFixDuplicates(instanceId);
            appendLog(`[validation] Removed duplicate jars: ${r.removed.join(", ") || "none"}`);
            await renderCompatibilityGuidance(instanceId);
            await renderInstanceMods(instanceId);
            await renderLocalContent(instanceId);
          });
        right.appendChild(btn);
      } else if (
        isCatalogLoader &&
        (issue.code === "missing-dependency" ||
          issue.code === "incompatible-minecraft" ||
          issue.code === "loader-mismatch")
      ) {
        const btn = document.createElement("button");
        btn.className = "btn";
        btn.textContent = "Refresh mods";
        btn.onclick = () =>
          guarded(async () => {
            await backend.modsRefresh(instanceId, inst.mcVersion);
            await renderCompatibilityGuidance(instanceId);
            await renderInstanceMods(instanceId);
            await renderLocalContent(instanceId);
          });
        right.appendChild(btn);
      }

      row.appendChild(left);
      row.appendChild(right);
      modalCompatGuidance.appendChild(row);
    }
  }

  for (const id of Object.keys(INSTANCE_PRESETS) as Array<Exclude<InstancePresetId, "none">>) {
    const preset = INSTANCE_PRESETS[id];
    const resolved = resolvePresetVariantForLoader(preset, inst.loader as LoaderKind, inst.mcVersion);
    if (!resolved) continue;
    const variant = resolved.variant;
    const needed = isCatalogLoader ? variant.enableMods.filter((m) => byId.has(m)) : [];
    const missing = isCatalogLoader ? needed.filter((m) => byId.get(m)?.status !== "ok") : [];

    const card = document.createElement("div");
    card.className = "setRow";
    card.style.marginBottom = "8px";

    const left = document.createElement("div");
    left.style.display = "flex";
    left.style.flexDirection = "column";

    const title = document.createElement("div");
    title.className = "setLabel";
    title.textContent = `${preset.name} combo`;

    const sub = document.createElement("div");
    sub.className = "setHelp";
    sub.textContent =
      loaderKind === "vanilla"
        ? "Not available on vanilla loader."
        : !isCatalogLoader
        ? resolved.sourceLoader === (inst.loader as LoaderKind)
          ? "Ready for this loader profile."
          : `Uses ${resolved.sourceLoader} profile fallback for this loader.`
        : missing.length === 0
        ? "Ready for this version."
        : `Missing compatibility: ${missing.join(", ")}`;

    left.appendChild(title);
    left.appendChild(sub);

    const btn = document.createElement("button");
    btn.className = "btn";
    btn.textContent = loaderKind === "vanilla" ? "Unavailable on vanilla" : "Apply combo";
    btn.disabled = loaderKind === "vanilla";
    btn.onclick = () =>
      guarded(async () => {
        await applyInstancePreset(instanceId, inst.mcVersion, inst.loader as LoaderKind, id);
        await renderCompatibilityGuidance(instanceId);
        await renderInstanceMods(instanceId);
        await renderLocalContent(instanceId);
      });

    card.appendChild(left);
    card.appendChild(btn);
    modalCompatGuidance.appendChild(card);
  }
}

// ---------------- Mods list (catalog toggles) ----------------
export async function renderInstanceMods(instanceId: string | null) {
  modalCompatGuidance.innerHTML = "";

  if (!instanceId) {
    if (modalInstalledHint) modalInstalledHint.textContent = "Select an instance first.";
    instanceModrinthResultsLabel.textContent = "Select an instance first";
    instanceModrinthSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    return;
  }

  const inst = (state.instances?.instances ?? []).find((x: any) => x.id === instanceId) ?? null;
  const mcVersion = inst?.mcVersion ?? "unknown";
  const loader = String(inst?.loader || "vanilla") as LoaderKind;
  if (modalInstalledHint) modalInstalledHint.textContent = `Installed content for this instance (${mcVersion}):`;
  await renderCompatibilityGuidance(instanceId);
  await runInstanceModrinthModsSearch(instanceId);
}

// Run Modrinth search for instance mods tab.
export async function runInstanceModrinthModsSearch(instanceId: string | null) {
  instanceModrinthSearchResults.innerHTML = "";
  if (!instanceId) {
    instanceModrinthResultsLabel.textContent = "Select an instance first";
    instanceModrinthSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    return;
  }

  const inst = (state.instances?.instances ?? []).find((x: any) => x.id === instanceId) ?? null;
  if (!inst) {
    instanceModrinthResultsLabel.textContent = "Select an instance first";
    instanceModrinthSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Select an instance first.</div>';
    return;
  }

  const q = String(instanceModrinthSearchInput.value || "").trim();
  const isPopular = !q;
  instanceModrinthResultsLabel.textContent = isPopular ? "Popular mods" : `Search results for "${q}"`;
  instanceModrinthSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Searching...</div>';

  const data = await backend.modrinthModsSearch(
    instanceId,
    q,
    String(inst.mcVersion || ""),
    String(inst.loader || "fabric") as any,
    20
  );
  const hits = data?.hits ?? [];
  if (!hits.length) {
    instanceModrinthSearchResults.innerHTML = '<div class="muted" style="font-size:12px">No mods found.</div>';
    return;
  }

  instanceModrinthSearchResults.innerHTML = "";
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
    title.textContent = h.title || "Unknown mod";
    left.appendChild(title);

    const desc = document.createElement("div");
    desc.className = "setHelp";
    desc.textContent = h.description || "No description.";
    left.appendChild(desc);

    const meta = document.createElement("div");
    meta.className = "setHelp";
    const downloads = Number(h.downloads || 0).toLocaleString();
    const follows = Number(h.follows || 0).toLocaleString();
    meta.textContent = `by ${h.author || "unknown"} | ${downloads} downloads | ${follows} follows`;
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
          const res = await backend.modrinthModsInstall(instanceId, h.projectId, h.latestVersionId || undefined);
          appendLog(`[modrinth-mod] Installed ${h.title} (${res.versionName || "latest"})`);
          await refreshEditedInstanceWorkspace("discover");
          await runInstanceModrinthModsSearch(instanceId);
        } catch (err: any) {
          btn.disabled = false;
          btn.textContent = "Install";
          alert(String(err?.message ?? err ?? "Could not install mod"));
        }
      });
    row.appendChild(btn);

    instanceModrinthSearchResults.appendChild(row);
  }
}
