// Quick actions (home) view: recent instances, worlds and usage-based shortcuts.
import { HOME_CAPE_USAGE_KEY, HOME_SKIN_USAGE_KEY, MOJANG_DEFAULT_SKINS, getOfficialCapeStateCache, getSavedSkins, getSkinUiSelection, localCapeTierLabel } from "./skinsCapes";
import { HomeUsageEntry } from "../types";
import { ICON_ASSETS, setButtonAssetIcon, setThumbAssetIcon } from "../ui/icons";
import { applyInstanceLaunchButtonState, fallbackPackIconDataUrl, getInstanceCreatedMs, getInstanceDisplayLoader, getInstanceLaunchVisualState, getRunningSnapshot, launchForInstance, openCreateInstanceModal, openInstancePage, refreshVisibleLaunchAffordances, renderInstanceIconInto, setLibrarySurface } from "./instances";
import { backend } from "@/compat";
import { btnCreate, btnImport, btnQuickLaunchLatestVanilla, homePanelRoot, modrinthSearchInput, providerSearchInput } from "../ui/elements";
import { downloadCloudSyncedWorld, isWorldFullySyncedToCloud } from "./worldsSync";
import { formatBytes, formatRelativeTimestamp, humanizeLoader, withTimeout } from "../util/format";
import { getPrimaryMinecraftAccount } from "./accounts";
import { guarded, setView } from "./core";
import { runModrinthSearch, runProviderSearch } from "./discover";
import { state } from "../state";
import { uiState } from "../uiState";

export const HOME_INSTANCE_USAGE_KEY = "fishbattery.home-instance-usage.v1";

