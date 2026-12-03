// "Send feedback" dialog (sidebar button). Sends a bug report, idea or other note to the
// Fishbattery API (POST /v1/feedback) with the launcher version and OS. Linked to the signed-in
// Fishbattery account when there is one, anonymous otherwise.
import { launcherSendFeedback, launcherSignedInName, type LauncherFeedbackInput } from "@/api/launcherAccount";
import { showLauncherAlert } from "../ui/controls";
import { hostOs } from "./analytics";

declare const __APP_VERSION__: string;

const MESSAGE_MIN = 5;
const MESSAGE_MAX = 4000;
let dialogOpen = false;

function appVersion(): string {
  return typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
}

function feedbackErrorText(err: unknown): string {
  const status = Number((err as { statusCode?: unknown })?.statusCode || 0);
  if (status === 429) return "You've sent several reports in a short time. Please try again in a few minutes.";
  const msg = String((err as Error)?.message || err || "");
  if (/Could not reach Fishbattery API/i.test(msg)) return "Couldn't reach Fishbattery. Check your connection and try again.";
  return msg || "Something went wrong. Please try again.";
}

export async function showFeedbackDialog(): Promise<void> {
  if (dialogOpen) return;
  dialogOpen = true;
  const signedInAs = launcherSignedInName();
  const version = appVersion();
  const os = hostOs();

  const sent = await new Promise<boolean>((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "launcherDialogBackdrop";
    const panel = document.createElement("form");
    panel.className = "launcherDialog feedbackDialog";
    panel.noValidate = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "feedbackDialogTitle");

    const heading = document.createElement("h3");
    heading.className = "launcherDialogTitle";
    heading.id = "feedbackDialogTitle";
    heading.textContent = "Send feedback";
    const intro = document.createElement("p");
    intro.className = "launcherDialogBody";
    intro.textContent = "Found a bug or have an idea? This goes straight to the Fishbattery team.";

    const categoryLabel = document.createElement("label");
    categoryLabel.className = "feedbackField";
    categoryLabel.textContent = "Type";
    const category = document.createElement("select");
    for (const [value, label] of [
      ["bug", "Bug report"],
      ["idea", "Idea or request"],
      ["other", "Something else"]
    ] as const) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      category.appendChild(option);
    }
    categoryLabel.appendChild(category);

    const messageLabel = document.createElement("label");
    messageLabel.className = "feedbackField";
    messageLabel.textContent = "Message";
    const message = document.createElement("textarea");
    message.className = "input feedbackMessage";
    message.rows = 6;
    message.maxLength = MESSAGE_MAX;
    message.placeholder = "What happened, or what would you like to see? For bugs: what you did, what you expected, and the Minecraft version and loader.";
    const counter = document.createElement("small");
    counter.className = "feedbackCounter";
    messageLabel.append(message, counter);

    const contactLabel = document.createElement("label");
    contactLabel.className = "feedbackField";
    contactLabel.textContent = "Contact (optional)";
    const contact = document.createElement("input");
    contact.className = "input";
    contact.maxLength = 200;
    contact.placeholder = "Email or Discord name, if you'd like a reply";
    contactLabel.appendChild(contact);

    const note = document.createElement("p");
    note.className = "feedbackNote";
    const osLabel = { windows: "Windows", macos: "macOS", linux: "Linux", other: "" }[os];
    const details = [version && `launcher ${version}`, osLabel].filter(Boolean).join(", ");
    note.textContent =
      (signedInAs ? `Sent as ${signedInAs}` : "Sent anonymously") + (details ? `, with ${details}.` : ".");

    const error = document.createElement("p");
    error.className = "feedbackError";
    error.setAttribute("role", "alert");
    error.hidden = true;

    const footer = document.createElement("div");
    footer.className = "row launcherDialogActions";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn";
    cancelBtn.textContent = "Cancel";
    const sendBtn = document.createElement("button");
    sendBtn.type = "submit";
    sendBtn.className = "btn btnPrimary";
    sendBtn.textContent = "Send";
    footer.append(cancelBtn, sendBtn);

    let sending = false;
    let finished = false;
    const finish = (result: boolean) => {
      if (finished) return;
      finished = true;
      document.removeEventListener("keydown", onKeyDown);
      backdrop.remove();
      resolve(result);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !sending) finish(false);
    };
    const updateState = () => {
      const length = message.value.trim().length;
      counter.textContent = `${message.value.length} / ${MESSAGE_MAX}`;
      sendBtn.disabled = sending || length < MESSAGE_MIN;
    };

    message.addEventListener("input", () => {
      error.hidden = true;
      updateState();
    });
    cancelBtn.onclick = () => {
      if (!sending) finish(false);
    };
    panel.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (sending || message.value.trim().length < MESSAGE_MIN) return;
      sending = true;
      error.hidden = true;
      sendBtn.textContent = "Sending…";
      for (const el of [category, message, contact, cancelBtn]) el.disabled = true;
      updateState();
      try {
        await launcherSendFeedback({
          category: category.value as LauncherFeedbackInput["category"],
          message: message.value.trim(),
          contact: contact.value.trim() || undefined,
          launcherVersion: version || undefined,
          platform: os
        });
        finish(true);
      } catch (err: unknown) {
        sending = false;
        sendBtn.textContent = "Send";
        for (const el of [category, message, contact, cancelBtn]) el.disabled = false;
        error.textContent = feedbackErrorText(err);
        error.hidden = false;
        updateState();
      }
    });

    panel.append(heading, intro, categoryLabel, messageLabel, contactLabel, note, error, footer);
    backdrop.appendChild(panel);
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop && !sending) finish(false);
    });
    document.addEventListener("keydown", onKeyDown);
    document.body.appendChild(backdrop);
    updateState();
    window.requestAnimationFrame(() => backdrop.classList.add("open"));
    message.focus();
  });

  dialogOpen = false;
  if (sent) await showLauncherAlert("Thanks! Your feedback was sent to the Fishbattery team.", "Feedback sent");
}
