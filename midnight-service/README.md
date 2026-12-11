# midnight-service

A small Node service that runs the Midnight side of the platform: it deploys the InvoiceRegistry contract, approves buyers, generates the zero-knowledge proof when a buyer confirms an invoice, and reads the public registry. The Next.js backend calls it over HTTP.

Built on Midnight.js 6.0.0, wallet SDK 2.0.1 and Compact compiler 0.37.0. The wallet and provider setup is adapted from [midnightntwrk/example-hello-world](https://github.com/midnightntwrk/example-hello-world).

## Run it (inside WSL Ubuntu, Node 22+)
```bash
cd midnight-service
corepack enable
yarn install
yarn compile            # compiles ../contracts/midnight/invoice.compact into managed/invoice
yarn proof:up           # starts the proof server (Docker) on port 6300
cp .env.example .env    # then fill it in: wallet seed/mnemonic, ADMIN_SK, DEMO_BUYER_SK, password
yarn check:offline      # checks the invoice-id rules and pricing, no network needed
yarn wallet             # shows the platform wallet address and balances
yarn deploy             # deploys the contract, approves the demo buyer, writes deployment.json
yarn start              # API on http://localhost:4000
yarn check:live         # (second terminal) confirms a test invoice, then checks a duplicate is rejected
```

### Funding the platform wallet
1. `yarn wallet` prints the wallet's address. Send it tNIGHT from Lace (Preview faucet: https://faucet.preview.midnight.network/).
2. Run `yarn wallet` again. Once it sees the tNIGHT, it registers it for DUST generation. tDUST then builds up over time and pays the fees.
3. When it says "Ready for `yarn deploy`", deploy.

The first sync of a new wallet reads every DUST event on the chain and can take a few hours. The script saves progress to `.wallet-state/` (git-ignored) every 2 minutes, so a stopped run resumes where it left off. `WALLET_SYNC_MINUTES` sets how long one run waits (default 180); `WALLET_FRESH_SYNC=1` ignores the saved progress.

| Script | What it does |
|---|---|
| `yarn compile` | Compiles `contracts/midnight/invoice.compact` into `managed/invoice` |
| `yarn proof:up` / `proof:down` | Starts / removes the proof server container |
| `yarn wallet` | Syncs the platform wallet, shows balances, registers tNIGHT for DUST |
| `yarn deploy` | Deploys InvoiceRegistry and approves the demo buyer |
| `yarn start` | Runs the HTTP API |
| `yarn check:offline` | Invoice-id and pricing rules (no network) |
| `yarn check:live` | End-to-end against the running service on Preview |

## API
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/health` | | `{ ok, contractAddress }` |
| POST | `/buyers` | `{ buyerSecretKeyHex? }` (defaults to the demo buyer) | `{ publicKey, txId }` |
| POST | `/confirm` | `{ supplierAddr, invoiceNumber, amount, dueDays }` | `{ id, band, txId }` or `400 { error }` |
| GET | `/status/:id` | | `{ id, confirmed, band }` |

- `id` is the 64-hex invoice id. **Use it as the Cardano token name.**
- `band`: 1 = under LKR 500k, 2 = LKR 500k to 2M, 3 = LKR 2M and above.
- Confirming the same invoice twice returns `400 { "error": "Invoice already registered" }`. This is the double-financing check.
- The id comes from the supplier, the supplier's invoice number and the buyer's secret key, not from the amount. Re-uploading the same invoice (even with a different amount) gives the same id and is rejected. Outsiders can't compute ids because they don't have the buyer's key.

## Demo simplification
In the prototype the demo buyer's secret key lives in this service (`DEMO_BUYER_SK`). In production each buyer generates the proof in its own wallet and the platform never sees the key. Either way, only the invoice id and amount band ever reach the chain.
