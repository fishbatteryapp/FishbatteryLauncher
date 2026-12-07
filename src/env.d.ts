export {};

declare global {
  interface Window {
    api: {
      versionsList: () => Promise<any>;
      windowMinimize: () => Promise<boolean>;
      windowToggleMaximize: () => Promise<boolean>;
      windowIsMaximized: () => Promise<boolean>;
      windowIsFullscreen: () => Promise<boolean>;
      windowDragRestore: (cursorX: number, cursorY: number, anchorRatio: number) => Promise<boolean>;
      windowDragMove: (cursorX: number, cursorY: number, anchorRatio: number) => Promise<boolean>;
      windowDragEnd: (cursorY: number) => Promise<boolean>;
      windowToggleFullscreen: () => Promise<boolean>;
      windowSetFullscreen: (enabled: boolean) => Promise<boolean>;
      windowSetSize: (width: number, height: number) => Promise<boolean>;
      windowClose: () => Promise<boolean>;
      windowShow: () => Promise<boolean>;
      externalOpen: (url: string) => Promise<boolean>;
      capesListOfficial: (accountId: string, forceRefresh?: boolean) => Promise<{
        accountId: string;
        username: string;
        skinUrl: string | null;
        skinDataUrl: string | null;
        skins: Array<{
          id: string;
          url: string;
          variant: "CLASSIC" | "SLIM";
          alias: string | null;
          state: string;
          active: boolean;
          previewDataUrl: string | null;
        }>;
        activeSkinId: string | null;
        activeCapeId: string | null;
        capes: Array<{
          id: string;
          name: string;
          url: string;
          previewDataUrl: string | null;
          state: string;
          active: boolean;
        }>;
      }>;
      capesSetOfficialActive: (accountId: string, capeId: string | null) => Promise<{
        accountId: string;
        username: string;
        skinUrl: string | null;
        skinDataUrl: string | null;
        skins: Array<{
          id: string;
          url: string;
          variant: "CLASSIC" | "SLIM";
          alias: string | null;
          state: string;
          active: boolean;
          previewDataUrl: string | null;
        }>;
        activeSkinId: string | null;
        activeCapeId: string | null;
        capes: Array<{
          id: string;
          name: string;
          url: string;
          previewDataUrl: string | null;
          state: string;
          active: boolean;
        }>;
      }>;
      skinsSetOfficialActive: (accountId: string, skinId: string) => Promise<{
        accountId: string;
        username: string;
        skinUrl: string | null;
        skinDataUrl: string | null;
        skins: Array<{
          id: string;
          url: string;
          variant: "CLASSIC" | "SLIM";
          alias: string | null;
          state: string;
          active: boolean;
          previewDataUrl: string | null;
        }>;
        activeSkinId: string | null;
        activeCapeId: string | null;
        capes: Array<{
          id: string;
          name: string;
          url: string;
          previewDataUrl: string | null;
          state: string;
          active: boolean;
        }>;
      }>;
      skinsUploadOfficial: (
        accountId: string,
        imageDataUrl: string,
        variant?: "CLASSIC" | "SLIM"
      ) => Promise<{
        accountId: string;
        username: string;
        skinUrl: string | null;
        skinDataUrl: string | null;
        skins: Array<{
          id: string;
          url: string;
          variant: "CLASSIC" | "SLIM";
          alias: string | null;
          state: string;
          active: boolean;
          previewDataUrl: string | null;
        }>;
        activeSkinId: string | null;
        activeCapeId: string | null;
        capes: Array<{
          id: string;
          name: string;
          url: string;
          previewDataUrl: string | null;
          state: string;
          active: boolean;
        }>;
      }>;
      capesListLocal: () => Promise<{
        roots: string[];
        items: Array<{
          id: string;
          name: string;
          tier: "free" | "premium" | "founder" | "referral" | "beta";
          accountId?: string | null;
          source?: string | null;
          fileName: string;
          fullPath: string;
          previewDataUrl: string;
          downloadUrl?: string | null;
          fileDataUrl?: string | null;
        }>;
      }>;
      capesGetLocalSelection: (accountId: string) => Promise<{
        accountId: string;
        capeId: string | null;
      }>;
      capesSetLocalSelection: (accountId: string, capeId: string | null) => Promise<{
        accountId: string;
        capeId: string | null;
      }>;
      capesUploadLocalCustom: (accountId: string, imageDataUrl: string) => Promise<{
        roots: string[];
        items: Array<{
          id: string;
          name: string;
          tier: "free" | "premium" | "founder" | "referral" | "beta";
          accountId?: string | null;
          source?: string | null;
          fileName: string;
          fullPath: string;
          previewDataUrl: string;
        }>;
      }>;
      windowSetTitleBarTheme: (color: string, symbolColor: string) => Promise<boolean>;

      accountsList: () => Promise<any>;
      accountsGetAvatar: (id: string, refresh?: boolean) => Promise<string | null>;
      accountsAdd: () => Promise<any>;
      accountsSetActive: (id: string | null) => Promise<any>;
      accountsRemove: (id: string) => Promise<any>;
      launcherAccountGetState: () => Promise<{
        configured: boolean;
        signedIn: boolean;
        activeAccountId: string | null;
        activeAccount: {
          id: string;
          email: string;
          displayName: string;
          avatarUrl?: string | null;
          subscriptionTier?: string | null;
        } | null;
        accounts: Array<{
          id: string;
          email: string;
          displayName: string;
          avatarUrl?: string | null;
          subscriptionTier?: string | null;
        }>;
        updatedAt: number | null;
        error: string | null;
      }>;
      launcherAccountRegister: (email: string, password: string, displayName?: string) => Promise<{
        configured: boolean;
        signedIn: boolean;
        activeAccountId: string | null;
        activeAccount: any;
        accounts: any[];
        updatedAt: number | null;
        error: string | null;
      }>;
      launcherAccountLogin: (
        email: string,
        password: string
      ) => Promise<
        | {
            requiresTwoFactor: false;
            state: {
              configured: boolean;
              signedIn: boolean;
              activeAccountId: string | null;
              activeAccount: any;
              accounts: any[];
              updatedAt: number | null;
              error: string | null;
            };
          }
        | {
            requiresTwoFactor: true;
            challengeToken: string;
          }
      >;
      launcherAccountLogin2fa: (challengeToken: string, code: string) => Promise<{
        configured: boolean;
        signedIn: boolean;
        activeAccountId: string | null;
        activeAccount: any;
        accounts: any[];
        updatedAt: number | null;
        error: string | null;
      }>;
      launcherAccountGoogleLogin: () => Promise<
        | {
            requiresTwoFactor: false;
            state: {
              configured: boolean;
              signedIn: boolean;
              activeAccountId: string | null;
              activeAccount: any;
              accounts: any[];
              updatedAt: number | null;
              error: string | null;
            };
          }
        | {
            requiresTwoFactor: true;
            challengeToken: string;
          }
      >;
      launcherAccountSwitch: (accountId: string) => Promise<{
        configured: boolean;
        signedIn: boolean;
        activeAccountId: string | null;
        activeAccount: any;
        accounts: any[];
        updatedAt: number | null;
        error: string | null;
      }>;
      launcherAccountLogout: () => Promise<{
        configured: boolean;
        signedIn: boolean;
        activeAccountId: string | null;
        activeAccount: null;
        accounts: any[];
        updatedAt: number | null;
        error: string | null;
      }>;
      launcherAccountGetSubscriptionStatus: () => Promise<{
          tier: "free" | "premium" | "founder";
          accountId?: string | null;
          source?: string | null;
        premium: boolean;
        source: "server";
        features: {
          adsFree: boolean;
          advancedThemes: boolean;
          earlyExperimental: boolean;
          cloudSyncPriority: boolean;
          advancedBenchmarking: boolean;
        };
        upgradeUrl: string | null;
      }>;
      launcherAccountCheckout: (plan: "monthly" | "yearly") => Promise<boolean>;
      launcherAccountBillingPortal: () => Promise<boolean>;
      launcherAccountOpenUpgradePage: () => Promise<boolean>;
      launcherAccountGetCapeSharing: () => Promise<{
        enabled: boolean;
        minecraftProfiles: Array<{ uuid: string; name: string | null; linkedAt: string | null }>;
      }>;
      launcherAccountSetCapeSharing: (enabled: boolean) => Promise<{
        enabled: boolean;
        minecraftProfiles: Array<{ uuid: string; name: string | null; linkedAt: string | null }>;
      }>;
      launcherAccountUpdateProfile: (patch: {
        displayName?: string;
        avatarUrl?: string | null;
      }) => Promise<{
        configured: boolean;
        signedIn: boolean;
        activeAccountId: string | null;
        activeAccount: any;
        accounts: any[];
        updatedAt: number | null;
        error: string | null;
      }>;
      cloudSyncGetState: () => Promise<{
        lastSyncedAt: number | null;
        lastStatus: "idle" | "up-to-date" | "pushed" | "pulled" | "conflict" | "error";
        lastError: string | null;
        lastRemoteRevision: number | null;
        lastSnapshotHash: string | null;
      }>;
      cloudSyncSyncNow: (payload: {
        settings: Record<string, unknown>;
        policy?: "ask" | "newer-wins" | "prefer-local" | "prefer-cloud";
        resolveConflict?: boolean;
        accountId?: string | null;
      }) => Promise<{
        ok: boolean;
        status: "up-to-date" | "pushed" | "pulled" | "conflict" | "error" | "skipped";
        message: string;
        lastSyncedAt: number | null;
        lastRemoteRevision: number | null;
        settingsPatch?: Record<string, unknown> | null;
        conflict?: {
          localSettingsUpdatedAt: number;
          localInstancesUpdatedAt: number;
          remoteSettingsUpdatedAt: number;
          remoteInstancesUpdatedAt: number;
        };
      }>;
      cloudWorldSyncGetState: () => Promise<{
        configured: boolean;
        summary: {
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
        items: Array<{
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
        }>;
      }>;
      cloudWorldSyncUploadWorld: (payload: {
        instanceId: string;
        worldId: string;
        worldName?: string;
      }) => Promise<{
        message: string;
        item: {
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
        } | null;
        summary: {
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
      }>;
      cloudWorldSyncRemoveWorld: (syncWorldId: string) => Promise<{
        message: string;
        summary: {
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
      }>;
      cloudWorldSyncDownloadWorld: (payload: {
        syncWorldId: string;
        instanceId: string;
        worldId: string;
        overwriteExisting?: boolean;
      }) => Promise<{
        downloadedBytes: number;
        backupPath: string | null;
      }>;
      cloudWorldSyncListVersions: (syncWorldId: string) => Promise<{
        previousVersionsPerWorld: number;
        versions: Array<{ id: string; uploadedAt: number; compressedSizeBytes: number; worldName: string }>;
      }>;
      cloudWorldSyncDownloadVersion: (payload: {
        syncWorldId: string;
        versionId: string;
        instanceId: string;
        worldId: string;
      }) => Promise<{ downloadedBytes: number; backupPath: string | null }>;
      cloudWorldSyncRestoreVersion: (
        syncWorldId: string,
        versionId: string
      ) => Promise<{ message: string; summary: any }>;
      playitExchangeSetupCode: (code: string) => Promise<{
        ok: true;
        linked: boolean;
        secretKey: string;
      }>;
      profileGetSummary: () => Promise<{
        generatedAt: string;
        activeInstanceId: string | null;
        activeInstance: {
          id: string;
          name: string;
          mcVersion: string;
          loader: string;
          presetId: string | null;
        } | null;
        totals: {
          instances: number;
          installedMods: number;
          totalPlaytimeMs: number;
          sessions: number;
          lastPlayedAt: number | null;
        };
        hardware: { cpuModel: string; cpuCores: number; totalRamMb: number; gpuModel: string | null };
        hardwarePublic: { cpuCores: number; ram: string; gpu: string };
        latestBenchmark: {
          createdAt: string;
          profile: string;
          avgFps: number;
          low1Fps: number;
          maxMemoryMb: number;
          instanceName: string;
        } | null;
        bestBenchmark: {
          createdAt: string;
          profile: string;
          avgFps: number;
          low1Fps: number;
          maxMemoryMb: number;
          instanceName: string;
        } | null;
        setups: Array<{
          instanceId: string;
          name: string;
          mcVersion: string;
          loader: string;
          presetId: string | null;
          installedMods: number;
          playtimeMs: number;
          latestBenchmark: {
            createdAt: string;
            profile: string;
            avgFps: number;
            low1Fps: number;
            maxMemoryMb: number;
          } | null;
        }>;
        visibility: { publicEnabled: boolean; updatedAt: number };
      }>;
      profileGetVisibility: () => Promise<{ publicEnabled: boolean; updatedAt: number }>;
      profileSetVisibility: (publicEnabled: boolean) => Promise<{ publicEnabled: boolean; updatedAt: number }>;
      profilePublishPublic: (payload: unknown) => Promise<{
        shareId: string;
        publicEnabled: boolean;
        updatedAt: number;
        shareUrl: string;
      }>;

      instancesList: () => Promise<any>;
      playitGetState: () => Promise<{
        linked: boolean;
        agentType: string;
        linkedAt: number | null;
        preferredRegion: string | null;
        autoTunnelEnabled: boolean;
        agentRunning: boolean;
        activeTunnels: Array<{
          id: string;
          name: string | null;
          tunnelType: string | null;
          portType: "tcp" | "udp" | string | null;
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
        }>;
        hasSecretKey: boolean;
      }>;
      playitSetAutoTunnelEnabled: (enabled: boolean) => Promise<{
        linked: boolean;
        agentType: string;
        linkedAt: number | null;
        preferredRegion: string | null;
        autoTunnelEnabled: boolean;
        agentRunning: boolean;
        activeTunnels: Array<{
          id: string;
          name: string | null;
          tunnelType: string | null;
          portType: "tcp" | "udp" | string | null;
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
        }>;
        hasSecretKey: boolean;
      }>;
      playitLinkBegin: (code: string) => Promise<{
        ok: true;
        code: string;
        status: unknown;
        claimUrl: string;
      }>;
      playitLinkComplete: (code: string) => Promise<{
        linked: boolean;
        agentType: string;
        linkedAt: number | null;
        preferredRegion: string | null;
        autoTunnelEnabled: boolean;
        agentRunning: boolean;
        activeTunnels: Array<{
          id: string;
          name: string | null;
          tunnelType: string | null;
          portType: "tcp" | "udp" | string | null;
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
        }>;
        hasSecretKey: boolean;
      }>;
      playitLinkSecret: (secretKey: string) => Promise<{
        linked: boolean;
        agentType: string;
        linkedAt: number | null;
        preferredRegion: string | null;
        autoTunnelEnabled: boolean;
        agentRunning: boolean;
        activeTunnels: any[];
        hasSecretKey: boolean;
      }>;
      playitUnlink: () => Promise<{
        linked: boolean;
        agentType: string;
        linkedAt: number | null;
        preferredRegion: string | null;
        autoTunnelEnabled: boolean;
        agentRunning: boolean;
        activeTunnels: any[];
        hasSecretKey: boolean;
      }>;
      playitListTunnels: () => Promise<{
        tunnels: Array<{
          id: string;
          name: string | null;
          tunnelType: string | null;
          portType: "tcp" | "udp" | string | null;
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
        }>;
      }>;
      playitCreateTunnel: (payload: {
        name?: string;
        tunnelType?: string;
        tunnelDescription?: string;
        portType?: "tcp" | "udp";
        portCount?: number;
        localIp?: string;
        localPort?: number | string;
        enabled?: boolean;
      }) => Promise<{
        created: any;
        tunnels: any[];
      }>;
      playitUpdateTunnel: (payload: {
        tunnelId: string;
        localIp?: string;
        localPort?: number | string | null;
        enabled?: boolean;
      }) => Promise<{
        tunnels: any[];
      }>;
      playitDeleteTunnel: (tunnelId: string) => Promise<{
        tunnels: any[];
      }>;
      instancesCreate: (cfg: any) => Promise<any>;
      instancesUpdate: (id: string, patch: any) => Promise<any>;
      instancesRemove: (id: string) => Promise<any>;
      instancesDuplicate: (id: string) => Promise<any>;
      instancesPickIcon: () => Promise<string | null>;
      instancesPreviewIconDataUrl: (iconToken: string) => Promise<string>;
      instancesSetIconFromFile: (
        id: string,
        iconToken: string,
        transform?: { scale?: number; offsetXPct?: number; offsetYPct?: number }
      ) => Promise<string>;
      instancesSetIconFromUrl: (id: string, url: string) => Promise<string>;
      instancesSetIconFallback: (id: string, label: string, theme?: "green" | "blue") => Promise<string>;
      instancesGetIcon: (id: string) => Promise<string | null>;
      instancesClearIcon: (id: string) => Promise<boolean>;
      instancesOpenFolder: (id: string) => Promise<string>;
      instancesOpenSubfolder: (
        id: string,
        folder: "root" | "instance" | "mods" | "resourcepacks" | "shaderpacks" | "saves" | "worlds"
      ) => Promise<string>;
      instanceWorldOpenFolder: (instanceId: string, worldId: string) => Promise<string>;
      instanceWorldsList: (instanceId: string) => Promise<{
        instanceId: string;
        savesPath: string;
        worlds: Array<{
          id: string;
          name: string;
          folderName: string;
          path: string;
          iconDataUrl: string | null;
          lastPlayedAt: number;
          hasIcon: boolean;
        }>;
      }>;
      instancesExport: (id: string) => Promise<
        | { ok: true; canceled: false; path: string }
        | { ok: false; canceled: true }
      >;
      instancesPickArchive: () => Promise<string | null>;
      instancesImport: (path?: string) => Promise<
        | {
            ok: true;
            canceled: false;
            instance: any;
            lockfileApplied: boolean;
            lockfileResult: {
              appliedMods: number;
              appliedPacks: number;
              issues: string[];
              drift: {
                clean: boolean;
                checkedAt: string;
                issues: Array<{
                  id: string;
                  category: "mod" | "pack";
                  severity: "warning" | "critical";
                  message: string;
                }>;
              };
            } | null;
          }
        | { ok: false; canceled: true }
      >;
      externalProfilesList: (source: "modrinth" | "curseforge" | "prism") => Promise<{
        ok: true;
        source: string;
        root: string;
        found: boolean;
        profiles: any[];
      }>;
      externalProfileImport: (
        source: "modrinth" | "curseforge" | "prism",
        profileId: string,
        defaults?: { name?: string; accountId?: string | null; memoryMb?: number }
      ) => Promise<{
        ok: true;
        source: string;
        instance: any;
        profile: { id: string; name: string; path: string };
      }>;
      instancesImportInto: (instanceId: string) => Promise<
        | {
            ok: true;
            canceled: false;
            instance: any;
            lockfileApplied: boolean;
            importKind?: "instance" | "pack";
            detectedFormat?: "modrinth" | "curseforge" | "generic" | null;
            lockfileResult: {
              appliedMods: number;
              appliedPacks: number;
              issues: string[];
              drift: {
                clean: boolean;
                checkedAt: string;
                issues: Array<{
                  id: string;
                  category: "mod" | "pack";
                  severity: "warning" | "critical";
                  message: string;
                }>;
              };
            } | null;
          }
        | { ok: false; canceled: true }
      >;
      modrinthPacksSearch: (
        query: string,
        limit?: number
      ) => Promise<{
        hits: Array<{
          projectId: string;
          title: string;
          description: string;
          iconUrl: string | null;
          latestVersionId: string | null;
          mcVersion: string | null;
          loader: string | null;
        }>;
      }>;
      modrinthPacksInstall: (payload: {
        projectId: string;
        versionId?: string;
        mcVersion?: string;
        loader?: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";
        requireCompatibility?: boolean;
        nameOverride?: string;
        accountId?: string | null;
        memoryMb?: number;
      }) => Promise<{ instance: any; version: { id: string; name: string; versionNumber: string } }>;
      modrinthPacksApplyToInstance: (
        instanceId: string,
        payload: {
          projectId: string;
          versionId?: string;
          mcVersion?: string;
          loader?: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";
          requireCompatibility?: boolean;
          memoryMb?: number;
        }
      ) => Promise<{ instance: any; version: { id: string; name: string; versionNumber: string } }>;
      modrinthModsSearch: (
        instanceId: string,
        query: string,
        mcVersion?: string,
        loader?: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
        limit?: number,
        offset?: number,
        index?: "relevance" | "downloads" | "updated" | "name",
        category?: string
      ) => Promise<{
        hits: Array<{
          projectId: string;
          title: string;
          description: string;
          iconUrl: string | null;
          author: string | null;
          downloads: number;
          follows: number;
          dateModified: string | null;
          latestVersionId: string | null;
          categories: string[];
          installed: boolean;
        }>;
        offset: number;
        limit: number;
        totalHits: number;
        hasNextPage: boolean;
      }>;
      modrinthModsInstall: (
        instanceId: string,
        projectId: string,
        versionId?: string
      ) => Promise<{
        ok: true;
        projectId: string;
        versionId: string;
        versionName: string | null;
        fileName: string;
      }>;
      curseforgeModsSearch: (
        instanceId: string,
        query: string,
        mcVersion?: string,
        loader?: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
        limit?: number,
        offset?: number,
        category?: string
      ) => Promise<{
        hits: Array<{
          projectId: string;
          source: "curseforge";
          title: string;
          description: string;
          iconUrl: string | null;
          author: string | null;
          downloads: number;
          follows: number;
          dateModified: string | null;
          latestVersionId: string | null;
          categories: string[];
          installed: boolean;
        }>;
        offset: number;
        limit: number;
        totalHits: number;
        hasNextPage: boolean;
      }>;
      curseforgeModsInstall: (
        instanceId: string,
        projectId: string,
        fileId?: string
      ) => Promise<{
        ok: true;
        projectId: string;
        fileId: string;
        fileName: string;
      }>;
      modrinthContentSearch: (
        instanceId: string,
        kind: "resourcepack" | "shaderpack",
        query: string,
        mcVersion?: string,
        limit?: number,
        offset?: number,
        index?: "relevance" | "downloads" | "updated" | "name",
        category?: string
      ) => Promise<{
        hits: Array<{
          projectId: string;
          kind: "resourcepack" | "shaderpack";
          title: string;
          description: string;
          iconUrl: string | null;
          author: string | null;
          downloads: number;
          follows: number;
          dateModified: string | null;
          latestVersionId: string | null;
          categories: string[];
          installed: boolean;
        }>;
        offset: number;
        limit: number;
        totalHits: number;
        hasNextPage: boolean;
      }>;
      modrinthContentInstall: (
        instanceId: string,
        kind: "resourcepack" | "shaderpack",
        projectId: string,
        versionId?: string
      ) => Promise<{
        ok: true;
        kind: "resourcepack" | "shaderpack";
        projectId: string;
        versionId: string;
        versionName: string | null;
        fileName: string;
      }>;
      providerPacksSearch: (
        provider: "curseforge" | "technic" | "atlauncher" | "ftb",
        query: string,
        limit?: number
      ) => Promise<{
        hits: Array<{
          id: string;
          provider: "curseforge" | "technic" | "atlauncher" | "ftb";
          name: string;
          description: string;
          mcVersion: string;
          loader: string;
          iconUrl?: string | null;
          tags?: string[];
        }>;
      }>;
      providerPacksInstall: (
        provider: "curseforge" | "technic" | "atlauncher" | "ftb",
        packId: string,
        defaults?: { name?: string; accountId?: string | null; memoryMb?: number }
      ) => Promise<{ instance: any; notes: string[] }>;
      packArchiveImport: (payload: {
        provider: "auto" | "curseforge" | "technic" | "atlauncher" | "ftb";
        path?: string;
        defaults?: {
          name?: string;
          mcVersion?: string;
          accountId?: string | null;
          memoryMb?: number;
        };
      }) => Promise<
        | {
            ok: true;
            canceled: false;
            result: {
              instance: any;
              detectedFormat: "modrinth" | "curseforge" | "generic";
              notes: string[];
            };
          }
        | { ok: false; canceled: true }
      >;
      packArchiveApplyToInstance: (
        instanceId: string,
        payload: { provider: "auto" | "curseforge" | "technic" | "atlauncher" | "ftb" }
      ) => Promise<
        | {
            ok: true;
            canceled: false;
            result: {
              instance: any;
              detectedFormat: "modrinth" | "curseforge" | "generic";
              notes: string[];
            };
          }
        | { ok: false; canceled: true }
      >;
      lockfileGenerate: (instanceId: string) => Promise<{
        generatedAt: string;
        artifacts: number;
        notes: string[];
      }>;
      lockfileDrift: (instanceId: string) => Promise<{
        clean: boolean;
        checkedAt: string;
        issues: Array<{
          id: string;
          category: "mod" | "pack";
          severity: "warning" | "critical";
          message: string;
        }>;
      }>;
      serversList: (instanceId: string) => Promise<{
        preferredServerId: string | null;
        servers: Array<{
          id: string;
          name: string;
          address: string;
          notes?: string;
          linkedProfile?: string | null;
          source?: string | null;
          playitTunnelId?: string | null;
          playitHostname?: string | null;
          playitLocalPort?: number | null;
          playitActive?: boolean | null;
          playitAutoLan?: boolean | null;
          createdAt: number;
          updatedAt: number;
        }>;
      }>;
      serversUpsert: (
        instanceId: string,
        entry: {
          id?: string;
          name: string;
          address: string;
          notes?: string;
          source?: string | null;
          playitTunnelId?: string | null;
          playitHostname?: string | null;
          playitLocalPort?: number | null;
          playitActive?: boolean | null;
          playitAutoLan?: boolean | null;
        }
      ) => Promise<any>;
      serversRemove: (instanceId: string, serverId: string) => Promise<any>;
      serversSetPreferred: (instanceId: string, serverId: string | null) => Promise<any>;
      serversRefreshStatus: (instanceId: string, force?: boolean) => Promise<any>;
      serversExportProfile: (instanceId: string, serverId: string) => Promise<
        | { ok: true; canceled: false; path: string }
        | { ok: false; canceled: true }
      >;
      serversImportProfile: (instanceId: string) => Promise<
        | { ok: true; canceled: false; result: any }
        | { ok: false; canceled: true }
      >;

      modsList: (instanceId: string) => Promise<any>;
      modsSetEnabled: (instanceId: string, modId: string, enabled: boolean) => Promise<any>;
      modsRefresh: (instanceId: string, mcVersion?: string) => Promise<any>;
      modsPlanRefresh: (instanceId: string, mcVersion?: string) => Promise<{
        checkedAt: number;
        updates: Array<{
          id: string;
          name: string;
          severity: "safe" | "caution" | "breaking";
          fromVersion: string | null;
          toVersion: string | null;
          changelog: string;
          dependencyAdded: string[];
          dependencyRemoved: string[];
          reason: string;
        }>;
        blocked: Array<{ id: string; name: string; reason: string }>;
        counts: { safe: number; caution: number; breaking: number };
      }>;
      modsRefreshSelected: (instanceId: string, mcVersion: string, selectedIds: string[]) => Promise<any>;
      modsSyncBridge: (instanceId: string, mcVersion?: string) => Promise<{
        installed: boolean;
        assetName?: string;
        tag?: string;
        skipped?: boolean;
        reason?: string;
      }>;
      modsValidate: (instanceId: string) => Promise<{
        summary: "no-issues" | "warnings" | "critical";
        issues: Array<{
          code: string;
          severity: "warning" | "critical" | "ok";
          title: string;
          detail: string;
          modIds?: string[];
        }>;
      }>;
      modsFixDuplicates: (instanceId: string) => Promise<{ removed: string[] }>;

      // Recommended packs (Modrinth)
      packsList: (instanceId: string) => Promise<{
        items: Array<{
          id: string;
          name: string;
          kind: "resourcepack" | "shaderpack";
          required: boolean;
          enabled: boolean;
          status: "ok" | "unavailable" | "error";
          versionName: string | null;
          error: string | null;
        }>;
      }>;
      packsRefresh: (instanceId: string, mcVersion?: string) => Promise<any>;
      packsSetEnabled: (instanceId: string, packId: string, enabled: boolean) => Promise<any>;

      // Local uploads
      contentPickFiles: (kind: "mods" | "resourcepacks" | "shaderpacks") => Promise<string[]>;
      contentAdd: (
        instanceId: string,
        kind: "mods" | "resourcepacks" | "shaderpacks",
        filePaths: string[]
      ) => Promise<any>;
      contentList: (
        instanceId: string,
        kind: "mods" | "resourcepacks" | "shaderpacks"
      ) => Promise<Array<{ name: string; size: number; modifiedMs: number }>>;
      localModsMetadata: (
        instanceId: string,
        names: string[]
      ) => Promise<{
        items: Array<{
          fileName: string;
          title: string;
          description: string;
          iconUrl?: string | null;
          author?: string | null;
          source: "modrinth" | "curseforge";
          projectId?: string | null;
        }>;
      }>;
      localPacksMetadata: (
        instanceId: string,
        kind: "resourcepacks" | "shaderpacks",
        names: string[]
      ) => Promise<{
        items: Array<{
          fileName: string;
          title: string;
          description: string;
          iconUrl?: string | null;
          author?: string | null;
          source: "modrinth";
          projectId?: string | null;
        }>;
      }>;
      contentRemove: (
        instanceId: string,
        kind: "mods" | "resourcepacks" | "shaderpacks",
        name: string
      ) => Promise<any>;
      contentToggleEnabled: (
        instanceId: string,
        kind: "mods" | "resourcepacks" | "shaderpacks",
        name: string,
        enabled: boolean
      ) => Promise<{ ok: boolean; name: string }>;


      fabricPickLoader: (mcVersion: string) => Promise<string>;
      fabricInstall: (instanceId: string, mcVersion: string, loaderVersion: string) => Promise<any>;
      loaderPickVersion: (
        loader: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
        mcVersion: string
      ) => Promise<string | undefined>;
      loaderInstall: (
        instanceId: string,
        mcVersion: string,
        loader: "vanilla" | "fabric" | "quilt" | "forge" | "neoforge",
        loaderVersion?: string
      ) => Promise<any>;
      vanillaInstall: (mcVersion: string) => Promise<any>;

      // ✅ IDs only
      launch: (
        instanceId: string,
        accountId: string,
        runtimePrefs?: { jvmArgs?: string; preLaunch?: string; postExit?: string; serverAddress?: string; pcTest?: boolean }
      ) => Promise<any>;
      launchIsRunning: (instanceId: string) => Promise<boolean>;
      launchStop: (instanceId: string) => Promise<boolean>;
      launchDiagnose: (instanceId: string, lines: string[]) => Promise<{
        code:
          | "missing-fabric-loader"
          | "wrong-java-version"
          | "mod-mismatch"
          | "duplicate-mods"
          | "loader-profile-missing"
          | "unknown";
        severity: "warning" | "critical";
        summary: string;
        details: string[];
        recommendedActions: string[];
        fixAction: "install-fabric-loader" | "refresh-mods" | "fix-duplicate-mods" | "none";
        canAutoFix: boolean;
      }>;
      launchApplyFix: (
        instanceId: string,
        action: "install-fabric-loader" | "refresh-mods" | "fix-duplicate-mods" | "none"
      ) => Promise<{ ok: boolean; message: string; removed?: string[] }>;
      rollbackCreateSnapshot: (
        instanceId: string,
        reason: "instance-preset" | "mods-refresh" | "packs-refresh" | "manual",
        note?: string
      ) => Promise<any>;
      rollbackGetLatest: (instanceId: string) => Promise<{
        id: string;
        createdAt: number;
        reason: string;
        note?: string;
      } | null>;
      rollbackRestoreLatest: (instanceId: string) => Promise<any>;
      updaterGetState: () => Promise<{
        status: "idle" | "checking" | "update-available" | "up-to-date" | "downloading" | "downloaded" | "error";
        currentVersion: string;
        latestVersion?: string;
        progressPercent?: number;
        message?: string;
        updatedAt: number;
      }>;
      updaterGetChannel: () => Promise<"stable" | "beta">;
      updaterSetChannel: (channel: "stable" | "beta") => Promise<"stable" | "beta">;
      updaterCheck: () => Promise<boolean>;
      updaterDownload: () => Promise<boolean>;
      updaterInstall: () => Promise<boolean>;
      diagnosticsExport: () => Promise<
        | { ok: true; canceled: false; path: string }
        | { ok: false; canceled: true }
      >;
      preflightRun: () => Promise<{
        ranAt: number;
        summary: "healthy" | "warnings" | "critical";
        checks: Array<{
          id: string;
          title: string;
          severity: "ok" | "warning" | "critical";
          detail: string;
          remediation?: string;
        }>;
        platform: string;
        appVersion: string;
      }>;
      preflightGetLast: () => Promise<{
        ranAt: number;
        summary: "healthy" | "warnings" | "critical";
        checks: Array<{
          id: string;
          title: string;
          severity: "ok" | "warning" | "critical";
          detail: string;
          remediation?: string;
        }>;
        platform: string;
        appVersion: string;
      } | null>;
      optimizerPreview: (
        profile: "conservative" | "balanced" | "aggressive"
      ) => Promise<{
        profile: string;
        hardware: { totalRamMb: number; cpuCores: number; cpuModel: string; gpuModel: string | null };
        memoryMb: number;
        jvmArgs: string;
        gc: "G1GC" | "ZGC";
        modsToEnable: string[];
      }>;
      optimizerApply: (
        instanceId: string,
        profile: "conservative" | "balanced" | "aggressive"
      ) => Promise<any>;
      optimizerRestore: (instanceId: string) => Promise<boolean>;

      onLaunchLog: (cb: (entry: { instanceId: string | null; line: string }) => void) => void;
      onLaunchProgress: (
        cb: (progress: { instanceId: string; stage: string; done: number; total: number }) => void
      ) => void;
      onUpdaterEvent: (cb: (evt: any) => void) => void;
    };
  }
}