export function readHomeUsageMap(key: string): Record<string, HomeUsageEntry> {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, HomeUsageEntry> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object") continue;
      const item = value as Partial<HomeUsageEntry>;
      const label = String(item.label || "").trim();
      if (!id || !label) continue;
      out[id] = {
        id: String(id),
        label,
        subtitle: typeof item.subtitle === "string" ? item.subtitle : undefined,
        imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : null,
        sourceLabel: typeof item.sourceLabel === "string" ? item.sourceLabel : undefined,
        count: Math.max(0, Number(item.count || 0)),
        lastUsedAt: Math.max(0, Number(item.lastUsedAt || 0))
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function writeHomeUsageMap(key: string, map: Record<string, HomeUsageEntry>) {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

export function recordHomeUsage(
  key: string,
  entry: Omit<HomeUsageEntry, "count" | "lastUsedAt">,
  increment = 1
) {
  const id = String(entry.id || "").trim();
  const label = String(entry.label || "").trim();
  if (!id || !label) return;
  const map = readHomeUsageMap(key);
  const current = map[id];
  map[id] = {
    id,
    label,
    subtitle: entry.subtitle,
    imageUrl: entry.imageUrl ?? current?.imageUrl ?? null,
    sourceLabel: entry.sourceLabel,
    count: Math.max(1, Number(current?.count || 0) + Math.max(1, increment)),
    lastUsedAt: Date.now()
  };
  writeHomeUsageMap(key, map);
}

export function getTopHomeUsageEntries(key: string, limit: number) {
  return Object.values(readHomeUsageMap(key))
    .sort((left, right) => {
      const countDelta = Number(right.count || 0) - Number(left.count || 0);
      if (countDelta !== 0) return countDelta;
      const timeDelta = Number(right.lastUsedAt || 0) - Number(left.lastUsedAt || 0);
      if (timeDelta !== 0) return timeDelta;
      return String(left.label || "").localeCompare(String(right.label || ""));
    })
    .slice(0, Math.max(0, limit));
}

export function invalidateHomeData() {
  uiState.homeDataCache = null;
}

export function createHomeSection(
  title: string,
  subtitle: string,
  action?: { label: string; onClick: () => void }
) {
  const section = document.createElement("section");
  section.className = "homeSection";

  const header = document.createElement("div");
  header.className = "homeSectionHeader";

  const copy = document.createElement("div");
  const heading = document.createElement("h3");
  heading.className = "homeSectionTitle";
  heading.textContent = title;
  copy.append(heading);
  if (subtitle) {
    const sub = document.createElement("div");
    sub.className = "homeSectionSub";
    sub.textContent = subtitle;
    copy.append(sub);
  }
  header.appendChild(copy);

  if (action) {
    const btn = document.createElement("button");
    btn.className = "btn homeSectionActionBtn";
    btn.type = "button";
    btn.textContent = action.label;
    btn.onclick = action.onClick;
    header.appendChild(btn);
  }

  const body = document.createElement("div");
  body.className = "homeSectionBody";
  section.append(header, body);
  return { section, body };
}

export async function getHomeStyleFallbacks() {
  const activeMc = getPrimaryMinecraftAccount();
  const activeMcId = String(activeMc?.id || "").trim();
  const topSkins = getTopHomeUsageEntries(HOME_SKIN_USAGE_KEY, 3);
  const topCapes = getTopHomeUsageEntries(HOME_CAPE_USAGE_KEY, 3);
  if (!activeMcId) return { topSkins, topCapes };

  if (!topSkins.length) {
    const selection = getSkinUiSelection(activeMcId);
    if (selection.mode === "saved" && selection.activeSavedId) {
      const saved = getSavedSkins(activeMcId).find((entry) => entry.id === selection.activeSavedId);
      if (saved) {
        topSkins.push({
          id: `saved:${saved.id}`,
          label: saved.name || "Saved skin",
          subtitle: saved.variant === "SLIM" ? "Slim" : "Classic",
          imageUrl: saved.dataUrl,
          count: 1,
          lastUsedAt: saved.createdAt || 1
        });
      }
    } else if (selection.mode === "default" && selection.defaultKey) {
      const def = MOJANG_DEFAULT_SKINS.find((entry) => entry.key === selection.defaultKey);
      if (def) {
        topSkins.push({
          id: `default:${def.key}`,
          label: def.name,
          subtitle: def.variant === "SLIM" ? "Slim" : "Classic",
          imageUrl: def.sourceUrl,
          count: 1,
          lastUsedAt: 1
        });
      }
    }
  }

  if (!topCapes.length) {
    try {
      const [localCatalog, localSelection] = await Promise.all([
        backend.capesListLocal(),
        backend.capesGetLocalSelection(activeMcId)
      ]);
      const selectedLocalId = String(localSelection?.capeId || "").trim();
      const localHit = (localCatalog?.items || []).find((item: any) => item.id === selectedLocalId);
      if (localHit) {
        topCapes.push({
          id: `local:${localHit.id}`,
          label: localHit.name || "Fishbattery cape",
          subtitle: localCapeTierLabel(localHit.tier),
          imageUrl: localHit.previewDataUrl || null,
          sourceLabel: "Fishbattery",
          count: 1,
          lastUsedAt: 1
        });
      }
    } catch {}

    if (!topCapes.length) {
      const officialState = getOfficialCapeStateCache(activeMcId);
      const activeCapeId = String(officialState?.activeCapeId || "").trim();
      const officialCape = Array.isArray(officialState?.capes)
        ? officialState.capes.find((item: any) => item.id === activeCapeId)
        : null;
      if (officialCape) {
        topCapes.push({
          id: `official:${officialCape.id}`,
          label: officialCape.name || "Official cape",
          subtitle: "Minecraft",
          imageUrl: officialCape.previewDataUrl || officialCape.url || null,
          sourceLabel: "Official",
          count: 1,
          lastUsedAt: 1
        });
      }
    }
  }

  return { topSkins: topSkins.slice(0, 3), topCapes: topCapes.slice(0, 3) };
}

export async function collectHomeData(force = false) {
  const now = Date.now();
  if (!force && uiState.homeDataCache && now - uiState.homeDataCache.fetchedAt < 45000) {
    return uiState.homeDataCache.data;
  }

  const instances = Array.isArray(state.instances?.instances) ? state.instances.instances : [];
  const instanceUsage = readHomeUsageMap(HOME_INSTANCE_USAGE_KEY);
  const latestInstances = [...instances]
    .sort((left, right) => {
      const leftUsage = instanceUsage[String(left?.id || "")];
      const rightUsage = instanceUsage[String(right?.id || "")];
      const leftRecent = Math.max(
        Number(leftUsage?.lastUsedAt || 0),
        Number(left?.lastPlayedAt || 0),
        Number(left?.updatedAt || 0),
        getInstanceCreatedMs(left)
      );
      const rightRecent = Math.max(
        Number(rightUsage?.lastUsedAt || 0),
        Number(right?.lastPlayedAt || 0),
        Number(right?.updatedAt || 0),
        getInstanceCreatedMs(right)
      );
      return rightRecent - leftRecent;
    })
    // More than fit on most screens; fitHomeToWindow hides the rows that don't.
    .slice(0, 8);

  const [worldSettled, serverSettled, modrinthSettled, curseforgeSettled] = await Promise.all([
    Promise.allSettled(
      instances.map(async (inst: any) => ({
        instance: inst,
        data: await withTimeout(
          backend.instanceWorldsList(String(inst.id || "")),
          3000,
          `instanceWorldsList(${String(inst?.id || "")})`
        )
      }))
    ),
    Promise.allSettled(
      instances.map(async (inst: any) => ({
        instance: inst,
        data: await withTimeout(backend.serversList(String(inst.id || "")), 3000, `serversList(${String(inst?.id || "")})`)
      }))
    ),
    Promise.resolve(backend.modrinthPacksSearch("", 6)).catch(() => ({ hits: [] })),
    Promise.resolve(backend.providerPacksSearch("curseforge", "", 6)).catch(() => ({ hits: [] }))
  ]);

  const recentWorlds = worldSettled
    .filter((result): result is PromiseFulfilledResult<{ instance: any; data: any }> => result.status === "fulfilled")
    .flatMap((result) =>
      (Array.isArray(result.value.data?.worlds) ? result.value.data.worlds : [])
        .filter((world: any) => Number(world?.lastPlayedAt || 0) > 0)
        .map((world: any) => ({ instance: result.value.instance, world }))
    )
    .sort((left, right) => Number(right.world?.lastPlayedAt || 0) - Number(left.world?.lastPlayedAt || 0))
    .slice(0, 5);

  const recentServers = serverSettled
    .filter((result): result is PromiseFulfilledResult<{ instance: any; data: any }> => result.status === "fulfilled")
    .flatMap((result) =>
      (Array.isArray(result.value.data?.servers) ? result.value.data.servers : []).map((server: any) => ({
        instance: result.value.instance,
        server
      }))
    )
    .sort((left, right) => {
      const rightTs = Number(right.server?.updatedAt || right.server?.createdAt || 0);
      const leftTs = Number(left.server?.updatedAt || left.server?.createdAt || 0);
      return rightTs - leftTs;
    })
    .slice(0, 5);

  const localWorldByInstanceAndId = new Map<string, any>();
  for (const result of worldSettled) {
    if (result.status !== "fulfilled") continue;
    const instanceId = String(result.value.instance?.id || "");
    for (const world of Array.isArray(result.value.data?.worlds) ? result.value.data.worlds : []) {
      const worldId = String(world?.id || world?.folderName || "").trim();
      if (!instanceId || !worldId) continue;
      localWorldByInstanceAndId.set(`${instanceId}::${worldId}`, world);
    }
  }

  const syncedWorlds = uiState.cloudWorldSyncState.items
    .map((item) => {
      const instance = instances.find((inst: any) => String(inst?.id || "") === String(item.instanceId || ""));
      if (!instance) return null;
      const localWorld = localWorldByInstanceAndId.get(`${String(item.instanceId || "")}::${String(item.worldId || "")}`) || null;
      const timestamp = Math.max(
        Number(localWorld?.lastPlayedAt || 0),
        Number(item?.updatedAt || 0),
        Number(item?.lastSyncedAt || 0)
      );
      return {
        kind: "cloud-world" as const,
        instance,
        cloudWorld: item,
        localWorld,
        timestamp
      };
    })
    .filter((item): item is { kind: "cloud-world"; instance: any; cloudWorld: any; localWorld: any; timestamp: number } => !!item)
    .sort((left, right) => right.timestamp - left.timestamp)
    .slice(0, 3);

  const recentActivity = [
    ...recentWorlds.map((item) => ({
      kind: "world" as const,
      instance: item.instance,
      world: item.world,
      timestamp: Number(item.world?.lastPlayedAt || 0)
    })),
    ...recentServers.map((item) => ({
      kind: "server" as const,
      instance: item.instance,
      server: item.server,
      timestamp: Number(item.server?.updatedAt || item.server?.createdAt || 0)
    }))
  ]
    .sort((left, right) => right.timestamp - left.timestamp)
    .slice(0, 3);

  const modrinthHits = (modrinthSettled?.hits || []).map((hit: any) => ({
    id: String(hit.projectId || ""),
    title: String(hit.title || "Modpack"),
    description: String(hit.description || ""),
    iconUrl: hit.iconUrl || null,
    mcVersion: hit.mcVersion || "",
    loader: hit.loader || "",
    source: "modrinth" as const,
    latestVersionId: hit.latestVersionId || null
  }));
  const curseforgeHits = (curseforgeSettled?.hits || []).map((hit: any) => ({
    id: String(hit.id || ""),
    title: String(hit.name || "Modpack"),
    description: String(hit.description || ""),
    iconUrl: hit.iconUrl || null,
    mcVersion: hit.mcVersion || "",
    loader: hit.loader || "",
    source: "curseforge" as const
  }));
  const discoverPacks: Array<any> = [];
  for (let index = 0; discoverPacks.length < 5 && (index < modrinthHits.length || index < curseforgeHits.length); index += 1) {
    if (index < modrinthHits.length) discoverPacks.push(modrinthHits[index]);
    if (discoverPacks.length >= 5) break;
    if (index < curseforgeHits.length) discoverPacks.push(curseforgeHits[index]);
  }

  const iconIds = new Set<string>();
  for (const entry of [...latestInstances, ...recentActivity.map((item) => item.instance)]) {
    const id = String(entry?.id || "").trim();
    if (id) iconIds.add(id);
  }
  const instanceIcons = new Map<string, string | null>();
  await Promise.all(
    Array.from(iconIds).map(async (id) => {
      try {
        instanceIcons.set(id, await withTimeout(backend.instancesGetIcon(id), 2500, `instancesGetIcon(${id})`));
      } catch {
        instanceIcons.set(id, null);
      }
    })
  );

  const data = {
    latestInstances,
    recentActivity,
    syncedWorlds,
    discoverPacks,
    instanceIcons
  };
  uiState.homeDataCache = { fetchedAt: now, data };
  return data;
}

export async function openHomeFeaturedPack(pack: any) {
  if (!pack) return;
  if (pack.source === "modrinth") {
    await openCreateInstanceModal("modrinth", "details");
    uiState.selectedModrinthPack = {
      projectId: pack.id,
      title: pack.title,
      latestVersionId: pack.latestVersionId || undefined,
      iconUrl: pack.iconUrl || null
    };
    modrinthSearchInput.value = pack.title;
    await runModrinthSearch();
    return;
  }
  await openCreateInstanceModal("curseforge", "details");
  uiState.selectedProviderPack = { id: pack.id, name: pack.title, iconUrl: pack.iconUrl || null };
  providerSearchInput.value = pack.title;
  await runProviderSearch();
}

export async function renderHomeView(force = false) {
  if (!homePanelRoot) return;
  const generation = ++uiState.renderHomeGeneration;
  homePanelRoot.innerHTML = `
    <div class="homeHero">
      <div class="homeHeroCopy">
        <h1>Home</h1>
      </div>
      <div class="homeHeroActions">
        <button id="homeQuickLaunch" class="btn btnPrimary" type="button">Play latest version</button>
        <button id="homeCreateInstance" class="btn" type="button">Create instance</button>
        <button id="homeImportPack" class="btn" type="button">Import modpack</button>
      </div>
    </div>
    <div class="homeLoading">Collecting your recent activity and modpack picks...</div>
  `;

  const homeQuickLaunch = document.getElementById("homeQuickLaunch") as HTMLButtonElement | null;
  const homeCreateInstance = document.getElementById("homeCreateInstance") as HTMLButtonElement | null;
  const homeImportPack = document.getElementById("homeImportPack") as HTMLButtonElement | null;
  setButtonAssetIcon(homeQuickLaunch, ICON_ASSETS.play);
  setButtonAssetIcon(homeCreateInstance, ICON_ASSETS.plus);
  setButtonAssetIcon(homeImportPack, ICON_ASSETS.download);
  if (homeQuickLaunch) homeQuickLaunch.onclick = () => btnQuickLaunchLatestVanilla.click();
  if (homeCreateInstance) homeCreateInstance.onclick = () => btnCreate.click();
  if (homeImportPack) homeImportPack.onclick = () => btnImport.click();

  const data = await collectHomeData(force);
  if (generation !== uiState.renderHomeGeneration) return;
  const homeLaunchInstances = Array.from(
    new Map(
      [...data.latestInstances, ...data.recentActivity.map((item: any) => item.instance)]
        .filter((inst: any) => !!String(inst?.id || "").trim())
        .map((inst: any) => [String(inst.id || ""), inst])
    ).values()
  );
  const homeRunningSnapshot = await getRunningSnapshot(homeLaunchInstances);
  if (generation !== uiState.renderHomeGeneration) return;

  homePanelRoot.innerHTML = "";

  const hero = document.createElement("div");
  hero.className = "homeHero";
  const heroCopy = document.createElement("div");
  heroCopy.className = "homeHeroCopy";
  const title = document.createElement("h1");
  title.textContent = "Home";
  heroCopy.append(title);
  const heroActions = document.createElement("div");
  heroActions.className = "homeHeroActions";
  const heroPlay = document.createElement("button");
  heroPlay.className = "btn btnPrimary homeHeroActionBtn";
  heroPlay.type = "button";
  heroPlay.textContent = "Play latest version";
  setButtonAssetIcon(heroPlay, ICON_ASSETS.play);
  heroPlay.onclick = () => btnQuickLaunchLatestVanilla.click();
  const heroCreate = document.createElement("button");
  heroCreate.className = "btn homeHeroActionBtn";
  heroCreate.type = "button";
  heroCreate.textContent = "Create instance";
  setButtonAssetIcon(heroCreate, ICON_ASSETS.plus);
  heroCreate.onclick = () => btnCreate.click();
  const heroImport = document.createElement("button");
  heroImport.className = "btn homeHeroActionBtn";
  heroImport.type = "button";
  heroImport.textContent = "Import modpack";
  setButtonAssetIcon(heroImport, ICON_ASSETS.download);
  heroImport.onclick = () => btnImport.click();
  heroActions.append(heroPlay, heroCreate, heroImport);
  hero.append(heroCopy, heroActions);
  homePanelRoot.appendChild(hero);

  const grid = document.createElement("div");
  grid.className = "homeSectionGrid";
  homePanelRoot.appendChild(grid);

  const latestInstancesSection = createHomeSection("Recently played", "", {
    label: "Open library",
    onClick: () => {
      setLibrarySurface("library");
      setView("library");
    }
  });
  latestInstancesSection.section.classList.add("homeSectionSpan2");
  const latestList = document.createElement("div");
  latestList.className = "homeInstanceList";
  if (!data.latestInstances.length) {
    const empty = document.createElement("div");
    empty.className = "homeEmpty";
    empty.textContent = "Launch an instance and it will start showing up here.";
    latestList.appendChild(empty);
  } else {
    for (const inst of data.latestInstances) {
      const card = document.createElement("div");
      card.className = "homeInstanceCard";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.onclick = () => void openInstancePage(inst, "content");
      card.onkeydown = (ev: KeyboardEvent) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        void openInstancePage(inst, "content");
      };

      const icon = document.createElement("div");
      icon.className = "homeInstanceCardIcon";
      renderInstanceIconInto(icon, inst, data.instanceIcons.get(String(inst.id || "")) || null);

      const meta = document.createElement("div");
      meta.className = "homeInstanceCardMeta";
      const cardTitle = document.createElement("strong");
      cardTitle.textContent = inst.name || "Instance";
      const cardSub = document.createElement("div");
      cardSub.className = "homeCardSub";
      cardSub.textContent = `${humanizeLoader(getInstanceDisplayLoader(inst))} ${inst.mcVersion || "unknown"} • ${
        getTopHomeUsageEntries(HOME_INSTANCE_USAGE_KEY, 50).find((entry) => entry.id === String(inst.id || ""))?.lastUsedAt
          ? formatRelativeTimestamp(
              Number(
                getTopHomeUsageEntries(HOME_INSTANCE_USAGE_KEY, 50).find((entry) => entry.id === String(inst.id || ""))?.lastUsedAt || 0
              )
            )
          : formatRelativeTimestamp(Number(inst.updatedAt || inst.createdAt || 0))
      }`;
      meta.append(cardTitle, cardSub);

      const playBtn = document.createElement("button");
      playBtn.className = "btn";
      playBtn.type = "button";
      applyInstanceLaunchButtonState(playBtn, getInstanceLaunchVisualState(String(inst.id || ""), homeRunningSnapshot));
      playBtn.onclick = (ev) => {
        ev.stopPropagation();
        void guarded(async () => {
          const instanceId = String(inst.id || "");
          if (getInstanceLaunchVisualState(instanceId, homeRunningSnapshot) !== "idle") {
            await backend.launchStop(instanceId);
            refreshVisibleLaunchAffordances(instanceId);
            return;
          }
          await launchForInstance(inst);
        });
      };

      card.append(icon, meta, playBtn);
      latestList.appendChild(card);
    }
  }
  latestInstancesSection.body.appendChild(latestList);
  grid.appendChild(latestInstancesSection.section);

  const activitySection = createHomeSection("Recent worlds & servers", "", {
    label: "Multiplayer",
    onClick: () => setView("playit")
  });
  activitySection.section.classList.add("homeSectionSpan2");
  const activityList = document.createElement("div");
  activityList.className = "homeRecentList";
  if (!data.recentActivity.length) {
    const empty = document.createElement("div");
    empty.className = "homeEmpty";
    empty.textContent = "Play a world or join a server and it will show up here.";
    activityList.appendChild(empty);
  } else {
    for (const item of data.recentActivity) {
      const card = document.createElement("div");
      card.className = "homeRecentCard";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.onclick = () => void openInstancePage(item.instance, "worlds");
      card.onkeydown = (ev: KeyboardEvent) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        void openInstancePage(item.instance, "worlds");
      };

      const thumb = document.createElement("div");
      thumb.className = "homeCompactThumb";
      if (item.kind === "world" && item.world?.iconDataUrl) {
        const img = document.createElement("img");
        img.src = item.world.iconDataUrl;
        img.alt = `${item.world?.name || "World"} icon`;
        thumb.appendChild(img);
      } else if (item.kind === "server" && item.server?.iconDataUrl) {
        const img = document.createElement("img");
        img.src = item.server.iconDataUrl;
        img.alt = `${item.server?.name || item.server?.address || "Server"} icon`;
        thumb.appendChild(img);
      } else {
        setThumbAssetIcon(
          thumb,
          item.kind === "server" ? ICON_ASSETS.multiplayer : ICON_ASSETS.folder,
          item.kind === "server" ? "Server" : "World"
        );
      }

      const meta = document.createElement("div");
      meta.className = "homeCompactMeta";
      const strong = document.createElement("strong");
      strong.textContent =
        item.kind === "world" ? item.world?.name || "World" : item.server?.name || item.server?.address || "Server";
      const detail = document.createElement("div");
      detail.className = "homeCardSub";
      detail.textContent =
        item.kind === "world"
          ? `Singleplayer · ${formatRelativeTimestamp(Number(item.world?.lastPlayedAt || 0))}`
          : `Server · ${formatRelativeTimestamp(Number(item.server?.updatedAt || item.server?.createdAt || 0))}`;
      const context = document.createElement("div");
      context.className = "homeCardSub";
      const instanceName = item.instance?.name || "Instance";
      context.textContent =
        item.kind === "world" ? instanceName : `${item.server?.address || "Unknown address"} · ${instanceName}`;
      context.title = context.textContent;
      meta.append(strong, detail, context);

      const action = document.createElement("button");
      action.className = "btn";
      action.type = "button";
      applyInstanceLaunchButtonState(
        action,
        getInstanceLaunchVisualState(String(item.instance?.id || ""), homeRunningSnapshot),
        item.kind === "server" ? "Join" : "Play"
      );
      // Narrow tiles show only the icon, so keep the label as a tooltip.
      action.title = action.textContent?.trim() || "";
      action.onclick = (ev) => {
        ev.stopPropagation();
        void guarded(async () => {
          const instanceId = String(item.instance?.id || "");
          if (getInstanceLaunchVisualState(instanceId, homeRunningSnapshot) !== "idle") {
            await backend.launchStop(instanceId);
            refreshVisibleLaunchAffordances(instanceId);
            return;
          }
          await launchForInstance(
            item.instance,
            item.kind === "server" ? String(item.server?.address || "").trim() : undefined
          );
        });
      };

      card.append(thumb, meta, action);
      activityList.appendChild(card);
    }
  }
  activitySection.body.appendChild(activityList);
  grid.appendChild(activitySection.section);

  const syncedWorldsSection = createHomeSection("Synced worlds", "", {
    label: "Cloud sync",
    onClick: () => {
      void guarded(async () => {
        const target = data.syncedWorlds[0]?.instance || state.instances?.instances?.[0] || null;
        if (target) await openInstancePage(target, "worlds");
      });
    }
  });
  syncedWorldsSection.section.classList.add("homeSectionSpan2");
  const syncedWorldsList = document.createElement("div");
  syncedWorldsList.className = "homeRecentList";
  if (!data.syncedWorlds.length) {
    const empty = document.createElement("div");
    empty.className = "homeEmpty";
    empty.textContent = "Pick a world with Sync to cloud and it will show up here.";
    syncedWorldsList.appendChild(empty);
  } else {
    for (const item of data.syncedWorlds) {
      const card = document.createElement("div");
      card.className = "homeRecentCard";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.onclick = () => void openInstancePage(item.instance, "worlds");
      card.onkeydown = (ev: KeyboardEvent) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        void openInstancePage(item.instance, "worlds");
      };

      const thumb = document.createElement("div");
      thumb.className = "homeCompactThumb";
      if (item.localWorld?.iconDataUrl) {
        const img = document.createElement("img");
        img.src = item.localWorld.iconDataUrl;
        img.alt = `${item.cloudWorld?.worldName || "World"} icon`;
        thumb.appendChild(img);
      } else {
        setThumbAssetIcon(
          thumb,
          item.localWorld ? ICON_ASSETS.folder : ICON_ASSETS.cloudSync,
          item.localWorld ? "World" : "Cloud world"
        );
      }

      const meta = document.createElement("div");
      meta.className = "homeCompactMeta";
      const strong = document.createElement("strong");
      strong.textContent = item.cloudWorld?.worldName || item.cloudWorld?.worldId || "Synced world";
      const detail = document.createElement("div");
      detail.className = "homeCardSub";
      detail.textContent = item.localWorld
        ? `${
            isWorldFullySyncedToCloud(item.localWorld, item.cloudWorld) ? "Synced to cloud" : "Cloud sync needs update"
          } • ${formatBytes(Number(item.cloudWorld?.compressedSizeBytes || 0))}`
        : `Cloud only • ${formatBytes(Number(item.cloudWorld?.compressedSizeBytes || 0))}`;
      const context = document.createElement("div");
      context.className = "homeCardSub";
      context.textContent = `From ${item.instance?.name || "Instance"} • ${formatRelativeTimestamp(Number(item.timestamp || 0))}`;
      meta.append(strong, detail, context);

      const action = document.createElement("button");
      action.className = "btn";
      action.type = "button";
      action.textContent = item.localWorld ? "Open" : "Download";
      action.onclick = (ev) => {
        ev.stopPropagation();
        void guarded(async () => {
          if (item.localWorld) {
            await openInstancePage(item.instance, "worlds");
            return;
          }
          await downloadCloudSyncedWorld(item.cloudWorld, item.instance, false);
          invalidateHomeData();
          await renderHomeView(true);
        });
      };

      card.append(thumb, meta, action);
      syncedWorldsList.appendChild(card);
    }
  }
  syncedWorldsSection.body.appendChild(syncedWorldsList);
  grid.appendChild(syncedWorldsSection.section);

  const discoverSection = createHomeSection("Discover modpacks", "", {
    label: "Browse imports",
    onClick: () => {
      void guarded(async () => openCreateInstanceModal("modrinth", "details"));
    }
  });
  discoverSection.section.classList.add("homeSectionSpan2");
  const discoverGrid = document.createElement("div");
  discoverGrid.className = "homeDiscoverGrid";
  if (!data.discoverPacks.length) {
    const empty = document.createElement("div");
    empty.className = "homeEmpty";
    empty.textContent = "Popular pack feeds are unavailable right now.";
    discoverGrid.appendChild(empty);
  } else {
    for (const pack of data.discoverPacks) {
      const card = document.createElement("button");
      card.className = "homeDiscoverCard";
      card.type = "button";
      card.onclick = () => void guarded(async () => openHomeFeaturedPack(pack));

      const art = document.createElement("div");
      art.className = "homeDiscoverArt";
      const img = document.createElement("img");
      img.src = pack.iconUrl || fallbackPackIconDataUrl(pack.title, "blue");
      img.alt = `${pack.title} cover`;
      art.appendChild(img);

      const packTitle = document.createElement("strong");
      packTitle.textContent = pack.title;
      const packMeta = document.createElement("div");
      packMeta.className = "homeCardSub";
      packMeta.textContent = `${pack.source === "modrinth" ? "Modrinth" : "CurseForge"} · ${humanizeLoader(
        pack.loader || "vanilla"
      )} · ${pack.mcVersion || "unknown"}`;
      card.title = pack.description ? `${pack.title}: ${pack.description}` : pack.title;

      card.append(art, packTitle, packMeta);
      discoverGrid.appendChild(card);
    }
  }
  discoverSection.body.appendChild(discoverGrid);
  grid.appendChild(discoverSection.section);
  fitHomeToWindow(homePanelRoot);
}

