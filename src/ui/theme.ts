// Launcher themes and accent colours.

export const OCEAN_THEME_DEFAULT_BG = "/ocean-theme-default.jpg";

export type ThemeId =
  | "ocean"
  | "dark"
  | "oled"
  | "system-default"
  | "windows-xp"
  | "end-dimension"
  | "nether-core"
  | "ice-frost"
  | "prism-style"
  | "creeper-mode"
  | "retro-2000s"
  | "rgb-gamer"
  | "glass-modern-w11"
  | "console-mode"
  | "dynamic-accent"
  | "time-of-day"
  | "biome-plains"
  | "biome-desert"
  | "biome-jungle"
  | "biome-snow"
  | "biome-cherry-grove"
  | "developer-mode"
  | "minimal-bw";

export const THEME_OPTIONS: Array<{ value: ThemeId; label: string }> = [
  { value: "ocean", label: "Ocean" },
  { value: "dark", label: "Dark" },
  { value: "oled", label: "OLED" },
  { value: "system-default", label: "System Default" },
  { value: "windows-xp", label: "Windows XP" },
  { value: "end-dimension", label: "End Dimension" },
  { value: "nether-core", label: "Nether Core" },
  { value: "ice-frost", label: "Ice / Frost" },
  { value: "prism-style", label: "Prism Style (Minimal Flat)" },
  { value: "creeper-mode", label: "Creeper Mode" },
  { value: "retro-2000s", label: "Retro 2000s" },
  { value: "rgb-gamer", label: "RGB Gamer" },
  { value: "glass-modern-w11", label: "Glass (Modern Windows 11)" },
  { value: "console-mode", label: "Console Mode" },
  { value: "dynamic-accent", label: "Dynamic Accent Theme" },
  { value: "time-of-day", label: "Time-of-Day Theme" },
  { value: "biome-plains", label: "Biome: Plains" },
  { value: "biome-desert", label: "Biome: Desert" },
  { value: "biome-jungle", label: "Biome: Jungle" },
  { value: "biome-snow", label: "Biome: Snow" },
  { value: "biome-cherry-grove", label: "Biome: Cherry Grove" },
  { value: "developer-mode", label: "Developer Mode" },
  { value: "minimal-bw", label: "Minimal B&W" }
];

export const THEME_BEHAVIOR_TEXT: Record<ThemeId, string> = {
  ocean: "Calm blue/teal look with soft depth and smooth contrast.",
  dark: "Neutral charcoal UI optimized for readability during long sessions.",
  oled: "True-black high-contrast UI tuned for OLED displays.",
  "system-default": "Follows your OS dark/light appearance and adapts accent behavior.",
  "windows-xp": "Retro glossy XP-style chrome with classic blue desktop feel.",
  "end-dimension": "Deep violet atmosphere with soft glow accents.",
  "nether-core": "Dark red/orange high-energy style inspired by the Nether.",
  "ice-frost": "Cool frosted blues with crisp contrast and calm visuals.",
  "prism-style": "Minimal flat surfaces with a clean productivity-first layout.",
  "creeper-mode": "Matte dark base with bright creeper-green accents.",
  "retro-2000s": "Early-2000s glossy UI vibe with modern spacing.",
  "rgb-gamer": "Dark base with subtle animated neon color energy.",
  "glass-modern-w11": "Modern acrylic-style translucent panels and layered depth.",
  "console-mode": "Larger controls and spacing for dashboard-like usability.",
  "dynamic-accent": "User-driven accent, radius and border customization.",
  "time-of-day": "Auto-switches style through morning/day/evening/night.",
  "biome-plains": "Soft green natural palette inspired by plains biomes.",
  "biome-desert": "Warm sandy palette with subdued earth tones.",
  "biome-jungle": "Dense green contrast with humid jungle mood.",
  "biome-snow": "Cold pale palette inspired by snowy biomes.",
  "biome-cherry-grove": "Gentle pink/cherry tones with soft contrast.",
  "developer-mode": "Terminal-inspired mono style with utilitarian emphasis.",
  "minimal-bw": "Monochrome grayscale style focused on structure and clarity."
};

