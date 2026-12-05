// Small reusable UI building blocks: settings rows, switches, inputs and dialogs.

export const DIALOG_TRANSITION_MS = 200;

export async function showLauncherDialog(options: {
  mode: "alert" | "confirm" | "prompt";
  message: string;
  title?: string;
  defaultValue?: string;
  okLabel?: string;
  cancelLabel?: string;
}): Promise<void | boolean | string | null> {
  const {
    mode,
    message,
    title = "Fishbattery Launcher",
    defaultValue = "",
    okLabel = "OK",
    cancelLabel = "Cancel"
  } = options;
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "launcherDialogBackdrop";

    const panel = document.createElement("div");
    panel.className = "launcherDialog";

    const heading = document.createElement("h3");
    heading.className = "launcherDialogTitle";
    heading.textContent = title;

    const body = document.createElement("p");
    body.className = "launcherDialogBody";
    body.textContent = message;

    const input = document.createElement("input");
    input.className = "input launcherDialogInput";
    input.type = "text";
    input.value = defaultValue;
    input.style.display = mode === "prompt" ? "" : "none";

    const actions = document.createElement("div");
    actions.className = "row launcherDialogActions";
    const cancelBtn = document.createElement("button");
    cancelBtn.className = "btn";
    cancelBtn.textContent = cancelLabel;
    cancelBtn.style.display = mode === "alert" ? "none" : "";
    const okBtn = document.createElement("button");
    okBtn.className = "btn btnPrimary";
    okBtn.textContent = okLabel;
    actions.append(cancelBtn, okBtn);

    panel.append(heading, body, input, actions);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    let finished = false;
    const finish = (result: void | boolean | string | null) => {
      if (finished) return;
      finished = true;
      document.removeEventListener("keydown", onKeyDown);
      const complete = () => {
        backdrop.remove();
        resolve(result);
      };
      if (prefersReducedMotion()) {
        complete();
        return;
      }
      backdrop.classList.remove("open");
      window.setTimeout(complete, DIALOG_TRANSITION_MS);
    };
    const submit = () => {
      if (mode === "confirm") return finish(true);
      if (mode === "prompt") return finish(input.value);
      finish();
    };
    const cancel = () => {
      if (mode === "confirm") return finish(false);
      if (mode === "prompt") return finish(null);
      finish();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        cancel();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        submit();
      }
    };

    okBtn.onclick = submit;
    cancelBtn.onclick = cancel;
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) cancel();
    });
    document.addEventListener("keydown", onKeyDown);
    window.requestAnimationFrame(() => backdrop.classList.add("open"));
    if (mode === "prompt") {
      input.focus();
      input.select();
    } else {
      okBtn.focus();
    }
  });
}

export async function showLauncherAlert(message: string, title = "Fishbattery Launcher") {
  await showLauncherDialog({ mode: "alert", message, title });
}

export async function showLauncherConfirm(
  message: string,
  title = "Fishbattery Launcher",
  okLabel = "OK",
  cancelLabel = "Cancel"
) {
  return Boolean(await showLauncherDialog({ mode: "confirm", message, title, okLabel, cancelLabel }));
}

export async function showLauncherPrompt(message: string, defaultValue = "", title = "Fishbattery Launcher") {
  const out = await showLauncherDialog({ mode: "prompt", message, title, defaultValue });
  return typeof out === "string" ? out : null;
}

export function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

export function clearPanel(el: HTMLElement) {
  el.innerHTML = "";
}

// Make h3.
export function makeH3(text: string) {
  const h = document.createElement("h3");
  h.textContent = text;
  return h;
}

// Make row.
export function makeRow(label: string, help?: string) {
  const row = document.createElement("div");
  row.className = "setRow";

  const left = document.createElement("div");
  left.style.display = "flex";
  left.style.flexDirection = "column";

  const l = document.createElement("div");
  l.className = "setLabel";
  l.textContent = label;

  left.appendChild(l);

  if (help) {
    const h = document.createElement("div");
    h.className = "setHelp";
    h.textContent = help;
    left.appendChild(h);
  }

  row.appendChild(left);
  return { row, left };
}

// Settings-style group: a small heading followed by rows.
export function makeGroup(title: string, ...children: (HTMLElement | null | undefined)[]) {
  const section = document.createElement("section");
  section.className = "settingsGroup";
  const heading = document.createElement("h4");
  heading.className = "settingsGroupTitle";
  heading.textContent = title;
  section.append(heading, ...children.filter((c): c is HTMLElement => !!c));
  return section;
}

// Row with a label, help text and controls aligned on the right.
export function makeActionRow(label: string, help: string, ...controls: HTMLElement[]) {
  const { row } = makeRow(label, help);
  const actions = document.createElement("div");
  actions.className = "row settingsActions";
  actions.append(...controls);
  row.appendChild(actions);
  return row;
}

// Highlighted note inside a group.
export function makeNote(text: string) {
  const note = document.createElement("div");
  note.className = "setHelp settingsNote";
  note.textContent = text;
  return note;
}

// Make switch.
export function makeSwitch(checked: boolean, onChange: (v: boolean) => void) {
  const wrap = document.createElement("label");
  wrap.className = "switch";

  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;

  const slider = document.createElement("span");
  slider.className = "slider";
  slider.tabIndex = 0;
  slider.setAttribute("role", "switch");
  slider.setAttribute("aria-checked", checked ? "true" : "false");

  input.onchange = () => {
    slider.setAttribute("aria-checked", input.checked ? "true" : "false");
    onChange(input.checked);
  };
  slider.onclick = (e) => {
    e.preventDefault();
    input.click();
  };
  slider.onkeydown = (e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      input.click();
    }
  };

  wrap.appendChild(input);
  wrap.appendChild(slider);
  return wrap;
}

// Make toggle alias for settings rows that use the shared switch styling.
export function makeToggle(checked: boolean, onChange: (v: boolean) => void | Promise<void>) {
  return makeSwitch(checked, (value) => {
    void onChange(value);
  });
}

// Make select.
export function makeSelect(options: Array<{ value: string; label: string }>, value: string, onChange: (v: string) => void) {
  const sel = document.createElement("select");
  sel.className = "setControl";
  for (const o of options) {
    const opt = document.createElement("option");
    opt.value = o.value;
    opt.textContent = o.label;
    sel.appendChild(opt);
  }
  sel.value = value;
  sel.onchange = () => onChange(sel.value);
  return sel;
}

// Make input.
export function makeInput(value: string, placeholder: string, onChange: (v: string) => void) {
  const inp = document.createElement("input");
  inp.className = "setControl";
  inp.value = value;
  inp.placeholder = placeholder;
  inp.oninput = () => onChange(inp.value);
  return inp;
}

// Make textarea.
export function makeTextarea(value: string, placeholder: string, onChange: (v: string) => void) {
  const ta = document.createElement("textarea");
  ta.className = "setControl";
  ta.style.minHeight = "92px";
  ta.value = value;
  ta.placeholder = placeholder;
  ta.oninput = () => onChange(ta.value);
  return ta;
}

export function createUsageBar(value: number, max: number, color = "var(--accent)") {
  const wrap = document.createElement("div");
  wrap.style.height = "8px";
  wrap.style.borderRadius = "999px";
  wrap.style.background = "rgba(255,255,255,.08)";
  wrap.style.overflow = "hidden";
  const fill = document.createElement("div");
  fill.style.height = "100%";
  fill.style.width = `${Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0))}%`;
  fill.style.borderRadius = "inherit";
  fill.style.background = color;
  wrap.appendChild(fill);
  return wrap;
}
