// Instance presets: the curated mod lists for each preset, loader and Minecraft version.
import { CATALOG } from "../../shared/modrinthCatalog";

export type LoaderKind = "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";

export type InstancePresetId = "none" | "max-fps" | "shader-friendly" | "distant-horizons-worldgen" | "pvp";

export type McPresetBucket = "legacy" | "classic" | "modern" | "latest";

export type InstancePresetVariantBase = {
  memoryMb: number;
  enableMods: string[];
  enablePacks: string[];
};

export type InstancePresetVariant = InstancePresetVariantBase & {
  byMcBucket?: Partial<Record<McPresetBucket, Partial<InstancePresetVariantBase>>>;
};

export type InstancePreset = {
  id: Exclude<InstancePresetId, "none">;
  name: string;
  description: string;
  variants: Partial<Record<LoaderKind, InstancePresetVariant>>;
};

export const CATALOG_ID_SET = new Set(CATALOG.map((m) => m.id));

export const FABRIC_MAX_FPS_MODS = [
  "sodium",
  "lithium",
  "ferrite-core",
  "indium",
  "immediatelyfast",
  "entityculling",
  "modernfix",
  "noisium",
  "starlight",
  "sodium-extra",
  "reeses-sodium-options",
  "moreculling",
  "rrls",
  "badoptimizations",
  "fastquit",
  "better-block-entities",
  "dynamic-fps",
  "fabric-api"
];

export const QUILT_MAX_FPS_MODS = [
  "sodium",
  "lithium",
  "ferrite-core",
  "immediatelyfast",
  "entityculling",
  "modernfix",
  "noisium",
  "moreculling",
  "rrls",
  "badoptimizations",
  "fastquit",
  "dynamic-fps",
  "distanthorizons",
  "mod-menu"
];

export const FORGE_MAX_FPS_MODS = [
  "embeddium",
  "embeddium-extra",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "saturn",
  "badoptimizations",
  "rrls",
  "dynamic-fps",
  "clumps",
  "distanthorizons"
];

export const NEOFORGE_MAX_FPS_MODS = [
  "embeddium",
  "embeddium-extra",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "saturn",
  "badoptimizations",
  "rrls",
  "moreculling",
  "scalablelux",
  "dynamic-fps",
  "clumps",
  "distanthorizons"
];

export const FABRIC_SHADER_MODS = [
  "sodium",
  "lithium",
  "ferrite-core",
  "indium",
  "immediatelyfast",
  "entityculling",
  "iris",
  "sodium-extra",
  "reeses-sodium-options",
  "moreculling",
  "enhanced-block-entities",
  "cull-leaves",
  "lambdynamiclights",
  "rrls",
  "badoptimizations",
  "fastquit",
  "dynamic-fps",
  "fabric-api"
];

export const QUILT_SHADER_MODS = [
  "sodium",
  "lithium",
  "ferrite-core",
  "immediatelyfast",
  "entityculling",
  "iris",
  "moreculling",
  "enhanced-block-entities",
  "cull-leaves",
  "lambdynamiclights",
  "rrls",
  "badoptimizations",
  "fastquit",
  "dynamic-fps",
  "distanthorizons",
  "mod-menu"
];

export const FORGE_SHADER_MODS = [
  "embeddium",
  "embeddium-extra",
  "oculus",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "cull-leaves",
  "rrls",
  "badoptimizations",
  "saturn",
  "fastquit-forge",
  "dynamic-fps",
  "clumps",
  "distanthorizons"
];

export const NEOFORGE_SHADER_MODS = [
  "embeddium",
  "embeddium-extra",
  "oculus",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "moreculling",
  "cull-leaves",
  "lambdynamiclights",
  "rrls",
  "badoptimizations",
  "saturn",
  "dynamic-fps",
  "clumps",
  "scalablelux",
  "distanthorizons"
];

