import { element } from "./ui.js";

function detail(content, path) {
  const row = document.createElement("div");
  row.className = "ticket-detail";
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(icon.namespaceURI, "path");
  shape.setAttribute("d", path);
  icon.append(shape);
  row.append(icon, content);
  return row;
}

export function ticketCard({ name, id, eventId, image, time, location, checkedIn, listed }) {
  const ticket = document.createElement("article");
  ticket.className = "ticket-pass";
  const face = document.createElement("div");
  face.className = "ticket-face";
  if (image) {
    const cover = new Image();
    cover.alt = "";
    cover.addEventListener("error", () => cover.remove());
    cover.src = image;
    face.append(cover);
  }

  const status = element("span", checkedIn ? "Checked in" : listed ? "For resale" : "Valid");
  status.className = "ticket-state";
  status.dataset.state = checkedIn ? "used" : listed ? "listed" : "valid";
  const stub = document.createElement("div");
  stub.className = "ticket-stub";
  stub.append(element("span", "Ticket #" + id), status);
  const info = document.createElement("div");
  info.className = "ticket-info";
  info.append(element("p", "Event #" + eventId), element("h3", name));
  if (time) info.append(detail(time,
    "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18"));
  if (location) info.append(detail(location,
    "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z"));
  face.append(info, stub);
  ticket.append(face);
  return ticket;
}