export const THEME_DEFAULT_ACCENT: Record<Exclude<ThemeId, "system-default" | "time-of-day">, string> = {
  ocean: "#6fd3ff",
  dark: "#57d2ff",
  oled: "#6ef3b2",
  "windows-xp": "#2f7fde",
  "end-dimension": "#b983ff",
  "nether-core": "#ff6b4d",
  "ice-frost": "#87d6ff",
  "prism-style": "#5ea3ff",
  "creeper-mode": "#62e566",
  "retro-2000s": "#7ac3ff",
  "rgb-gamer": "#5b8bff",
  "glass-modern-w11": "#C5E4F2",
  "console-mode": "#6bd5ff",
  "dynamic-accent": "#3ddc84",
  "biome-plains": "#8bd16f",
  "biome-desert": "#e6be72",
  "biome-jungle": "#4fd184",
  "biome-snow": "#98d5ff",
  "biome-cherry-grove": "#f49cd0",
  "developer-mode": "#8ad4ff",
  "minimal-bw": "#d9d9d9"
};

export const PREMIUM_THEMES = new Set<ThemeId>([
  "windows-xp",
  "end-dimension",
  "nether-core",
  "ice-frost",
  "retro-2000s",
  "rgb-gamer",
  "glass-modern-w11",
  "console-mode",
  "dynamic-accent",
  "biome-jungle",
  "biome-snow",
  "biome-cherry-grove",
  "developer-mode"
]);

export const THEME_ID_SET = new Set<ThemeId>(THEME_OPTIONS.map((o) => o.value));

// Hex to rgb triplet.
export function hexToRgbTriplet(hex: string) {
  const m = String(hex || "").trim().match(/^#?([a-fA-F0-9]{6})$/);
  if (!m) return "61,220,132";
  const v = m[1];
  const r = parseInt(v.slice(0, 2), 16);
  const g = parseInt(v.slice(2, 4), 16);
  const b = parseInt(v.slice(4, 6), 16);
  return `${r},${g},${b}`;
}

// Get system accent color.
export function getSystemAccentColor() {
  if (navigator.platform.toLowerCase().includes("win")) return "#4cc2ff";
  if (navigator.platform.toLowerCase().includes("mac")) return "#5ac8fa";
  return "#50d1b8";
}

// Css color to hex.
export function cssColorToHex(input: string): string | null {
  const raw = String(input || "").trim();
  const hex6 = raw.match(/^#([0-9a-fA-F]{6})$/);
  if (hex6) return `#${hex6[1].toLowerCase()}`;
  const hex3 = raw.match(/^#([0-9a-fA-F]{3})$/);
  if (hex3) {
    const h = hex3[1];
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toLowerCase();
  }

  const rgb = raw.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i);
  if (!rgb) return null;
  const nums = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])].map((n) => Math.max(0, Math.min(255, n)));
  return `#${nums.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

// Ideal symbol color.
export function idealSymbolColor(bgHex: string): string {
  const m = String(bgHex || "").trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return "#d9ebfb";
  const hex = m[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.55 ? "#101820" : "#d9ebfb";
}

// Resolve effective theme.
export function resolveEffectiveTheme(theme: ThemeId): Exclude<ThemeId, "system-default" | "time-of-day"> {
  if (theme === "system-default") {
    const dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    return dark ? "dark" : "ice-frost";
  }
  if (theme === "time-of-day") {
    const hour = new Date().getHours();
    if (hour >= 0 && hour < 5) return "oled";
    if (hour >= 5 && hour < 12) return "ice-frost";
    if (hour >= 12 && hour < 18) return "prism-style";
    if (hour >= 18 && hour < 22) return "dark";
    return "oled";
  }
  return theme;
}

// Default accent for theme.
export function defaultAccentForTheme(theme: ThemeId): string {
  if (theme === "system-default") return getSystemAccentColor();
  const effective = resolveEffectiveTheme(theme);
  return THEME_DEFAULT_ACCENT[effective] || "#6fd3ff";
}
