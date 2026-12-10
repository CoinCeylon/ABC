# Private Invoice Financing for SMEs

> UniHack 2026 · Cardano + Midnight · Blockchain for Real-World Adoption

Small suppliers wait 60–120 days to be paid by big buyers. We turn a buyer-confirmed invoice into a token on **Cardano** that investors can buy at a discount, so the supplier gets cash today and the investor is repaid automatically on the due date. **Midnight** proves the invoice is genuine, addressed to an approved buyer and **never financed before**, without revealing the buyer, the exact amount or what was sold.

## How it works
1. Supplier uploads an invoice (details stay off-chain).
2. Buyer confirms it with a zero-knowledge proof on Midnight; only an invoice fingerprint and an amount band become public.
3. The platform mints one invoice token on Cardano and lists it in the market contract.
4. An investor buys the token; the supplier is paid in the same transaction (1% platform fee).
5. On the due date the buyer repays into the repay contract; the token holder burns the token and collects.

## Who it's for and who pays
_To be completed (business model, go-to-market, sources)._

## Repository layout
| Folder | Contents | Owner |
|---|---|---|
| `contracts/cardano/` | Aiken validators: `invoice_nft`, `market`, `repay` | Person A |
| `contracts/midnight/` | Compact contract `invoice.compact` | Person B |
| `midnight-service/` | Node + Midnight.js service (port 4000) | Person B |
| `app/` | Next.js app (screens: Person A, API routes: Person B) | Both |
| `scripts/` | One-off scripts (e.g. mint tLKR test token) | Person A |
| `docs/` | Business, architecture, demo script | Person B |

## Running locally
_To be completed._

## Demo video
_Link to be added._

## Rules we follow
Testnets only (Cardano Preprod, Midnight testnet). No seed phrases or private keys are committed: see `.gitignore` and `.env.example`.

## License
[Apache 2.0](LICENSE)
