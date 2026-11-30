// File pickers that read images as data URLs.

// Pick image as data url.
export async function pickImageAsDataUrl(): Promise<string | null> {
  return new Promise((resolve) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept =
      ".png,.jpg,.jpeg,.jfif,.webp,.gif,.bmp,image/png,image/jpeg,image/jpg,image/webp,image/gif,image/bmp";
    inp.style.position = "fixed";
    inp.style.left = "-99999px";
    inp.style.top = "0";
    let settled = false;

    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      try {
        inp.remove();
      } catch {}
      resolve(value);
    };

    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      const name = String(file.name || "").toLowerCase();
      const looksLikeImage =
        (typeof file.type === "string" && file.type.startsWith("image/")) ||
        /\.(png|jpg|jpeg|jfif|webp|gif|bmp)$/i.test(name);
      if (!looksLikeImage) {
        alert("Unsupported image type. Please choose PNG, JPG, JPEG, GIF, WEBP, or BMP.");
        finish(null);
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        alert("Image is too large. Please choose one smaller than 4 MB.");
        finish(null);
        return;
      }
      void (async () => {
        const dataUrl = await normalizeBackgroundImageDataUrl(file);
        finish(dataUrl);
      })();
    };

    inp.addEventListener("cancel", () => finish(null));
    document.body.appendChild(inp);
    inp.click();
  });
}

export async function pickPngTextureDataUrl(): Promise<string | null> {
  return new Promise((resolve) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".png,image/png";
    inp.style.position = "fixed";
    inp.style.left = "-99999px";
    inp.style.top = "0";
    let settled = false;

    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      try {
        inp.remove();
      } catch {}
      resolve(value);
    };

    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      const name = String(file.name || "").toLowerCase();
      const isPng = file.type === "image/png" || /\.png$/i.test(name);
      if (!isPng) {
        alert("Cape textures must be PNG files.");
        finish(null);
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        alert("Cape texture is too large. Please choose one smaller than 2 MB.");
        finish(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => finish(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => finish(null);
      reader.readAsDataURL(file);
    };

    inp.addEventListener("cancel", () => finish(null));
    document.body.appendChild(inp);
    inp.click();
  });
}

export async function normalizeBackgroundImageDataUrl(file: File): Promise<string | null> {
  const readAsDataUrl = (f: File) =>
    new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(f);
    });

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = objectUrl;
    });
    if (!img) return await readAsDataUrl(file);

    const maxSide = 1600;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (w <= 0 || h <= 0) return await readAsDataUrl(file);

    const scale = Math.min(1, maxSide / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return await readAsDataUrl(file);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const tryFormats = [
      () => canvas.toDataURL("image/jpeg", 0.82),
      () => canvas.toDataURL("image/jpeg", 0.74),
      () => canvas.toDataURL("image/jpeg", 0.66),
      () => canvas.toDataURL("image/jpeg", 0.58)
    ];

    let chosen: string | null = null;
    for (const make of tryFormats) {
      const out = make();
      if (!out || !/^data:image\//.test(out)) continue;
      chosen = out;
      if (out.length <= 900_000) break;
    }

    if (!chosen) return await readAsDataUrl(file);
    if (chosen.length > 1_200_000) {
      alert("Image is too detailed for custom background. Try a smaller file.");
      return null;
    }
    return chosen;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
