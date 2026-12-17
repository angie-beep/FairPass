import { formatEther, getAddress, parseEther } from "/vendor/ethers.js";
import { find, setupNavigation } from "./components/ui.js";
import { updateOrganizerTabs } from "./components/organizerTabs.js";
import { closeTicketQR, scanTicketQR, showTicketQR } from "./components/ticketQR.js";
import { checkAdmission, invalidTicket, parseReference } from "./services/ticketReference.js";
import { renderTickets } from "./pages/tickets.js";
import { openFairPass } from "./services/blockchain.js";
import { status, lockActions, syncActions, setActionLabel, unlockActions, updateWithdrawal } from "./components/feedback.js";

let app;
let wallet;
let busy = false;
let refreshVersion = 0;
let connectionVersion = 0;
let preferredAddress;

function report(error, transaction = false) {
  if ([error.code, error.info?.error?.code, error.data?.originalError?.code]
    .some(code => code === 4001 || code === "ACTION_REJECTED")) {
    status("Wallet request cancelled.", "cancelled");
    return;
  }
  const messages = {
    INSUFFICIENT_FUNDS: "Not enough ETH for this transaction and its network fee.",
    NETWORK_ERROR: "Check the local Hardhat network and reload FairPass.",
    "Wallet purchase limit": "This wallet has already bought four tickets directly for this event.",
    "Wallet holding limit": "This wallet already holds four tickets for this event.",
    "Only organizer": "You need organizer access for this action.",
    "Only admin": "Only the administrator can change organizer access.",
    "Sold out": "This event is sold out.",
    "Already checked in": "This ticket has already been checked in.",
    "No proceeds": "There are no proceeds available to withdraw.",
    "Invalid resale payment": "The offer has changed. Reload to see the current price.",
    "Invalid event": "Enter an event name and a positive ticket capacity."
  };
  const invalid = error.argument === "address" ? "Enter a valid Ethereum wallet address."
    : "Enter an ETH amount using a decimal point and up to 18 decimal places.";
  const invalidInput = error.code === "INVALID_ARGUMENT" || error.code === "NUMERIC_FAULT";
  const detail = error.reason || error.shortMessage || error.message;
  const fallback = transaction ? "Transaction failed. Check your wallet for details." : detail;
  status(messages[error.code] || messages[error.reason] || (invalidInput ? invalid : fallback) || "Request failed. Please try again.", "error");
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
  updateWithdrawal(proceeds === 0n);
  updateOrganizerTabs({ connected: Boolean(address), organizer, admin: Boolean(address) && address === admin });
  const isCurrent = () => version === refreshVersion && wallet?.address === address;
  await renderTickets(app.contract, address, transact, isCurrent, reference =>
    showTicketQR(app, reference, isCurrent).catch(report));
  syncActions();
}

async function connect(requestAccess, manageAccounts = false) {
  closeTicketQR();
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
      if (previousWallet?.address !== wallet?.address) {
        // Hide the previous account's controls while the new roles load.
        updateOrganizerTabs({ connected: false, organizer: false, admin: false });
      }
      find("#wallet-state").textContent = wallet ? "Connected" : "Not connected";
      await refresh();
    }
  }
}

async function runAction(button, label, task) {
  if (busy) return;
  busy = true;
  lockActions(button, label);
  try {
    return await task();
  } catch (error) {
    report(error);
  } finally {
    unlockActions();
    busy = false;
  }
}

function transact(button, success, send, feedback) {
  return runAction(button, "Confirm in wallet…", () => sendTransaction(success, send, feedback));
}

async function sendTransaction(success, send, feedback) {
  let submitted = false;
  let sending = false;
  try {
    if (!app) throw new Error("FairPass is unavailable. Check the local deployment and reload.");
    if (!wallet) {
      status("Connect your wallet to continue.", "pending");
      await connect(true);
    }
    if (!wallet) throw new Error("Connect your wallet first.");
    status("Confirm the transaction in your wallet.", "pending");
    sending = true;
    const tx = await send(wallet.contract, wallet.address);
    submitted = true;
    setActionLabel("Processing…");
    status("Waiting for on-chain confirmation...", "pending");
    const receipt = await tx.wait();
    if (receipt?.status !== 1) {
      status(receipt?.status === 0 ? "Transaction failed." : "Confirmation unavailable. Check your wallet before retrying.", "error");
      return;
    }
    status(success, "success", feedback);
    try {
      await refresh();
    } catch {
      const notice = "The view could not be updated. Reload to see the latest data.";
      if (feedback?.highlight) {
        status(success, "success", { ...feedback, notice });
      } else {
        status(success + " " + notice, "info");
      }
    }
    return true;
  } catch (error) {
    if (submitted && error.receipt?.status !== 0 && error.code !== "CALL_EXCEPTION") {
      status("Confirmation unavailable. Check your wallet before retrying.", "error");
    } else {
      report(error, sending);
    }
  }
}