export const FABRIC_WORLDGEN_MODS = [
  "sodium",
  "lithium",
  "ferrite-core",
  "indium",
  "immediatelyfast",
  "entityculling",
  "modernfix",
  "noisium",
  "starlight",
  "sodium-extra",
  "reeses-sodium-options",
  "distanthorizons",
  "fabric-api"
];

export const QUILT_WORLDGEN_MODS = [
  "sodium",
  "lithium",
  "ferrite-core",
  "immediatelyfast",
  "entityculling",
  "modernfix",
  "noisium",
  "distanthorizons",
  "dynamic-fps",
  "mod-menu"
];

export const FORGE_WORLDGEN_MODS = [
  "embeddium",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "dynamic-fps",
  "clumps",
  "distanthorizons"
];

export const NEOFORGE_WORLDGEN_MODS = [
  "embeddium",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "dynamic-fps",
  "clumps",
  "distanthorizons"
];

export const FABRIC_PVP_MODS = [
  "sodium",
  "lithium",
  "ferrite-core",
  "immediatelyfast",
  "entityculling",
  "dynamic-fps",
  "sodium-extra",
  "reeses-sodium-options",
  "no-chat-reports",
  "totemcounter",
  "potioncounter",
  "wi-zoom",
  "zoomify",
  "status-effect-timer",
  "fast-ip-ping",
  "moreculling",
  "rrls",
  "sodium-dynamic-lights",
  "scalablelux",
  "rebind-quick-swap",
  "shulkerboxtooltip",
  "appleskin",
  "pvp-essentials-refined",
  "mod-menu",
  "fabric-api"
];

export const QUILT_PVP_MODS = ["sodium", "lithium", "ferrite-core", "immediatelyfast", "entityculling", "dynamic-fps", "mod-menu"];

export const FORGE_PVP_MODS = [
  "embeddium",
  "embeddium-extra",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "dynamic-fps",
  "clumps",
  "xaeros-minimap",
  "xaeros-world-map",
  "appleskin",
  "toggle-sprint",
  "no-chat-reports",
  "rrls"
];

export const NEOFORGE_PVP_MODS = [
  "embeddium",
  "embeddium-extra",
  "canary",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "entityculling",
  "dynamic-fps",
  "clumps",
  "xaeros-minimap",
  "xaeros-world-map",
  "appleskin",
  "toggle-sprint",
  "no-chat-reports",
  "rrls",
  "moreculling",
  "scalablelux"
];

