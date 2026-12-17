import { action, element, find } from "./ui.js";
import { encodeReference, invalidTicket } from "../services/ticketReference.js";

const dialog = document.createElement("dialog");
dialog.className = "ticket-qr";
dialog.setAttribute("aria-labelledby", "qr-title");
document.body.append(dialog);
let session;

function stop() {
  const active = session;
  session = null;
  if (!active) return;
  clearTimeout(active.timer);
  active.stream?.getTracks().forEach(track => track.stop());
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
}

dialog.addEventListener("cancel", stop);
dialog.addEventListener("close", () => { if (!dialog.open) stop(); });
window.addEventListener("pagehide", stop);
document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
const observer = new MutationObserver(() => {
  if (session?.view.closest("[hidden]")) stop();
});
for (const selector of ["#tickets", "#organize", "#panel-entry"]) {
  observer.observe(find(selector), { attributes: true, attributeFilter: ["hidden"] });
}

function open(view, title, content) {
  stop();
  const heading = element("h2", title);
  heading.id = "qr-title";
  dialog.append(heading, content, action("Close", stop));
  session = { view };
  dialog.showModal();
  return session;
}

export function closeTicketQR() {
  stop();
}

export async function showTicketQR(app, reference, isCurrent) {
  const { default: qrcode } = await import("../vendor/qrcode.js");
  const { eventId, ticketId, holder } = reference;
  const valid = await app.contract.verifyTicket(eventId, ticketId, holder);
  if (!isCurrent() || find("#tickets").hidden) return;
  if (!valid) throw new Error(invalidTicket);
  const qr = qrcode(0, "M");
  qr.addData(encodeReference(app, reference), "Byte");
  qr.make();
  const image = new Image();
  image.alt = "QR code for ticket #" + ticketId;
  image.src = qr.createDataURL(8, 32);
  open(find("#tickets"), "Ticket #" + ticketId, image);
}

export async function scanTicketQR(onRead, onError) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const active = open(find("#panel-entry"), "Scan QR code", video);
  const fail = () => {
    if (session !== active) return;
    stop();
    onError("Camera unavailable. Allow camera access or enter the ticket details manually.");
  };
  try {
    await import("../vendor/jsQR.js");
    if (session !== active) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: "environment" } }
    });
    // Permission may arrive after the dialog was closed.
    if (session !== active) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    active.stream = stream;
    stream.getVideoTracks()[0].addEventListener("ended", fail);
    video.srcObject = stream;
    await video.play();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    function readFrame() {
      if (session !== active) return;
      let code;
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
          code = window.jsQR(pixels.data, pixels.width, pixels.height);
        }
      } catch {
        fail();
        return;
      }
      if (code) {
        stop();
        onRead(code.data);
      } else {
        active.timer = setTimeout(readFrame, 150);
      }
    }
    readFrame();
  } catch {
    fail();
  }
}
