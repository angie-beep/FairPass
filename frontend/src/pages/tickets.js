import { formatEther, parseEther } from "/vendor/ethers.js";
import { action, card, display, element } from "../components/ui.js";
import { readRows } from "../services/blockchain.js";
import { ticketCard } from "../components/ticketCard.js";
import { resaleCard } from "../components/resaleCard.js";

export async function renderTickets(contract, wallet, transact, isCurrent, showCode) {
  const blockTag = await contract.runner.getBlockNumber();
  const block = { blockTag };
  const [eventCount, ticketCount] = await Promise.all([contract.eventCount(block), contract.ticketCount(block)]);
  const events = await readRows(eventCount, async (id) => [id, await contract.events(id, block)]);
  const byId = new Map(events);
  const tickets = await readRows(ticketCount, async (id) => {
    const [ticket, price] = await Promise.all([contract.tickets(id, block), contract.resalePrices(id, block)]);
    return { id, ticket, price };
  });

  if (!isCurrent()) return;

  display("#event-list", events.map(([id, event]) => {
    const available = event.capacity - event.sold;
    const cover = element("div", "Event #" + id);
    cover.className = "event-cover";
    const price = element("span", formatEther(event.price) + " ETH");
    price.className = "event-price";
    const buy = action(available ? "Buy ticket" : "Sold out",
      () => transact(buy, "Ticket purchased successfully.", (signer) => signer.buyTicket(id, { value: event.price })), !available);
    buy.dataset.actionKey = "buy-" + id;
    const item = card(event.name, available + " tickets available", price, buy);
    item.prepend(cover);
    return item;
  }), "No events have been created.");

  const offers = tickets.filter(({ price }) => price > 0n);
  display("#resale-list", offers.map(({ id, ticket, price }) => {
    return resaleCard({
      name: byId.get(ticket.eventId).name, id, seller: ticket.owner,
      price: formatEther(price), own: ticket.owner === wallet,
      onBuy: (event) => transact(event.currentTarget, "Resale ticket purchased successfully.",
        (signer) => signer.buyResaleTicket(id, ticket.owner, { value: price }))
    });
  }), "No active resale offers.");

  const owned = tickets.filter(({ ticket }) => ticket.owner === wallet);
  display("#ticket-list", owned.map(({ id, ticket, price }) => {
    const event = byId.get(ticket.eventId);
    const pass = ticketCard({
      name: event.name, id, eventId: ticket.eventId, checkedIn: ticket.checkedIn, listed: price > 0n
    });
    if (ticket.checkedIn) return pass;
    const qr = action("Show QR code", () => showCode({ eventId: ticket.eventId, ticketId: id, holder: ticket.owner }));
    qr.className = "secondary";
    qr.setAttribute("aria-haspopup", "dialog");
    pass.querySelector(".ticket-info").append(qr);
    if (event.price === 0n) return pass;
    const form = document.createElement("form");
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.inputMode = "decimal";
    input.required = true;
    input.value = price ? formatEther(price) : "";
    label.append("Resale price in ETH (up to " + formatEther(event.price) + ")", input);
    const submit = document.createElement("button");
    submit.textContent = price ? "Update listing" : "List for resale";
    submit.dataset.actionKey = "list-" + id;
    form.append(label, submit);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      let amount;
      try {
        amount = parseEther(input.value.trim());
        if (amount <= 0n || amount > event.price) throw new RangeError();
      } catch {
        input.setCustomValidity("Enter a price above 0 and up to " + formatEther(event.price) + " ETH using a decimal point.");
        input.reportValidity();
        return;
      }
      transact(submit, price ? "Resale price updated." : "Ticket successfully listed for resale.",
        (signer) => signer.setResalePrice(id, amount), price ? undefined : { highlight: true });
    });
    input.addEventListener("input", () => input.setCustomValidity(""));
    pass.append(form);
    if (price) {
      const cancel = action("Cancel listing", () =>
        transact(cancel, "Listing cancelled.", (signer) => signer.setResalePrice(id, 0)));
      cancel.dataset.actionKey = "cancel-" + id;
      cancel.className = "secondary";
      pass.append(cancel);
    }
    return pass;
  }), wallet ? "This wallet has no tickets." : "Connect your wallet to see your tickets.");
}
