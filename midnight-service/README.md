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
yarn deploy             # deploys the contract, approves the demo buyer, writes deployment.json
yarn start              # API on http://localhost:4000
```

Fund the platform wallet first from the Preview faucet and generate tDUST in Lace, or deploying will wait for funds.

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
