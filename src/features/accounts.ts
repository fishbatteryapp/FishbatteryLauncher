// Minecraft and Fishbattery accounts: account menu, sign-in/2FA/profile dialogs, subscription.
import { ICON_ASSETS, setButtonAssetIcon, setIconButtonAsset } from "../ui/icons";
import { LauncherAuthFormResult, LauncherProfileFormResult } from "../types";
import { accountAdd, accountAvatarImg, accountDropdown, accountItems, accountName, accountSub, instanceAccount, statusText } from "../ui/elements";
import { appendLog } from "./logs";
import { backend } from "@/compat";
import { ensureCloudSyncTimer, refreshCloudWorldSyncState } from "./worldsSync";
import { fallbackAvatarDataUrl, refreshSidebarCharacterPreview, renderCapesView } from "./skinsCapes";
import { formatPlaytime } from "../util/format";
import { getLauncherDisplayName, getLauncherTier } from "./instances";
import { guarded, openUpgradeFlow, setStatus } from "./core";
import { makeInput, showLauncherAlert, showLauncherConfirm } from "../ui/controls";
import { renderSponsoredBannerState } from "./ads";
import { state } from "../state";
import { uiState } from "../uiState";

export function getPrimaryMinecraftAccount() {
  const accounts = state.accounts?.accounts ?? [];
  const activeId = state.accounts?.activeId ?? null;
  return accounts.find((account: any) => account.id === activeId) ?? accounts[0] ?? null;
}

// Has premium.
export function hasPremium(): boolean {
  const tier = getLauncherTier();
  return tier === "premium" || tier === "founder";
}

// Render profile image.
export function renderProfileImage(summary: Awaited<ReturnType<typeof backend.profileGetSummary>>, tierLabel: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, "#07131b");
  gradient.addColorStop(1, "#0d2434");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(40, 40, canvas.width - 80, canvas.height - 80);

  ctx.fillStyle = "#e8f6ff";
  ctx.font = "bold 46px 'Segoe UI', sans-serif";
  ctx.fillText("Fishbattery Profile Showcase", 70, 120);

  ctx.fillStyle = "#9fc2d8";
  ctx.font = "24px 'Segoe UI', sans-serif";
  ctx.fillText(`Tier: ${tierLabel}`, 70, 165);
  ctx.fillText(`Generated: ${new Date(summary.generatedAt).toLocaleString()}`, 70, 200);

  const cards = [
    `Playtime: ${formatPlaytime(summary.totals.totalPlaytimeMs)}`,
    `Installed mods: ${summary.totals.installedMods}`,
    `Instances: ${summary.totals.instances}`,
    `Hardware (public): ${summary.hardwarePublic.cpuCores} cores, ${summary.hardwarePublic.ram} RAM`
  ];

  ctx.font = "bold 28px 'Segoe UI', sans-serif";
  let y = 270;
  for (const line of cards) {
    ctx.fillStyle = "#dff5ff";
    ctx.fillText(line, 80, y);
    y += 56;
  }

  return canvas;
}

// ---------------- Accounts ----------------
export function getAccountLabel(a: any) {
  return a?.name ?? a?.username ?? a?.profileName ?? a?.id ?? "Account";
}

// Run launcher account action.
export async function runLauncherAccountAction(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err: unknown) {
    const message =
      (err && typeof err === "object" && "message" in err && String((err as { message?: unknown }).message)) ||
      "Launcher account request failed.";
    alert(message);
  }
}

export async function promptLauncherSignInOnStartup() {
  if (uiState.launcherSignInPromptShown) return;
  uiState.launcherSignInPromptShown = true;
  if (!state.launcherAccount?.configured) return;
  if (state.launcherAccount?.activeAccountId) return;

  const accountError = String(state.launcherAccount?.error || "").toLowerCase();
  if (accountError.includes("could not reach") || accountError.includes("network")) return;

  try {
    const values = await openLauncherAuthDialog("login");
    if (!values) return;
    if (values.action === "google") {
      await showLauncherAlert("A browser window will open for Google sign-in. Complete it, then return to the launcher.");
      const googleResult = await backend.launcherAccountGoogleLogin();
      if (googleResult?.requiresTwoFactor) {
        const code = await openLauncherTwoFactorDialog();
        if (!code) return;
        state.launcherAccount = await backend.launcherAccountLogin2fa(googleResult.challengeToken, code);
      } else {
        state.launcherAccount = googleResult.state;
      }
    } else if (values.mode === "register") {
      state.launcherAccount = await backend.launcherAccountRegister(values.email, values.password, values.displayName);
    } else {
      const loginResult = await backend.launcherAccountLogin(values.email, values.password);
      if (loginResult?.requiresTwoFactor) {
        const code = await openLauncherTwoFactorDialog();
        if (!code) return;
        state.launcherAccount = await backend.launcherAccountLogin2fa(loginResult.challengeToken, code);
      } else {
        state.launcherAccount = loginResult.state;
      }
    }
    await refreshLauncherSubscription();
    await renderAccounts();
  } catch (err: unknown) {
    const message =
      (err && typeof err === "object" && "message" in err && String((err as { message?: unknown }).message)) ||
      "Launcher account request failed.";
    await showLauncherAlert(message);
  }
}

