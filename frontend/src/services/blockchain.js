import { BrowserProvider, Contract, JsonRpcProvider, getAddress } from "/vendor/ethers.js";
import { loadContractConfig } from "../contracts/config.js";

const localRpcUrl = "http://127.0.0.1:8545";

async function selectLocalNetwork(ethereum, chainId, requestAccess) {
  const activeChainId = () => ethereum.request({ method: "eth_chainId" });
  if (BigInt(await activeChainId()) === chainId) return;

  const hexChainId = "0x" + chainId.toString(16);
  const switchNetwork = () => ethereum.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: hexChainId }],
  });

  if (requestAccess) {
    try {
      await switchNetwork();
    } catch (error) {
      if ((error.data?.originalError?.code ?? error.code) !== 4902) throw error;
      await ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: hexChainId,
          chainName: "Hardhat Local",
          rpcUrls: [localRpcUrl],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        }],
      });
      if (BigInt(await activeChainId()) !== chainId) await switchNetwork();
    }
    if (BigInt(await activeChainId()) === chainId) return;
  }

  throw new Error("FairPass needs Hardhat Local (chain ID " + chainId + "). Click Connect wallet to switch.");
}

export async function openFairPass() {
  const config = await loadContractConfig();
  const local = new JsonRpcProvider(localRpcUrl, undefined, { cacheTimeout: -1 });
  const chain = await local.getNetwork();
  if (chain.chainId !== BigInt(config.chainId) || await local.getCode(config.address) === "0x") {
    throw new Error("FairPass is missing from the local chain. Run npm run deploy:local and reload.");
  }
  const contract = new Contract(config.address, config.abi, local);
  try {
    await contract.admin();
  } catch (error) {
    if (error.code !== "CALL_EXCEPTION" && error.code !== "BAD_DATA") throw error;
    throw new Error("This deployment is missing organizer permissions. Run npm run deploy:local and reload.");
  }

  return {
    contract,
    chainId: chain.chainId,
    async wallet(requestAccess = false, preferredAddress, manageAccounts = false) {
      const ethereum = window.ethereum;
      if (!ethereum) throw new Error("Install or enable an Ethereum browser wallet to connect.");
      if (manageAccounts) {
        await ethereum.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
      }
      const accounts = await ethereum.request({
        method: requestAccess && !manageAccounts ? "eth_requestAccounts" : "eth_accounts",
      });
      if (!accounts.length) return null;
      await selectLocalNetwork(ethereum, chain.chainId, requestAccess);
      const provider = new BrowserProvider(ethereum);
      const addresses = (await provider.send("eth_accounts", [])).map(getAddress);
      if (!addresses.length) return null;
      const address = addresses.includes(preferredAddress) ? preferredAddress : addresses[0];
      const signer = await provider.getSigner(address);
      return { address, addresses, contract: contract.connect(signer) };
    }
  };
}

export async function readRows(count, fetchRow) {
  const rows = [];
  for (let start = 1n; start <= count; start += 20n) {
    const batch = [];
    for (let id = start; id <= count && id < start + 20n; id++) batch.push(fetchRow(id));
    rows.push(...await Promise.all(batch));
  }
  return rows;
}