setupNavigation();

find("#discover").addEventListener("click", () => {
  const eventsTab = find('[data-view="events"]');
  eventsTab.click();
  eventsTab.focus({ preventScroll: true });
  eventsTab.scrollIntoView({
    block: "start",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
  });
});

find("#wallet").addEventListener("click", () =>
  runAction(null, null, async () => {
    const manageAccounts = Boolean(wallet);
    status(manageAccounts ? "Open MetaMask and choose the accounts to share with FairPass." : "Waiting for MetaMask...", "pending");
    if (!app) throw new Error("Start the local chain and deploy FairPass, then reload.");
    await connect(true, manageAccounts);
    status(wallet ? "Wallet connected." : "No accounts are available to FairPass.", wallet ? "success" : "info");
  }));

find("#wallet-account").addEventListener("change", async (event) => {
  preferredAddress = event.currentTarget.value;
  await runAction(null, null, async () => {
    status("Switching accounts…", "pending");
    await connect(false);
    status(wallet ? "Active account updated." : "Wallet disconnected.", wallet ? "success" : "info");
  });
});

find("#create").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const confirmed = await transact(form.querySelector("button"), "Event created successfully.", (signer) => signer.createEvent(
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
  const button = event.submitter || form.querySelector("button");
  const success = grant ? "Organizer access granted." : "Organizer access revoked.";
  if (await transact(button, success, (signer) => signer.setOrganizer(getAddress(account), grant))) form.reset();
});

const entry = find("#entry");
const result = find("#entry-result");
function entryResult(text, kind = "info") {
  result.dataset.kind = kind;
  result.textContent = text;
}
entry.addEventListener("input", () => entryResult(""));
find(".scan-tools").hidden = false;
find("#scan-ticket").addEventListener("click", () => {
  if (!app) return entryResult("FairPass is unavailable. Check your local deployment.", "error");
  entryResult("");
  scanTicketQR(text => {
    // Never leave an earlier guest's details ready for check-in after a rejected scan.
    entry.reset();
    try {
      const ref = parseReference(text, app);
      for (const [name, value] of Object.entries(ref)) entry.elements.namedItem(name).value = String(value);
      entry.requestSubmit(entry.querySelector('[value="verify"]'));
    } catch (error) {
      entryResult(error.message, "error");
    }
  }, message => entryResult(message, "error"));
});

entry.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const button = event.submitter || event.currentTarget.querySelector("button");
  await runAction(button, "Checking…", async () => {
    if (!app) throw new Error("FairPass is unavailable.");
    const ref = {
      eventId: BigInt(data.get("eventId")),
      ticketId: BigInt(data.get("ticketId")),
      holder: getAddress(data.get("holder").trim())
    };
    const { eventId, ticketId, holder } = ref;
    const version = connectionVersion;
    const unchanged = () => version === connectionVersion &&
      [...data].every(([name, value]) => entry.elements.namedItem(name).value === value);
    entryResult("");
    status("Checking ticket…", "pending");
    if (button.value === "checkin") {
      try {
        await checkAdmission(app, wallet, ref);
      } catch (error) {
        if (unchanged()) entryResult(error.message, "error");
        throw error;
      }
      if (!unchanged() || !wallet) return status("Details changed. Check the ticket again.");
      setActionLabel("Confirm in wallet…");
      const confirmed = await sendTransaction("Ticket checked in successfully.", (signer) => signer.checkIn(ticketId, holder));
      if (confirmed && unchanged()) entryResult("Ticket checked in.", "success");
    } else {
      const valid = await app.contract.verifyTicket(eventId, ticketId, holder);
      if (!unchanged()) return status("Details changed. Check the ticket again.");
      const message = valid ? "Ticket is valid and unused." : invalidTicket;
      const kind = valid ? "success" : "error";
      entryResult(message, kind);
      status(message, kind);
    }
  });
});

find("#withdraw").addEventListener("click", (event) =>
  transact(event.currentTarget, "Proceeds withdrawn successfully.", (signer) => signer.withdrawProceeds()));

try {
  app = await openFairPass();
  await connect(false);
} catch (error) { report(error); }

for (const event of ["accountsChanged", "chainChanged"]) {
  window.ethereum?.on?.(event, () => {
    if (app) connect(false).catch(error => {
      if (!busy) report(error);
    });
  });
}
