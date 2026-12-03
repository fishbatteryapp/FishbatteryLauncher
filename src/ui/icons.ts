// Icon assets and helpers that put icons on buttons.

// Apply icon-first button labels while keeping text readable.
export function setButtonIcon(btn: HTMLButtonElement | null, svgPath: string) {
  if (!btn) return;
  const label = btn.dataset.baseLabel || String(btn.textContent || "").trim();
  if (!label) return;
  btn.dataset.baseLabel = label;
  btn.innerHTML = `
    <svg class="btnIcon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="${svgPath}" fill="currentColor"></path>
    </svg>
    <span>${label}</span>
  `;
}

export function setButtonImageIcon(btn: HTMLButtonElement | null, src: string, alt = "") {
  if (!btn) return;
  const label = btn.dataset.baseLabel || String(btn.textContent || "").trim();
  if (!label) return;
  btn.dataset.baseLabel = label;
  btn.innerHTML = `
    <img class="btnIcon btnIconImage" src="${src}" alt="${alt}" aria-hidden="true" />
    <span>${label}</span>
  `;
}

export function setButtonAssetIcon(btn: HTMLButtonElement | null, src: string) {
  if (!btn) return;
  const label = btn.dataset.baseLabel || String(btn.textContent || "").trim();
  if (!label) return;
  btn.dataset.baseLabel = label;
  btn.innerHTML = `
    <span class="btnIcon btnIconMask" style="--btn-icon-url:url('${src}')"></span>
    <span>${label}</span>
  `;
}

export type ActionButtonIconKey = keyof typeof ICON_ASSETS | "join";

export function setActionButtonIconKey(btn: HTMLButtonElement | null, iconKey: ActionButtonIconKey) {
  if (!btn) return;
  btn.dataset.iconKey = iconKey;
}

export function setIconButtonAsset(btn: HTMLButtonElement | null, src: string, label = "") {
  if (!btn) return;
  if (label) btn.setAttribute("aria-label", label);
  btn.innerHTML = `<span class="btnIcon btnIconMask" style="--btn-icon-url:url('${src}')"></span>`;
}

export function setThumbAssetIcon(target: HTMLElement | null, src: string, label = "") {
  if (!target) return;
  if (label) target.setAttribute("aria-label", label);
  target.innerHTML = `<span class="instanceThumbAssetIcon" style="--thumb-icon-url:url('${src}')"></span>`;
}

export const TRASH_ICON_PATH =
  "M9.5 3.5c0-.83.67-1.5 1.5-1.5h2c.83 0 1.5.67 1.5 1.5V4h3.75C19.77 4 21 5.23 21 6.75S19.77 9.5 18.25 9.5H18l-1.02 9.2A4 4 0 0 1 13 22H11a4 4 0 0 1-3.98-3.3L6 9.5h-.25A2.75 2.75 0 0 1 3 6.75C3 5.23 4.23 4 5.75 4H9.5z";

export const JOIN_BUTTON_ICON_PATH = "M4 6h16v10H4zM2 4h20v14H2zM6 20h12v2H6z";

export const VANILLA_BUTTON_ICON_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAACXBIWXMAAAsTAAALEwEAmpwYAAABBklEQVR4nOWUMQrCQBBFH5g6dtraewELwc4beBDtBS+gYO0FxFYQK01vbSlewMbawEpgFsIym2wWLcQPA8nw57/dkF34F/WBBXCRWkjvI6FXwHjqBqyBYWhoG5groQ9gA4ylNtIre64ym1YBjp7QRPEmHtihCvASky/UJwszkuGVXUWsTN28NbS+DbgD08DQNAbgGnuKt+itgGcMYARkpX4O7ICB03P9wQCrTIa1XfkOXyOAUcpdbRRAW7lRyuerBYSWlQv6GGDk/Ay1gHPE9zaO71QF6ALb0i9oFbKbXGY7BKg4RMvSe1XwUw6cdhiDdVeCi96s7v5vch1PgL1U8dzkOv9hvQHB1L4BlVIn0wAAAABJRU5ErkJggg==";

export const ICON_ASSETS = {
  back: "/Icons/back-icon.svg",
  block: "/Icons/disable-icon.svg",
  box: "/Icons/box-icon.svg",
  forward: "/Icons/forward-icon.svg",
  browse: "/Icons/discover-icon.svg",
  capes: "/Icons/closet-icon.svg",
  cloudSync: "/Icons/cloud-sync-icon.svg",
  download: "/Icons/download-icon.svg",
  dotsVertical: "/Icons/vertical-dots-icon.svg",
  folder: "/Icons/folder-icon.svg",
  gear: "/Icons/settings-icon.svg",
  hammer: "/Icons/fix-icon.svg",
  home: "/Icons/home-icon.svg",
  library: "/Icons/library-icon.svg",
  multiplayer: "/Icons/multiplayer-icon.svg",
  play: "/Icons/play-icon.svg",
  plus: "/Icons/plus-icon.svg",
  preferred: "/Icons/preferred-icon.svg",
  refresh: "/Icons/refresh-icon.svg",
  signOut: "/Icons/sign-out-icon.svg",
  stop: "/Icons/stop-icon.svg",
  trash: "/Icons/trash-icon.svg",
  upload: "/Icons/upload-icon.svg",
  warning: "/Icons/warning-icon.svg",
  copy: "/Icons/copy-icon.svg",
  discord: "/Icons/discord-icon.svg",
  web: "/Icons/web-icon.svg",
  feedback: "/Icons/feedback-icon.svg"
} as const;
