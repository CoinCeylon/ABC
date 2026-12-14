<div align="center">

<img src="docs/logo/abc-logo.svg" alt="ABC logo" width="72" height="72" />

# ABC: Anchor-Backed Credit

Private invoice financing for Sri Lankan SMEs on Cardano and Midnight

![UniHack 2026](https://img.shields.io/badge/UniHack_2026-Team_404_%C2%B7_University_of_Moratuwa-0f766e?style=flat-square)
[![Cardano Preprod](https://img.shields.io/badge/Cardano-Preprod_(Plutus_V3)-0033AD?style=flat-square)](https://preprod.cardanoscan.io/transaction/e6e8600b2db20754b17ff4af536b937df6ac56d368659aaac2bef370de44a6f2)
[![Midnight Preview](https://img.shields.io/badge/Midnight-Preview_(Compact_0.29)-6d28d9?style=flat-square)](contracts/midnight/invoice.compact)
[![Aiken Tests](https://img.shields.io/badge/Aiken_tests-23%2F23_passing-16a34a?style=flat-square)](contracts/cardano/validators)
[![License](https://img.shields.io/badge/License-Apache_2.0-475569?style=flat-square)](LICENSE)

**[Watch the demo video (3:50)](https://youtu.be/j90-m3NLNYQ)**

[How it works](#how-it-works) · [Screenshots](#application-screenshots) · [Architecture](#system-architecture) · [Cardano & Midnight contracts](#how-cardano-and-midnight-work-together) · [Live Preprod transactions](#verified-on-cardano-preprod) · [Setup](#running-locally) · [Demo walkthrough](docs/demo-walkthrough.md)

</div>

---

## Summary

Small suppliers in Sri Lanka routinely wait 60 to 120 days for large corporate buyers to pay their invoices. **ABC (Anchor-Backed Credit)** lets a supplier turn a buyer-confirmed invoice into immediate cash without taking on a bank loan.

In supply-chain finance, the large, creditworthy buyer is called the **anchor**. Because the supplier **sells (factors)** the confirmed invoice at a small discount instead of borrowing against it, no new debt appears on the supplier's balance sheet.

ABC splits the work across two blockchains because a single chain cannot do both jobs well:

- **Midnight (Preview network)** handles private verification and fraud prevention. The anchor buyer proves in zero knowledge that it is an approved buyer and that this invoice has never been financed before. Buyer names, supplier names and PDFs never go on-chain, and Midnight publishes only a rough amount band.
- **Cardano (Preprod testnet)** handles liquidity and payout settlement. Once Midnight confirms the invoice, the platform mints **10 equal lot tokens** (using Midnight's 32-byte invoice ID as the asset name). Several investors can fund one invoice: each buys as many lots as they like in one atomic Lace transaction (99% to the supplier, 1% platform fee), can resell lots to other investors before the due date, and, once the buyer repays, burns the lots to collect their share of the face value.

The logo is an anchor built from ten pieces: one invoice, ten lots.

---

## Judge Quick Guide

If you are reviewing this repository during judging, here is the fastest way to verify what we built:

1. **Product UI:** Look at the [dashboard screenshots](#application-screenshots) (Supplier, Buyer, Market, Trade, Portfolio) connected to Lace on Cardano Preprod.
2. **Real On-Chain Execution:** Check the [Verified on Cardano Preprod](#verified-on-cardano-preprod) table for Cardanoscan links to one complete run: minting, two investors buying, a resale, the buyer's repayment and every payout.
3. **Smart Contracts:**
   - Midnight ZK circuit: [`contracts/midnight/invoice.compact`](contracts/midnight/invoice.compact)
   - Cardano Plutus V3 validators (23/23 `aiken check` tests passing): [`invoice_nft.ak`](contracts/cardano/validators/invoice_nft.ak), [`market.ak`](contracts/cardano/validators/market.ak), [`repay.ak`](contracts/cardano/validators/repay.ak)
4. **Honest Scope:** Read [Known Prototype Limitations](#known-prototype-limitations-and-production-path) to see exactly what is simplified for the hackathon demo vs. how it moves to production.

---

## The Problem

MSMEs make up over **75%** of registered businesses in Sri Lanka, contribute more than **52%** of GDP, and employ nearly **45%** of the workforce [[1]](#sources). Even so, the Central Bank Governor has called access to finance *"the primary barrier"* for local MSMEs [[2]](#sources). Across emerging markets, the MSME financing gap was about **US$4.0 trillion** in 2023 (~11% of GDP) [[3]](#sources).

A common case: a packaging or spice supplier delivers goods to a supermarket chain on 90-day credit terms. The sale is real and the buyer is reliable, but the supplier cannot pay staff or buy raw materials until day 90. Local banks typically require land or property as collateral, which most small suppliers do not have.

Financing unpaid invoices should solve this, but three problems block both traditional factoring and public-only blockchain designs:

- **Commercial confidentiality:** Neither the corporate buyer nor the supplier wants competitors to see their supplier list, unit pricing, or monthly trade volume on a public ledger.
- **Double financing:** A dishonest supplier can try to sell the same invoice to two different financiers (or tweak the amount slightly and upload it again). Without a shared registry, financiers cannot catch duplicates.
- **Collection and verification overhead:** Manual document checks and manual payout reconciliation make smaller SME invoices too expensive for traditional institutions to handle.

---

## How It Works

The full lifecycle takes five steps:

1. **Upload off-chain (`DRAFT`):** The supplier enters invoice details and attaches the invoice PDF. Everything stays off-chain in the platform store; nothing is written to a blockchain yet.
2. **Confirm with a Midnight ZK proof (`CONFIRMED`):** The anchor buyer clicks **Confirm (ZK Proof)**. `midnight-service` generates a zero-knowledge proof locally using the Midnight proof server. Midnight records only a 32-byte invoice fingerprint (`id`) and a coarse amount band (`1`, `2`, or `3`).
3. **Mint and list on Cardano (`LISTED`):** The Next.js bridge checks Midnight's public registry to verify the invoice is confirmed, then mints 10 lot tokens on Cardano (asset name = Midnight's 32-byte `id`) and locks each one in the `market` validator at one tenth of the discounted price.
4. **Investors fund (`FUNDED` when the last lot sells):** Investors see an anonymized card on the Market page, choose how many lots they want and approve in Lace. One atomic Cardano transaction sends **99%** of the price in `tLKR` (our Preprod test rupee token) to the supplier, **1%** to the platform, and the lots to the investor. Before the due date, an investor can sell lots to another investor on the Trade page at their own price. The supplier can also close the sale early and keep the unsold lots.
5. **Repay and collect (`REPAID` -> `CLOSED`):** On the due date, the buyer locks 100% of the face value in `tLKR` inside the `repay` validator as 10 equal coins, even if some lots were never sold (the supplier takes those back and collects on them). Each holder burns their lots and collects one tenth of the face value per lot, without waiting for the others.

### Concrete Numbered Example

Using the formula in [`app/lib/pricing.ts`](app/lib/pricing.ts):

- **Invoice:** `1,000,000 tLKR` face value, Anchor Buyer Grade **A** (`12%` p.a. demo discount rate), **90 days** to maturity.
- **Discounted price:** `floor(1,000,000 * (1 - 0.12 * 90 / 365))` = **`970,410 tLKR`**, or **`97,041 tLKR`** for each of the 10 lots.
- **When a lot is bought:**
  - Supplier receives **`96,071 tLKR`** (99%) immediately.
  - Platform receives **`970 tLKR`** (1% fee, rounded down).
  - Investor receives the lot token.
- **When all 10 lots are sold:** the supplier has received **`960,710 tLKR`** and the platform **`9,700 tLKR`**.
- **At maturity (day 90):**
  - Buyer deposits **`1,000,000 tLKR`** into `repay.ak`.
  - Each lot is burned for **`100,000 tLKR`**, netting **`2,959 tLKR`** per lot (~12.4% annualized).

---

## Application Screenshots

The web app ([`app/`](app/)) has five views in the sidebar, live Midnight and Cardano health indicators, and a Lace wallet bar showing live `tLKR` and `tADA` balances.

| Supplier: upload and track invoices | Buyer: confirm and repay |
|---|---|
| ![Supplier dashboard](docs/screenshots/supplier.png) | ![Buyer dashboard](docs/screenshots/buyer.png) |
| Upload invoices off-chain (`DRAFT`), follow the 6-step status bar, test duplicate rejection via **Upload again**, or take back unsold lots. | Review incoming invoices, submit a Midnight ZK proof via **Confirm (ZK Proof)**, and deposit the face value at maturity via **Repay**. |

| Market: fund an invoice | Trade: resell lots |
|---|---|
| ![Investor market](docs/screenshots/market.png) | ![Trading between investors](docs/screenshots/trade.png) |
| Investors see the credit grade (`A/B/C`), amount band, due date, price and yield, and pick how many lots to buy. Supplier names are always hidden, and the buyer's name is hidden unless that company chose to show it. | Investors sell lots to each other before the due date. The line shows a lot's fair value each day until the payout. |

| Portfolio: collect payouts |
|---|
| ![Investor portfolio](docs/screenshots/portfolio.png) |
| Lots in the connected Lace wallet. Once the buyer has repaid, **Collect** burns them and pays out `tLKR`. |

The screenshots come from our demo recording: test wallets, real testnet transactions, with the due date simulated.

---

## System Architecture

### Components and Trust Boundaries

```mermaid
flowchart LR
  U["Supplier, Buyer, Investors<br/>Lace wallet"]
  subgraph APP["Next.js app and bridge"]
    UI["Screens<br/>Supplier, Buyer, Market, Trade, Portfolio"]
    API["API routes<br/>invoices, confirm, market, trade"]
    DB[("Off-chain store<br/>names, invoice details, PDFs")]
  end
  subgraph MID["Midnight Preview"]
    MS["midnight-service :4000"]
    PS["Proof server :6300"]
    REG["InvoiceRegistry<br/>fingerprints and amount bands"]
  end
  subgraph CAR["Cardano Preprod"]
    NFT["invoice_nft<br/>10 lots per invoice"]
    MK["market<br/>sales and resales"]
    RP["repay<br/>payout per burned lot"]
  end
  U --> UI --> API --> DB
  API -->|"1. confirm, check status"| MS
  MS --> PS
  MS --> REG
  API -->|"2. mint and list, only if confirmed"| NFT --> MK
  U -->|"3. buy and resell lots"| MK
  U -->|"4. repay, burn and collect"| RP
```

### End-to-End Flow

```mermaid
sequenceDiagram
  participant S as Supplier
  participant B as Anchor buyer
  participant I as Investors
  participant A as ABC app and bridge
  participant M as Midnight
  participant C as Cardano
  S->>A: Upload invoice and PDF (off-chain)
  B->>A: Confirm
  A->>M: confirmInvoice() with a ZK proof
  M-->>A: Only the fingerprint and amount band become public
  A->>M: Check the public registry
  A->>C: Mint 10 lots and list them
  I->>C: Buy lots
  C-->>S: 99% of the price, in the same transaction
  C-->>A: 1% platform fee
  I->>C: Optional: resell a lot to another investor
  B->>C: Repay the face value on the due date
  I->>C: Burn lots
  C-->>I: One tenth of the face value per lot
```

### Invoice Lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT: supplier uploads
  DRAFT --> CONFIRMED: ZK proof accepted on Midnight
  DRAFT --> REJECTED: refused, e.g. already registered
  CONFIRMED --> LISTED: 10 lots minted and listed
  LISTED --> FUNDED: last lot sold, or sale closed early
  LISTED --> REPAID: buyer repays with lots unsold
  FUNDED --> REPAID: buyer pays the face value
  REPAID --> CLOSED: every lot burned and collected
```

State transitions are checked off-chain by `applyEvent()` in [`app/lib/lots.ts`](app/lib/lots.ts). On-chain, Midnight blocks duplicates and the Cardano contracts protect every payment. Additional design notes are in [`docs/architecture.md`](docs/architecture.md).

---

## How Cardano and Midnight Work Together

### Privacy Boundary (What Goes Where)

| Data | Off-Chain Store (`app/data/`) | Midnight Private Witness | Midnight Public Ledger | Cardano Preprod |
|---|---|---|---|---|
| Buyer & supplier names, invoice number, description, PDF | Stored locally (platform only) | Used as hash inputs only | Never stored | Never stored |
| Buyer secret key & Merkle path | Never stored | Local proof server only | Never stored | Never stored |
| Approved buyers | Stored locally | Checked against Merkle leaf | Merkle root & hashed PKs | Never stored |
| Invoice fingerprint (`id`, 32 bytes) | Stored locally | Computed inside circuit | `usedInvoices` set | Lot token name |
| Amount band (`1`: <500k, `2`: 500k-2M, `3`: 2M+) | Stored locally | Computed inside circuit | `invoiceBand` map | Never stored |
| Listing price, face value, payouts (`tLKR`) | Stored locally | Checked `amount > 0` | Never stored | Datums & UTxOs |

### Midnight Contract (`contracts/midnight/invoice.compact`)

Built with **Compact 0.37.0** (`pragma language_version 0.29`), **Midnight.js 6.0.0**, and **Proof Server 9.0.2** on Midnight Preview:

- **Anonymous buyer membership:** Approved buyer keys are stored in `approvedBuyers: HistoricMerkleTree<10, Bytes<32>>`. Calling `confirmInvoice()` proves `path.leaf == pk` and `approvedBuyers.checkRoot(...)`, confirming the buyer is approved without disclosing which buyer it is.
- **Amount-independent, probe-resistant invoice ID:**
  ```compact
  id = persistentHash("invoicefi:invoice:", sha256(supplierAddr), sha256(UPPER(invoiceNumber)), buyerSecretKey)
  ```
  `amount` and `dueDays` are intentionally left out of the hash. If a supplier re-uploads the same invoice with a different amount or due date, the circuit produces the exact same 32-byte `id` and rejects it with `"Invoice already registered"`. Including `buyerSecretKey` prevents outsiders from brute-forcing invoice numbers against the public `usedInvoices` set.
- **Minimal disclosure:** Only `id` and `bandOf(amount)` are passed to `disclose()`.

### Cardano Contracts (`contracts/cardano/`, Aiken v1.1.24 -> Plutus V3)

All three validators compile to Plutus V3 and pass **23/23 unit tests** (`aiken check`):

- **[`validators/invoice_nft.ak`](contracts/cardano/validators/invoice_nft.ak):** `MintInvoice` requires the platform signature and mints exactly 10 tokens of one name (Midnight's 32-byte `id`) per transaction. `BurnInvoice` lets any holder burn their own lots.
- **[`validators/market.ak`](contracts/cardano/validators/market.ak):** Holds each listed lot with `MarketDatum { supplier, price, invoice_name }`, where `supplier` is whoever listed it (the supplier, or an investor reselling). `Buy` adds up the price of **every** lot taken in the transaction and checks that each seller and the platform received their full amount, so one payment can't cover two lots. `Cancel` requires the seller's signature.
- **[`validators/repay.ak`](contracts/cardano/validators/repay.ak):** Holds the buyer's `tLKR` repayment as 10 coins with `RepayDatum { invoice_name }`. The number of lot tokens burned must equal the number of coins taken, so one token can't unlock two payouts.

---

## Verified on Cardano Preprod

[`scripts/test-flow.ts`](scripts/test-flow.ts) runs the full lifecycle on **Cardano Preprod** with two test investors (Ann and Ben) and lot prices set to test round numbers. It also tries two attacks, paying for one lot while taking two and withdrawing someone else's offer, and the contract refuses both. One complete run:

| Step | Transaction | Cardanoscan (Preprod) |
|---|---|---|
| 1 | Mint 10 lots and list them in `market.ak` | [`17760dce...49c481a`](https://preprod.cardanoscan.io/transaction/17760dce1076dc17d7bb81a70c6ac8db512b7aa17bf67e41ed79a1ad049c481a) |
| 2 | Ann buys 3 lots, 99% supplier / 1% platform | [`a93282de...f79bd43`](https://preprod.cardanoscan.io/transaction/a93282de8b9a0e23c530174d33cdc8133d96964339c2fb6a2815d1feff79bd43) |
| 3 | Ben buys 5 lots | [`c9417f74...03d335c`](https://preprod.cardanoscan.io/transaction/c9417f7487560bf984f5e891d66c8f8a9f89e752ad788c6e195507b3c03d335c) |
| 4 | Ann offers 2 lots to other investors | [`adbbd8c4...415f41d`](https://preprod.cardanoscan.io/transaction/adbbd8c4f621becf65c98690eaf6be13721861037fafe3e483c60e2d1415f41d) |
| 5 | Ben buys 1 of them from Ann | [`73eb4d49...4951f9c`](https://preprod.cardanoscan.io/transaction/73eb4d49943dfb0e2934dbf480b35dc31c3c921605ec861c8019ecbb94951f9c) |
| 6 | Ann withdraws the other | [`a1ae18a6...0f2a490`](https://preprod.cardanoscan.io/transaction/a1ae18a64fb11a8a0f7a56f28054fd630aa2de67ecd53946a33d6c66e0f2a490) |
| 7 | Buyer repays the full face value with 2 lots unsold | [`59a85815...27fbbfd`](https://preprod.cardanoscan.io/transaction/59a858157301f3e20eb00dbdf94607e62e2009daafc7e6b0b40db5f3427fbbfd) |
| 8 | Supplier takes the 2 unsold lots back | [`8346698d...d6616b9`](https://preprod.cardanoscan.io/transaction/8346698de098302cf5f60cf543ad721bb03a3652ed17d742df641b6e7d6616b9) |
| 9 | Ann burns her lots and collects | [`e6e8600b...e44a6f2`](https://preprod.cardanoscan.io/transaction/e6e8600b2db20754b17ff4af536b937df6ac56d368659aaac2bef370de44a6f2) |
| 10 | Ben burns his lots and collects | [`288e269c...f58fbae`](https://preprod.cardanoscan.io/transaction/288e269cb0245e0d8c8923871d8085ce4368d19744bb66c150ba6e340f58fbae) |
| 11 | Supplier collects on the kept lots | [`df9f9c3e...eed94bf`](https://preprod.cardanoscan.io/transaction/df9f9c3e81b75c710bbf7484ecea1f7a11c20b0a52d00c9e7c74e8b7deed94bf) |

---

## Technical Hurdles We Ran Into

1. **Conway Plutus V3 `ScriptIntegrityHashMismatch` on Preprod:** Mesh SDK 1.8.14 hashed a bundled Plutus V3 cost model that did not match Cardano Preprod's live 350-entry Conway cost model, so Plutus V3 script spends were rejected by the node. We fixed this in [`app/lib/cardano.ts`](app/lib/cardano.ts) with `fixScriptDataHash()`, which fetches Preprod's live cost model from Blockfrost and recomputes the exact `script_data_hash` before signing.
2. **Next.js 15 WASM bundling and Lace UTxO lag:** `libsodium` and `@sidan-lab/sidan-csl-rs` caused server/client bundle mismatches in Next.js 15, and back-to-back wallet actions occasionally picked already-spent UTxOs from Lace's cache. We configured explicit webpack/WASM aliases in [`app/next.config.mjs`](app/next.config.mjs) and made the app remember coins that are still being spent ([`app/lib/pending.ts`](app/lib/pending.ts)), so the next transaction waits by itself instead of failing. [`scripts/test-fast.ts`](scripts/test-fast.ts) checks this with back-to-back transactions.
3. **Selling an invoice in lots without double satisfaction:** Plutus runs a validator once per input, and every run sees the same outputs, so a check that looks only at its own lot lets one payment cover several lots. Our `market` and `repay` validators count every lot in the transaction instead, and unit tests cover each attack.
4. **Catching tampered duplicates without leaking invoice details:** Hashing the whole invoice would let someone change the amount by 1 LKR and finance the invoice twice; hashing only the invoice number would let outsiders probe the public set. Putting `buyerSecretKey` alongside `sha256(supplierAddr)` and `sha256(UPPER(invoiceNumber))` in `persistentHash` solved both constraints inside the Compact circuit.

---

## Known Prototype Limitations and Production Path

We kept the hackathon scope focused and want to be transparent about what is simplified today:

- **Midnight to Cardano relay:** Right now the Next.js backend reads Midnight's public registry (`GET /status/:id`) and then signs `mintAndList` on Cardano. Because every lot token uses Midnight's 32-byte `id` as its asset name, anyone can publicly audit that every listed token matches a confirmed Midnight entry. When native Midnight-Cardano cross-chain verification is available, this relay step becomes trustless.
- **Duplicate check scope:** The invoice `id` includes the supplier's Cardano address, so the same invoice uploaded from a different wallet would get a different `id`, and invoices sold outside ABC aren't covered. In production each supplier is verified and tied to one address.
- **What Cardano shows:** Settlement is public, so wallet addresses, the sale price and the repayment amount can be seen on Cardano. Company names and invoice details can't.
- **Demo buyer signing key:** `DEMO_BUYER_SK` is kept in `midnight-service/.env` so the **Confirm (ZK Proof)** button works smoothly during a live demo. In production, each corporate buyer generates and signs proofs inside its own Midnight wallet.
- **Unsold lots after repayment:** The app stops selling an invoice once the buyer repays, but `market.ak` can't see the repayment. Until the seller takes an unsold lot back, someone building their own transaction could still buy it at the listed price. A production upgrade would refuse sales after repayment.
- **No logins yet:** The demo has one shared app for all roles. In production each company signs in and sees only its own invoices.
- **Fiat LKR settlement & regulation:** The prototype uses `tLKR` on Preprod. Because tradable invoice tokens resemble short-term debt instruments, production launch pairs with a licensed Sri Lankan finance company for regulated investor onboarding and real LKR settlement.

---

## Business Model, Go-to-Market & Roadmap

- **Revenue model:** Automatic **1% platform fee** collected inside every Cardano purchase. In this version it also applies when investors resell lots. As an illustrative example (assumptions, not a forecast): 200 invoices/month at `LKR 1,000,000` average face value equals `LKR 200M` financed volume and **`LKR 2,000,000/month`** in platform fees.
- **Pricing formula:** `price = floor(faceValue * (1 - annualRate * dueDays / 365))`, using demo annual rates of **12%** (Grade A), **16%** (Grade B), and **20%** (Grade C).
- **Go-to-market:** Start by signing one anchor corporate (supermarket chain, manufacturer, or exporter), onboard its SME suppliers through that anchor rather than one-by-one, seed initial liquidity through licensed finance partners and professional investors, and expand to additional domestic and export anchors.
- **Roadmap:**
  - *Built (Hackathon MVP):* Off-chain upload & PDF storage, Midnight `InvoiceRegistry` ZK confirmation & anti-double-financing check, Cardano Plutus V3 `invoice_nft` / `market` / `repay` validators, 10-lot funding by several investors, resale between investors, and the Lace dashboard.
  - *Next:* Collateral escrow validator (130% lock for non-anchor buyers), a lower fee on resales, in-browser buyer Midnight wallet proving, and automated reserve-fund fee splits.
  - *Pilot:* First anchor corporate, its supplier network, and a licensed Sri Lankan finance partner with live LKR settlement.

---

## Tech Stack & Repository Layout

| Area | Stack | Path |
|---|---|---|
| Cardano smart contracts | Aiken v1.1.24 (Plutus V3), 23 unit tests | [`contracts/cardano/`](contracts/cardano/) |
| Midnight ZK contract | Compact 0.29 (`0.37.0`), `HistoricMerkleTree` | [`contracts/midnight/`](contracts/midnight/) |
| Midnight proving service | Node.js, Express (`:4000`), Midnight.js 6.0.0, Proof Server 9.0.2 | [`midnight-service/`](midnight-service/) |
| Web dashboard & bridge | Next.js 15, React, TypeScript, Tailwind CSS, Mesh SDK 1.8.14, Lace | [`app/`](app/) |
| Cardano Preprod scripts | `tsx`, Blockfrost API (`mint-tlkr.ts`, `test-lots.ts`, `test-flow.ts`, `test-fast.ts`) | [`scripts/`](scripts/) |
| Documentation & media | Architecture doc, demo walkthrough, logo, screenshots | [`docs/`](docs/) |

---

## Running Locally

### Prerequisites
- Node.js 22+ and npm / yarn
- Aiken v1.1+ (`npm install -g @aiken-lang/aiken`)
- Docker Desktop (for `midnightntwrk/proof-server:9.0.2`) and WSL 2 Ubuntu (for the Compact compiler and `midnight-service`)
- Blockfrost Preprod API key
- Lace browser extension switched to **Cardano Preprod**

### 1. Cardano Contracts & `tLKR` Setup
```bash
cd contracts/cardano
aiken check    # runs all 23 validator unit tests
aiken build    # compiles plutus.json
```
Copy [`.env.example`](.env.example) to `app/.env.local`, add your `NEXT_PUBLIC_BLOCKFROST_KEY` and a testnet-only `PLATFORM_MNEMONIC` funded with Preprod `tADA`, then install dependencies and mint `50,000,000 tLKR`:
```bash
cd app && npm install && cd ..
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/mint-tlkr.ts
```
Paste the printed `NEXT_PUBLIC_PLATFORM_ADDR`, `NEXT_PUBLIC_PLATFORM_PKH`, and `NEXT_PUBLIC_TLKR_POLICY` into `app/.env.local`. To run the whole flow on Preprod with two test investors (about 10 minutes, uses the platform wallet):
```bash
app/node_modules/.bin/tsx scripts/test-lots.ts                             # lot rules, offline
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-flow.ts   # real Preprod transactions
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-fast.ts   # the same, without pauses
```
*(Set `FAKE_CARDANO=1` in `app/.env.local` if you want to test Midnight and the UI without sending live Cardano transactions.)*

### 2. Midnight Proof Server & Service (`:4000`)
Inside WSL Ubuntu (full instructions in [`midnight-service/README.md`](midnight-service/README.md)):
```bash
cd midnight-service
corepack enable && yarn install
yarn compile
yarn proof:up          # starts Docker proof server on :6300
cp .env.example .env   # add Midnight seed, ADMIN_SK, DEMO_BUYER_SK, password
yarn check:offline     # checks invoice-id and pricing logic locally
yarn wallet            # prints address; fund with tNIGHT from Preview faucet, then re-run for tDUST
yarn deploy            # deploys InvoiceRegistry and approves the demo buyer
yarn start             # starts HTTP API on http://localhost:4000
```

### 3. Next.js Dashboard (`:3000`)
```bash
cd app
npm run dev
```
Open `http://localhost:3000`, connect **Lace (Preprod)** in the top bar, and use the sidebar to switch between **Supplier**, **Buyer**, **Market**, **Trade**, and **Portfolio**.

---

## Demo Video

[Watch the demo on YouTube](https://youtu.be/j90-m3NLNYQ) (3:50). The walkthrough steps are in [`docs/demo-walkthrough.md`](docs/demo-walkthrough.md).

---

## Team, Rules Compliance & Sources

- **Team:** Team 404 · University of Moratuwa (UniHack 2026 — Cardano + Midnight · Blockchain for Real-World Adoption)
- **Testnet only:** Runs exclusively on Cardano Preprod and Midnight Preview.
- **No secrets committed:** Private keys, mnemonics, `.env` files, and uploaded invoice PDFs are excluded via [`.gitignore`](.gitignore) and [`.env.example`](.env.example).
- **License:** [Apache License 2.0](LICENSE)

### Sources
1. Ministry of Industries, Sri Lanka — [National SME Strategy Framework 2026](https://www.industry.gov.lk/web/wp-content/uploads/2026/05/National-SME-Strategy-Framework-2026-MAY-5.pdf)
2. Sunday Times (Sri Lanka), 6 July 2025 — [Access to finance stalls MSMEs in Sri Lanka, says CB Governor](https://www.sundaytimes.lk/250706/business-times/access-to-finance-stalls-msmes-in-sri-lanka-says-cb-governor-602988.html)
3. IFC / World Bank — [MSME Finance Gap in Emerging Markets and Developing Economies](https://www.ifc.org/content/dam/ifc/doc/2026/msme-finance-gap-in-emerging-markets-and-developing-economies.pdf) (2026 edition)