// Refresh launcher subscription.
export async function refreshLauncherSubscription() {
  if (!state.launcherAccount?.activeAccountId) {
    state.launcherSubscription = null;
    await refreshCloudWorldSyncState();
    return;
  }
  try {
    state.launcherSubscription = await backend.launcherAccountGetSubscriptionStatus();
  } catch {
    state.launcherSubscription = null;
  }
  await refreshCloudWorldSyncState();
}

// Open launcher two factor dialog.
export async function openLauncherTwoFactorDialog(): Promise<string | null> {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.style.position = "fixed";
    backdrop.style.inset = "0";
    backdrop.style.background = "rgba(5, 12, 22, 0.72)";
    backdrop.style.display = "grid";
    backdrop.style.placeItems = "center";
    backdrop.style.zIndex = "100000";

    const panel = document.createElement("div");
    panel.style.width = "min(420px, calc(100vw - 24px))";
    panel.style.padding = "14px";
    panel.style.borderRadius = "14px";
    panel.style.border = "1px solid var(--line)";
    panel.style.background = "var(--panel)";
    panel.style.boxShadow = "0 16px 50px rgba(0,0,0,.45)";

    const title = document.createElement("h3");
    title.textContent = "Authenticator code required";
    title.style.margin = "0 0 8px";

    const hint = document.createElement("p");
    hint.className = "muted";
    hint.style.margin = "0 0 10px";
    hint.textContent = "Enter the 6-digit code from your authenticator app.";

    const field = document.createElement("label");
    field.style.display = "grid";
    field.style.gap = "6px";
    field.style.marginBottom = "10px";
    const fieldLabel = document.createElement("span");
    fieldLabel.className = "muted";
    fieldLabel.style.fontSize = "12px";
    fieldLabel.textContent = "Code";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "input";
    input.inputMode = "numeric";
    input.maxLength = 6;
    input.placeholder = "123456";
    field.append(fieldLabel, input);

    const status = document.createElement("p");
    status.className = "muted";
    status.style.margin = "6px 0 0";
    status.style.fontSize = "13px";

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "8px";
    const cancelBtn = document.createElement("button");
    cancelBtn.className = "btn";
    cancelBtn.textContent = "Cancel";
    const verifyBtn = document.createElement("button");
    verifyBtn.className = "btn ok";
    verifyBtn.textContent = "Verify code";
    actions.append(cancelBtn, verifyBtn);

    panel.append(title, hint, field, actions, status);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    const cleanup = () => {
      backdrop.remove();
      document.removeEventListener("keydown", onEsc);
    };
    const finish = (value: string | null) => {
      cleanup();
      resolve(value);
    };
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") finish(null);
    };
    document.addEventListener("keydown", onEsc);
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) finish(null);
    });
    cancelBtn.onclick = () => finish(null);

    const submit = () => {
      const code = input.value.replace(/\s+/g, "");
      if (!/^\d{6}$/.test(code)) {
        status.textContent = "Enter a valid 6-digit code.";
        return;
      }
      finish(code);
    };
    verifyBtn.onclick = submit;
    input.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      submit();
    });
    input.focus();
  });
}

