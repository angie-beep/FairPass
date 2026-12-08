const { buildModule } = require("@nomicfoundation/hardhat-ignition/modules");

module.exports = buildModule("FairPassModule", (m) => {
  const fairPass = m.contract("FairPass");
  return { fairPass };
});
