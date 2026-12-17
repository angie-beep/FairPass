const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("FairPass", function () {
  const price = ethers.parseEther("0.05");
  const resalePrice = ethers.parseEther("0.04");
  const metadata = "ipfs://example/metadata.json";
  let fairPass, organizer, holder, buyer;

  beforeEach(async function () {
    [organizer, holder, buyer] = await ethers.getSigners();
    fairPass = await ethers.deployContract("FairPass");
    await fairPass.waitForDeployment();
    await fairPass.createEvent("FairPass Live", metadata, price, 2);
  });

  it("creates an event and mints unique ERC-1155 tickets for exact ETH payment", async function () {
    expect(await fairPass.supportsInterface("0xd9b67a26")).to.equal(true);
    await expect(fairPass.createEvent("", metadata, price, 0)).to.be.revertedWith("Invalid event");
    await expect(fairPass.connect(holder).buyTicket(2, { value: price })).to.be.revertedWith("Unknown event");
    await expect(fairPass.connect(holder).buyTicket(1)).to.be.revertedWith("Incorrect payment");
    await expect(fairPass.connect(holder).buyTicket(1, { value: price }))
      .to.emit(fairPass, "TransferSingle")
      .withArgs(holder.address, ethers.ZeroAddress, holder.address, 1, 1);
    await fairPass.connect(holder).buyTicket(1, { value: price });
    expect(await fairPass.balanceOfBatch([holder.address, holder.address], [1, 2])).to.deep.equal([1n, 1n]);
    expect(await fairPass.uri(1)).to.equal(metadata);
    await expect(fairPass.connect(buyer).buyTicket(1, { value: price })).to.be.revertedWith("Sold out");
  });

  it("rejects an overpaid primary purchase without minting a ticket", async function () {
    await expect(fairPass.connect(holder).buyTicket(1, { value: price + 1n }))
      .to.be.revertedWith("Incorrect payment");

    expect(await fairPass.ticketCount()).to.equal(0n);
    expect(await fairPass.balanceOf(holder.address, 1)).to.equal(0n);
    expect(await fairPass.primaryPurchases(1, holder.address)).to.equal(0n);
    expect(await fairPass.ticketsHeld(1, holder.address)).to.equal(0n);
    expect((await fairPass.events(1)).sold).to.equal(0n);
    expect(await fairPass.resalePrices(1)).to.equal(0n);
    expect(await fairPass.proceeds(organizer.address)).to.equal(0n);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(0n);
  });

  it("keeps the fourth purchase available after an incorrect payment", async function () {
    await fairPass.createEvent("Larger event", metadata, price, 5);
    const eventId = 2;
    const ticketIds = [1, 2, 3, 4, 5];
    const buyerAddresses = ticketIds.map(() => holder.address);
    const buy = fairPass.connect(holder);

    async function expectPurchaseState(count) {
      expect(await fairPass.primaryPurchases(eventId, holder.address)).to.equal(BigInt(count));
      expect(await fairPass.ticketsHeld(eventId, holder.address)).to.equal(BigInt(count));
      expect(await fairPass.ticketCount()).to.equal(BigInt(count));
      expect((await fairPass.events(eventId)).sold).to.equal(BigInt(count));
      expect(await fairPass.balanceOfBatch(buyerAddresses, ticketIds))
        .to.deep.equal(ticketIds.map((id) => id <= count ? 1n : 0n));
      expect(await fairPass.proceeds(organizer.address)).to.equal(BigInt(count) * price);
      expect(await ethers.provider.getBalance(fairPass.target)).to.equal(BigInt(count) * price);
    }

    for (let count = 1; count <= 3; count++) {
      await buy.buyTicket(eventId, { value: price });
      await expectPurchaseState(count);
    }

    const buyerBalance = await ethers.provider.getBalance(holder.address);
    // An explicit gas limit sends the reverting transaction instead of stopping at gas estimation.
    await expect(buy.buyTicket(eventId, { value: price - 1n, gasLimit: 500_000 }))
      .to.be.revertedWith("Incorrect payment");
    const failedBlock = await ethers.provider.getBlock("latest");
    expect(failedBlock.transactions).to.have.lengthOf(1);
    const failedPurchase = await ethers.provider.getTransactionReceipt(failedBlock.transactions[0]);
    expect(failedPurchase.status).to.equal(0);
    expect(failedPurchase.from).to.equal(holder.address);
    expect(await ethers.provider.getBalance(holder.address)).to.equal(buyerBalance - failedPurchase.fee);
    await expectPurchaseState(3);

    await expect(buy.buyTicket(eventId, { value: price }))
      .to.changeEtherBalances([fairPass, holder], [price, -price]);
    await expectPurchaseState(4);

    await expect(buy.buyTicket(eventId, { value: price })).to.be.revertedWith("Wallet purchase limit");
    await expectPurchaseState(4);
  });

  it("allows only the organizer to check in the current holder once", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await expect(fairPass.connect(holder).checkIn(1, holder.address)).to.be.revertedWith("Only organizer");
    await expect(fairPass.checkIn(1, buyer.address)).to.be.revertedWith("Wrong holder");
    expect(await fairPass.verifyTicket(1, 1, holder.address)).to.equal(true);
    expect(await fairPass.verifyTicket(2, 1, holder.address)).to.equal(false);
    expect(await fairPass.verifyTicket(1, 1, buyer.address)).to.equal(false);
    await expect(fairPass.checkIn(1, holder.address)).to.emit(fairPass, "TicketCheckedIn").withArgs(1, holder.address);
    expect(await fairPass.verifyTicket(1, 1, holder.address)).to.equal(false);
    expect((await fairPass.tickets(1)).checkedIn).to.equal(true);
    expect(await fairPass.resalePrices(1)).to.equal(0);
    await expect(fairPass.checkIn(1, holder.address)).to.be.revertedWith("Already checked in");
    await expect(fairPass.connect(holder).setResalePrice(1, resalePrice)).to.be.revertedWith("Ticket used");
    await expect(fairPass.connect(holder).safeTransferFrom(holder.address, buyer.address, 1, 1, "0x"))
      .to.be.revertedWith("Ticket used");
    expect(await fairPass.balanceOfBatch([holder.address, buyer.address], [1, 1])).to.deep.equal([1n, 0n]);
    expect(await fairPass.resalePrices(1)).to.equal(0n);
  });

  it("resells a ticket and lets the new holder check in", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await expect(fairPass.connect(buyer).buyResaleTicket(1, holder.address, { value: price }))
      .to.be.revertedWith("Invalid resale payment");
    await expect(fairPass.connect(buyer).buyResaleTicket(1, organizer.address, { value: resalePrice }))
      .to.be.revertedWith("Invalid seller");
    await expect(fairPass.connect(buyer).buyResaleTicket(1, holder.address, { value: resalePrice }))
      .to.emit(fairPass, "TicketResold").withArgs(1, holder.address, buyer.address, resalePrice);
    expect(await fairPass.balanceOf(holder.address, 1)).to.equal(0);
    expect(await fairPass.balanceOf(buyer.address, 1)).to.equal(1);
    expect(await fairPass.resalePrices(1)).to.equal(0);
    await expect(fairPass.checkIn(1, holder.address)).to.be.revertedWith("Wrong holder");
    await fairPass.checkIn(1, buyer.address);
  });

  it("credits each resale seller with exactly their own sale price", async function () {
    const [, , , resaleBuyer] = await ethers.getSigners();
    const secondResalePrice = ethers.parseEther("0.03");
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(buyer).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await fairPass.connect(buyer).setResalePrice(2, secondResalePrice);

    const firstSale = await fairPass.connect(resaleBuyer).buyResaleTicket(1, holder.address, { value: resalePrice });
    await expect(firstSale).to.changeEtherBalances([fairPass, resaleBuyer], [resalePrice, -resalePrice]);
    expect(await fairPass.proceeds(holder.address)).to.equal(resalePrice);
    expect(await fairPass.proceeds(buyer.address)).to.equal(0n);

    const secondSale = await fairPass.connect(resaleBuyer)
      .buyResaleTicket(2, buyer.address, { value: secondResalePrice });
    await expect(secondSale).to.changeEtherBalances([fairPass, resaleBuyer], [secondResalePrice, -secondResalePrice]);
    expect(await fairPass.proceeds(holder.address)).to.equal(resalePrice);
    expect(await fairPass.proceeds(buyer.address)).to.equal(secondResalePrice);
    expect(await fairPass.proceeds(organizer.address)).to.equal(2n * price);
    expect(await fairPass.proceeds(resaleBuyer.address)).to.equal(0n);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(2n * price + resalePrice + secondResalePrice);
  });

  it("pays out organizer and resale proceeds independently", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(buyer).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await fairPass.connect(buyer).buyResaleTicket(1, holder.address, { value: resalePrice });

    expect(await fairPass.proceeds(organizer.address)).to.equal(2n * price);
    expect(await fairPass.proceeds(holder.address)).to.equal(resalePrice);

    await expect(fairPass.withdrawProceeds()).to.changeEtherBalances([fairPass, organizer], [-2n * price, 2n * price]);
    expect(await fairPass.proceeds(organizer.address)).to.equal(0n);
    expect(await fairPass.proceeds(holder.address)).to.equal(resalePrice);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(resalePrice);

    await expect(fairPass.connect(holder).withdrawProceeds())
      .to.changeEtherBalances([fairPass, holder], [-resalePrice, resalePrice]);
    expect(await fairPass.proceeds(holder.address)).to.equal(0n);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(0n);
  });

  it("rejects a second withdrawal of the same proceeds", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await fairPass.connect(buyer).buyResaleTicket(1, holder.address, { value: resalePrice });

    await expect(fairPass.connect(holder).withdrawProceeds())
      .to.changeEtherBalances([fairPass, holder], [-resalePrice, resalePrice]);
    await expect(fairPass.connect(holder).withdrawProceeds()).to.be.revertedWith("No proceeds");
    expect(await fairPass.proceeds(holder.address)).to.equal(0n);
    expect(await fairPass.proceeds(organizer.address)).to.equal(price);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(price);
  });

  it("preserves proceeds when the payout recipient rejects ETH", async function () {
    const receiver = await ethers.deployContract("RejectingPayoutReceiver");
    await receiver.waitForDeployment();
    await fairPass.setOrganizer(receiver.target, true);
    await receiver.createEvent(fairPass.target, price);
    await fairPass.connect(holder).buyTicket(2, { value: price });
    expect(await fairPass.proceeds(receiver.target)).to.equal(price);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(price);

    await expect(receiver.withdraw(fairPass.target)).to.be.revertedWith("Withdrawal failed");

    expect(await fairPass.proceeds(receiver.target)).to.equal(price);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(price);
    expect(await ethers.provider.getBalance(receiver.target)).to.equal(0n);
  });

  it("rejects a resale listing from a wallet that does not own the ticket", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });

    await expect(fairPass.connect(buyer).setResalePrice(1, resalePrice))
      .to.be.revertedWith("Only holder");

    expect(await fairPass.balanceOf(holder.address, 1)).to.equal(1n);
    expect(await fairPass.balanceOf(buyer.address, 1)).to.equal(0n);
    expect(await fairPass.resalePrices(1)).to.equal(0n);
    expect(await fairPass.proceeds(holder.address)).to.equal(0n);
    expect(await fairPass.proceeds(buyer.address)).to.equal(0n);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(price);
  });

  it("rejects resale purchases after the holder cancels the listing", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    expect(await fairPass.resalePrices(1)).to.equal(resalePrice);

    await expect(fairPass.connect(holder).setResalePrice(1, 0))
      .to.emit(fairPass, "ResalePriceSet")
      .withArgs(1, 0);

    await expect(fairPass.connect(buyer).buyResaleTicket(1, holder.address, { value: resalePrice }))
      .to.be.revertedWith("Invalid resale payment");
    await expect(fairPass.connect(buyer).buyResaleTicket(1, holder.address, { value: 0 }))
      .to.be.revertedWith("Invalid resale payment");

    expect(await fairPass.balanceOf(holder.address, 1)).to.equal(1n);
    expect(await fairPass.balanceOf(buyer.address, 1)).to.equal(0n);
    expect(await fairPass.resalePrices(1)).to.equal(0n);
    expect(await fairPass.proceeds(holder.address)).to.equal(0n);
    expect(await fairPass.proceeds(organizer.address)).to.equal(price);
    expect(await ethers.provider.getBalance(fairPass.target)).to.equal(price);
  });

  it("rejects a single transfer by an operator whose approval was revoked", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await fairPass.connect(holder).setApprovalForAll(organizer.address, true);
    await fairPass.connect(holder).setApprovalForAll(organizer.address, false);

    expect(await fairPass.isApprovedForAll(holder.address, organizer.address)).to.equal(false);
    await expect(fairPass.connect(organizer).safeTransferFrom(holder.address, buyer.address, 1, 1, "0x"))
      .to.be.revertedWith("Not approved");

    expect(await fairPass.balanceOfBatch([holder.address, buyer.address], [1, 1])).to.deep.equal([1n, 0n]);
    expect(await fairPass.resalePrices(1)).to.equal(resalePrice);
  });

  it("rejects a transfer of more than one unit of a ticket", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);

    await expect(fairPass.connect(holder).safeTransferFrom(holder.address, buyer.address, 1, 2, "0x"))
      .to.be.revertedWith("Insufficient balance");

    expect(await fairPass.balanceOfBatch([holder.address, buyer.address], [1, 1])).to.deep.equal([1n, 0n]);
    expect(await fairPass.resalePrices(1)).to.equal(resalePrice);
  });

  it("supports approved batch transfers and clears outstanding listings", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await expect(fairPass.connect(buyer).safeBatchTransferFrom(holder.address, buyer.address, [1, 2], [1, 1], "0x"))
      .to.be.revertedWith("Not approved");
    expect(await fairPass.balanceOfBatch(
      [holder.address, holder.address, buyer.address, buyer.address], [1, 2, 1, 2]
    )).to.deep.equal([1n, 1n, 0n, 0n]);
    expect(await fairPass.resalePrices(1)).to.equal(resalePrice);
    await fairPass.connect(holder).setApprovalForAll(buyer.address, true);
    await expect(fairPass.connect(buyer).safeBatchTransferFrom(holder.address, buyer.address, [1, 2], [1, 1], "0x"))
      .to.emit(fairPass, "TransferBatch");
    expect(await fairPass.balanceOfBatch([buyer.address, buyer.address], [1, 2])).to.deep.equal([1n, 1n]);
    expect(await fairPass.resalePrices(1)).to.equal(0);
    await expect(fairPass.connect(buyer).safeTransferFrom(buyer.address, await fairPass.getAddress(), 1, 1, "0x"))
      .to.be.reverted;
    expect(await fairPass.balanceOf(buyer.address, 1)).to.equal(1);
  });

  it("rolls back an entire operator batch that would exceed the holding limit", async function () {
    await fairPass.createEvent("Larger event", metadata, price, 5);
    for (let i = 0; i < 3; i++) {
      await fairPass.connect(buyer).buyTicket(2, { value: price });
    }
    await fairPass.connect(holder).buyTicket(2, { value: price });
    await fairPass.connect(holder).buyTicket(2, { value: price });
    await fairPass.connect(holder).setResalePrice(4, resalePrice);
    await fairPass.connect(holder).setResalePrice(5, price);
    await fairPass.connect(holder).setApprovalForAll(organizer.address, true);
    const operator = fairPass.connect(organizer);

    await operator.safeBatchTransferFrom.staticCall(holder.address, buyer.address, [4], [1], "0x");
    await expect(operator.safeBatchTransferFrom(holder.address, buyer.address, [4, 5], [1, 1], "0x"))
      .to.be.revertedWith("Wallet holding limit");

    expect(await fairPass.balanceOfBatch(
      [holder.address, holder.address, buyer.address, buyer.address], [4, 5, 4, 5]
    )).to.deep.equal([1n, 1n, 0n, 0n]);
    expect(await fairPass.ticketsHeld(2, holder.address)).to.equal(2n);
    expect(await fairPass.ticketsHeld(2, buyer.address)).to.equal(3n);
    expect(await fairPass.resalePrices(4)).to.equal(resalePrice);
    expect(await fairPass.resalePrices(5)).to.equal(price);
  });

  it("enforces per-event purchase and holding limits across sales and transfers", async function () {
    await fairPass.createEvent("Larger event", metadata, price, 12);
    for (let i = 0; i < 4; i++) {
      await fairPass.connect(holder).buyTicket(2, { value: price });
    }
    await fairPass.connect(buyer).buyTicket(2, { value: price });
    await fairPass.connect(buyer).setResalePrice(5, resalePrice);
    await expect(fairPass.connect(holder).buyResaleTicket(5, buyer.address, { value: resalePrice }))
      .to.be.revertedWith("Wallet holding limit");
    await expect(fairPass.connect(buyer).safeTransferFrom(buyer.address, holder.address, 5, 1, "0x"))
      .to.be.revertedWith("Wallet holding limit");
    expect(await fairPass.balanceOfBatch([buyer.address, holder.address], [5, 5])).to.deep.equal([1n, 0n]);
    expect(await fairPass.resalePrices(5)).to.equal(resalePrice);
    await fairPass.connect(holder).setResalePrice(1, resalePrice);
    await expect(fairPass.connect(holder).safeTransferFrom(holder.address, buyer.address, 1, 1, "0x"))
      .to.emit(fairPass, "TransferSingle")
      .withArgs(holder.address, holder.address, buyer.address, 1, 1);
    expect(await fairPass.balanceOfBatch([holder.address, buyer.address], [1, 1])).to.deep.equal([0n, 1n]);
    expect(await fairPass.resalePrices(1)).to.equal(0n);
    await expect(fairPass.connect(holder).buyTicket(2, { value: price }))
      .to.be.revertedWith("Wallet purchase limit");
    await fairPass.connect(holder).buyResaleTicket(5, buyer.address, { value: resalePrice });
    expect(await fairPass.ticketsHeld(2, holder.address)).to.equal(4);
    await fairPass.connect(holder).buyTicket(1, { value: price });
  });

  it("caps resale at the original ticket price", async function () {
    await fairPass.connect(holder).buyTicket(1, { value: price });
    await expect(fairPass.connect(holder).setResalePrice(1, price + 1n))
      .to.be.revertedWith("Resale exceeds face value");
    await fairPass.connect(holder).setResalePrice(1, price);
    expect(await fairPass.resalePrices(1)).to.equal(price);
  });

  it("restricts organizer access and check-in to the authorized event creator", async function () {
    expect(await fairPass.admin()).to.equal(organizer.address);
    await expect(fairPass.connect(holder).createEvent("Unauthorized", metadata, price, 2))
      .to.be.revertedWith("Only organizer");
    await expect(fairPass.connect(holder).setOrganizer(holder.address, true))
      .to.be.revertedWith("Only admin");
    await expect(fairPass.setOrganizer(holder.address, true))
      .to.emit(fairPass, "OrganizerSet").withArgs(holder.address, true);
    await fairPass.connect(holder).createEvent("Approved", metadata, price, 2);
    await fairPass.connect(buyer).buyTicket(2, { value: price });
    await expect(fairPass.checkIn(1, buyer.address)).to.be.revertedWith("Only organizer");
    await fairPass.setOrganizer(holder.address, false);
    expect(await fairPass.verifyTicket(2, 1, buyer.address)).to.equal(true);
    await expect(fairPass.connect(holder).checkIn(1, buyer.address)).to.be.revertedWith("Only organizer");
    await fairPass.setOrganizer(holder.address, true);
    await expect(fairPass.connect(holder).checkIn(1, buyer.address))
      .to.emit(fairPass, "TicketCheckedIn").withArgs(1, buyer.address);
  });
});