// Open launcher auth dialog.
export async function openLauncherAuthDialog(mode: "login" | "register"): Promise<LauncherAuthFormResult> {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.style.position = "fixed";
    backdrop.style.inset = "0";
    backdrop.style.background = "rgba(5, 12, 22, 0.72)";
    backdrop.style.display = "grid";
    backdrop.style.placeItems = "center";
    backdrop.style.zIndex = "99999";

    const panel = document.createElement("div");
    panel.style.width = "min(520px, calc(100vw - 24px))";
    panel.style.padding = "14px";
    panel.style.borderRadius = "14px";
    panel.style.border = "1px solid var(--line)";
    panel.style.background = "var(--panel)";
    panel.style.boxShadow = "0 16px 50px rgba(0,0,0,.45)";

    const kicker = document.createElement("p");
    kicker.textContent = "FISHBATTERY ACCOUNT";
    kicker.style.margin = "0 0 4px";
    kicker.style.fontSize = "12px";
    kicker.style.letterSpacing = "1px";
    kicker.style.color = "var(--accent)";

    const title = document.createElement("h3");
    title.style.margin = "0 0 10px";

    const makeInput = (labelText: string, type = "text", placeholder = "") => {
      const wrap = document.createElement("label");
      wrap.style.display = "grid";
      wrap.style.gap = "6px";
      wrap.style.marginBottom = "10px";
      const label = document.createElement("span");
      label.textContent = labelText;
      label.style.fontSize = "12px";
      label.className = "muted";
      const input = document.createElement("input");
      input.type = type;
      input.placeholder = placeholder;
      input.className = "input";
      wrap.append(label, input);
      return { wrap, input };
    };

    const modeRow = document.createElement("div");
    modeRow.style.display = "flex";
    modeRow.style.gap = "8px";
    modeRow.style.margin = "0 0 12px";

    const loginModeBtn = document.createElement("button");
    loginModeBtn.type = "button";
    loginModeBtn.className = "btn";
    loginModeBtn.textContent = "Sign in";

    const registerModeBtn = document.createElement("button");
    registerModeBtn.type = "button";
    registerModeBtn.className = "btn";
    registerModeBtn.textContent = "Create account";
    modeRow.append(loginModeBtn, registerModeBtn);

    const providerTitle = document.createElement("h4");
    providerTitle.textContent = "Continue with";
    providerTitle.style.margin = "0 0 8px";
    providerTitle.style.fontSize = "22px";

    const providerGrid = document.createElement("div");
    providerGrid.style.display = "grid";
    providerGrid.style.gridTemplateColumns = "repeat(2, minmax(0, 1fr))";
    providerGrid.style.gap = "8px";
    providerGrid.style.marginBottom = "10px";

    const makeProviderBtn = (label: string, enabled = false) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn";
      btn.textContent = label;
      btn.style.width = "100%";
      if (String(label || "").trim().toLowerCase() === "discord") {
        setButtonAssetIcon(btn, ICON_ASSETS.discord);
      }
      if (!enabled) {
        btn.disabled = true;
        btn.style.opacity = "0.6";
        btn.style.cursor = "not-allowed";
      }
      return btn;
    };

    providerGrid.append(
      makeProviderBtn("Discord"),
      makeProviderBtn("GitHub"),
      makeProviderBtn("Microsoft"),
      makeProviderBtn("Google", true),
      makeProviderBtn("Steam"),
      makeProviderBtn("GitLab")
    );

    const passwordSubtitle = document.createElement("h4");
    passwordSubtitle.style.margin = "0 0 8px";
    passwordSubtitle.style.fontSize = "22px";

    const emailField = makeInput("Email", "email", "you@example.com");
    const displayNameField = makeInput("Username (unique)", "text", "Choose a unique username");
    displayNameField.input.maxLength = 32;
    const passwordField = makeInput("Password", "password", "Password");
    const confirmPasswordField = makeInput("Confirm password", "password", "Confirm password");

    const statusText = document.createElement("p");
    statusText.className = "muted";
    statusText.style.margin = "6px 0 0";
    statusText.style.fontSize = "13px";

    panel.appendChild(kicker);
    panel.appendChild(title);
    panel.appendChild(modeRow);
    panel.appendChild(providerTitle);
    panel.appendChild(providerGrid);
    panel.appendChild(passwordSubtitle);
    panel.appendChild(emailField.wrap);
    panel.appendChild(displayNameField.wrap);
    panel.appendChild(passwordField.wrap);
    panel.appendChild(confirmPasswordField.wrap);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.justifyContent = "space-between";
    actions.style.alignItems = "center";
    actions.style.gap = "8px";
    actions.style.marginTop = "4px";

    const leftActions = document.createElement("div");
    leftActions.style.display = "flex";
    leftActions.style.gap = "8px";

    const cancelBtn = document.createElement("button");
    cancelBtn.className = "btn";
    cancelBtn.textContent = "Back";

    const submitBtn = document.createElement("button");
    submitBtn.className = "btn ok";
    submitBtn.textContent = "Sign in";

    leftActions.append(cancelBtn, submitBtn);
    actions.append(leftActions);
    panel.appendChild(actions);
    panel.appendChild(statusText);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    let currentMode: "login" | "register" = mode;

    const cleanup = () => {
      backdrop.remove();
      document.removeEventListener("keydown", onEsc);
    };

    const finish = (value: LauncherAuthFormResult) => {
      cleanup();
      resolve(value);
    };

    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") finish(null);
    };
    document.addEventListener("keydown", onEsc);

    const setStatus = (text: string) => {
      statusText.textContent = text;
    };

    const setMode = (nextMode: "login" | "register") => {
      currentMode = nextMode;
      const isRegister = currentMode === "register";
      title.textContent = isRegister ? "Create account" : "Sign in";
      passwordSubtitle.textContent = isRegister ? "Or create an account yourself" : "Or use a password";
      submitBtn.textContent = isRegister ? "Create account" : "Sign in";
      loginModeBtn.className = isRegister ? "btn" : "btn ok";
      registerModeBtn.className = isRegister ? "btn ok" : "btn";
      displayNameField.wrap.style.display = isRegister ? "grid" : "none";
      confirmPasswordField.wrap.style.display = isRegister ? "grid" : "none";
      setStatus(isRegister ? "Create your account to get started." : "Sign in with your account.");
    };

    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) finish(null);
    });

    loginModeBtn.onclick = () => setMode("login");
    registerModeBtn.onclick = () => setMode("register");

    const googleBtn = Array.from(providerGrid.querySelectorAll("button")).find((b) => b.textContent === "Google");
    if (googleBtn) {
      googleBtn.onclick = () => finish({ action: "google" });
    }

    cancelBtn.onclick = () => finish(null);
    const submitAuth = () => {
      const email = emailField.input.value.trim();
      const password = passwordField.input.value;
      const displayName = displayNameField.input.value.trim();
      if (!email || !password) {
        setStatus("Please enter your email and password.");
        return;
      }
      if (currentMode === "register" && !displayName) {
        setStatus("Please choose a unique username.");
        return;
      }
      if (currentMode === "register" && password !== confirmPasswordField.input.value) {
        setStatus("Passwords do not match.");
        return;
      }
      finish(
        currentMode === "register"
          ? { action: "credentials", mode: "register", email, password, displayName }
          : { action: "credentials", mode: "login", email, password }
      );
    };
    submitBtn.onclick = submitAuth;

    passwordField.input.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      if (currentMode !== "login") return;
      ev.preventDefault();
      submitAuth();
    });
    confirmPasswordField.input.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      if (currentMode !== "register") return;
      ev.preventDefault();
      submitAuth();
    });

    setMode(mode);
    if (mode === "register") {
      displayNameField.input.focus();
    } else {
      emailField.input.focus();
    };
  });
}