export const INSTANCE_PRESETS: Record<Exclude<InstancePresetId, "none">, InstancePreset> = {
  "max-fps": {
    id: "max-fps",
    name: "Max FPS",
    description: "Prioritizes frame rate and frametime stability with low-overhead visual defaults.",
    variants: {
      fabric: {
        memoryMb: 4096,
        enableMods: FABRIC_MAX_FPS_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 3072, enableMods: [] },
          classic: {
            memoryMb: 4096,
            enableMods: [
              "sodium",
              "lithium",
              "ferrite-core",
              "indium",
              "immediatelyfast",
              "entityculling",
              "moreculling",
              "rrls",
              "badoptimizations",
              "fastquit",
              "better-block-entities",
              "dynamic-fps",
              "fabric-api"
            ]
          },
          latest: {
            memoryMb: 4608,
            enableMods: [
              "sodium",
              "lithium",
              "ferrite-core",
              "indium",
              "immediatelyfast",
              "entityculling",
              "modernfix",
              "noisium",
              "starlight",
              "sodium-extra",
              "reeses-sodium-options",
              "moreculling",
              "rrls",
              "badoptimizations",
              "fastquit",
              "better-block-entities",
              "dynamic-fps",
              "fabric-api"
            ]
          }
        }
      },
      vanilla: { memoryMb: 4096, enableMods: [], enablePacks: ["fast-better-grass", "better-leaves"] },
      quilt: {
        memoryMb: 4096,
        enableMods: QUILT_MAX_FPS_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 3072, enableMods: [] },
          classic: {
            memoryMb: 4096,
            enableMods: ["sodium", "lithium", "ferrite-core", "entityculling", "moreculling", "rrls", "badoptimizations", "fastquit", "dynamic-fps"]
          }
        }
      },
      forge: {
        memoryMb: 6144,
        enableMods: FORGE_MAX_FPS_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: ["ferrite-core", "modernfix", "entityculling", "dynamic-fps", "clumps"] },
          classic: {
            memoryMb: 5120,
            enableMods: ["ferrite-core", "entityculling", "saturn", "badoptimizations", "rrls", "dynamic-fps"]
          }
        }
      },
      neoforge: {
        memoryMb: 6144,
        enableMods: NEOFORGE_MAX_FPS_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: [] },
          classic: {
            memoryMb: 5120,
            enableMods: ["ferrite-core", "entityculling", "saturn", "badoptimizations", "rrls", "moreculling", "dynamic-fps"]
          }
        }
      }
    }
  },
  "shader-friendly": {
    id: "shader-friendly",
    name: "Shader Friendly",
    description: "Keeps shader compatibility/performance balance and enables a curated shader stack.",
    variants: {
      fabric: {
        memoryMb: 6144,
        enableMods: FABRIC_SHADER_MODS,
        enablePacks: ["complementary-reimagined", "dramatic-skys", "xalis-enchanted-books", "fresh-animations"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: [] },
          classic: {
            memoryMb: 5120,
            enableMods: [
              "sodium",
              "lithium",
              "ferrite-core",
              "indium",
              "immediatelyfast",
              "entityculling",
              "cull-leaves",
              "rrls",
              "badoptimizations",
              "fastquit",
              "dynamic-fps",
              "fabric-api"
            ],
            enablePacks: ["dramatic-skys", "xalis-enchanted-books"]
          }
        }
      },
      vanilla: {
        memoryMb: 6144,
        enableMods: [],
        enablePacks: ["complementary-reimagined", "dramatic-skys", "xalis-enchanted-books", "fresh-animations"]
      },
      quilt: {
        memoryMb: 6144,
        enableMods: QUILT_SHADER_MODS,
        enablePacks: ["complementary-reimagined", "dramatic-skys", "xalis-enchanted-books", "fresh-animations"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: [] },
          classic: {
            memoryMb: 5120,
            enableMods: ["sodium", "lithium", "ferrite-core", "entityculling", "cull-leaves", "rrls", "badoptimizations", "dynamic-fps"]
          }
        }
      },
      forge: {
        memoryMb: 7168,
        enableMods: FORGE_SHADER_MODS,
        enablePacks: ["complementary-reimagined", "dramatic-skys", "xalis-enchanted-books", "fresh-animations"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: ["ferrite-core", "modernfix", "entityculling", "dynamic-fps", "clumps"] },
          classic: {
            memoryMb: 5632,
            enableMods: ["ferrite-core", "entityculling", "cull-leaves", "rrls", "badoptimizations", "dynamic-fps"]
          }
        }
      },
      neoforge: {
        memoryMb: 7168,
        enableMods: NEOFORGE_SHADER_MODS,
        enablePacks: ["complementary-reimagined", "dramatic-skys", "xalis-enchanted-books", "fresh-animations"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: [] },
          classic: {
            memoryMb: 5632,
            enableMods: ["ferrite-core", "entityculling", "moreculling", "cull-leaves", "rrls", "badoptimizations", "dynamic-fps"]
          }
        }
      }
    }
  },
  "distant-horizons-worldgen": {
    id: "distant-horizons-worldgen",
    name: "Distant Horizons Worldgen Mode",
    description: "Optimized for long-distance terrain generation and traversal-heavy worlds.",
    variants: {
      fabric: {
        memoryMb: 8192,
        enableMods: FABRIC_WORLDGEN_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: [] },
          classic: {
            memoryMb: 6144,
            enableMods: [
              "sodium",
              "lithium",
              "ferrite-core",
              "indium",
              "immediatelyfast",
              "entityculling",
              "modernfix",
              "starlight",
              "dynamic-fps",
              "fabric-api"
            ]
          },
          latest: {
            memoryMb: 9216,
            enableMods: [
              "sodium",
              "lithium",
              "ferrite-core",
              "indium",
              "immediatelyfast",
              "entityculling",
              "modernfix",
              "noisium",
              "starlight",
              "distanthorizons",
              "sodium-extra",
              "reeses-sodium-options",
              "fabric-api"
            ]
          }
        }
      },
      vanilla: { memoryMb: 7168, enableMods: [], enablePacks: ["fast-better-grass", "better-leaves"] },
      quilt: {
        memoryMb: 7168,
        enableMods: QUILT_WORLDGEN_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: [] },
          classic: { memoryMb: 5632, enableMods: ["sodium", "lithium", "ferrite-core", "entityculling", "dynamic-fps"] }
        }
      },
      forge: {
        memoryMb: 8192,
        enableMods: FORGE_WORLDGEN_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: ["ferrite-core", "modernfix", "entityculling", "dynamic-fps", "clumps"] },
          classic: { memoryMb: 6144, enableMods: ["ferrite-core", "entityculling", "dynamic-fps"] },
          latest: { memoryMb: 9216 }
        }
      },
      neoforge: {
        memoryMb: 8192,
        enableMods: NEOFORGE_WORLDGEN_MODS,
        enablePacks: ["fast-better-grass", "better-leaves"],
        byMcBucket: {
          legacy: { memoryMb: 4096, enableMods: [] },
          classic: { memoryMb: 6144, enableMods: [] },
          latest: { memoryMb: 9216 }
        }
      }
    }
  },
  pvp: {
    id: "pvp",
    name: "PvP Ready",
    description: "Low-latency visual clarity profile for competitive play without cheat-style modifications.",
    variants: {
      fabric: {
        memoryMb: 4096,
        enableMods: FABRIC_PVP_MODS,
        enablePacks: ["xalis-enchanted-books", "f8thful"],
        byMcBucket: {
          legacy: { memoryMb: 3072, enableMods: [] },
          classic: {
            memoryMb: 4096,
            enableMods: [
              "sodium",
              "lithium",
              "ferrite-core",
              "immediatelyfast",
              "entityculling",
              "dynamic-fps",
              "zoomify",
              "status-effect-timer",
              "moreculling",
              "rrls",
              "mod-menu",
              "fabric-api"
            ]
          },
          latest: {
            memoryMb: 4608,
            enableMods: [
              "sodium",
              "lithium",
              "ferrite-core",
              "immediatelyfast",
              "entityculling",
              "modernfix",
              "noisium",
              "sodium-extra",
              "reeses-sodium-options",
              "dynamic-fps",
              "no-chat-reports",
              "totemcounter",
              "potioncounter",
              "wi-zoom",
              "zoomify",
              "status-effect-timer",
              "fast-ip-ping",
              "moreculling",
              "rrls",
              "sodium-dynamic-lights",
              "scalablelux",
              "rebind-quick-swap",
              "shulkerboxtooltip",
              "appleskin",
              "pvp-essentials-refined",
              "mod-menu",
              "fabric-api"
            ]
          }
        }
      },
      vanilla: { memoryMb: 4096, enableMods: [], enablePacks: ["xalis-enchanted-books", "f8thful"] },
      quilt: {
        memoryMb: 4096,
        enableMods: QUILT_PVP_MODS,
        enablePacks: ["xalis-enchanted-books", "f8thful"],
        byMcBucket: {
          legacy: { memoryMb: 3072, enableMods: [] },
          classic: { memoryMb: 4096, enableMods: ["sodium", "lithium", "ferrite-core", "entityculling", "dynamic-fps"] }
        }
      },
      forge: {
        memoryMb: 5120,
        enableMods: FORGE_PVP_MODS,
        enablePacks: ["xalis-enchanted-books", "f8thful"],
        byMcBucket: {
          legacy: {
            memoryMb: 3584,
            enableMods: [
              "polypatcher",
              "polysprint",
              "phosphor-legacy-forge",
              "hytils-reborn",
              "xaeros-minimap",
              "xaeros-world-map",
              "appleskin",
              "toggle-sprint",
              "fps-reducer",
              "entityculling",
              "dynamic-fps",
              "clumps"
            ]
          },
          classic: {
            memoryMb: 4608,
            enableMods: [
              "ferrite-core",
              "entityculling",
              "dynamic-fps",
              "xaeros-minimap",
              "xaeros-world-map",
              "appleskin",
              "toggle-sprint",
              "no-chat-reports",
              "rrls"
            ]
          },
          latest: {
            memoryMb: 5632,
            enableMods: [
              "embeddium",
              "embeddium-extra",
              "canary",
              "ferrite-core",
              "modernfix",
              "memoryleakfix",
              "entityculling",
              "dynamic-fps",
              "xaeros-minimap",
              "xaeros-world-map",
              "appleskin",
              "toggle-sprint",
              "no-chat-reports",
              "rrls"
            ]
          }
        }
      },
      neoforge: {
        memoryMb: 5120,
        enableMods: NEOFORGE_PVP_MODS,
        enablePacks: ["xalis-enchanted-books", "f8thful"],
        byMcBucket: {
          legacy: { memoryMb: 3584, enableMods: [] },
          classic: {
            memoryMb: 4608,
            enableMods: [
              "ferrite-core",
              "entityculling",
              "dynamic-fps",
              "xaeros-minimap",
              "xaeros-world-map",
              "appleskin",
              "toggle-sprint",
              "no-chat-reports",
              "rrls",
              "moreculling"
            ]
          },
          latest: {
            memoryMb: 5632,
            enableMods: [
              "embeddium",
              "embeddium-extra",
              "canary",
              "ferrite-core",
              "modernfix",
              "memoryleakfix",
              "entityculling",
              "dynamic-fps",
              "xaeros-minimap",
              "xaeros-world-map",
              "appleskin",
              "toggle-sprint",
              "no-chat-reports",
              "rrls",
              "moreculling",
              "scalablelux"
            ]
          }
        }
      }
    }
  }
};

