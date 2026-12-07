// Discover: browsing and installing mods, resource packs, shaders and modpacks.
import { DiscoverCategoryDef, DiscoverKind, DiscoverLoaderFilter, DiscoverPlatform, DiscoverSortMode, InstalledDiscoverIndex } from "../types";
import { appendLog } from "./logs";
import { backend } from "@/compat";
import { decoratePackEstimates, packKey } from "./fps";
import { buildInstanceInstalledEntries, cacheSelectedInstanceSnapshot, fallbackPackIconDataUrl, getInstanceDisplayLoader, getSelectedInstance, instanceSupportsModdedContent, renderInstanceIconInto, renderInstanceInstalledList, renderInstances, setLibrarySurface } from "./instances";
import { discoverCategoryList, discoverHideInstalled, discoverInstanceIcon, discoverInstanceName, discoverInstanceSubline, discoverKindMods, discoverKindResourcepacks, discoverKindShaderpacks, discoverLoaderLock, discoverLoaderSelect, discoverPageSizeSelect, discoverPagination, discoverPlatformSelect, discoverResults, discoverResultsMeta, discoverSearchInput, discoverSortSelect, discoverVersionLock, discoverVersionSelect, modrinthResultsLabel, modrinthSearchInput, modrinthSearchResults, providerResultsLabel, providerSearchInput, providerSearchResults } from "../ui/elements";
import { formatRelativeTimestamp, humanizeLoader, titleCaseWords } from "../util/format";
import { getInstanceLocalContentSnapshot, normalizeInstalledProjectKey } from "./content";
import { guarded, saveUiPreferences, setView } from "./core";
import { state } from "../state";
import { uiState } from "../uiState";

export const DISCOVER_KIND_SET = new Set<DiscoverKind>(["mods", "resourcepacks", "shaderpacks"]);

export const DISCOVER_PLATFORM_SET = new Set<DiscoverPlatform>(["all", "modrinth", "curseforge"]);

export const DISCOVER_SORT_MODE_SET = new Set<DiscoverSortMode>(["relevance", "downloads", "updated", "name"]);

export const DISCOVER_LOADER_FILTER_SET = new Set<DiscoverLoaderFilter>(["", "vanilla", "fabric", "quilt", "forge", "neoforge"]);

export const DISCOVER_PAGE_SIZE_SET = new Set<number>([20, 30]);

export function normalizeDiscoverKindForInstance(inst: any, nextKind: DiscoverKind): DiscoverKind {
  if (instanceSupportsModdedContent(inst)) return nextKind;
  if (nextKind === "mods" || nextKind === "shaderpacks") return "resourcepacks";
  return nextKind;
}

export const DISCOVER_MOD_CATEGORIES: DiscoverCategoryDef[] = [
  { id: "all", label: "All categories", keywords: [] },
  { id: "adventure", label: "Adventure", keywords: ["adventure", "quest", "explore", "dungeon"] },
  { id: "decoration", label: "Decoration", keywords: ["decorate", "decoration", "furniture", "cosmetic"] },
  { id: "economy", label: "Economy", keywords: ["economy", "currency", "shop", "trade"] },
  { id: "equipment", label: "Equipment", keywords: ["weapon", "armor", "tool", "gear", "equipment"] },
  { id: "food", label: "Food", keywords: ["food", "cook", "hunger", "farmer"] },
  { id: "game-mechanics", label: "Game Mechanics", keywords: ["mechanic", "automation", "redstone", "utility"] },
  { id: "library", label: "Library", keywords: ["api", "library", "lib", "dependency"] },
  { id: "magic", label: "Magic", keywords: ["magic", "spell", "arcane", "mana"] },
  { id: "management", label: "Management", keywords: ["config", "manage", "menu", "admin"] },
  { id: "mobs", label: "Mobs", keywords: ["mob", "entity", "creature", "villager"] },
  { id: "optimization", label: "Optimization", keywords: ["optimize", "optimization", "performance", "fps", "memory"] },
  { id: "social", label: "Social", keywords: ["chat", "social", "friend", "party"] },
  { id: "storage", label: "Storage", keywords: ["storage", "inventory", "backpack", "chest"] },
  { id: "technology", label: "Technology", keywords: ["tech", "factory", "machine", "power"] },
  { id: "transportation", label: "Transportation", keywords: ["travel", "transport", "vehicle", "rail"] },
  { id: "utility", label: "Utility", keywords: ["utility", "tool", "map", "helper"] },
  { id: "world-generation", label: "World Generation", keywords: ["worldgen", "biome", "terrain", "structure"] }
];