// Open launcher profile dialog.
export async function openLauncherProfileDialog(current: {
  displayName?: string | null;
  avatarUrl?: string | null;
}): Promise<LauncherProfileFormResult> {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.style.position = "fixed";
    backdrop.style.inset = "0";
    backdrop.style.background = "rgba(5, 12, 22, 0.72)";
    backdrop.style.display = "grid";
    backdrop.style.placeItems = "center";
    backdrop.style.zIndex = "99999";

    const panel = document.createElement("div");
    panel.style.width = "min(500px, calc(100vw - 24px))";
    panel.style.padding = "14px";
    panel.style.borderRadius = "14px";
    panel.style.border = "1px solid var(--line)";
    panel.style.background = "var(--panel)";
    panel.style.boxShadow = "0 16px 50px rgba(0,0,0,.45)";

    const title = document.createElement("h3");
    title.textContent = "Launcher account settings";
    title.style.margin = "0 0 10px";

    const makeInput = (labelText: string, type = "text", placeholder = "") => {
      const wrap = document.createElement("label");
      wrap.style.display = "grid";
      wrap.style.gap = "6px";
      wrap.style.marginBottom = "10px";
      const label = document.createElement("span");
      label.textContent = labelText;
      label.style.fontSize = "12px";
      label.className = "muted";
      const input = document.createElement("input");
      input.type = type;
      input.placeholder = placeholder;
      input.className = "input";
      wrap.append(label, input);
      return { wrap, input };
    };

    const displayNameField = makeInput("Username (unique)", "text", "Your unique username");
    const avatarField = makeInput("Profile picture", "text", "");
    displayNameField.input.value = String(current.displayName || "").trim();
    avatarField.input.readOnly = true;
    avatarField.input.placeholder = "No file selected";
    avatarField.input.value = "";

    let avatarValue: string | null = String(current.avatarUrl || "").trim() || null;
    const filePicker = document.createElement("input");
    filePicker.type = "file";
    filePicker.accept = "image/png,image/jpeg,image/webp,image/gif,image/bmp";
    filePicker.style.display = "none";

    const previewWrap = document.createElement("div");
    previewWrap.style.width = "76px";
    previewWrap.style.height = "76px";
    previewWrap.style.borderRadius = "12px";
    previewWrap.style.border = "1px solid var(--line)";
    previewWrap.style.overflow = "hidden";
    previewWrap.style.background = "var(--panel2)";
    previewWrap.style.display = "grid";
    previewWrap.style.placeItems = "center";
    previewWrap.style.marginBottom = "8px";

    const previewImg = document.createElement("img");
    previewImg.style.width = "100%";
    previewImg.style.height = "100%";
    previewImg.style.objectFit = "cover";
    previewImg.style.display = avatarValue ? "" : "none";
    if (avatarValue) previewImg.src = avatarValue;

    const previewFallback = document.createElement("span");
    previewFallback.className = "muted";
    previewFallback.style.fontSize = "11px";
    previewFallback.textContent = "No picture";
    previewFallback.style.display = avatarValue ? "none" : "";

    previewWrap.append(previewImg, previewFallback);

    const hint = document.createElement("div");
    hint.className = "muted";
    hint.style.fontSize = "12px";
    hint.style.marginBottom = "8px";
    hint.textContent = "Upload an image (PNG, JPG, WEBP, GIF, BMP).";

    panel.append(title, displayNameField.wrap, avatarField.wrap, previewWrap, hint, filePicker);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.justifyContent = "flex-end";
    actions.style.gap = "8px";
    actions.style.marginTop = "4px";

    const clearAvatarBtn = document.createElement("button");
    clearAvatarBtn.className = "btn";
    clearAvatarBtn.textContent = "Clear picture";

    const pickAvatarBtn = document.createElement("button");
    pickAvatarBtn.className = "btn";
    pickAvatarBtn.textContent = "Upload picture";

    const cancelBtn = document.createElement("button");
    cancelBtn.className = "btn";
    cancelBtn.textContent = "Cancel";

    const saveBtn = document.createElement("button");
    saveBtn.className = "btn ok";
    saveBtn.textContent = "Save";

    actions.append(pickAvatarBtn, clearAvatarBtn, cancelBtn, saveBtn);
    panel.appendChild(actions);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    const cleanup = () => {
      backdrop.remove();
      document.removeEventListener("keydown", onEsc);
    };
    const finish = (value: LauncherProfileFormResult) => {
      cleanup();
      resolve(value);
    };
    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") finish(null);
    };
    document.addEventListener("keydown", onEsc);

    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) finish(null);
    });

    const renderAvatarState = () => {
      if (avatarValue) {
        previewImg.src = avatarValue;
        previewImg.style.display = "";
        previewFallback.style.display = "none";
        avatarField.input.value = "Image selected";
      } else {
        previewImg.src = "";
        previewImg.style.display = "none";
        previewFallback.style.display = "";
        avatarField.input.value = "";
      }
    };

    pickAvatarBtn.onclick = () => filePicker.click();
    filePicker.onchange = () => {
      const file = filePicker.files?.[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        alert("Please select an image file.");
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => alert("Could not read image file.");
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        if (!result.startsWith("data:image/")) {
          alert("Unsupported image format.");
          return;
        }
        avatarValue = result;
        renderAvatarState();
      };
      reader.readAsDataURL(file);
    };
    clearAvatarBtn.onclick = () => {
      avatarValue = null;
      filePicker.value = "";
      renderAvatarState();
    };
    cancelBtn.onclick = () => finish(null);
    saveBtn.onclick = () => {
      const displayName = displayNameField.input.value.trim();
      if (!displayName) {
        alert("Unique username is required.");
        return;
      }
      finish({ displayName, avatarUrl: avatarValue });
    };

    renderAvatarState();
    displayNameField.input.focus();
  });
}