let homeFitObserver: ResizeObserver | null = null;

// Home is the quick actions page, so it should fit the window without scrolling. Tile strips keep one
// row, Recently played shows as many rows as fit under the featured card, and when even the featured
// card doesn't fit, the empty Synced worlds hint goes first, then Discover, then Synced worlds.
// A large manual interface scale can still overflow; the view scrolls then.
function fitHomeToWindow(root: HTMLElement) {
  homeFitObserver?.disconnect();
  const sections = Array.from(root.querySelectorAll<HTMLElement>(".homeSection"));
  const byTitle = (re: RegExp) =>
    sections.find((section) => re.test(section.querySelector(".homeSectionTitle")?.textContent || ""));
  const recent = byTitle(/^Recently played$/);
  const synced = byTitle(/^Synced worlds$/);
  const discover = byTitle(/^Discover modpacks$/);
  const recentBody = recent?.querySelector<HTMLElement>(".homeSectionBody") || null;
  const recentList = recent?.querySelector<HTMLElement>(".homeInstanceList") || null;
  const strips = Array.from(root.querySelectorAll<HTMLElement>(".homeRecentList, .homeDiscoverGrid"));

  const fit = () => {
    if (!root.isConnected || !root.offsetParent) return;
    root.querySelectorAll<HTMLElement>("[data-home-fit]").forEach((el) => {
      el.hidden = false;
      delete el.dataset.homeFit;
    });
    const hide = (el: HTMLElement) => {
      el.hidden = true;
      el.dataset.homeFit = "1";
    };
    for (const strip of strips) {
      const items = Array.from(strip.children) as HTMLElement[];
      const firstTop = items[0]?.offsetTop ?? 0;
      for (const item of items) if (item.offsetTop > firstTop + 2) hide(item);
    }
    const featuredFits = () => {
      const featured = recentList?.firstElementChild;
      if (!recentBody || !featured) return true;
      return featured.getBoundingClientRect().bottom <= recentBody.getBoundingClientRect().bottom + 1;
    };
    const syncedIsEmpty = !!synced?.querySelector(".homeEmpty");
    for (const section of [syncedIsEmpty ? synced : undefined, discover, synced]) {
      if (featuredFits()) break;
      if (section && !section.hidden) hide(section);
    }
    if (recentBody && recentList) {
      const bottom = recentBody.getBoundingClientRect().bottom + 1;
      let cut = false;
      Array.from(recentList.children).forEach((row, index) => {
        if (index === 0) return;
        if (cut || row.getBoundingClientRect().bottom > bottom) {
          cut = true;
          hide(row as HTMLElement);
        }
      });
    }
  };

  let frame = 0;
  homeFitObserver = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  });
  homeFitObserver.observe(root);
  fit();
}
