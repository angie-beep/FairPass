# FairPass

FairPass ist ein Event-Ticketing-System auf Ethereum. Ein Smart Contract verwaltet
Veranstaltungen, ETH-Zahlungen, ERC-1155-Tickets und den Check-in.

## Run the dApp locally

Install dependencies, run the tests, and keep the local chain running.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run chain
```

In a separate terminal, deploy FairPass and start the frontend.

```powershell
npm.cmd run deploy:local
npm.cmd run dev
```

Open [FairPass](http://127.0.0.1:5173). Add the Hardhat Local network to your
Ethereum browser wallet using RPC URL `http://127.0.0.1:8545`, chain ID `31337`,
and currency symbol `ETH`. Use separate local Hardhat test accounts for the
organizer and buyers. The test keys printed by Hardhat are public and intended
only for local development.

The deploy command writes `deployments/localhost.json` for the frontend.
After restarting the local chain, deploy again and reload the app. The original
Ignition module is still available for Hardhat deployments.

See [architecture](docs/architecture.md) and [smart contracts](docs/smart-contracts.md).

## Ablauf

Der Veranstalter legt den Ticketpreis und die Anzahl der verfügbaren Tickets
beim Anlegen des Events fest. Bei jedem Kauf prägt der Vertrag ein Ticket aus
diesem Kontingent und weist es dem Käufer zu.

| Schritt | Vertragsaufruf |
| --- | --- |
| Event anlegen | `createEvent(name, metadataURI, price, capacity)`. Der Absender wird Veranstalter. Der Preis ist in Wei. |
| Ticket kaufen | `buyTicket(eventId)` mit dem exakten Preis als Transaktionswert aufrufen. Die Ticket-ID steht im Log `TicketPurchased`. |
| Besitz prüfen | `balanceOf(wallet, ticketId)` liefert für den aktuellen Inhaber 1. `tickets(ticketId)` liefert auch Event-ID und Check-in-Status. |
| Gültigkeit prüfen | `verifyTicket(eventId, ticketId, holder)` prüft Event, Wallet und Check-in-Status ohne Transaktion. |
| Weiterverkauf anbieten | Der Inhaber setzt den Preis mit `setResalePrice(ticketId, price)`. Mit Preis 0 wird das Angebot entfernt. |
| Angebot kaufen | `buyResaleTicket(ticketId, expectedSeller)` mit dem Angebotspreis als Transaktionswert aufrufen. Eigentum und Verkaufserlös werden gemeinsam verbucht. |
| Einlass | Der Veranstalter ruft `checkIn(ticketId, holder)` auf. Sobald die Transaktion bestätigt ist, gilt das Ticket als verwendet. |
| Erlöse auszahlen | Veranstalter und Wiederverkäufer rufen jeweils `withdrawProceeds()` auf. |

Jedes Ticket hat eine eigene ERC-1155-Token-ID mit einer Stückzahl von eins.
Die beim Event hinterlegte URI verweist auf ERC-1155-Metadaten im JSON-Format.
Ein Eigentümerwechsel löscht das Verkaufsangebot. Nach dem Check-in bleibt das
NFT in der Wallet und ist für Übertragung und Weiterverkauf gesperrt.

Der Vertrag prüft beim Einlass die Zuordnung zwischen Ticket und Wallet-Adresse.
Für den Nachweis, dass die Person am Eingang die Wallet kontrolliert, braucht der
Einlassprozess zusätzlich eine Wallet-Signatur oder eine andere Authentifizierung.

## Schutz vor Scalping

Pro Event kann eine Wallet höchstens vier Tickets im Erstverkauf kaufen. Durch
Weitergabe gekaufter Tickets erhöht sich dieses Kauflimit nicht. Eine Wallet kann
außerdem höchstens vier Tickets pro Event halten. Das Besitzlimit gilt auch beim
Weiterverkauf und bei ERC-1155-Transfers. Der Preis im FairPass-Weiterverkauf
darf den ursprünglichen Ticketpreis nicht überschreiten.

Die Limits gelten pro Wallet-Adresse. Eine Person kann mehrere Wallets verwenden.
Direkte Ticketübertragungen bleiben möglich, daher kann FairPass separate
Zahlungen außerhalb des Vertrags nicht begrenzen.

## Organizer access

The deployer account is the first organizer and administrator. Connect that
account and use **Organizer > Organizer permissions** to grant or revoke access
for other wallets. Approved organizers can create events and check in tickets
for their own events. Ticket verification is open to everyone.

If you previously deployed FairPass, run the local deployment command again and
reload the page. The new deployment starts with fresh state.