export const PRESET_MODRINTH_PACK_PROJECTS: Partial<Record<Exclude<InstancePresetId, "none">, string>> = {
  "max-fps": "fishbattery-fps",
  pvp: "fishbattery-pvp"
};

export type PresetModFallbackChains = Partial<Record<Exclude<InstancePresetId, "none">, Record<string, string[]>>>;

export const PRESET_MOD_FALLBACKS: PresetModFallbackChains = {
  "max-fps": {
    embeddium: ["sodium", "ferrite-core", "modernfix", "entityculling"],
    "embeddium-extra": ["dynamic-fps", "entityculling"],
    canary: ["lithium", "modernfix", "ferrite-core"],
    memoryleakfix: ["modernfix", "ferrite-core"],
    saturn: ["ferrite-core", "modernfix", "entityculling"],
    badoptimizations: ["modernfix", "entityculling", "dynamic-fps"],
    fastquit: ["dynamic-fps", "entityculling"],
    "better-block-entities": ["moreculling", "entityculling", "dynamic-fps"],
    moreculling: ["entityculling", "dynamic-fps", "ferrite-core"],
    rrls: ["dynamic-fps", "entityculling", "modernfix"],
    clumps: ["dynamic-fps", "entityculling"],
    c2me: ["noisium", "starlight", "modernfix"],
    starlight: ["noisium", "modernfix"],
    indium: ["sodium-extra", "reeses-sodium-options"]
  },
  "shader-friendly": {
    oculus: ["iris", "embeddium", "dynamic-fps"],
    embeddium: ["sodium", "ferrite-core", "modernfix", "entityculling"],
    "embeddium-extra": ["sodium-extra", "dynamic-fps", "entityculling"],
    canary: ["lithium", "modernfix", "ferrite-core"],
    iris: ["indium", "sodium-extra", "dynamic-fps"],
    indium: ["sodium-extra", "reeses-sodium-options"],
    lambdynamiclights: ["sodium-dynamic-lights", "dynamic-fps", "entityculling"],
    "enhanced-block-entities": ["better-block-entities", "moreculling", "entityculling"],
    "cull-leaves": ["moreculling", "entityculling", "dynamic-fps"],
    "fastquit-forge": ["fastquit", "dynamic-fps", "entityculling"],
    saturn: ["modernfix", "ferrite-core", "entityculling"],
    badoptimizations: ["modernfix", "entityculling", "dynamic-fps"],
    fastquit: ["dynamic-fps", "entityculling"]
  },
  "distant-horizons-worldgen": {
    embeddium: ["sodium", "ferrite-core", "modernfix", "entityculling"],
    canary: ["lithium", "modernfix", "ferrite-core"],
    memoryleakfix: ["modernfix", "ferrite-core"],
    distanthorizons: ["c2me", "noisium", "starlight"],
    c2me: ["noisium", "starlight", "modernfix"]
  },
  pvp: {
    embeddium: ["sodium", "dynamic-fps", "entityculling"],
    "embeddium-extra": ["sodium-extra", "dynamic-fps", "entityculling"],
    canary: ["lithium", "modernfix", "ferrite-core"],
    memoryleakfix: ["modernfix", "ferrite-core"],
    "pvp-essentials-refined": [
      "toggle-sprint",
      "xaeros-minimap",
      "xaeros-world-map",
      "appleskin",
      "totemcounter",
      "potioncounter",
      "wi-zoom",
      "zoomify",
      "no-chat-reports",
      "fps-reducer",
      "dynamic-fps",
      "entityculling",
      "sodium-extra",
      "mod-menu"
    ],
    "no-chat-reports": ["mod-menu", "dynamic-fps", "entityculling"],
    totemcounter: ["potioncounter", "appleskin", "dynamic-fps"],
    potioncounter: ["appleskin", "dynamic-fps", "entityculling"],
    "wi-zoom": ["sodium-extra", "dynamic-fps", "entityculling"],
    zoomify: ["wi-zoom", "sodium-extra", "dynamic-fps"],
    "status-effect-timer": ["potioncounter", "appleskin", "mod-menu"],
    "fast-ip-ping": ["mod-menu", "dynamic-fps", "entityculling"],
    moreculling: ["entityculling", "dynamic-fps", "ferrite-core"],
    rrls: ["dynamic-fps", "entityculling", "modernfix"],
    "sodium-dynamic-lights": ["sodium-extra", "dynamic-fps", "entityculling"],
    scalablelux: ["sodium-extra", "dynamic-fps", "entityculling"],
    polypatcher: ["phosphor-legacy-forge", "entityculling", "dynamic-fps"],
    polysprint: ["toggle-sprint", "dynamic-fps", "entityculling"],
    "phosphor-legacy-forge": ["entityculling", "dynamic-fps", "ferrite-core"],
    "hytils-reborn": ["xaeros-minimap", "toggle-sprint", "dynamic-fps"],
    "rebind-quick-swap": ["mod-menu", "dynamic-fps", "entityculling"],
    shulkerboxtooltip: ["mod-menu", "appleskin", "dynamic-fps"],
    "toggle-sprint": ["dynamic-fps", "entityculling", "sodium-extra"],
    "xaeros-world-map": ["xaeros-minimap", "dynamic-fps", "entityculling"],
    "appleskin": ["dynamic-fps", "entityculling"],
    "fps-reducer": ["dynamic-fps", "entityculling"],
    sodium: ["immediatelyfast", "entityculling", "dynamic-fps"]
  }
};

