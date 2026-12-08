const fs = require("node:fs");
const path = require("node:path");
const { ethers } = require("hardhat");

async function main() {
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== 31337n) throw new Error("This script deploys only to the local Hardhat chain.");
  const contract = await ethers.deployContract("FairPass");
  await contract.waitForDeployment();
  const deployment = { chainId: Number(chainId), address: await contract.getAddress() };
  fs.writeFileSync(path.join(__dirname, "../deployments/localhost.json"), JSON.stringify(deployment, null, 2) + "\n");
  console.log("FairPass deployed at", deployment.address);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
