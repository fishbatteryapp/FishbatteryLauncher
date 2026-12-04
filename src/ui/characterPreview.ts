// Skin and cape previews: 2D images and the 3D character viewer.
import { convertFileSrc } from "@tauri-apps/api/core";

export const characterPreviewHandles = new WeakMap<HTMLElement, { viewer: any; controls: any; resize?: ResizeObserver }>();

export const capePreviewCache = new Map<string, string | null>();

export const skinPreviewCache = new Map<string, string | null>();

export const skinDefaultDataUrlCache = new Map<string, string>();

export async function fetchImageAsDataUrl(sourceUrl: string): Promise<string> {
  const hit = skinDefaultDataUrlCache.get(sourceUrl);
  if (hit) return hit;
  const res = await fetch(sourceUrl, { cache: "force-cache" });
  if (!res.ok) throw new Error(`Could not load default skin (${res.status})`);
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(typeof fr.result === "string" ? fr.result : "");
    fr.onerror = () => reject(fr.error || new Error("Could not read default skin"));
    fr.readAsDataURL(blob);
  });
  if (!/^data:image\/png;base64,/i.test(dataUrl)) throw new Error("Default skin must be PNG.");
  skinDefaultDataUrlCache.set(sourceUrl, dataUrl);
  return dataUrl;
}

export async function buildSkinPanelPreviewDataUrl(
  sourceUrl: string,
  variant: "CLASSIC" | "SLIM" = "CLASSIC"
): Promise<string | null> {
  const src = String(sourceUrl || "").trim();
  if (!src) return null;
  const cacheKey = `${variant}:${src}`;
  if (skinPreviewCache.has(cacheKey)) return skinPreviewCache.get(cacheKey) ?? null;
  // Avoid creating one WebGL context per tile preview (can exceed browser limits).
  // The interactive mannequin still uses skinview3d/WebGL; list tiles use 2D previews only.
  const preview = await buildSkinPanelPreviewDataUrlFallback2d(src, variant);
  skinPreviewCache.set(cacheKey, preview);
  return preview;
}

export async function buildSkinPanelPreviewDataUrlFallback2d(
  sourceUrl: string,
  variant: "CLASSIC" | "SLIM"
): Promise<string | null> {
  const loaded = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = sourceUrl;
  });
  if (!loaded) return null;
  const w = Number(loaded.naturalWidth || 0);
  const h = Number(loaded.naturalHeight || 0);
  if (w <= 0 || h <= 0) return null;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = w;
  sourceCanvas.height = h;
  const sctx = sourceCanvas.getContext("2d");
  if (!sctx) return null;
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(loaded, 0, 0);

  const unit = Math.max(1, Math.floor(w / 64));
  const outW = 120;
  const outH = 170;
  const out = document.createElement("canvas");
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, outW, outH);

  const px = 5;
  const modelX = Math.round((outW - 16 * px) / 2);
  const modelY = Math.round((outH - 32 * px) / 2);
  // 2D thumbnail projection can mis-sample slim UV columns on some skins.
  // Use classic arm width in thumbnails to keep previews stable.
  const armWidth = 4;
  const draw = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) => {
    ctx.drawImage(
      sourceCanvas,
      sx * unit,
      sy * unit,
      sw * unit,
      sh * unit,
      modelX + dx * px,
      modelY + dy * px,
      sw * px,
      sh * px
    );
  };
  draw(8, 8, 8, 8, 4, 0);
  if (h >= 64) draw(40, 8, 8, 8, 4, 0);
  draw(20, 20, 8, 12, 4, 8);
  if (h >= 64) draw(20, 36, 8, 12, 4, 8);
  draw(44, 20, armWidth, 12, 0, 8);
  if (h >= 64) draw(44, 36, armWidth, 12, 0, 8);
  draw(h >= 64 ? 36 : 44, h >= 64 ? 52 : 20, armWidth, 12, 12, 8);
  if (h >= 64) draw(52, 52, armWidth, 12, 12, 8);
  draw(4, 20, 4, 12, 4, 20);
  draw(h >= 64 ? 20 : 4, h >= 64 ? 52 : 20, 4, 12, 8, 20);
  if (h >= 64) {
    draw(4, 36, 4, 12, 4, 20);
    draw(4, 52, 4, 12, 8, 20);
  }
  return out.toDataURL("image/png");
}

export async function setSkinPreviewImage(
  imgEl: HTMLImageElement,
  sourceUrl: string,
  variant: "CLASSIC" | "SLIM" = "CLASSIC"
) {
  try {
    const preview = await buildSkinPanelPreviewDataUrl(sourceUrl, variant);
    imgEl.src = preview || sourceUrl;
  } catch {
    imgEl.src = sourceUrl;
  }
}