export const PRESET_SHARED_FALLBACKS: Partial<Record<Exclude<InstancePresetId, "none">, string[]>> = {
  "max-fps": [
    "dynamic-fps",
    "entityculling",
    "immediatelyfast",
    "modernfix",
    "lithium",
    "ferrite-core",
    "moreculling",
    "rrls",
    "badoptimizations",
    "fastquit",
    "better-block-entities",
    "saturn",
    "embeddium",
    "canary",
    "memoryleakfix"
  ],
  "shader-friendly": [
    "dynamic-fps",
    "entityculling",
    "immediatelyfast",
    "lithium",
    "ferrite-core",
    "sodium-extra",
    "moreculling",
    "enhanced-block-entities",
    "cull-leaves",
    "lambdynamiclights",
    "rrls",
    "badoptimizations",
    "fastquit",
    "fastquit-forge",
    "saturn",
    "embeddium",
    "oculus",
    "canary"
  ],
  "distant-horizons-worldgen": ["noisium", "starlight", "c2me", "modernfix", "dynamic-fps", "entityculling", "embeddium", "canary", "memoryleakfix"],
  pvp: [
    "dynamic-fps",
    "entityculling",
    "immediatelyfast",
    "sodium-extra",
    "lithium",
    "ferrite-core",
    "mod-menu",
    "no-chat-reports",
    "totemcounter",
    "potioncounter",
    "wi-zoom",
    "zoomify",
    "status-effect-timer",
    "fast-ip-ping",
    "moreculling",
    "rrls",
    "sodium-dynamic-lights",
    "scalablelux",
    "polypatcher",
    "polysprint",
    "phosphor-legacy-forge",
    "hytils-reborn",
    "rebind-quick-swap",
    "shulkerboxtooltip",
    "embeddium",
    "canary",
    "toggle-sprint",
    "xaeros-minimap",
    "xaeros-world-map",
    "appleskin",
    "fps-reducer",
    "clumps"
  ]
};

