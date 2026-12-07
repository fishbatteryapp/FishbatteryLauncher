// Shared types for the launcher UI.
import { ThemeId } from "./ui/theme";

export type Skinview3dModule = typeof import("skinview3d");

export type InstanceSortMode = "recent" | "name" | "version" | "loader";

export type InstanceGroupMode = "type" | "source" | "loader" | "version" | "sync" | "none";

export type InstanceFilterMode = "all" | "custom" | "modpack" | "imported" | "synced" | "local-only";

export type CreateFlowStage = "select" | "details";

export type LibrarySurface = "library" | "instance" | "discover";

export type InstancePageTab = "content" | "worlds" | "performance" | "logs";

export type InstanceContentFilter = "all" | "mods" | "resourcepacks" | "shaderpacks" | "updates";

export type InstanceWorldsFilter = "all" | "singleplayer" | "servers";

export type LogFilterMode = "all" | "info" | "warn" | "error" | "debug";

export type DiscoverKind = "mods" | "resourcepacks" | "shaderpacks";

export type DiscoverPlatform = "all" | "modrinth" | "curseforge";

export type DiscoverSortMode = "relevance" | "downloads" | "updated" | "name";

export type DiscoverLoaderFilter = "" | "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";

export type HomeUsageEntry = {
  id: string;
  label: string;
  subtitle?: string;
  imageUrl?: string | null;
  sourceLabel?: string;
  count: number;
  lastUsedAt: number;
};

export type InstanceContentUpdateState = {
  status: "idle" | "checking" | "ready" | "error";
  items: any[];
  updateableCount: number;
  checkedAt?: number;
  error?: string;
};

export type SettingsTabId = "general" | "theme" | "install" | "window" | "java" | "hooks" | "profile";

export type ModalTabId = "general" | "installed" | "discover";

// Launch/game log, one timeline for all instances. Each entry remembers its instance (null for
// launcher-wide messages) so the Logs tab shows only the open instance's game output.
export type LaunchLogEntry = { instanceId: string | null; line: string };

export type UpdaterUiState = {
  status: "idle" | "checking" | "update-available" | "up-to-date" | "downloading" | "downloaded" | "error";
  currentVersion: string;
  latestVersion?: string;
  progressPercent?: number;
  message?: string;
  updatedAt: number;
};

export type CloudSyncUiState = {
  lastSyncedAt: number | null;
  lastStatus: "idle" | "up-to-date" | "pushed" | "pulled" | "conflict" | "error";
  lastError: string | null;
  lastRemoteRevision: number | null;
};

export type CloudWorldSyncSummaryUi = {
  previousVersionsPerWorld?: number;
  versionsStorageBytes?: number;
  currentPlan: "free" | "premium";
  subscriptionTier: "free" | "premium" | "founder";
  planLabel: "Free" | "Premium";
  syncedWorldCountUsed: number;
  syncedWorldCountLimit: number;
  storageUsedBytes: number;
  storageLimitBytes: number;
  perWorldSizeLimitBytes: number;
  uploadsBlocked: boolean;
  uploadsBlockedReason: string | null;
  upsellCopy: string;
};

export type CloudWorldSyncItemUi = {
  id: string;
  instanceId: string;
  worldId: string;
  worldName: string;
  objectKey: string;
  compressedSizeBytes: number;
  etag: string | null;
  createdAt: number;
  updatedAt: number;
  lastSyncedAt: number;
};

export type CloudWorldSyncUiState = {
  configured: boolean;
  loading: boolean;
  error: string | null;
  summary: CloudWorldSyncSummaryUi;
  items: CloudWorldSyncItemUi[];
};

export type PlayitTunnelUi = {
  id: string;
  name: string | null;
  tunnelType: string | null;
  portType: string | null;
  portCount: number;
  active: boolean;
  createdAt: string | null;
  localIp: string | null;
  localPort: string | number | null;
  assignedDomain: string | null;
  publicPort: number | null;
  joinAddress: string | null;
  allocationStatus: string | null;
  allocated: boolean;
  region: string | null;
  disabledReason: string | null;
};

export type PlayitUiState = {
  linked: boolean;
  agentType: string;
  linkedAt: number | null;
  preferredRegion: string | null;
  autoTunnelEnabled: boolean;
  agentRunning: boolean;
  activeTunnels: PlayitTunnelUi[];
  hasSecretKey: boolean;
  lastError: string | null;
};

