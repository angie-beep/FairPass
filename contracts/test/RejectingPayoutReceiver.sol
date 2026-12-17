// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FairPass} from "../FairPass.sol";

contract RejectingPayoutReceiver {
    function createEvent(FairPass fairPass, uint256 price) external {
        fairPass.createEvent("Payout test event", "", price, 1);
    }

    function withdraw(FairPass fairPass) external {
        fairPass.withdrawProceeds();
    }

    receive() external payable {
        revert("ETH rejected");
    }
}