export const GLOBAL_SAFE_FALLBACKS = [
  "dynamic-fps",
  "entityculling",
  "immediatelyfast",
  "lithium",
  "ferrite-core",
  "modernfix",
  "memoryleakfix",
  "clumps",
  "embeddium",
  "canary",
  "toggle-sprint",
  "xaeros-minimap",
  "xaeros-world-map",
  "appleskin",
  "fps-reducer",
  "sodium-extra",
  "reeses-sodium-options",
  "moreculling",
  "rrls",
  "badoptimizations",
  "fastquit",
  "fastquit-forge",
  "better-block-entities",
  "enhanced-block-entities",
  "cull-leaves",
  "lambdynamiclights",
  "saturn",
  "mod-menu",
  "no-chat-reports",
  "totemcounter",
  "potioncounter",
  "wi-zoom",
  "zoomify",
  "status-effect-timer",
  "fast-ip-ping",
  "moreculling",
  "rrls",
  "sodium-dynamic-lights",
  "scalablelux",
  "polypatcher",
  "polysprint",
  "phosphor-legacy-forge",
  "hytils-reborn",
  "rebind-quick-swap",
  "shulkerboxtooltip"
];

export function uniqueCatalogIds(ids: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of ids) {
    const id = String(raw || "").trim();
    if (!id || seen.has(id) || !CATALOG_ID_SET.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function uniqueIds(ids: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of ids) {
    const id = String(raw || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function resolvePresetMcBucket(mcVersion: string): McPresetBucket {
  const normalized = String(mcVersion || "").trim().toLowerCase();
  const m = normalized.match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return "latest";
  const major = Number(m[1]);
  const minor = Number(m[2]);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return "latest";
  if (major < 1) return "legacy";
  if (major > 1) return "latest";
  if (minor <= 12) return "legacy";
  if (minor <= 16) return "classic";
  if (minor <= 20) return "modern";
  return "latest";
}

export function materializePresetVariant(variant: InstancePresetVariant, mcVersion: string): { variant: InstancePresetVariantBase; bucket: McPresetBucket } {
  const bucket = resolvePresetMcBucket(mcVersion);
  const override = variant.byMcBucket?.[bucket] ?? {};
  return {
    bucket,
    variant: {
      memoryMb: Number(override.memoryMb ?? variant.memoryMb),
      enableMods: uniqueCatalogIds(Array.isArray(override.enableMods) ? override.enableMods : variant.enableMods),
      enablePacks: uniqueIds(Array.isArray(override.enablePacks) ? override.enablePacks : variant.enablePacks)
    }
  };
}

export const MOD_ALTERNATIVES: Record<string, string[]> = {
  sodium: ["Try the Shader Friendly path (Iris + Sodium).", "Use Max FPS preset for a known-good baseline."],
  embeddium: ["Fallback to Sodium on Fabric/Quilt.", "Use FerriteCore + ModernFix when Embeddium build is unavailable."],
  oculus: ["Fallback to Iris on Fabric/Quilt.", "Use Embeddium + performance preset if shader bridge is unavailable."],
  canary: ["Fallback to Lithium (Fabric/Quilt).", "Use ModernFix + FerriteCore when Canary build is unavailable."],
  "toggle-sprint": ["Fallback to Dynamic FPS + Entity Culling for lightweight PvP UX."],
  "xaeros-minimap": ["Fallback to Xaero's World Map or keep PvP HUD packs enabled."],
  "xaeros-world-map": ["Fallback to Xaero's Minimap for match navigation awareness."],
  appleskin: ["Fallback to PvP HUD texture packs when AppleSkin is unavailable."],
  "fps-reducer": ["Fallback to Dynamic FPS for background/frame pacing optimization."],
  iris: ["Use Max FPS preset when shaders are not required.", "Try Complementary Unbound/Photon after refreshing packs."],
  c2me: ["Use Noisium + Starlight as fallback worldgen optimization.", "Use Distant Horizons preset without C2ME."],
  distanthorizons: ["Use Max FPS preset for stable vanilla-distance rendering.", "Try C2ME + Noisium workflow for worldgen speed."],
  "pvp-essentials-refined": [
    "Use Dynamic FPS + Entity Culling as a cross-version competitive fallback.",
    "Keep the PvP resource packs enabled for readability while mod fallback activates."
  ]
};

// All instance preset ids.
export function allInstancePresetIds(): InstancePresetId[] {
  return ["none", ...Object.keys(INSTANCE_PRESETS)] as InstancePresetId[];
}

export type ResolvedPresetVariant = {
  variant: InstancePresetVariantBase;
  sourceLoader: LoaderKind;
  mcBucket: McPresetBucket;
};

// Resolve a preset variant for any loader by preferring exact match and then safe fallbacks.
export function resolvePresetVariantForLoader(
  preset: InstancePreset,
  loader: LoaderKind,
  mcVersion: string
): ResolvedPresetVariant | null {
  const exact = preset.variants?.[loader];
  if (exact) {
    const effective = materializePresetVariant(exact, mcVersion);
    return { variant: effective.variant, sourceLoader: loader, mcBucket: effective.bucket };
  }

  const fallbackOrder: LoaderKind[] = ["fabric", "vanilla", "quilt", "forge", "neoforge"];
  for (const candidate of fallbackOrder) {
    const v = preset.variants?.[candidate];
    if (v) {
      const effective = materializePresetVariant(v, mcVersion);
      return { variant: effective.variant, sourceLoader: candidate, mcBucket: effective.bucket };
    }
  }
  return null;
}

// Available preset ids for loader.
export function availablePresetIdsForLoader(loader: LoaderKind): InstancePresetId[] {
  if (loader === "vanilla") return ["none"];
  return allInstancePresetIds();
}
