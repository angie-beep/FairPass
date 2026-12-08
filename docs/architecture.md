# Architecture

FairPass has a Hardhat contract project at the repository root and a browser
application in `frontend/`.

| Path | Responsibility |
| --- | --- |
| `contracts/` | FairPass ticketing contract and ERC-1155 receiver interface |
| `test/` | On-chain behavior and regression tests |
| `ignition/modules/` | Hardhat Ignition deployment definition |
| `scripts/` | Local deployment and frontend development server |
| `deployments/` | Generated chain ID and contract address for localhost |
| `frontend/src/contracts/` | Loads the generated ABI and deployment metadata |
| `frontend/src/services/` | Opens the on-chain contract and connects a browser wallet |
| `frontend/src/components/` | Shared DOM controls and layout helpers |
| `frontend/src/pages/` | Event browsing, resale marketplace and wallet ticket views |
| `frontend/src/assets/` | Responsive stylesheet |

The local development server serves the frontend and the ABI from the compiled
Hardhat artifact. The browser reads data from the Hardhat JSON-RPC endpoint.
Transactions use the injected wallet and require its approval. On-chain state is
authoritative. The browser maintains no database and stores no private keys.

The local UI reads current event and ticket IDs in small batches. For a large
deployment, an event indexer can serve paginated listings.
