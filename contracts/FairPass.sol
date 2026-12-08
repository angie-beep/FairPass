// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC1155TicketReceiver} from "./interfaces/IERC1155TicketReceiver.sol";

contract FairPass {
    struct Event {
        address organizer;
        string name;
        string metadataURI;
        uint256 price;
        uint256 capacity;
        uint256 sold;
    }

    struct Ticket {
        uint256 eventId;
        address owner;
        bool checkedIn;
    }

    uint256 public constant MAX_TICKETS_PER_WALLET = 4;

    address public immutable admin;
    mapping(address => bool) public isOrganizer;
    uint256 public eventCount;
    uint256 public ticketCount;
    mapping(uint256 => Event) public events;
    mapping(uint256 => Ticket) public tickets;
    mapping(uint256 => uint256) public resalePrices;
    mapping(uint256 => mapping(address => uint256)) public primaryPurchases;
    mapping(uint256 => mapping(address => uint256)) public ticketsHeld;
    mapping(address => uint256) public proceeds;
    mapping(address => mapping(address => bool)) public isApprovedForAll;

    event EventCreated(uint256 indexed eventId, address indexed organizer);
    event OrganizerSet(address indexed account, bool approved);
    event TicketPurchased(uint256 indexed eventId, uint256 indexed ticketId, address indexed buyer);
    event TicketCheckedIn(uint256 indexed ticketId, address indexed holder);
    event ResalePriceSet(uint256 indexed ticketId, uint256 price);
    event TicketResold(uint256 indexed ticketId, address indexed seller, address indexed buyer, uint256 price);
    event TransferSingle(address indexed operator, address indexed from, address indexed to, uint256 id, uint256 value);
    event TransferBatch(address indexed operator, address indexed from, address indexed to, uint256[] ids, uint256[] values);
    event ApprovalForAll(address indexed account, address indexed operator, bool approved);
    event URI(string value, uint256 indexed id);

    constructor() {
        admin = msg.sender;
        isOrganizer[msg.sender] = true;
        emit OrganizerSet(msg.sender, true);
    }

    function setOrganizer(address account, bool approved) external {
        require(msg.sender == admin, "Only admin");
        require(account != address(0), "Invalid account");
        isOrganizer[account] = approved;
        emit OrganizerSet(account, approved);
    }

    function createEvent(string calldata name, string calldata metadataURI, uint256 price, uint256 capacity)
        external returns (uint256 eventId)
    {
        require(isOrganizer[msg.sender], "Only organizer");
        require(bytes(name).length != 0 && capacity != 0, "Invalid event");
        eventId = ++eventCount;
        events[eventId] = Event(msg.sender, name, metadataURI, price, capacity, 0);
        emit EventCreated(eventId, msg.sender);
    }

    function buyTicket(uint256 eventId) external payable returns (uint256 ticketId) {
        Event storage entry = events[eventId];
        require(entry.organizer != address(0), "Unknown event");
        require(entry.sold < entry.capacity, "Sold out");
        require(msg.value == entry.price, "Incorrect payment");

        require(primaryPurchases[eventId][msg.sender] < MAX_TICKETS_PER_WALLET, "Wallet purchase limit");
        _addTicketToWallet(eventId, msg.sender);
        ++primaryPurchases[eventId][msg.sender];
        ++entry.sold;
        proceeds[entry.organizer] += msg.value;
        ticketId = ++ticketCount;
        tickets[ticketId] = Ticket(eventId, msg.sender, false);
        emit URI(entry.metadataURI, ticketId);
        emit TicketPurchased(eventId, ticketId, msg.sender);
        _completeTransfer(address(0), msg.sender, ticketId, 1, "");
    }

    function verifyTicket(uint256 eventId, uint256 ticketId, address holder) external view returns (bool) {
        Ticket storage ticket = tickets[ticketId];
        return holder != address(0) && ticket.owner == holder && ticket.eventId == eventId && !ticket.checkedIn;
    }

    function checkIn(uint256 ticketId, address holder) external {
        Ticket storage ticket = tickets[ticketId];
        require(isOrganizer[msg.sender] && msg.sender == events[ticket.eventId].organizer, "Only organizer");
        require(holder != address(0) && ticket.owner == holder, "Wrong holder");
        require(!ticket.checkedIn, "Already checked in");
        ticket.checkedIn = true;
        _clearListing(ticketId);
        emit TicketCheckedIn(ticketId, holder);
    }

    function setResalePrice(uint256 ticketId, uint256 price) external {
        Ticket storage ticket = tickets[ticketId];
        require(ticket.owner == msg.sender, "Only holder");
        require(!ticket.checkedIn, "Ticket used");
        require(price <= events[ticket.eventId].price, "Resale exceeds face value");
        resalePrices[ticketId] = price;
        emit ResalePriceSet(ticketId, price);
    }

    function buyResaleTicket(uint256 ticketId, address expectedSeller) external payable {
        address seller = tickets[ticketId].owner;
        uint256 price = resalePrices[ticketId];
        require(price != 0 && msg.value == price, "Invalid resale payment");
        require(seller == expectedSeller && seller != msg.sender, "Invalid seller");
        _transfer(seller, msg.sender, ticketId, 1);
        proceeds[seller] += price;
        emit TicketResold(ticketId, seller, msg.sender, price);
        _completeTransfer(seller, msg.sender, ticketId, 1, "");
    }

    function withdrawProceeds() external {
        uint256 amount = proceeds[msg.sender];
        require(amount != 0, "No proceeds");
        proceeds[msg.sender] = 0;
        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "Withdrawal failed");
    }

    function balanceOf(address account, uint256 id) public view returns (uint256) {
        require(account != address(0), "Invalid account");
        return tickets[id].owner == account ? 1 : 0;
    }

    function balanceOfBatch(address[] calldata accounts, uint256[] calldata ids)
        external view returns (uint256[] memory balances)
    {
        require(accounts.length == ids.length, "Length mismatch");
        balances = new uint256[](ids.length);
        for (uint256 i = 0; i < ids.length; ++i) {
            balances[i] = balanceOf(accounts[i], ids[i]);
        }
    }

    function uri(uint256 id) external view returns (string memory) {
        return events[tickets[id].eventId].metadataURI;
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == 0x01ffc9a7 || interfaceId == 0xd9b67a26 || interfaceId == 0x0e89341c;
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function safeTransferFrom(address from, address to, uint256 id, uint256 value, bytes calldata data) external {
        _authorizeTransfer(from, to);
        _transfer(from, to, id, value);
        _completeTransfer(from, to, id, value, data);
    }

    function safeBatchTransferFrom(
        address from, address to, uint256[] calldata ids, uint256[] calldata values, bytes calldata data
    ) external {
        _authorizeTransfer(from, to);
        require(ids.length == values.length, "Length mismatch");
        for (uint256 i = 0; i < ids.length; ++i) {
            _transfer(from, to, ids[i], values[i]);
        }
        emit TransferBatch(msg.sender, from, to, ids, values);
        if (to.code.length != 0) {
            require(
                IERC1155TicketReceiver(to).onERC1155BatchReceived(msg.sender, from, ids, values, data)
                    == IERC1155TicketReceiver.onERC1155BatchReceived.selector,
                "Receiver rejected tickets"
            );
        }
    }

    function _authorizeTransfer(address from, address to) private view {
        require(from != address(0) && to != address(0), "Invalid address");
        require(msg.sender == from || isApprovedForAll[from][msg.sender], "Not approved");
    }

    function _transfer(address from, address to, uint256 id, uint256 value) private {
        if (value == 0) return;
        Ticket storage ticket = tickets[id];
        require(value == 1 && ticket.owner == from, "Insufficient balance");
        require(!ticket.checkedIn, "Ticket used");
        if (from == to) return;
        _addTicketToWallet(ticket.eventId, to);
        --ticketsHeld[ticket.eventId][from];
        ticket.owner = to;
        _clearListing(id);
    }

    function _addTicketToWallet(uint256 eventId, address account) private {
        uint256 held = ticketsHeld[eventId][account];
        require(held < MAX_TICKETS_PER_WALLET, "Wallet holding limit");
        ticketsHeld[eventId][account] = held + 1;
    }

    function _clearListing(uint256 id) private {
        if (resalePrices[id] != 0) {
            delete resalePrices[id];
            emit ResalePriceSet(id, 0);
        }
    }

    function _completeTransfer(address from, address to, uint256 id, uint256 value, bytes memory data) private {
        emit TransferSingle(msg.sender, from, to, id, value);
        if (to.code.length != 0) {
            require(
                IERC1155TicketReceiver(to).onERC1155Received(msg.sender, from, id, value, data)
                    == IERC1155TicketReceiver.onERC1155Received.selector,
                "Receiver rejected ticket"
            );
        }
    }
}

