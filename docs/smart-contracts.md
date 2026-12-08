# Smart contracts

An event records its organizer, price in wei, capacity, number sold, and metadata
URI. A purchase mints one ERC-1155 token with a unique ID and credits the organizer.
The current ticket owner can list it at up to the original price and withdraw
proceeds once it sells. Transfers update ownership and clear existing listings.

An organizer uses the ticket ID and current holder address to record check-in.
Check-in consumes the ticket's admission and locks transfers. The admission
operator must separately establish that the visitor controls the supplied wallet.

Each address can buy up to four tickets from primary sales per event, and can
hold a maximum of four tickets per event. The holding limit covers primary and
secondary sales and direct ERC-1155 transfers. Limits apply per address.

The deployer is the administrator and starts with organizer access. Only the
administrator can grant or revoke organizer access. An approved organizer can
create events and check in tickets for events they created. Revocation also
blocks check-in for events already created by that organizer. Ticket verification
is publicly readable.