export const DISCOVER_RESOURCEPACK_CATEGORIES: DiscoverCategoryDef[] = [
  { id: "all", label: "All categories", keywords: [] },
  { id: "combat", label: "Combat", keywords: ["combat", "pvp", "crosshair", "sword"] },
  { id: "cursed", label: "Cursed", keywords: ["cursed", "weird", "meme"] },
  { id: "decoration", label: "Decoration", keywords: ["decoration", "furniture", "ambient", "aesthetic"] },
  { id: "modded", label: "Modded", keywords: ["modded", "mod support", "compatibility"] },
  { id: "realistic", label: "Realistic", keywords: ["realistic", "realism", "photoreal"] },
  { id: "simplistic", label: "Simplistic", keywords: ["simplistic", "simple", "minimal"] },
  { id: "themed", label: "Themed", keywords: ["theme", "themed", "fantasy", "medieval", "scifi"] },
  { id: "tweaks", label: "Tweaks", keywords: ["tweak", "tweaks", "improvement", "enhanced"] },
  { id: "utility", label: "Utility", keywords: ["utility", "helper", "ui", "readability"] },
  { id: "vanilla-like", label: "Vanilla Like", keywords: ["vanilla like", "vanilla-like", "faithful"] }
];

export const DISCOVER_SHADER_CATEGORIES: DiscoverCategoryDef[] = [
  { id: "all", label: "All categories", keywords: [] },
  { id: "cartoon", label: "Cartoon", keywords: ["cartoon", "stylized", "cel"] },
  { id: "cursed", label: "Cursed", keywords: ["cursed", "weird", "meme"] },
  { id: "fantasy", label: "Fantasy", keywords: ["fantasy", "magical", "dreamy"] },
  { id: "realistic", label: "Realistic", keywords: ["realistic", "realism", "cinematic"] },
  { id: "semi-realistic", label: "Semi Realistic", keywords: ["semi realistic", "semi-realistic"] },
  { id: "vanilla-like", label: "Vanilla Like", keywords: ["vanilla like", "vanilla-like"] },
  { id: "atmosphere", label: "Atmosphere", keywords: ["atmosphere", "fog", "sky"] },
  { id: "bloom", label: "Bloom", keywords: ["bloom", "glow"] },
  { id: "colored-lighting", label: "Colored Lighting", keywords: ["colored lighting", "colored-lighting"] },
  { id: "foliage", label: "Foliage", keywords: ["foliage", "leaves", "grass"] },
  { id: "path-tracing", label: "Path Tracing", keywords: ["path tracing", "path-tracing", "ray tracing"] },
  { id: "pbr", label: "PBR", keywords: ["pbr", "physically based"] },
  { id: "reflections", label: "Reflections", keywords: ["reflection", "reflections"] },
  { id: "shadows", label: "Shadows", keywords: ["shadow", "shadows"] }
];

export const DISCOVER_CATEGORY_SETS: Record<DiscoverKind, DiscoverCategoryDef[]> = {
  mods: DISCOVER_MOD_CATEGORIES,
  resourcepacks: DISCOVER_RESOURCEPACK_CATEGORIES,
  shaderpacks: DISCOVER_SHADER_CATEGORIES
};

export function setDiscoverKind(nextKind: DiscoverKind) {
  uiState.discoverKind = normalizeDiscoverKindForInstance(getSelectedInstance(), nextKind);
  discoverKindMods.classList.toggle("active", uiState.discoverKind === "mods");
  discoverKindResourcepacks.classList.toggle("active", uiState.discoverKind === "resourcepacks");
  discoverKindShaderpacks.classList.toggle("active", uiState.discoverKind === "shaderpacks");
  const categories = DISCOVER_CATEGORY_SETS[uiState.discoverKind] || DISCOVER_MOD_CATEGORIES;
  if (!categories.some((category) => category.id === uiState.discoverCategory)) {
    uiState.discoverCategory = "all";
  }
  renderDiscoverCategories();
}

export function setDiscoverCategory(nextCategory: string) {
  uiState.discoverCategory = nextCategory;
  renderDiscoverCategories();
}

export function renderDiscoverCategories() {
  discoverCategoryList.innerHTML = "";
  const categories = DISCOVER_CATEGORY_SETS[uiState.discoverKind] || DISCOVER_MOD_CATEGORIES;
  for (const category of categories) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `discoverCategoryBtn${uiState.discoverCategory === category.id ? " active" : ""}`;
    btn.textContent = category.label;
    btn.onclick = () => {
      uiState.discoverCategory = category.id;
      saveUiPreferences({ discoverCategory: uiState.discoverCategory });
      resetDiscoverPaging();
      renderDiscoverCategories();
      void renderDiscoverPage();
    };
    discoverCategoryList.appendChild(btn);
  }
}

