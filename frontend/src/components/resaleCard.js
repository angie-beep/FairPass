import { action, element } from "./ui.js";

export function resaleCard({ name, id, seller, price, own, onBuy }) {
  const card = document.createElement("article");
  card.className = "resale-card";
  const heading = element("div", "Ticket #" + id);
  heading.className = "resale-heading";
  if (own) {
    card.classList.add("own-listing");
    heading.append(element("span", "Your listing"));
  }

  const owner = element("p", "Seller");
  const address = element("span", seller);
  address.className = "seller-address";
  owner.append(address);

  const footer = document.createElement("div");
  footer.className = "resale-footer";
  footer.append(element("span", price + " ETH"));
  if (!own) {
    const buy = action("Buy resale ticket", onBuy, !onBuy);
    buy.dataset.actionKey = "resale-" + id;
    footer.append(buy);
  }
  card.append(heading, element("h3", name), owner, footer);
  return card;
}
