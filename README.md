<div align="center">

<img src="app/app/icon.svg" alt="ABC logo" width="64" height="64" />

# ABC: Anchor-Backed Credit

Private invoice financing for Sri Lankan SMEs on Cardano and Midnight

![UniHack 2026](https://img.shields.io/badge/UniHack_2026-Team_404_%C2%B7_University_of_Moratuwa-0f766e?style=flat-square)
[![Cardano Preprod](https://img.shields.io/badge/Cardano-Preprod_(Plutus_V3)-0033AD?style=flat-square)](https://preprod.cardanoscan.io/transaction/312fb7ba4df198e0b03d8d4bf9450a705ee0ce47c75f219b6f0a9b4e6c13a2e4)
[![Midnight Preview](https://img.shields.io/badge/Midnight-Preview_(Compact_0.29)-6d28d9?style=flat-square)](contracts/midnight/invoice.compact)
[![Aiken Tests](https://img.shields.io/badge/Aiken_tests-12%2F12_passing-16a34a?style=flat-square)](contracts/cardano/validators)
[![License](https://img.shields.io/badge/License-Apache_2.0-475569?style=flat-square)](LICENSE)

[How it works](#how-it-works) · [Screenshots](#application-screenshots) · [Architecture](#system-architecture) · [Cardano & Midnight contracts](#how-cardano-and-midnight-work-together) · [Live Preprod transactions](#verified-on-cardano-preprod) · [Setup](#running-locally) · [Demo script](docs/demo-script.md)

</div>

---

## Summary

Small suppliers in Sri Lanka routinely wait 60 to 120 days for large corporate buyers to pay their invoices. **ABC (Anchor-Backed Credit)** lets a supplier turn a buyer-confirmed invoice into immediate cash without taking on a bank loan.

In supply-chain finance, the large, creditworthy buyer is called the **anchor**. Because the supplier **sells (factors)** the confirmed invoice at a small discount instead of borrowing against it, no new debt appears on the supplier's balance sheet.

ABC splits the work across two blockchains because a single chain cannot do both jobs well:

- **Midnight (Preview network)** handles private verification and fraud prevention. The anchor buyer proves in zero knowledge that it is an approved buyer and that this invoice has never been financed before. Buyer names, supplier names and PDFs never go on-chain, and Midnight publishes only a rough amount band.
- **Cardano (Preprod testnet)** handles liquidity and payout settlement. Once Midnight confirms the invoice, the platform mints one native Plutus V3 invoice token (using Midnight's 32-byte invoice ID as the asset name). An investor buys it in one atomic Lace transaction (99% instant payout to the supplier, 1% platform fee) and, once the buyer repays, burns the token to collect the full face value.

---

## Judge Quick Guide

If you are reviewing this repository during judging, here is the fastest way to verify what we built:

1. **Product UI:** Look at the [4-role dashboard screenshots](#application-screenshots) (Supplier, Buyer, Market, Portfolio) connected to Lace on Cardano Preprod.
2. **Real On-Chain Execution:** Check the [Verified on Cardano Preprod](#verified-on-cardano-preprod) table for live Cardanoscan links to all four Plutus V3 transactions (`mintAndList`, `buy`, `repay`, `redeem`) plus the `tLKR` settlement token.
3. **Smart Contracts:**
   - Midnight ZK circuit: [`contracts/midnight/invoice.compact`](contracts/midnight/invoice.compact)
   - Cardano Plutus V3 validators (12/12 `aiken check` tests passing): [`invoice_nft.ak`](contracts/cardano/validators/invoice_nft.ak), [`market.ak`](contracts/cardano/validators/market.ak), [`repay.ak`](contracts/cardano/validators/repay.ak)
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
3. **Mint and list on Cardano (`LISTED`):** The Next.js bridge checks Midnight's public registry to verify the invoice is confirmed, then mints one invoice NFT on Cardano (asset name = Midnight's 32-byte `id`) and locks it in the `market` validator at the discounted price.
4. **Investor funds (`FUNDED`):** An investor sees an anonymized card on the Market page and clicks **Fund** in Lace. One atomic Cardano transaction sends **99%** of the price in `tLKR` (our Preprod test rupee token) to the supplier, **1%** to the platform, and transfers the invoice NFT to the investor.
5. **Repay and redeem (`REPAID` -> `CLOSED`):** On the due date, the buyer locks 100% face value in `tLKR` inside the `repay` validator. Whoever holds the invoice NFT burns it (`-1`) and collects the repayment in the same transaction.

### Concrete Numbered Example

Using the formula in [`app/lib/pricing.ts`](app/lib/pricing.ts):

- **Invoice:** `1,000,000 tLKR` face value, Anchor Buyer Grade **A** (`12%` p.a. demo discount rate), **90 days** to maturity.
- **Discounted price:** `floor(1,000,000 * (1 - 0.12 * 90 / 365))` = **`970,410 tLKR`**
- **When funded (day 0):**
  - Supplier receives **`960,706 tLKR`** (99%) immediately.
  - Platform receives **`9,704 tLKR`** (1% fee).
  - Investor receives the invoice NFT.
- **At maturity (day 90):**
  - Buyer deposits **`1,000,000 tLKR`** into `repay.ak`.
  - Investor burns the NFT and collects **`1,000,000 tLKR`**, netting **`29,590 tLKR`** (~12.4% annualized).

---

## Application Screenshots

The web app ([`app/`](app/)) has four role views in the sidebar, live Midnight and Cardano health indicators, and a Lace wallet bar showing live `tLKR` and `tADA` balances.

| Supplier — Upload & Track Invoices | Buyer — ZK Confirm & Repay |
|---|---|
| ![Supplier Dashboard](docs/screenshots/supplier.png) | ![Buyer Dashboard](docs/screenshots/buyer.png) |
| Upload invoices off-chain (`DRAFT`), follow the 6-step status bar, test duplicate rejection via **Upload again**, or **Cancel** an unsold `LISTED` token. | Review incoming invoices, submit a Midnight ZK proof via **Confirm (ZK Proof)**, and deposit face value at maturity via **Repay**. |

| Market — Anonymized Investor View | Portfolio — Burn NFT & Collect |
|---|---|
| ![Investor Market](docs/screenshots/market.png) | ![Investor Portfolio](docs/screenshots/portfolio.png) |
| Investors only see `Approved buyer`, credit grade (`A/B/C`), amount band, due date, discounted price, and yield. Buyer and supplier names are stripped by `/api/market`. | Reads invoice tokens directly from the connected Lace wallet and lets the current holder burn the token (`-1`) to collect `tLKR` once `REPAID`. |

---

## System Architecture

### Component & Trust Boundaries

![ABC Component and Trust-Boundary Architecture](docs/diagrams/architecture.png)

### End-to-End 9-Step Flow

![ABC End-to-End 9-Step Financing Sequence](docs/diagrams/sequence.png)

### Enforced State Machine & Anti-Fraud Gate

![ABC Enforced Invoice Lifecycle State Machine](docs/diagrams/lifecycle.png)

State transitions are checked off-chain by `canMove()` in [`app/lib/store.ts`](app/lib/store.ts) and enforced on-chain by the Midnight and Cardano contracts. Additional design notes are in [`docs/architecture.md`](docs/architecture.md).

---

## How Cardano and Midnight Work Together

### Privacy Boundary (What Goes Where)

| Data | Off-Chain Store (`app/data/`) | Midnight Private Witness | Midnight Public Ledger | Cardano Preprod |
|---|---|---|---|---|
| Buyer & supplier names, invoice number, description, PDF | Stored locally (platform only) | Used as hash inputs only | Never stored | Never stored |
| Buyer secret key & Merkle path | Never stored | Local proof server only | Never stored | Never stored |
| Approved buyers | Stored locally | Checked against Merkle leaf | Merkle root & hashed PKs | Never stored |
| Invoice fingerprint (`id`, 32 bytes) | Stored locally | Computed inside circuit | `usedInvoices` set | NFT asset name |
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

All three validators compile to Plutus V3 and pass **12/12 unit tests** (`aiken check`):

- **[`validators/invoice_nft.ak`](contracts/cardano/validators/invoice_nft.ak):** `MintInvoice` requires the platform signature and allows minting strictly `+1` token per transaction (with asset name equal to Midnight's 32-byte `id`). `BurnInvoice` allows any holder to burn `-1`.
- **[`validators/market.ak`](contracts/cardano/validators/market.ak):** Locks listed invoice NFTs with `MarketDatum { supplier, price, invoice_name }`. `Buy` verifies `paid_to(supplier) >= price - fee` and `paid_to(platform) >= fee` (`fee = price / 100`). `Cancel` requires the supplier's signature so an unsold listing can be reclaimed.
- **[`validators/repay.ak`](contracts/cardano/validators/repay.ak):** Holds the buyer's `tLKR` repayment with `RepayDatum { invoice_name }`. It releases funds only if `assets.quantity_of(self.mint, invoice_policy, d.invoice_name) == -1` in the same transaction, proving the collector burned the matching NFT.

---

## Verified on Cardano Preprod

We ran the full contract lifecycle on **Cardano Preprod** and verified every transaction on Cardanoscan:

| Step | Transaction | Cardanoscan Preprod Link |
|---|---|---|
| 0 | Mint `50,000,000 tLKR` & fund demo accounts (Policy `eb76efa8...3423e57`) | [`0e6d8efa...5101fb`](https://preprod.cardanoscan.io/transaction/0e6d8efa2155b81da45b68ec8f3725009cd60176f7a88416689eff2b2f5101fb) |
| 1 | `mintAndList` — mint 1 invoice NFT and lock in `market.ak` | [`c7a47963...24ac756`](https://preprod.cardanoscan.io/transaction/c7a479639a5a37550b256bf35e0453f5232aef640ee2a89b348d2d36f24ac756) |
| 2 | `buy` — atomic 99% supplier / 1% platform split + NFT to investor | [`0aacfc0d...87404809`](https://preprod.cardanoscan.io/transaction/0aacfc0dfa1beab64a6098e059ad33f6bab00faa13f9f68ce7dac67d87404809) |
| 3 | `repay` — buyer locks 100% face value `tLKR` in `repay.ak` | [`257c3d7d...8be3505`](https://preprod.cardanoscan.io/transaction/257c3d7d9ff1cd0f2b0abba016d0317befdc335a75308819309f8be7b8be3505) |
| 4 | `redeem` — investor burns NFT (`-1`) and collects repayment from `repay.ak` | [`312fb7ba...c13a2e4`](https://preprod.cardanoscan.io/transaction/312fb7ba4df198e0b03d8d4bf9450a705ee0ce47c75f219b6f0a9b4e6c13a2e4) |

---

## Technical Hurdles We Ran Into

1. **Conway Plutus V3 `ScriptIntegrityHashMismatch` on Preprod:** Mesh SDK 1.8.14 hashed a bundled Plutus V3 cost model that did not match Cardano Preprod's live 350-entry Conway cost model, so Plutus V3 script spends were rejected by the node. We fixed this in [`app/lib/cardano.ts`](app/lib/cardano.ts) with `fixScriptDataHash()`, which fetches Preprod's live cost model from Blockfrost and recomputes the exact `script_data_hash` before signing.
2. **Next.js 15 WASM bundling and Lace UTxO lag:** `libsodium` and `@sidan-lab/sidan-csl-rs` caused server/client bundle mismatches in Next.js 15, and back-to-back wallet actions occasionally picked already-spent UTxOs from Lace's cache. We configured explicit webpack/WASM aliases in [`app/next.config.mjs`](app/next.config.mjs) and added `freshUtxos()` and `pickCollateral()` in [`app/lib/cardano.ts`](app/lib/cardano.ts) to query fresh UTxOs and clean `tADA`-only collateral.
3. **Catching tampered duplicates without leaking invoice details:** Hashing the whole invoice would let someone change the amount by 1 LKR and finance the invoice twice; hashing only the invoice number would let outsiders probe the public set. Putting `buyerSecretKey` alongside `sha256(supplierAddr)` and `sha256(UPPER(invoiceNumber))` in `persistentHash` solved both constraints inside the Compact circuit.

---

## Known Prototype Limitations and Production Path

We kept the hackathon scope focused and want to be transparent about what is simplified today:

- **Midnight to Cardano relay:** Right now the Next.js backend reads Midnight's public registry (`GET /status/:id`) and then signs `mintAndList` on Cardano. Because every Cardano invoice NFT uses Midnight's 32-byte `id` as its asset name, anyone can publicly audit that every listed token matches a confirmed Midnight entry. When native Midnight-Cardano cross-chain verification is available, this relay step becomes trustless.
- **Duplicate check scope:** The invoice `id` includes the supplier's Cardano address, so the same invoice uploaded from a different wallet would get a different `id`, and invoices sold outside ABC aren't covered. In production each supplier is verified and tied to one address.
- **What Cardano shows:** Settlement is public, so wallet addresses, the sale price and the repayment amount can be seen on Cardano. Company names and invoice details can't.
- **Demo buyer signing key:** `DEMO_BUYER_SK` is kept in `midnight-service/.env` so the **Confirm (ZK Proof)** button works smoothly during a live demo. In production, each corporate buyer generates and signs proofs inside its own Midnight wallet.
- **Single-listing buys:** The UI buys one invoice listing per transaction. A production upgrade to `market.ak` would tag payment outputs with `invoice_name` (or enforce a single script input) to guard against double satisfaction in batched buys.
- **Fiat LKR settlement & regulation:** The prototype uses `tLKR` on Preprod. Because tradable invoice tokens resemble short-term debt instruments, production launch pairs with a licensed Sri Lankan finance company for regulated investor onboarding and real LKR settlement.

---

## Business Model, Go-to-Market & Roadmap

- **Revenue model:** Automatic **1% platform fee** collected inside every Cardano `buy` transaction. As an illustrative example (assumptions, not a forecast): 200 invoices/month at `LKR 1,000,000` average face value equals `LKR 200M` financed volume and **`LKR 2,000,000/month`** in platform fees.
- **Pricing formula:** `price = floor(faceValue * (1 - annualRate * dueDays / 365))`, using demo annual rates of **12%** (Grade A), **16%** (Grade B), and **20%** (Grade C).
- **Go-to-market:** Start by signing one anchor corporate (supermarket chain, manufacturer, or exporter), onboard its SME suppliers through that anchor rather than one-by-one, seed initial liquidity through licensed finance partners and professional investors, and expand to additional domestic and export anchors.
- **Roadmap:**
  - *Built (Hackathon MVP):* Off-chain upload & PDF storage, Midnight `InvoiceRegistry` ZK confirmation & anti-double-financing check, Cardano Plutus V3 `invoice_nft` / `market` / `repay` validators, supplier `Cancel`, and 4-role Lace dashboard.
  - *Next:* Collateral escrow validator (130% lock for non-anchor buyers), secondary-market investor resale, in-browser buyer Midnight wallet proving, and automated reserve-fund fee splits.
  - *Pilot:* First anchor corporate, its supplier network, and a licensed Sri Lankan finance partner with live LKR settlement.

---

## Tech Stack & Repository Layout

| Area | Stack | Path |
|---|---|---|
| Cardano smart contracts | Aiken v1.1.24 (Plutus V3), 12 unit tests | [`contracts/cardano/`](contracts/cardano/) |
| Midnight ZK contract | Compact 0.29 (`0.37.0`), `HistoricMerkleTree` | [`contracts/midnight/`](contracts/midnight/) |
| Midnight proving service | Node.js, Express (`:4000`), Midnight.js 6.0.0, Proof Server 9.0.2 | [`midnight-service/`](midnight-service/) |
| Web dashboard & bridge | Next.js 15, React, TypeScript, Tailwind CSS, Mesh SDK 1.8.14, Lace | [`app/`](app/) |
| Cardano Preprod scripts | `tsx`, Blockfrost API (`mint-tlkr.ts`, `test-flow.ts`) | [`scripts/`](scripts/) |
| Documentation & media | Architecture doc, demo script, diagrams, screenshots | [`docs/`](docs/) |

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
aiken check    # runs all 12 validator unit tests
aiken build    # compiles plutus.json
```
Copy [`.env.example`](.env.example) to `app/.env.local`, add your `NEXT_PUBLIC_BLOCKFROST_KEY` and a testnet-only `PLATFORM_MNEMONIC` funded with Preprod `tADA`, then install dependencies and mint `50,000,000 tLKR`:
```bash
cd app && npm install && cd ..
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/mint-tlkr.ts
```
Paste the printed `NEXT_PUBLIC_PLATFORM_ADDR`, `NEXT_PUBLIC_PLATFORM_PKH`, and `NEXT_PUBLIC_TLKR_POLICY` into `app/.env.local`. To verify all four Plutus V3 transactions live on Preprod:
```bash
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-flow.ts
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
Open `http://localhost:3000`, connect **Lace (Preprod)** in the top bar, and use the sidebar to switch between **Supplier**, **Buyer**, **Market**, and **Portfolio**.

---

## Demo Video

Unlisted YouTube walkthrough (2-4 minutes) — link will be added once recorded. See [`docs/demo-script.md`](docs/demo-script.md) for the walkthrough steps.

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
