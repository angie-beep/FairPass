import { formatEther, getAddress, parseEther } from "/vendor/ethers.js";
import { find } from "./components/ui.js";
import { renderTickets } from "./pages/tickets.js";
import { openFairPass } from "./services/blockchain.js";

let app;
let wallet;
let busy = false;
let refreshVersion = 0;
let connectionVersion = 0;
let preferredAddress;

function status(message, error = false) {
  find("#status").textContent = message;
  find("#status").dataset.error = error;
}

function report(error) {
  status(error.reason || error.shortMessage || error.message, true);
}

async function refresh() {
  const version = ++refreshVersion;
  const address = wallet?.address;
  const [proceeds, organizer, admin] = address ? await Promise.all([
    app.contract.proceeds(address), app.contract.isOrganizer(address), app.contract.admin()
  ]) : [0n, false, null];
  if (version !== refreshVersion) return;
  const accountPicker = find("#wallet-account");
  accountPicker.replaceChildren(...(wallet?.addresses ?? []).map((account) =>
    new Option(account.slice(0, 8) + "..." + account.slice(-6), account)
  ));
  accountPicker.hidden = !address;
  accountPicker.value = address ?? "";
  accountPicker.title = address ?? "";
  find("#wallet").textContent = address ? "Reconnect wallet" : "Connect wallet";
  find("#proceeds").textContent = address ? formatEther(proceeds) + " ETH available" : "Connect a wallet to view proceeds.";
  find("#withdraw").disabled = proceeds === 0n;
  find("#create").hidden = !organizer;
  find('#entry button[value="checkin"]').hidden = !organizer;
  find("#organizer-access").hidden = !address || organizer;
  find("#organizer-admin").hidden = !address || address !== admin;
  await renderTickets(app.contract, address, transact, () => version === refreshVersion);
}

async function connect(requestAccess, manageAccounts = false) {
  const version = ++connectionVersion;
  const previousWallet = wallet;
  wallet = null;
  let nextWallet = null;
  try {
    if (requestAccess || window.ethereum) nextWallet = await app.wallet(requestAccess, preferredAddress, manageAccounts);
  } catch (error) {
    if (manageAccounts && error.code === 4001) nextWallet = previousWallet;
    throw error;
  } finally {
    if (version === connectionVersion) {
      wallet = nextWallet;
      await refresh();
    }
  }
}

async function transact(send) {
  if (busy) return;
  busy = true;
  try {
    if (!app) throw new Error("FairPass is unavailable. Check the local deployment and reload.");
    if (!wallet) await connect(true);
    if (!wallet) throw new Error("Connect your wallet first.");
    status("Confirm the transaction in your wallet.");
    const tx = await send(wallet.contract, wallet.address);
    status("Waiting for on-chain confirmation...");
    await tx.wait();
    status("Transaction confirmed.");
    await refresh();
    return true;
  } catch (error) {
    report(error);
  } finally {
    busy = false;
  }
}

for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => {
    for (const tab of document.querySelectorAll("[data-view]")) {
      const selected = tab === button;
      tab.setAttribute("aria-pressed", selected);
      document.getElementById(tab.dataset.view).hidden = !selected;
    }
  });
}

find("#wallet").addEventListener("click", async () => {
  const button = find("#wallet");
  button.disabled = true;
  try {
    const manageAccounts = Boolean(wallet);
    status(manageAccounts ? "Open MetaMask and choose the accounts to share with FairPass." : "Waiting for MetaMask...");
    if (!app) throw new Error("Start the local chain and deploy FairPass, then reload.");
    await connect(true, manageAccounts);
    status(wallet ? "Choose your active account in the FairPass dropdown." : "No accounts are available to FairPass.");
  } catch (error) {
    report(error);
  } finally {
    button.disabled = false;
  }
});

find("#wallet-account").addEventListener("change", async (event) => {
  preferredAddress = event.currentTarget.value;
  try {
    status("");
    await connect(false);
  } catch (error) { report(error); }
});

find("#create").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const confirmed = await transact((signer) => signer.createEvent(
    data.get("eventName").trim(), data.get("metadata").trim(), parseEther(data.get("price").trim()),
    BigInt(data.get("capacity"))
  ));
  if (confirmed) form.reset();
});

find("#organizer-admin").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const account = new FormData(form).get("account").trim();
  const grant = event.submitter?.value !== "revoke";
  if (await transact((signer) => signer.setOrganizer(getAddress(account), grant))) form.reset();
});

find("#entry").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  try {
    if (!app) throw new Error("FairPass is unavailable.");
    const eventId = BigInt(data.get("eventId"));
    const ticketId = BigInt(data.get("ticketId"));
    const holder = getAddress(data.get("holder").trim());
    if (!await app.contract.verifyTicket(eventId, ticketId, holder)) {
      status("This ticket is invalid for the event and wallet, or has already been used.", true);
      return;
    }
    if (event.submitter?.value === "checkin") {
      await transact((signer) => signer.checkIn(ticketId, holder));
    } else {
      status("Ticket is valid and unused.");
    }
  } catch (error) { report(error); }
});

find("#withdraw").addEventListener("click", () => transact((signer) => signer.withdrawProceeds()));

try {
  app = await openFairPass();
  await connect(false);
} catch (error) { report(error); }

for (const event of ["accountsChanged", "chainChanged"]) {
  window.ethereum?.on?.(event, () => {
    if (app) connect(false).catch(report);
  });
}
