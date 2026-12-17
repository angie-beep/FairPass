import { find } from "./ui.js";

const icons = {
  info: "M12 11v6m0-10v.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  pending: "M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  success: "m4 12 5 5L20 6",
  error: "M12 7v6m0 4v.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  cancelled: "M5 5l14 14M19 5 5 19"
};
const toast = find("#status");
const message = find("#status-message");
const dismiss = find("#status-dismiss");
let timer;

export function status(text, kind = "info", { highlight = false, notice } = {}) {
  clearTimeout(timer);
  toast.classList.toggle("highlight", highlight);
  toast.dataset.kind = kind;
  toast.querySelector("path").setAttribute("d", icons[kind]);
  dismiss.hidden = kind !== "error";
  if (message.textContent !== text) message.textContent = text;
  if (notice) {
    const detail = document.createElement("small");
    detail.textContent = notice;
    message.append(detail);
  }
  if (text && kind !== "pending" && kind !== "error") {
    timer = setTimeout(() => status(""), highlight ? 7000 : 5000);
  }
}

dismiss.addEventListener("click", () => status(""));

// Keep the initial disabled states, including sold-out and unavailable actions.
let lock;
export function lockActions(button, label) {
  lock = { button, key: button?.dataset.actionKey, label, original: new Map() };
  syncActions();
}

export function syncActions() {
  if (!lock) return;
  for (const control of document.querySelectorAll(
    "#wallet, #wallet-account, #events button, #tickets button, .organizer-fields button"
  )) {
    if (!lock.original.has(control)) {
      lock.original.set(control, { disabled: control.disabled, text: control.textContent });
    }
    control.disabled = true;
    // Connecting a wallet can replace the event cards while a purchase is pending.
    if (control === lock.button || (lock.key && control.dataset.actionKey === lock.key)) {
      control.textContent = lock.label;
    }
  }
}

export function setActionLabel(label) {
  lock.label = label;
  syncActions();
}

export function unlockActions() {
  for (const [control, original] of lock.original) {
    control.disabled = original.disabled;
    if (control === lock.button || (lock.key && control.dataset.actionKey === lock.key)) {
      control.textContent = original.text;
    }
  }
  lock = null;
}

export function updateWithdrawal(disabled) {
  const button = find("#withdraw");
  if (lock) lock.original.get(button).disabled = disabled;
  else button.disabled = disabled;
}
