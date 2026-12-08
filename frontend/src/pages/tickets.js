import { formatEther, parseEther } from "/vendor/ethers.js";
import { action, card, display, element } from "../components/ui.js";
import { readRows } from "../services/blockchain.js";

export async function renderTickets(contract, wallet, transact, isCurrent) {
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
    return card(event.name, "Event #" + id + " | " + available + " available | " + formatEther(event.price) + " ETH",
      action(available ? "Buy ticket" : "Sold out",
        () => transact((signer) => signer.buyTicket(id, { value: event.price })), !available));
  }), "No events have been created.");

  const offers = tickets.filter(({ price }) => price > 0n);
  display("#resale-list", offers.map(({ id, ticket, price }) => {
    const isSeller = ticket.owner === wallet;
    const details = "Ticket #" + id + " | " + formatEther(price) + " ETH";
    const seller = element("p", "Seller " + ticket.owner);
    seller.className = "seller-address";
    return card(byId.get(ticket.eventId).name,
      isSeller ? details + " | Switch wallets to buy this ticket." : details, seller,
      action(isSeller ? "Your listing" : "Buy resale ticket", () => transact((signer) =>
        signer.buyResaleTicket(id, ticket.owner, { value: price })), isSeller));
  }), "No active resale offers.");

  const owned = tickets.filter(({ ticket }) => ticket.owner === wallet);
  display("#ticket-list", owned.map(({ id, ticket, price }) => {
    const event = byId.get(ticket.eventId);
    const details = "Event #" + ticket.eventId + " | Ticket #" + id + (ticket.checkedIn ? " | Checked in" : " | Available for entry");
    if (ticket.checkedIn) return card(event.name, details);
    const form = document.createElement("form");
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.inputMode = "decimal";
    input.required = true;
    input.value = price ? formatEther(price) : "";
    label.append("Resale price in ETH (up to " + formatEther(event.price) + ")", input);
    const submit = document.createElement("button");
    submit.textContent = price ? "Update listing" : "List for resale";
    form.append(label, submit);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      transact((signer) => signer.setResalePrice(id, parseEther(input.value.trim())));
    });
    const controls = [form];
    if (price) controls.push(action("Cancel listing", () => transact((signer) => signer.setResalePrice(id, 0))));
    return card(event.name, details, ...controls);
  }), wallet ? "This wallet has no tickets." : "Connect your wallet to see your tickets.");
}