export type SponsoredBanner = {
  id?: string;
  title: string;
  body: string;
  cta: string;
  media: string;
  partner?: string;
  imageUrl?: string | null;
  mediaBg?: string | null;
  embedUrl?: string | null;
  impressionUrl?: string | null;
  clickUrl?: string | null;
  link: string;
};

export type SponsoredFeedAd = {
  id?: string;
  active?: boolean;
  placements?: string[];
  partner?: string;
  title?: string;
  body?: string;
  cta?: string;
  media?: string;
  imageUrl?: string;
  mediaBg?: string;
  embedUrl?: string;
  impressionUrl?: string;
  clickUrl?: string;
  link?: string;
};

export type MojangDefaultSkin = {
  key: string;
  name: string;
  variant: "CLASSIC" | "SLIM";
  sourceUrl: string;
};

export type SkinUiSelectionState = {
  mode: "saved" | "default";
  defaultKey?: string;
  defaultSkinIds?: Record<string, string>;
  activeSavedId?: string;
};

export type SavedSkinEntry = {
  id: string;
  name: string;
  variant: "CLASSIC" | "SLIM";
  dataUrl: string;
  createdAt: number;
};

// ---------------- Settings ----------------
export type AppSettings = {
  theme: ThemeId;
  blur: boolean; // maps to :root[data-glass="1"]
  accentColor: string;
  surfaceAlpha: number;
  cornerRadius: number;
  borderThickness: number;
  // "auto" scales the interface with the window size; a number is a fixed scale in percent.
  uiScale: "auto" | number;
  // Bumped when a redesign changes defaults, so settings saved under the old defaults migrate once.
  designVersion: number;
  pixelFont: boolean;
  customBackgroundDataUrl: string;
  updateChannel: "stable" | "beta";
  showSnapshots: boolean;
  autoUpdateMods: boolean;
  defaultMemoryMb: number;
  fullscreen: boolean;
  winW: number;
  winH: number;
  jvmArgs: string;
  preLaunch: string;
  postExit: string;
  settingsUpdatedAt: number;
  cloudSyncEnabled: boolean;
  cloudSyncAuto: boolean;
  cloudSyncConflictPolicy: "ask" | "newer-wins" | "prefer-local" | "prefer-cloud";
  adsConsent: "unknown" | "granted" | "denied";
  usageStats: boolean;
  // "Share FPS from modpacks": asked on the first-start screen, off until the player says yes.
  fpsSharing: "unknown" | "granted" | "denied";
  librarySortMode: "recent" | "name" | "version" | "loader";
  libraryGroupMode: "type" | "source" | "loader" | "version" | "sync" | "none";
  libraryFilterMode: "all" | "custom" | "modpack" | "imported" | "synced" | "local-only";
  instanceContentFilter: "all" | "mods" | "resourcepacks" | "shaderpacks" | "updates";
  instanceWorldsFilter: "all" | "singleplayer" | "servers";
  logFilterMode: "all" | "info" | "warn" | "error" | "debug";
  discoverKind: "mods" | "resourcepacks" | "shaderpacks";
  discoverPlatform: "all" | "modrinth" | "curseforge";
  discoverSortMode: "relevance" | "downloads" | "updated" | "name";
  discoverCategory: string;
  discoverHideInstalled: boolean;
  discoverVersionLocked: boolean;
  discoverLoaderLocked: boolean;
  discoverVersionFilter: string;
  discoverLoaderFilter: "" | "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";
  discoverPageSize: number;
};

export type DerivedInstanceType = "custom" | "modpack" | "imported";

export type DiscoverCategoryDef = { id: string; label: string; keywords: string[] };

export type InstalledDiscoverIndex = {
  titleKeys: Set<string>;
  providerProjectIds: Set<string>;
};

export type LauncherAuthFormResult =
  | {
      action: "credentials";
      mode: "login" | "register";
      email: string;
      password: string;
      displayName?: string;
    }
  | {
      action: "google";
    }
  | null;

export type LauncherProfileFormResult = {
  displayName: string;
  avatarUrl: string | null;
} | null;

export type RunningSnapshot = {
  count: number;
  byId: Map<string, boolean>;
};

export type InstanceLaunchVisualState = "idle" | "launching" | "running";
