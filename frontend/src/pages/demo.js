import { action, element, find, setupNavigation } from "../components/ui.js";
import { mockEvents } from "../data/mockEvents.js";
import { ticketCard } from "../components/ticketCard.js";
import { resaleCard } from "../components/resaleCard.js";

const badge = element("span", "Demo preview");
badge.className = "demo-label";
find("header .actions").replaceChildren(badge);
find(".brand").href = "?demo=true";
// Preview all roles without connecting a wallet or submitting a form.
for (const selector of ["#create", "#entry [value=checkin]", "#organizer-admin"]) {
  find(selector).hidden = false;
}
find("#proceeds").textContent = "Wallet balances are unavailable in this preview.";
for (const control of document.querySelectorAll("#organize input, #organize button")) {
  control.disabled = true;
}
for (const title of document.querySelectorAll("#organize summary")) {
  title.append(element("span", "Demo"));
}
setupNavigation();

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
function eventTime(start) {
  const time = element("time", date.format(new Date(start)) + " · " + start.slice(11));
  time.dateTime = start;
  return time;
}

for (const sample of [
  { id: 1042, eventId: 1 },
  { id: 1086, eventId: 2, checkedIn: true },
  { id: 1123, eventId: 4, listed: true }
]) {
  const event = mockEvents[sample.eventId - 1];
  find("#ticket-list").append(ticketCard({
    ...sample, name: event.name, image: "/src/assets/" + event.photo + ".jpg",
    time: eventTime(event.start), location: event.venue + " · " + event.city
  }));
}
find("#resale-list").append(
  resaleCard({ name: mockEvents[1].name, id: 1095, seller: "0x76A4…B918", price: "0.020" }),
  resaleCard({ name: mockEvents[3].name, id: 1123, seller: "0xD42C…9A36", price: "0.045", own: true })
);

find("#discover").addEventListener("click", () => {
  const eventsTab = find('[data-view="events"]');
  eventsTab.focus({ preventScroll: true });
  eventsTab.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
});

const dialog = document.createElement("dialog");
dialog.className = "demo-dialog";
dialog.setAttribute("aria-labelledby", "preview-title");
const close = action("×", () => dialog.close());
close.className = "demo-close";
close.setAttribute("aria-label", "Close event details");
close.autofocus = true;
const body = document.createElement("div");
body.className = "demo-scroll";
body.tabIndex = 0;
body.setAttribute("role", "region");
body.setAttribute("aria-label", "Event details");
dialog.append(close, body);
document.body.append(dialog);

dialog.addEventListener("click", (event) => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
});

function openPreview(event, trigger) {
  const scrollY = window.scrollY;
  body.replaceChildren(...eventContent(event, true));
  dialog.addEventListener("close", () => {
    trigger.focus({ preventScroll: true });
    window.scrollTo({ top: scrollY, behavior: "instant" });
  }, { once: true });
  dialog.showModal();
  body.scrollTop = 0;
}

function eventContent(event, preview = false) {
  const cover = document.createElement("div");
  cover.className = "demo-cover";
  const image = new Image();
  image.alt = "";
  image.addEventListener("error", () => image.remove());
  image.src = "/src/assets/" + event.photo + ".jpg";
  cover.append(image, element("span", event.category));

  const info = document.createElement("div");
  info.className = "demo-info";
  const title = element(preview ? "h2" : "h3", event.name);
  const time = eventTime(event.start);
  info.append(time, title, element("p", event.venue + " · " + event.city));

  const footer = document.createElement("div");
  footer.className = "demo-footer";
  const price = element("div", event.price + " ETH");
  price.append(element("small", event.available + " tickets available"));
  footer.append(price);
  if (preview) {
    title.id = "preview-title";
    const tags = document.createElement("div");
    tags.className = "demo-tags";
    tags.append(...event.tags.map(tag => element("span", tag)));
    info.prepend(tags, title);
    info.append(
      element("h3", "About the event"), element("p", event.about),
      element("h3", "The vibe"), element("p", event.vibe)
    );
    const purchase = document.createElement("div");
    purchase.append(element("small", "Demo preview"), action("Buy ticket", null, true));
    footer.append(purchase);
  } else {
    const view = action("View event ↗", () => openPreview(event, view));
    view.setAttribute("aria-haspopup", "dialog");
    view.setAttribute("aria-label", "View event: " + event.name);
    footer.append(view);
  }
  info.append(footer);
  return [cover, info];
}

const list = find("#event-list");
list.classList.add("demo-grid");
for (const event of mockEvents) {
  const card = document.createElement("article");
  card.append(...eventContent(event));
  list.append(card);
}