// Render accounts.
export async function renderAccounts() {
  const launcherState = state.launcherAccount;
  const launcherSubscription = state.launcherSubscription;
  const launcherActive = launcherState?.activeAccount ?? null;
  const accounts = state.accounts?.accounts ?? [];
  const activeId = state.accounts?.activeId ?? null;
  const avatarById = new Map<string, string | null>();

  accountItems.innerHTML = "";

  await Promise.all(
    accounts.map(async (a: any) => {
      try {
        const cached = await backend.accountsGetAvatar(a.id, false);
        avatarById.set(a.id, cached || fallbackAvatarDataUrl(getAccountLabel(a)));
      } catch {
        avatarById.set(a.id, fallbackAvatarDataUrl(getAccountLabel(a)));
      }
    })
  );

  const activeMc = accounts.find((a: any) => a.id === activeId) ?? accounts[0] ?? null;
  if (activeMc) {
    accountName.textContent = getAccountLabel(activeMc);
    accountSub.textContent = activeMc?.type ?? activeMc?.provider ?? "Microsoft";
    accountAvatarImg.classList.remove("loaded");
    accountAvatarImg.onload = () => accountAvatarImg.classList.add("loaded");
    accountAvatarImg.src = avatarById.get(activeMc.id) || fallbackAvatarDataUrl(getAccountLabel(activeMc));
  } else {
    accountName.textContent = "No Minecraft account";
    accountSub.textContent = "Add an account";
    accountAvatarImg.classList.add("loaded");
    accountAvatarImg.src = fallbackAvatarDataUrl("?");
  }
  accountAvatarImg.onerror = () => {
    accountAvatarImg.classList.add("loaded");
    accountAvatarImg.src = fallbackAvatarDataUrl(accountName.textContent || "?");
  };

  const mcHeader = document.createElement("div");
  mcHeader.className = "dropdownHeader";
  mcHeader.textContent = "Minecraft accounts";
  accountItems.appendChild(mcHeader);

  for (const a of accounts) {
    const item = document.createElement("div");
    item.className = "dropdownItem";
    if (a.id === activeId) item.classList.add("active");
    item.tabIndex = 0;

    const left = document.createElement("div");
    left.className = "left";

    const av = document.createElement("span");
    av.className = "avatar";
    const img = document.createElement("img");
    img.classList.remove("loaded");
    img.onload = () => img.classList.add("loaded");
    img.src = avatarById.get(a.id) || fallbackAvatarDataUrl(getAccountLabel(a));
    img.onerror = () => {
      img.classList.add("loaded");
      img.src = fallbackAvatarDataUrl(getAccountLabel(a));
    };
    av.appendChild(img);

    const meta = document.createElement("div");
    meta.style.display = "flex";
    meta.style.flexDirection = "column";
    meta.style.lineHeight = "1.1";

    const title = document.createElement("strong");
    title.style.fontSize = "13px";
    title.textContent = getAccountLabel(a) + (a.id === activeId ? " (active)" : "");

    const sub = document.createElement("small");
    sub.className = "muted";
    sub.style.fontSize = "11px";
    sub.textContent = a?.type ?? a?.provider ?? "Microsoft";

    meta.appendChild(title);
    meta.appendChild(sub);

    left.appendChild(av);
    left.appendChild(meta);

    const right = document.createElement("div");
    right.className = "right";

    const btnRemoveAccount = document.createElement("button");
    btnRemoveAccount.className = "accountTrashBtn";
    btnRemoveAccount.title = "Remove account";
    btnRemoveAccount.setAttribute("aria-label", "Remove account");
    setIconButtonAsset(btnRemoveAccount, ICON_ASSETS.trash, "Remove account");
    btnRemoveAccount.onclick = (e) => {
      e.stopPropagation();
      void guarded(async () => {
        const ok = await showLauncherConfirm(`Remove account "${getAccountLabel(a)}"?`);
        if (!ok) return;
        await backend.accountsRemove(a.id);
        state.accounts = await backend.accountsList();
        await renderAccounts();
        void renderCapesView(false);
      });
    };
    right.appendChild(btnRemoveAccount);

    item.appendChild(left);
    item.appendChild(right);

    const selectAccount = async () => {
      await backend.accountsSetActive(a.id);
      state.accounts = await backend.accountsList();
      await renderAccounts();
      void renderCapesView(false);
      accountDropdown.classList.remove("open");
    };

    item.onclick = async () => {
      await selectAccount();
    };
    item.onkeydown = async (ev: KeyboardEvent) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      ev.preventDefault();
      await selectAccount();
    };

    accountItems.appendChild(item);
  }

  accountAdd.textContent = "Add Minecraft account";
  setButtonAssetIcon(accountAdd, ICON_ASSETS.plus);

  const popSep = document.createElement("div");
  popSep.className = "popSep";
  accountItems.appendChild(popSep);

  const launcherHeader = document.createElement("div");
  launcherHeader.className = "dropdownHeader";
  launcherHeader.textContent = "Fishbattery account";
  accountItems.appendChild(launcherHeader);

  const launcherActionRow = document.createElement("div");
  launcherActionRow.style.padding = "10px 12px";
  launcherActionRow.style.display = "flex";
  launcherActionRow.style.gap = "8px";
  launcherActionRow.style.flexWrap = "wrap";
  const launcherPlanTier = getLauncherTier();
  const launcherPlanLabel =
    launcherPlanTier === "founder" ? "Founder" : launcherPlanTier === "premium" ? "Premium" : "Free";

  const btnLauncherSignIn = document.createElement("button");
  btnLauncherSignIn.className = "btn";
  btnLauncherSignIn.textContent = "Sign in";
  const openLauncherAuthFlow = (initialMode: "login" | "register") => {
    void runLauncherAccountAction(async () => {
      const values = await openLauncherAuthDialog(initialMode);
      if (!values) return;
      if (values.action === "google") {
        alert("A browser window will open for Google sign-in. Complete it, then return to the launcher.");
        const googleResult = await backend.launcherAccountGoogleLogin();
        if (googleResult?.requiresTwoFactor) {
          const code = await openLauncherTwoFactorDialog();
          if (!code) return;
          state.launcherAccount = await backend.launcherAccountLogin2fa(googleResult.challengeToken, code);
        } else {
          state.launcherAccount = googleResult.state;
        }
      } else if (values.mode === "register") {
        state.launcherAccount = await backend.launcherAccountRegister(values.email, values.password, values.displayName);
      } else {
        const loginResult = await backend.launcherAccountLogin(values.email, values.password);
        if (loginResult?.requiresTwoFactor) {
          const code = await openLauncherTwoFactorDialog();
          if (!code) return;
          state.launcherAccount = await backend.launcherAccountLogin2fa(loginResult.challengeToken, code);
        } else {
          state.launcherAccount = loginResult.state;
        }
      }
      await refreshLauncherSubscription();
      await renderAccounts();
      accountDropdown.classList.remove("open");
    });
  };
  btnLauncherSignIn.onclick = () => openLauncherAuthFlow("login");

  const btnLauncherRegister = document.createElement("button");
  btnLauncherRegister.className = "btn";
  btnLauncherRegister.textContent = "Create account";
  setButtonAssetIcon(btnLauncherRegister, ICON_ASSETS.plus);
  btnLauncherRegister.onclick = () => openLauncherAuthFlow("register");

  const btnLauncherLogout = document.createElement("button");
  btnLauncherLogout.className = "btn btnDanger";
  btnLauncherLogout.textContent = "Sign out";
  setButtonAssetIcon(btnLauncherLogout, ICON_ASSETS.signOut);
  btnLauncherLogout.onclick = () => {
    void runLauncherAccountAction(async () => {
      const confirmed = await showLauncherConfirm(
        "Sign out of your Fishbattery account?\n\nYou will stay signed in to your Minecraft accounts, but Fishbattery cloud features will be unavailable until you sign back in.",
        "Sign out of Fishbattery?"
      );
      if (!confirmed) return;
      state.launcherAccount = await backend.launcherAccountLogout();
      state.launcherSubscription = null;
      await renderAccounts();
      accountDropdown.classList.remove("open");
    });
  };

  const btnLauncherSettings = document.createElement("button");
  btnLauncherSettings.className = "btn";
  btnLauncherSettings.textContent = "Account settings";
  setButtonAssetIcon(btnLauncherSettings, ICON_ASSETS.gear);
  btnLauncherSettings.onclick = () => {
    void runLauncherAccountAction(async () => {
      const values = await openLauncherProfileDialog({
        displayName: launcherState?.activeAccount?.displayName,
        avatarUrl: launcherState?.activeAccount?.avatarUrl ?? null
      });
      if (!values) return;
      state.launcherAccount = await backend.launcherAccountUpdateProfile({
        displayName: values.displayName,
        avatarUrl: values.avatarUrl
      });
      await refreshLauncherSubscription();
      await renderAccounts();
      accountDropdown.classList.remove("open");
    });
  };

  const btnUpgradePremium = document.createElement("button");
  btnUpgradePremium.className = "btn";
  btnUpgradePremium.textContent = "Upgrade to Premium";
  btnUpgradePremium.title = "Premium includes up to 10 cloud synced worlds with 40 GB total storage.";
  btnUpgradePremium.onclick = () => {
    void runLauncherAccountAction(async () => {
      await openUpgradeFlow();
    });
  };

  const btnOpenFishbatteryWeb = document.createElement("button");
  btnOpenFishbatteryWeb.className = "btn";
  btnOpenFishbatteryWeb.textContent = "Open Fishbattery web";
  setButtonAssetIcon(btnOpenFishbatteryWeb, ICON_ASSETS.web);
  btnOpenFishbatteryWeb.onclick = () => {
    void runLauncherAccountAction(async () => {
      const target = "https://fishbattery.app";
      const ok = await backend.externalOpen(target);
      if (!ok) {
        throw new Error("Could not open Fishbattery website.");
      }
      appendLog(`[account] Opened website: ${target}`);
      accountDropdown.classList.remove("open");
    });
  };

  if (launcherState?.configured === false) {
    const warn = document.createElement("div");
    warn.style.padding = "2px 12px 10px";
    warn.className = "muted";
    warn.style.fontSize = "12px";
    warn.textContent = "Launcher sign-in unavailable.";
    accountItems.appendChild(warn);
  } else if (!launcherActive) {
    launcherActionRow.appendChild(btnLauncherSignIn);
    launcherActionRow.appendChild(btnLauncherRegister);
    accountItems.appendChild(launcherActionRow);
  } else {
    launcherActionRow.appendChild(btnLauncherSettings);
    launcherActionRow.appendChild(btnOpenFishbatteryWeb);
    accountItems.appendChild(launcherActionRow);

    const launcherAccounts = Array.isArray(launcherState?.accounts) ? launcherState.accounts : [launcherActive];
    for (const a of launcherAccounts) {
      const item = document.createElement("div");
      item.className = "dropdownItem";
      if (a.id === launcherState?.activeAccountId) item.classList.add("active");
      item.tabIndex = 0;

      const left = document.createElement("div");
      left.className = "left";

      const av = document.createElement("span");
      av.className = "avatar";
      const img = document.createElement("img");
      img.classList.add("loaded");
      img.src = a.avatarUrl || fallbackAvatarDataUrl(getLauncherDisplayName(a));
      img.onerror = () => {
        img.classList.add("loaded");
        img.src = fallbackAvatarDataUrl(getLauncherDisplayName(a));
      };
      av.appendChild(img);

      const meta = document.createElement("div");
      meta.style.display = "flex";
      meta.style.flexDirection = "column";
      meta.style.lineHeight = "1.1";

      const title = document.createElement("strong");
      title.style.fontSize = "13px";
      title.textContent = getLauncherDisplayName(a) + (a.id === launcherState?.activeAccountId ? " (active)" : "");

      const sub = document.createElement("small");
      sub.className = "muted";
      sub.style.fontSize = "11px";
      const tier = String(a.subscriptionTier || launcherPlanTier || "free").toLowerCase();
      const tierLabel = tier === "founder" ? "Founder" : tier === "premium" ? "Premium" : "Free";
      sub.textContent = `Fishbattery - ${tierLabel}`;

      meta.appendChild(title);
      meta.appendChild(sub);
      left.appendChild(av);
      left.appendChild(meta);
      item.appendChild(left);

      if (a.id === launcherState?.activeAccountId) {
        const right = document.createElement("div");
        right.className = "right";

        const logoutInline = document.createElement("button");
        logoutInline.type = "button";
        logoutInline.className = "btn btnDanger dropdownInlineDangerBtn";
        logoutInline.textContent = "Sign out";
        setButtonAssetIcon(logoutInline, ICON_ASSETS.signOut);
        logoutInline.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          btnLauncherLogout.click();
        };

        right.appendChild(logoutInline);
        item.appendChild(right);
      }

      item.onclick = () => {
        void runLauncherAccountAction(async () => {
          state.launcherAccount = await backend.launcherAccountSwitch(a.id);
          await refreshLauncherSubscription();
          await renderAccounts();
          accountDropdown.classList.remove("open");
        });
      };

      accountItems.appendChild(item);
    }
    if (launcherPlanTier !== "premium" && launcherPlanTier !== "founder") {
      launcherActionRow.appendChild(btnUpgradePremium);
    }
    accountItems.appendChild(launcherActionRow);

    const planHint = document.createElement("div");
    planHint.style.padding = "0 12px 10px";
    planHint.className = "muted";
    planHint.style.fontSize = "12px";
    if (launcherPlanTier === "premium" || launcherPlanTier === "founder") {
      planHint.textContent = `Plan: ${launcherPlanLabel} - Up to 10 cloud synced worlds • 40 GB total storage`;
    } else {
      planHint.textContent = "Plan: Free - Upgrade to Premium for up to 10 cloud synced worlds and 40 GB total storage";
    }
    accountItems.appendChild(planHint);
  }

  if (accounts.length && !uiState.accountAvatarWarmupInFlight) {
    uiState.accountAvatarWarmupInFlight = true;
    void (async () => {
      let updated = false;
      for (const a of accounts) {
        try {
          const cached = await backend.accountsGetAvatar(a.id, false);
          if (cached) continue;
          const fresh = await backend.accountsGetAvatar(a.id, true);
          if (fresh) updated = true;
        } catch {
          // keep fallback
        }
      }
      uiState.accountAvatarWarmupInFlight = false;
      if (updated) await renderAccounts();
    })();
  }
  void refreshSidebarCharacterPreview(false);
  void renderSponsoredBannerState();
  ensureCloudSyncTimer();
}

// Fill instance account dropdown.
export async function fillInstanceAccountDropdown(selectedId: string | null) {
  const accounts = state.accounts?.accounts ?? [];
  instanceAccount.innerHTML = "";

  const optAuto = document.createElement("option");
  optAuto.value = "";
  optAuto.textContent = "Use active account";
  instanceAccount.appendChild(optAuto);

  for (const a of accounts) {
    const opt = document.createElement("option");
    opt.value = a.id;
    opt.textContent = getAccountLabel(a);
    instanceAccount.appendChild(opt);
  }

  instanceAccount.value = selectedId ?? "";
}
