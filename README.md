<img src="docs/logo/abc-logo-name.png" alt="ABC, Anchor-Backed Credit" width="360">

# ABC: Anchor-Backed Credit

**Private invoice financing for SMEs**

> **Team 404 · University of Moratuwa** · UniHack 2026 · Cardano + Midnight · Blockchain for Real-World Adoption

**The name:** in supply chain finance, the big, trusted buyer is the *anchor*. Suppliers get cash early on the strength of an invoice their anchor has confirmed. The invoice is sold, not borrowed against, so the supplier takes on no loan. The logo is an anchor built from ten pieces: one invoice, ten lots.

Small suppliers wait 60–120 days to be paid by big buyers. We turn a buyer-confirmed invoice into **10 equal lots** on **Cardano** that many investors can buy at a discount, so the supplier gets cash today and each investor collects their share once the buyer repays. **Midnight** proves the invoice is genuine, addressed to an approved buyer and **never financed on the platform before**, without revealing the buyer or what was sold.

## How it works
1. Supplier uploads an invoice (details stay off-chain).
2. Buyer confirms it with a zero-knowledge proof on Midnight; only an invoice fingerprint and an amount band become public.
3. The platform mints 10 lot tokens on Cardano (each worth 10% of the invoice) and lists them in the market contract.
4. Investors buy as many lots as they like; the supplier is paid in the same transaction (1% platform fee). The supplier can close the sale early and keep the unsold lots.
5. Investors can resell lots to each other at their own price before the due date, so their money isn't locked in.
6. On the due date the buyer repays into the repay contract, even if some lots were never sold (those go back to the supplier); each investor burns their lot tokens and collects their share.

## Architecture

```mermaid
flowchart LR
  UI["Next.js App (Supplier · Buyer · Market · Trade · Portfolio)\nMesh SDK + Lace Wallet (Preprod)"]
  API["Next.js API Routes (Bridge)\n/api/invoices · /confirm · /market"]
  MS["midnight-service (Express :4000)\nconfirmInvoice · addBuyer · status"]
  PS["Midnight Proof Server\nDocker :6300"]
  MN["Midnight Testnet\nCompact: InvoiceRegistry"]
  CD["Cardano Preprod Testnet\nAiken Plutus V3: invoice_nft · market · repay + tLKR"]

  UI -->|"Upload / Market / Patch"| API
  UI -->|"Buy / Resell / Repay / Collect / Close sale"| CD
  API -->|"HTTP :4000"| MS
  MS -->|"ZK Proofs"| PS
  MS -->|"Public state & proofs"| MN
  API -->|"mintAndList (platform key)"| CD
```

## The problem
Small and medium enterprises are the backbone of Sri Lanka's economy: MSMEs make up over 75% of registered businesses, contribute more than 52% of GDP and employ nearly 45% of the workforce [1]. Yet the Governor of the Central Bank of Sri Lanka has called access to finance "the primary barrier" for local MSMEs [2]. Across emerging economies the MSME finance gap was about US$4.0 trillion in 2023, roughly 11% of GDP [3].

A typical case: a supplier delivers goods to a large retailer or manufacturer and is paid 60–120 days later. The money is earned, but the supplier can't use it. Banks ask for collateral the supplier doesn't have, so the supplier delays salaries, turns down new orders, or borrows informally at high cost.

Unpaid invoices from large, reliable buyers could be financed. In practice that rarely happens, for three reasons:
- **Data privacy:** buyers and suppliers won't expose prices, volumes and trading relationships to outside financiers, and certainly not on a public blockchain.
- **Fraud:** the classic invoice-finance fraud is **double financing**, where the same invoice is sold to two financiers. Without a shared registry, nobody can check.
- **Cost:** verifying, tracking and collecting each invoice by hand makes small invoices unprofitable to finance.

## Our solution
We turn a **buyer-confirmed invoice into a tradable token**, a tokenised short-term receivable, split into lots so it can be funded by several investors:

