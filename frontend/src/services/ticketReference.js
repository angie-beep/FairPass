// FairPass v1: canonical decimal uint256s and lowercase 20-byte addresses.
function positiveId(value) {
  if (!/^[1-9][0-9]{0,77}$/.test(value) || BigInt(value) >= 2n ** 256n) {
    throw new Error("Invalid FairPass ticket number.");
  }
  return BigInt(value);
}

function address(value) {
  if (!/^0x[0-9a-f]{40}$/.test(value) || BigInt(value) === 0n) {
    throw new Error("Invalid FairPass address.");
  }
  return value;
}

export function encodeReference(app, { eventId, ticketId, holder }) {
  return ["FairPass", "1", positiveId(app.chainId), address(app.contract.target.toLowerCase()),
    positiveId(eventId), positiveId(ticketId), address(holder.toLowerCase())].join(":");
}

export function parseReference(text, app) {
  if (typeof text !== "string" || text.length > 340 || /[^A-Za-z0-9:]/.test(text)) {
    throw new Error("Invalid FairPass QR code.");
  }
  const parts = text.split(":");
  if (parts.length !== 7 || parts[0] !== "FairPass" || parts[1] !== "1") {
    throw new Error("Unsupported FairPass QR code.");
  }
  if (positiveId(parts[2]) !== app.chainId) throw new Error("Wrong network for this ticket.");
  if (address(parts[3]) !== app.contract.target.toLowerCase()) throw new Error("Wrong ticket contract.");
  return { eventId: positiveId(parts[4]), ticketId: positiveId(parts[5]), holder: address(parts[6]) };
}

export const invalidTicket = "Invalid ticket, previous owner or already checked in.";

export async function checkAdmission(app, wallet, { eventId, ticketId, holder }) {
  if (!wallet || wallet.contract.target !== app.contract.target) {
    throw new Error("Connect the organizer wallet for this deployment.");
  }
  const chainId = await wallet.contract.runner.provider.send("eth_chainId", []);
  if (BigInt(chainId) !== app.chainId) throw new Error("Switch your wallet to the FairPass network.");
  const [approved, event] = await Promise.all([
    app.contract.isOrganizer(wallet.address), app.contract.events(eventId)
  ]);
  if (!approved || event.organizer !== wallet.address) {
    throw new Error("Only the approved organizer of this event can check in guests.");
  }
  if (!await app.contract.verifyTicket(eventId, ticketId, holder)) throw new Error(invalidTicket);
}