// Build cape panel preview data url.
export async function buildCapePanelPreviewDataUrl(sourceUrl: string): Promise<string | null> {
  const src = String(sourceUrl || "").trim();
  if (!src) return null;
  if (capePreviewCache.has(src)) return capePreviewCache.get(src) ?? null;

  const loaded = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  if (!loaded) {
    capePreviewCache.set(src, null);
    return null;
  }

  const w = Number(loaded.naturalWidth || 0);
  const h = Number(loaded.naturalHeight || 0);
  if (w <= 0 || h <= 0) {
    capePreviewCache.set(src, null);
    return null;
  }

  // Minecraft cape back panel in the classic cape atlas (the visible outside on player back):
  // 64x32 logical texture: x=1..10, y=1..16 (10x16)
  // Many cape textures are exact scale multiples of this.
  const scale = Math.max(1, Math.floor(w / 64));
  const sx = 1 * scale;
  const sy = 1 * scale;
  const sw = 10 * scale;
  const sh = 16 * scale;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = w;
  sourceCanvas.height = h;
  const sctx = sourceCanvas.getContext("2d");
  if (!sctx) {
    capePreviewCache.set(src, null);
    return null;
  }
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(loaded, 0, 0);

  if (sx + sw > w || sy + sh > h) {
    capePreviewCache.set(src, null);
    return null;
  }

  let patch: Uint8ClampedArray;
  try {
    patch = sctx.getImageData(sx, sy, sw, sh).data;
  } catch {
    capePreviewCache.set(src, null);
    return null;
  }
  let hasPixels = false;
  for (let i = 3; i < patch.length; i += 4) {
    if (patch[i] > 8) {
      hasPixels = true;
      break;
    }
  }
  if (!hasPixels) {
    capePreviewCache.set(src, null);
    return null;
  }

  const outW = 80;
  const outH = 128;
  const out = document.createElement("canvas");
  out.width = outW;
  out.height = outH;
  const octx = out.getContext("2d");
  if (!octx) {
    capePreviewCache.set(src, null);
    return null;
  }
  octx.imageSmoothingEnabled = false;
  octx.clearRect(0, 0, outW, outH);

  // Keep cape proportions and center in tile.
  const drawH = outH;
  const drawW = Math.round((sw / sh) * drawH);
  const dx = Math.round((outW - drawW) / 2);
  octx.drawImage(sourceCanvas, sx, sy, sw, sh, dx, 0, drawW, drawH);

  const preview = out.toDataURL("image/png");
  capePreviewCache.set(src, preview);
  return preview;
}

// Set cape preview image.
export async function setCapePreviewImage(imgEl: HTMLImageElement, sourceUrl: string) {
  try {
    const preview = await buildCapePanelPreviewDataUrl(sourceUrl);
    imgEl.src = preview || sourceUrl;
  } catch {
    imgEl.src = sourceUrl;
  }
}

// Dispose character preview for a host.
export function disposeCharacterPreview(hostEl: HTMLElement | null) {
  if (!hostEl) return;
  const handle = characterPreviewHandles.get(hostEl);
  if (!handle) return;
  handle.resize?.disconnect();
  try {
    handle.controls?.dispose?.();
  } catch {}
  try {
    handle.viewer?.dispose?.();
  } catch {}
  characterPreviewHandles.delete(hostEl);
}

export function disposeCharacterPreviewsWithin(rootEl: HTMLElement | null) {
  if (!rootEl) return;
  rootEl.querySelectorAll<HTMLElement>(".capeMannequinHost").forEach((host) => disposeCharacterPreview(host));
}

export function getCapeTextureSourceUrl(capeItem: any): string | null {
  const candidate = String(
    capeItem?.fileDataUrl ||
      capeItem?.downloadUrl ||
      capeItem?.url ||
      capeItem?.previewDataUrl ||
      ""
  ).trim();
  return candidate || null;
}

export function getCapeViewerTextureSourceUrl(capeItem: any): string | null {
  const dataUrl = String(capeItem?.fileDataUrl || "").trim();
  if (dataUrl) return dataUrl;
  const fullPath = String(capeItem?.fullPath || "").trim();
  if (fullPath) {
    try {
      return convertFileSrc(fullPath);
    } catch {}
  }
  return getCapeTextureSourceUrl(capeItem);
}

export function configureCharacterViewer(viewer: any, mode: "skin" | "cape") {
  viewer.background = null;
  if (mode === "cape") {
    viewer.fov = 26;
    viewer.zoom = 0.72;
    viewer.playerObject.rotation.y = Math.PI;
    viewer.camera.position.set(0, 2, 32);
    if (viewer.playerObject?.skin) viewer.playerObject.skin.visible = false;
  } else {
    viewer.fov = 34;
    viewer.zoom = 0.48;
    viewer.playerObject.rotation.y = 0;
    viewer.camera.position.set(0, 0, 56);
    if (viewer.playerObject?.skin) viewer.playerObject.skin.visible = true;
  }

  const controls = viewer.controls;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.enableDamping = true;
  controls.rotateSpeed = 0.9;
  controls.target.set(0, mode === "cape" ? 2 : 0, 0);
  controls.update();
}