| Who | What they get |
|---|---|
| **Supplier (SME)** | Cash today instead of in 90 days, with no new loan on its books (it sells the invoice; it doesn't borrow) |
| **Buyer (large company)** | Healthier, more reliable suppliers, while keeping its normal payment terms |
| **Investor** | Can start with one lot instead of a whole invoice, and spread money over many invoices. A short-term return backed by a large company's promise to pay, paid out by a smart contract once the buyer repays |
| **Platform (us)** | A fee on every financed invoice |

**Example:** a LKR 1,000,000 invoice due in 90 days is sold as 10 lots of about LKR 97,000 each. The supplier receives the cash as each lot sells. On day 90 the buyer pays LKR 1,000,000 and every lot collects LKR 100,000: about a 12% annualised return.

## Why Cardano and Midnight
- **Midnight makes the data private.** The buyer confirms an invoice with a zero-knowledge proof showing that it is an approved buyer, the invoice is addressed to it, the amount falls within a range and the due date is within 120 days. The proof reveals no names, prices or exact amount. Only an invoice fingerprint and an amount band become public on Midnight. Cardano does show what it has to settle: the wallet addresses, the sale price and the repayment, but no company names and nothing about what was sold.
- **The buyer stays in control.** Its name is hidden from investors by default. A well-known buyer can choose to show it when confirming, to attract investors faster. Either way the name never goes on-chain.
- **Midnight blocks double financing on the platform.** Every confirmed invoice's fingerprint enters a public registry, and a second attempt to register it is rejected, even with a different amount or due date. Anyone can check that a Cardano token's fingerprint is in the registry without learning what's in the invoice. The fingerprint is made from the supplier's wallet address, the invoice number and the buyer's secret key, so each supplier must use one verified address.
- **Cardano makes the claim liquid and the payout safe.** Each lot is a real on-chain asset that can be held, or sold to another investor on the Trade screen. The repay contract releases one tenth of the buyer's payment for each lot token burned, so there is no collection agent and no manual reconciliation.
- **Neither chain is enough alone.** A public chain alone exposes commercial data. A private database alone means trusting one company with both the money and the records.

## Business model
- **Revenue:** a 1% platform fee on each financed invoice, deducted when an investor buys. In this version the same 1% also applies when investors resell lots. Later we may add a small investor-side fee and premium credit analytics for financiers.
- **Illustration (assumptions, not forecasts):** 200 invoices a month at an average LKR 1,000,000 is LKR 200 million financed and **LKR 2 million in monthly fees**. Costs are mostly blockchain fees and platform operations, so the margin grows with volume.
- **Risk pricing:** the discount depends on the buyer's credit grade and the days to maturity: `price = face value × (1 − annual rate × days / 365)`. Our demo uses rates of 12% (grade A), 16% (grade B) and 20% (grade C).
- **Reserve fund (planned):** a small share of each fee goes into a pool that absorbs late payments.

## Go-to-market
1. **One anchor buyer.** Partner with one large buyer, such as a supermarket chain, manufacturer or exporter. It approves its suppliers' invoices on the platform because healthy suppliers protect its own supply chain.
2. **Its suppliers.** They join through the anchor buyer, so we gain dozens of SMEs per buyer instead of selling to each SME one by one.
3. **Funding side.** Start with a licensed finance company and professional investors, then widen to more investors as regulation allows.
4. **Expand.** Add more anchor buyers, then exporters and their overseas buyers, then other South Asian markets with the same payment-delay problem.

## Risks and how we handle them
| Risk | Our answer |
|---|---|
| **The buyer doesn't pay** | Only approved buyers with credit grades are allowed. The buyer's confirmation, matched to the platform's records, is evidence for recovery. Planned: a reserve fund that absorbs losses, and an escrow contract where smaller, unknown buyers lock collateral that goes to the investor if they miss the due date. |
| **Regulation** | An invoice token is a debt-like instrument. We launch with a licensed finance-company partner and professional investors only, and get regulatory approval before opening to the public. |
| **Settlement in rupees** | The demo uses a test token (tLKR). In production, LKR settlement goes through our licensed partner. |
| **Who makes the proof** | In this prototype the platform holds the demo buyer's key and makes the proof for it. In production each buyer proves from its own wallet, so the platform never holds the key. |
| **The Midnight–Cardano link** | Today the platform reads the Midnight result and then authorises the Cardano token. When a native bridge is available, this step becomes trustless. |

## Roadmap
- **Hackathon MVP:** private buyer confirmation, the double-financing registry, an open market where several investors fund one invoice in lots, resale between investors, and repayment through a smart contract.
- **Next:** collateral escrow for smaller buyers, a lower fee on resales, buy orders, buyers generating proofs in their own wallets, and the reserve fund.
- **Pilot:** one anchor buyer, its suppliers, and a licensed finance partner, with real LKR settlement.

## Sources
1. Ministry of Industries, Sri Lanka: [National SME Strategy Framework 2026](https://www.industry.gov.lk/web/wp-content/uploads/2026/05/National-SME-Strategy-Framework-2026-MAY-5.pdf)
2. Sunday Times (Sri Lanka), 6 July 2025: [Access to finance stalls MSMEs in Sri Lanka, says CB Governor](https://www.sundaytimes.lk/250706/business-times/access-to-finance-stalls-msmes-in-sri-lanka-says-cb-governor-602988.html)
3. IFC / World Bank: [MSME Finance Gap in Emerging Markets and Developing Economies](https://www.ifc.org/content/dam/ifc/doc/2026/msme-finance-gap-in-emerging-markets-and-developing-economies.pdf) (2026 edition)

## Repository layout
| Folder | Contents | Owner |
|---|---|---|
| `contracts/cardano/` | Aiken validators: `invoice_nft`, `market`, `repay` | Person A |
| `contracts/midnight/` | Compact contract `invoice.compact` | Person B |
| `midnight-service/` | Node + Midnight.js service (port 4000) | Person B |
| `app/` | Next.js app (screens: Person A, API routes: Person B) | Both |
| `scripts/` | Mint the tLKR test token, test the lot rules and the full Cardano flow | Person A |
| `docs/` | Architecture, demo script | Person B |

## Running locally
More detail: [docs/architecture.md](docs/architecture.md) (how the parts fit, what is public and private) and [docs/demo-script.md](docs/demo-script.md) (the demo flow).

### 1. Prerequisites
- **Node.js 22+** and npm/yarn
- **Aiken v1.1+** (`npm install -g @aiken-lang/aiken`)
- **Docker Desktop** (for Midnight proof server) & **WSL 2 Ubuntu** (for Compact compiler / `midnight-service`)
- **Blockfrost Preprod API key** and **Lace Wallet** browser extension set to **Cardano Preprod** (with 5 tADA collateral enabled on Supplier, Buyer, and Investor accounts)

### 2. Cardano smart contracts & `tLKR` test token
```bash
cd contracts/cardano
aiken check
aiken build
```
Copy `.env.example` to `app/.env.local`, set `NEXT_PUBLIC_BLOCKFROST_KEY` (Preprod) and `PLATFORM_MNEMONIC` (testnet-only 24-word mnemonic funded with Preprod `tADA`), then mint `50,000,000 tLKR`:
```bash
# Run from repo root after installing app dependencies
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/mint-tlkr.ts
```
Copy the printed `NEXT_PUBLIC_PLATFORM_ADDR`, `NEXT_PUBLIC_PLATFORM_PKH`, and `NEXT_PUBLIC_TLKR_POLICY` into `app/.env.local`, and distribute `~5,000,000 tLKR` each to your Buyer and Investor Lace wallets. *(Set `FAKE_CARDANO=1` in `app/.env.local` if testing the Midnight/API flow without live Cardano transactions.)*

To run the whole Cardano flow on Preprod with two test investors (about 10 minutes, uses the platform wallet):
```bash
app/node_modules/.bin/tsx scripts/test-lots.ts                                  # lot rules, offline
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-flow.ts        # real Preprod transactions
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-fast.ts        # the same, clicking as fast as possible
```

### 3. Midnight proof server & `midnight-service` (port 4000)
Inside WSL Ubuntu (see `midnight-service/README.md` for full details):
```bash
cd midnight-service
corepack enable && yarn install
yarn compile
yarn proof:up
cp .env.example .env   # fill in Midnight seed, ADMIN_SK, DEMO_BUYER_SK, password
yarn check:offline     # invoice-id and pricing rules, no network needed
yarn wallet            # prints the platform wallet address
```
Send some tNIGHT to that address from Lace (get it from the [Preview faucet](https://faucet.preview.midnight.network/)), then run `yarn wallet` again. It registers the tNIGHT to generate tDUST, which pays Midnight fees. The first sync of a new wallet reads the whole chain and can take a few hours; progress is saved, so a stopped run resumes.
```bash
yarn deploy            # deploys InvoiceRegistry, approves the demo buyer
yarn start             # API on http://localhost:4000
yarn check:live        # second terminal: confirm an invoice, then prove a duplicate is rejected
```

### 4. Next.js web app (port 3000)
```bash
cd app
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) and switch between **Supplier**, **Buyer**, **Market**, **Trade**, and **Portfolio** using the menu.

## Demo video
_Link to be added._

## Rules we follow
Testnets only (Cardano Preprod, Midnight testnet). No seed phrases or private keys are committed: see `.gitignore` and `.env.example`.

## License
[Apache 2.0](LICENSE)