export async function openDiscoverPage(instance: any, kind: DiscoverKind = uiState.discoverKind) {
  uiState.selectedInstanceId = String(instance?.id || "");
  cacheSelectedInstanceSnapshot(instance);
  setDiscoverKind(kind);
  setLibrarySurface("discover");
  setView("library");
  await renderDiscoverPage();
}

export function matchesDiscoverCategory(item: { title?: string; description?: string; categories?: string[] | null }) {
  if (uiState.discoverCategory === "all") return true;
  const actualCategories = Array.isArray(item.categories)
    ? item.categories.map((value) => String(value || "").trim().toLowerCase()).filter(Boolean)
    : [];
  if (actualCategories.length) {
    return actualCategories.includes(uiState.discoverCategory);
  }
  const category = (DISCOVER_CATEGORY_SETS[uiState.discoverKind] || DISCOVER_MOD_CATEGORIES).find(
    (entry) => entry.id === uiState.discoverCategory
  );
  if (!category) return true;
  const haystack = [item.title, item.description].filter(Boolean).join(" ").toLowerCase();
  return category.keywords.some((keyword) => haystack.includes(keyword));
}

export function inferDiscoverCategories(item: { title?: string; description?: string; categories?: string[] | null }) {
  const categories = DISCOVER_CATEGORY_SETS[uiState.discoverKind] || DISCOVER_MOD_CATEGORIES;
  const actualCategories = Array.isArray(item.categories)
    ? item.categories
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 3)
        .map((id) => categories.find((category) => category.id === id) || { id, label: titleCaseWords(id), keywords: [] })
    : [];
  if (actualCategories.length) return actualCategories;
  const haystack = [item.title, item.description].filter(Boolean).join(" ").toLowerCase();
  return categories
    .filter((category) => category.id !== "all" && category.keywords.some((keyword) => haystack.includes(keyword)))
    .slice(0, 2);
}

export function getAvailableDiscoverPlatforms(kind: DiscoverKind): Array<{ value: DiscoverPlatform; label: string }> {
  if (kind === "mods") {
    return [
      { value: "all", label: "All platforms" },
      { value: "modrinth", label: "Modrinth" },
      { value: "curseforge", label: "CurseForge" }
    ];
  }
  return [{ value: "modrinth", label: "Modrinth" }];
}

export function syncDiscoverPlatformOptions() {
  const options = getAvailableDiscoverPlatforms(uiState.discoverKind);
  if (!options.some((option) => option.value === uiState.discoverPlatform)) {
    uiState.discoverPlatform = options[0]?.value ?? "modrinth";
  }
  discoverPlatformSelect.innerHTML = "";
  for (const option of options) {
    const el = document.createElement("option");
    el.value = option.value;
    el.textContent = option.label;
    discoverPlatformSelect.appendChild(el);
  }
  discoverPlatformSelect.value = uiState.discoverPlatform;
  discoverPlatformSelect.closest(".toolbarSelect")?.setAttribute("data-disabled", options.length <= 1 ? "true" : "false");
  discoverPlatformSelect.disabled = options.length <= 1;
}

export function resetDiscoverPaging() {
  uiState.discoverPage = 1;
}

export function getDiscoverBackendIndex(query: string): "relevance" | "downloads" | "updated" | "name" {
  if (uiState.discoverSortMode === "name") {
    return query ? "relevance" : "downloads";
  }
  return uiState.discoverSortMode;
}

export function renderDiscoverPagination(currentPage: number, totalPages: number) {
  discoverPagination.innerHTML = "";
  if (totalPages <= 1) return;

  const makeButton = (label: string, page: number, active = false, disabled = false) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `discoverPageBtn${active ? " active" : ""}`;
    button.textContent = label;
    button.disabled = disabled;
    button.onclick = () => {
      if (page === uiState.discoverPage || disabled) return;
      uiState.discoverPage = page;
      void renderDiscoverPage();
    };
    return button;
  };

  discoverPagination.appendChild(makeButton("Prev", Math.max(1, currentPage - 1), false, currentPage <= 1));

  const pages = new Set<number>([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  const normalizedPages = Array.from(pages)
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((left, right) => left - right);

  let previousPage = 0;
  for (const page of normalizedPages) {
    if (page - previousPage > 1) {
      const gap = document.createElement("span");
      gap.className = "discoverPageGap";
      gap.textContent = "...";
      discoverPagination.appendChild(gap);
    }
    discoverPagination.appendChild(makeButton(String(page), page, page === currentPage));
    previousPage = page;
  }

  discoverPagination.appendChild(
    makeButton("Next", Math.min(totalPages, currentPage + 1), false, currentPage >= totalPages)
  );
}

export function normalizeDiscoverDuplicateKey(hit: { title?: string }) {
  return String(hit.title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getDiscoverProviderLabel(source: string | null | undefined) {
  return String(source || "").toLowerCase() === "curseforge" ? "CurseForge" : "Modrinth";
}

export function scoreDiscoverHit(hit: any, query: string) {
  const q = query.toLowerCase().trim();
  const title = String(hit?.title || "").toLowerCase();
  const desc = String(hit?.description || "").toLowerCase();
  let score = 0;
  if (q) {
    if (title === q) score += 1200;
    if (title.startsWith(q)) score += 500;
    if (title.includes(q)) score += 240;
    if (desc.includes(q)) score += 60;
  }
  score += Math.min(Number(hit?.follows || 0), 1_000_000) / 10;
  score += Math.min(Number(hit?.downloads || 0), 50_000_000) / 100_000;
  if (hit?.installed) score += 90;
  if (String(hit?.source || "").toLowerCase() === "modrinth") score += 12;
  return score;
}

export function mergeDiscoverHits(hits: any[], query: string) {
  const merged = new Map<string, any>();
  for (const hit of hits) {
    const key = normalizeDiscoverDuplicateKey(hit) || `${String(hit?.source || "unknown")}::${String(hit?.projectId || "")}`;
    const current = merged.get(key);
    if (!current || scoreDiscoverHit(hit, query) > scoreDiscoverHit(current, query)) {
      merged.set(key, hit);
    }
  }
  return Array.from(merged.values());
}

export function buildInstalledDiscoverIndex(
  entries: Array<{ kind: "mods" | "resourcepacks" | "shaderpacks"; title: string; source: string | null; projectId?: string | null }>,
  kind: DiscoverKind
): InstalledDiscoverIndex {
  const targetKind = kind === "mods" ? "mods" : kind === "shaderpacks" ? "shaderpacks" : "resourcepacks";
  const filtered = entries.filter((entry) => entry.kind === targetKind);
  return {
    titleKeys: new Set(filtered.map((entry) => normalizeInstalledProjectKey(entry.title)).filter(Boolean)),
    providerProjectIds: new Set(
      filtered
        .map((entry) => {
          const source = String(entry.source || "").trim().toLowerCase();
          const projectId = String(entry.projectId || "").trim();
          if (!source || !projectId) return "";
          return `${source}:${projectId}`;
        })
        .filter(Boolean)
    )
  };
}

export function renderDiscoverLockCard(
  target: HTMLElement,
  label: string,
  value: string,
  locked: boolean,
  onToggle: () => void
) {
  target.innerHTML = "";
  const valueChip = document.createElement("div");
  valueChip.className = "discoverLockValue";
  valueChip.textContent = value || "Any";
  // Only explain the filter once it's unlocked, when results may not fit the instance.
  const help = document.createElement("div");
  help.className = "discoverLockHelp";
  help.textContent = "Unlocked: results may not work with this instance.";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn";
  button.textContent = locked ? `Unlock ${label.toLowerCase()}` : `Lock ${label.toLowerCase()}`;
  button.onclick = onToggle;
  target.append(valueChip);
  if (!locked) target.append(help);
  target.append(button);
}

export async function renderDiscoverPage() {
  const inst = getSelectedInstance();
  if (!inst) {
    setLibrarySurface("library");
    setView("library");
    return;
  }
  const supportsModdedContent = instanceSupportsModdedContent(inst);
  if (!supportsModdedContent && (uiState.discoverKind === "mods" || uiState.discoverKind === "shaderpacks")) {
    setDiscoverKind("resourcepacks");
  }
  discoverKindMods.style.display = supportsModdedContent ? "" : "none";
  discoverKindShaderpacks.style.display = supportsModdedContent ? "" : "none";

  if (!discoverVersionSelect.options.length) {
    const versions = (state.versions ?? []).filter((entry: any) => String(entry?.id || "").trim());
    for (const version of versions) {
      const opt = document.createElement("option");
      opt.value = String(version.id || "");
      opt.textContent = String(version.id || "");
      discoverVersionSelect.appendChild(opt);
    }
  }
  const preferredVersion = uiState.discoverVersionFilter || String(inst.mcVersion || "");
  discoverVersionSelect.value = preferredVersion;
  if (!discoverVersionSelect.value) discoverVersionSelect.value = String(inst.mcVersion || "");
  if (!discoverVersionSelect.value && discoverVersionSelect.options.length) {
    discoverVersionSelect.value = String(discoverVersionSelect.options[0]?.value || "");
  }
  uiState.discoverVersionFilter = String(discoverVersionSelect.value || "");
  const preferredLoader = (uiState.discoverLoaderFilter || String(inst.loader || "fabric")) as DiscoverLoaderFilter;
  discoverLoaderSelect.value = preferredLoader;
  if (!discoverLoaderSelect.value) discoverLoaderSelect.value = String(inst.loader || "fabric");
  uiState.discoverLoaderFilter = DISCOVER_LOADER_FILTER_SET.has(discoverLoaderSelect.value as DiscoverLoaderFilter)
    ? (discoverLoaderSelect.value as DiscoverLoaderFilter)
    : "";
  discoverHideInstalled.checked = uiState.discoverHideInstalledState;
  syncDiscoverPlatformOptions();
  discoverSortSelect.value = uiState.discoverSortMode;
  discoverPageSizeSelect.value = String(uiState.discoverPageSize);
  discoverVersionSelect.style.display = uiState.discoverVersionLocked ? "none" : "";
  discoverLoaderSelect.style.display = uiState.discoverLoaderLocked ? "none" : "";
  renderDiscoverCategories();

  const iconData = await backend.instancesGetIcon(inst.id).catch(() => null);
  renderInstanceIconInto(discoverInstanceIcon, inst, iconData);
  discoverInstanceName.textContent = inst.name || "Instance";
  discoverInstanceSubline.textContent = `${humanizeLoader(getInstanceDisplayLoader(inst))} ${inst.mcVersion || "unknown"}`;

  renderDiscoverLockCard(
    discoverVersionLock,
    "Game version",
    uiState.discoverVersionLocked ? String(inst.mcVersion || "unknown") : String(discoverVersionSelect.value || "Any"),
    uiState.discoverVersionLocked,
    () => {
      uiState.discoverVersionLocked = !uiState.discoverVersionLocked;
      saveUiPreferences({ discoverVersionLocked: uiState.discoverVersionLocked });
      discoverVersionSelect.style.display = uiState.discoverVersionLocked ? "none" : "";
      void renderDiscoverPage();
    }
  );
  renderDiscoverLockCard(
    discoverLoaderLock,
    "Loader",
    uiState.discoverLoaderLocked ? humanizeLoader(getInstanceDisplayLoader(inst)) : humanizeLoader(discoverLoaderSelect.value || "vanilla"),
    uiState.discoverLoaderLocked,
    () => {
      uiState.discoverLoaderLocked = !uiState.discoverLoaderLocked;
      saveUiPreferences({ discoverLoaderLocked: uiState.discoverLoaderLocked });
      discoverLoaderSelect.style.display = uiState.discoverLoaderLocked ? "none" : "";
      void renderDiscoverPage();
    }
  );

  const q = String(discoverSearchInput.value || "").trim();
  discoverResultsMeta.textContent = "Searching Fishbattery-supported content sources…";
  discoverResults.innerHTML = '<div class="muted" style="font-size:12px">Searching…</div>';
  discoverPagination.innerHTML = "";
  const installedSnapshot = await getInstanceLocalContentSnapshot(inst.id).catch(() => null);
  const installedEntries = installedSnapshot ? buildInstanceInstalledEntries(installedSnapshot) : [];
  const installedIndex = buildInstalledDiscoverIndex(installedEntries as any, uiState.discoverKind);

  const resolvedVersion = uiState.discoverVersionLocked ? String(inst.mcVersion || "") : String(discoverVersionSelect.value || "");
  const resolvedLoader = (uiState.discoverLoaderLocked ? String(inst.loader || "fabric") : String(discoverLoaderSelect.value || "fabric")) as any;
  const pageOffset = Math.max(0, (uiState.discoverPage - 1) * uiState.discoverPageSize);
  const backendIndex = getDiscoverBackendIndex(q);

  let hits: any[] = [];
  let totalHits = 0;
  let providerWarning = "";
  if (uiState.discoverKind === "mods" && uiState.discoverPlatform === "all") {
    const aggregateBatchSize = Math.min(uiState.discoverPageSize * 2, 60);
    const [modrinthData, curseforgeData] = await Promise.all([
      backend
        .modrinthModsSearch(
          inst.id,
          q,
          resolvedVersion,
          resolvedLoader,
          aggregateBatchSize,
          pageOffset,
          backendIndex,
          uiState.discoverCategory
        )
        .catch(() => ({ hits: [], totalHits: 0 })),
      backend
        .curseforgeModsSearch(
          inst.id,
          q,
          resolvedVersion,
          resolvedLoader,
          aggregateBatchSize,
          pageOffset,
          uiState.discoverCategory
        )
        .catch((err: any) => {
          providerWarning = String(err?.message || err || "");
          return { hits: [], totalHits: 0 };
        })
    ]);
    hits = mergeDiscoverHits(
      [
        ...(Array.isArray(modrinthData?.hits) ? modrinthData.hits : []).map((hit: any) => ({ ...hit, source: "modrinth" })),
        ...(Array.isArray(curseforgeData?.hits) ? curseforgeData.hits : []).map((hit: any) => ({ ...hit, source: "curseforge" }))
      ],
      q
    );
    totalHits = Number(modrinthData?.totalHits || 0) + Number(curseforgeData?.totalHits || 0);
  } else if (uiState.discoverKind === "mods" && uiState.discoverPlatform === "curseforge") {
    try {
      const data = await backend.curseforgeModsSearch(
        inst.id,
        q,
        resolvedVersion,
        resolvedLoader,
        uiState.discoverPageSize,
        pageOffset,
        uiState.discoverCategory
      );
      hits = Array.isArray(data?.hits) ? data.hits.map((hit: any) => ({ ...hit, source: "curseforge" })) : [];
      totalHits = Number(data?.totalHits || hits.length || 0);
    } catch (err: any) {
      providerWarning = String(err?.message || err || "");
      hits = [];
      totalHits = 0;
    }
  } else if (uiState.discoverKind === "mods") {
    const data = await backend.modrinthModsSearch(
      inst.id,
      q,
      resolvedVersion,
      resolvedLoader,
      uiState.discoverPageSize,
      pageOffset,
      backendIndex,
      uiState.discoverCategory
    );
    hits = Array.isArray(data?.hits) ? data.hits.map((hit: any) => ({ ...hit, source: "modrinth" })) : [];
    totalHits = Number(data?.totalHits || hits.length || 0);
  } else {
    const data = await backend.modrinthContentSearch(
      inst.id,
      uiState.discoverKind === "shaderpacks" ? "shaderpack" : "resourcepack",
      q,
      resolvedVersion,
      uiState.discoverPageSize,
      pageOffset,
      backendIndex,
      uiState.discoverCategory
    );
    hits = Array.isArray(data?.hits) ? data.hits.map((hit: any) => ({ ...hit, source: "modrinth" })) : [];
    totalHits = Number(data?.totalHits || hits.length || 0);
  }

  let visibleHits = hits.filter((hit) => matchesDiscoverCategory(hit));
  visibleHits = visibleHits.map((hit) => {
    const titleKey = normalizeInstalledProjectKey(hit.title || "");
    const providerProjectId = `${String(hit.source || "").toLowerCase()}:${String(hit.projectId || "").trim()}`;
    return {
      ...hit,
      installed:
        !!hit.installed ||
        installedIndex.providerProjectIds.has(providerProjectId) ||
        installedIndex.titleKeys.has(titleKey)
    };
  });
  if (uiState.discoverHideInstalledState) {
    visibleHits = visibleHits.filter((hit) => !hit.installed);
  }
  visibleHits.sort((left, right) => {
    if (uiState.discoverSortMode === "downloads") return Number(right.downloads || 0) - Number(left.downloads || 0);
    if (uiState.discoverSortMode === "updated") {
      return new Date(String(right.dateModified || 0)).getTime() - new Date(String(left.dateModified || 0)).getTime();
    }
    if (uiState.discoverSortMode === "name") {
      return String(left.title || "").localeCompare(String(right.title || ""), undefined, { sensitivity: "base", numeric: true });
    }
    return Number(right.follows || 0) - Number(left.follows || 0);
  });
  if (uiState.discoverPlatform === "all") {
    visibleHits = visibleHits.slice(0, uiState.discoverPageSize);
  }

  const totalPages = Math.max(1, Math.ceil(Math.max(totalHits, 0) / uiState.discoverPageSize));
  if (uiState.discoverPage > totalPages) {
    uiState.discoverPage = totalPages;
    void renderDiscoverPage();
    return;
  }
  const firstVisible = totalHits ? pageOffset + 1 : 0;
  const lastVisible = totalHits ? Math.min(pageOffset + visibleHits.length, totalHits) : 0;
  const hiddenInstalledNote =
    uiState.discoverHideInstalledState && hits.length !== visibleHits.length
      ? ` · ${visibleHits.length} visible after hiding installed`
      : "";
  discoverResultsMeta.textContent =
    `${totalHits.toLocaleString()} result${totalHits === 1 ? "" : "s"} · Showing ${firstVisible.toLocaleString()}-${lastVisible.toLocaleString()}` +
    ` · Page ${uiState.discoverPage} of ${totalPages}` +
    `${uiState.discoverPlatform === "all" ? "" : ` · ${getDiscoverProviderLabel(uiState.discoverPlatform)}`}` +
    `${uiState.discoverKind === "mods" ? ` · ${humanizeLoader(resolvedLoader)}` : ""}` +
    `${resolvedVersion ? ` · ${resolvedVersion}` : ""}` +
    hiddenInstalledNote;
  discoverResults.innerHTML = "";
  renderDiscoverPagination(uiState.discoverPage, totalPages);
  if (!visibleHits.length) {
    const reason = providerWarning
      ? `<p>${providerWarning}</p>`
      : "<p>Try a broader search, unlock compatibility filters, or switch category.</p>";
    discoverResults.innerHTML = `<div class="emptyInstances"><strong>No content matched</strong>${reason}</div>`;
    return;
  }

  for (const hit of visibleHits) {
    const row = document.createElement("div");
    row.className = "discoverResultRow";

    const thumb = document.createElement("div");
    thumb.className = "instanceInstalledThumb";
    renderInstanceIconInto(thumb, { name: hit.title || "Project", libraryType: "modpack" }, hit.iconUrl || null);

    const meta = document.createElement("div");
    meta.className = "discoverResultMeta";

    const titleRow = document.createElement("div");
    titleRow.className = "discoverResultTitleRow";
    const title = document.createElement("strong");
    title.textContent = hit.title || "Unknown content";
    titleRow.append(title);

    const desc = document.createElement("div");
    desc.className = "instanceInstalledDescription";
    desc.textContent = hit.description || "No description.";

    const tagRow = document.createElement("div");
    tagRow.className = "discoverTags";
      const inferredCategories = inferDiscoverCategories(hit);
    for (const category of inferredCategories) {
      const chip = document.createElement("span");
      chip.className = "discoverTag";
      chip.textContent = category.label;
      tagRow.appendChild(chip);
    }

    const sub = document.createElement("div");
    sub.className = "instanceInstalledSubline";
    const bits = [
      getDiscoverProviderLabel(hit.source),
      hit.author ? `by ${hit.author}` : null,
      `${Number(hit.downloads || 0).toLocaleString()} downloads`,
      `${Number(hit.follows || 0).toLocaleString()} follows`,
      hit.dateModified ? formatRelativeTimestamp(new Date(String(hit.dateModified)).getTime()) : null
    ].filter(Boolean);
    sub.textContent = bits.join(" · ");

    meta.append(titleRow, desc);
    if (tagRow.childElementCount) meta.appendChild(tagRow);
    meta.appendChild(sub);

    const actions = document.createElement("div");
    actions.className = "discoverResultActions";

    const install = document.createElement("button");
    install.className = hit.installed ? "btn discoverInstalledBtn" : "btn btnPrimary";
    install.textContent = hit.installed ? "Installed" : "Install";
    install.disabled = !!hit.installed;
    install.onclick = () =>
      void guarded(async () => {
        install.disabled = true;
        install.textContent = "Installing…";
        if (uiState.discoverKind === "mods" && String(hit.source || "").toLowerCase() === "curseforge") {
          await backend.curseforgeModsInstall(inst.id, hit.projectId, hit.latestVersionId || undefined);
        } else if (uiState.discoverKind === "mods") {
          await backend.modrinthModsInstall(inst.id, hit.projectId, hit.latestVersionId || undefined);
        } else {
          await backend.modrinthContentInstall(
            inst.id,
            uiState.discoverKind === "shaderpacks" ? "shaderpack" : "resourcepack",
            hit.projectId,
            hit.latestVersionId || undefined
          );
        }
        await renderDiscoverPage();
        await renderInstanceInstalledList(inst.id);
        await renderInstances();
      });

    actions.appendChild(install);
    row.append(thumb, meta, actions);
    discoverResults.appendChild(row);
  }
}

// Run modrinth search.
export async function runModrinthSearch() {
  const q = String(modrinthSearchInput.value || "").trim();
  const isPopular = !q;
  modrinthResultsLabel.textContent = isPopular ? "Popular modpacks" : `Search results for "${q}"`;
  modrinthSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Searching...</div>';
  const data = await backend.modrinthPacksSearch(q, 24);
  const hits = data?.hits ?? [];
  if (!hits.length) {
    modrinthSearchResults.innerHTML = '<div class="muted" style="font-size:12px">No packs found.</div>';
    return;
  }

  modrinthSearchResults.innerHTML = "";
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
    title.textContent = h.title;
    left.appendChild(title);

    const desc = document.createElement("div");
    desc.className = "setHelp";
    desc.textContent = h.description || "No description.";
    left.appendChild(desc);

    const meta = document.createElement("div");
    meta.className = "setHelp";
    const mc = h.mcVersion || "unknown MC";
    const loader = h.loader || "unknown loader";
    meta.textContent = `MC ${mc} | ${loader}`;
    meta.dataset.fpsAnchor = "";
    left.appendChild(meta);
    if (h.projectId) row.dataset.fpsPack = packKey("modrinth", String(h.projectId));

    row.appendChild(left);

    const btn = document.createElement("button");
    btn.className = "btn";
    const selected = uiState.selectedModrinthPack?.projectId === h.projectId;
    btn.textContent = selected ? "Active" : "Choose";
    btn.dataset.projectId = String(h.projectId);
    btn.onclick = () => {
      uiState.selectedModrinthPack = {
        projectId: h.projectId,
        title: h.title,
        latestVersionId: h.latestVersionId,
        iconUrl: h.iconUrl
      };
      // Only the buttons change; searching again would reload every icon and lose the scroll position.
      modrinthSearchResults.querySelectorAll<HTMLButtonElement>("button[data-project-id]").forEach((other) => {
        other.textContent = other.dataset.projectId === String(h.projectId) ? "Active" : "Choose";
      });
    };
    row.appendChild(btn);

    modrinthSearchResults.appendChild(row);
  }
  void decoratePackEstimates(modrinthSearchResults);
}

// Run provider search.
export async function runProviderSearch() {
  const provider =
    uiState.createSource === "curseforge" || uiState.createSource === "technic" || uiState.createSource === "atlauncher" || uiState.createSource === "ftb"
      ? uiState.createSource
      : "curseforge";
  const q = String(providerSearchInput.value || "").trim();
  const isPopular = !q;
  providerResultsLabel.textContent = isPopular ? "Popular packs" : `Search results for "${q}"`;
  providerSearchResults.innerHTML = '<div class="muted" style="font-size:12px">Searching...</div>';

  let data: { hits?: Array<any> } = { hits: [] };
  try {
    data = await backend.providerPacksSearch(provider, q, 24);
  } catch (err: any) {
    providerSearchResults.innerHTML = "";
    const msg = document.createElement("div");
    msg.className = "muted";
    msg.style.fontSize = "12px";
    const rawError = String(err?.message ?? err ?? "Provider search failed.");
    // CurseForge goes through the Fishbattery API proxy; a 5xx or missing API address means
    // the service is unavailable rather than anything the player can fix.
    const lowerError = rawError.toLowerCase();
    const curseforgeUnavailable =
      provider === "curseforge" &&
      (/\b(502|503|504)\b/.test(rawError) || lowerError.includes("curseforge is not reachable"));
    msg.textContent = curseforgeUnavailable
      ? "CurseForge is unavailable right now. Please try again in a few minutes."
      : rawError;
    providerSearchResults.appendChild(msg);
    appendLog(`[provider-search] ${rawError}`);
    return;
  }

  const hits = data?.hits ?? [];
  if (!hits.length) {
    providerSearchResults.innerHTML = '<div class="muted" style="font-size:12px">No packs found.</div>';
    return;
  }

  providerSearchResults.innerHTML = "";
  for (const h of hits) {
    const row = document.createElement("div");
    row.className = "modrinthResult";

    const img = document.createElement("img");
    const fallback = fallbackPackIconDataUrl(h.name, "blue");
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
    title.textContent = h.name;
    left.appendChild(title);

    const desc = document.createElement("div");
    desc.className = "setHelp";
    desc.textContent = h.description || "No description.";
    left.appendChild(desc);

    const meta = document.createElement("div");
    meta.className = "setHelp";
    meta.textContent = `MC ${h.mcVersion} | ${h.loader}`;
    meta.dataset.fpsAnchor = "";
    left.appendChild(meta);
    if (provider === "curseforge" && h.id) row.dataset.fpsPack = packKey("curseforge", String(h.id).replace(/^cf-/, ""));

    if (Array.isArray(h.tags) && h.tags.length) {
      const tags = document.createElement("div");
      tags.className = "setHelp";
      tags.textContent = `Tags: ${h.tags.slice(0, 4).join(" | ")}`;
      left.appendChild(tags);
    }

    row.appendChild(left);

    const btn = document.createElement("button");
    btn.className = "btn";
    const selected = uiState.selectedProviderPack?.id === h.id;
    btn.textContent = selected ? "Active" : "Choose";
    btn.dataset.packId = String(h.id);
    btn.onclick = () => {
      uiState.selectedProviderPack = { id: h.id, name: h.name, iconUrl: h.iconUrl || null };
      providerSearchResults.querySelectorAll<HTMLButtonElement>("button[data-pack-id]").forEach((other) => {
        other.textContent = other.dataset.packId === String(h.id) ? "Active" : "Choose";
      });
    };
    row.appendChild(btn);

    providerSearchResults.appendChild(row);
  }
  void decoratePackEstimates(providerSearchResults);
}
