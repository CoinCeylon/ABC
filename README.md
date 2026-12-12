<div align="center">

<img src="app/app/icon.svg" alt="ABC — Anchor-Backed Credit Logo" width="76" height="76" />

# ABC: Anchor-Backed Credit

### **Privacy-preserving invoice financing for Sri Lankan SMEs — powered by Cardano & Midnight**

[![UniHack 2026](https://img.shields.io/badge/UniHack_2026-Team_404_·_University_of_Moratuwa-0f766e?style=for-the-badge)](https://github.com/CoinCeylon/ABC)
[![Cardano Preprod](https://img.shields.io/badge/Cardano-Preprod_Plutus_V3-0033AD?style=for-the-badge&logo=cardano&logoColor=white)](https://preprod.cardanoscan.io/transaction/312fb7ba4df198e0b03d8d4bf9450a705ee0ce47c75f219b6f0a9b4e6c13a2e4)
[![Midnight Preview](https://img.shields.io/badge/Midnight-Compact_0.29_ZK-6d28d9?style=for-the-badge)](contracts/midnight/invoice.compact)
[![Aiken Tests](https://img.shields.io/badge/Aiken_Tests-12%2F12_Passing-16a34a?style=for-the-badge)](contracts/cardano/validators)
[![License](https://img.shields.io/badge/License-Apache_2.0-334155?style=for-the-badge)](LICENSE)

[**Live Screenshots**](#-product-showcase) · [**Architecture**](#-system-architecture) · [**How We Used Cardano & Midnight**](#-how-we-used-cardano--midnight) · [**Verified On-Chain Proof**](#-verified-live-on-cardano-preprod) · [**Quick Start**](#-quick-start-local-setup) · [**Demo Script**](docs/demo-script.md)

</div>

---

> **TL;DR for Judges:** Small suppliers wait **60–120 days** for large corporate ("anchor") buyers to pay invoices. **ABC** lets an anchor buyer confirm an invoice privately using a **Midnight zero-knowledge proof** (proving buyer approval & preventing double-financing without leaking buyer identity, supplier identity, or exact amounts) and turns it into a **Cardano Plutus V3 invoice token**. Investors fund it atomically in one Lace transaction (**99%** instant cash to the supplier, **1%** fee to the platform) and burn the token at maturity to collect **100%** face value automatically.

| Pillar | What ABC Delivers |
|---|---|
| **Commercial Privacy (Midnight)** | Buyer identity, supplier identity, PDF, and exact invoice amount **never** touch any public ledger — only a 32-byte fingerprint (`id`) and a coarse amount band (`1/2/3`). |
| **Anti-Double-Financing Gate** | `persistentHash` excludes amount & due date, so re-uploading a modified duplicate produces the **exact same 32-byte `id`** and is rejected on-chain by Midnight. |
| **Atomic Settlement (Cardano)** | Three Aiken Plutus V3 validators (`invoice_nft`, `market`, `repay`) enforce single-NFT minting, atomic **99% / 1%** payouts, supplier cancel, and burn-to-collect redemption. |
| **Verified End-to-End** | **12/12** Aiken unit tests passing + all **4** Plutus V3 lifecycle transactions (`mintAndList`, `buy`, `repay`, `redeem`) verified live on **Cardano Preprod**. |

---

<details>
<summary><strong>Table of Contents</strong> (click to expand)</summary>

1. [Inspiration & The Problem](#-inspiration--the-problem)
2. [Our Solution & Worked Example](#-our-solution--worked-example)
3. [Product Showcase (4-Role Dashboard)](#-product-showcase)
4. [System Architecture & Diagrams](#-system-architecture)
5. [How We Used Cardano & Midnight](#-how-we-used-cardano--midnight)
6. [Verified Live on Cardano Preprod](#-verified-live-on-cardano-preprod)
7. [Engineering Challenges Overcome](#-engineering-challenges-overcome)
8. [Tech Stack](#-tech-stack)
9. [Business Model, Go-to-Market & Roadmap](#-business-model-go-to-market--roadmap)
10. [Repository Layout](#-repository-layout)
11. [Quick Start (Local Setup)](#-quick-start-local-setup)
12. [Demo Video](#-demo-video)
13. [Team, Compliance & Sources](#-team-hackathon-compliance--sources)

</details>

---

## 💡 Inspiration & The Problem

Micro, small, and medium enterprises (MSMEs) are the backbone of Sri Lanka's economy: they account for over **75%** of registered businesses, contribute more than **52%** of GDP, and employ nearly **45%** of the workforce [[1]](#sources). Yet the Governor of the Central Bank of Sri Lanka has called access to finance *"the primary barrier"* for local MSMEs [[2]](#sources). Across emerging economies, the MSME finance gap stands at roughly **US$5.7 trillion**, or **19% of GDP** [[3]](#sources).

A typical SME supplier (packaging, spices, textiles, logistics) delivers goods to a major supermarket chain or manufacturer on **60–120 day payment terms**. The revenue is earned, but cash is locked for months. Banks require immovable collateral the SME does not have, forcing suppliers to turn down orders or borrow informally at punitive rates.

Unpaid invoices from creditworthy corporate ("anchor") buyers *should* be easy to finance — except three structural barriers block both traditional factoring and single-chain Web3 solutions:

1. **Commercial Privacy:** Corporates and suppliers refuse to expose customer lists, unit prices, or trading volumes to outside financiers — and certainly never on a public blockchain.
2. **Double-Financing Fraud:** Selling the same invoice to two different financiers is the classic factoring attack. Without a shared registry, no financier can detect it.
3. **Verification & Collection Overhead:** Manual diligence and payout reconciliation make smaller SME invoices uneconomical to finance.

---

## 🛠 Our Solution & Worked Example

**ABC (Anchor-Backed Credit)** turns a buyer-confirmed receivable into a **privacy-preserving, tradable short-term debt instrument**. Because the invoice is **sold (factored)** rather than borrowed against, **no new loan appears on the supplier's balance sheet**.

| Role | What They Gain | What They Do in ABC |
|---|---|---|
| **Supplier (SME)** | Immediate working capital today instead of waiting 90 days, with zero new debt | Uploads invoice + PDF off-chain (`DRAFT`); receives **99%** of discounted price immediately upon funding |
| **Anchor Buyer (Corporate)** | Stronger, reliable suppliers while keeping standard 60–120 day payment terms | Confirms invoice privately via **Midnight ZK proof** (`CONFIRMED`); repays 100% face value at maturity |
| **Investor** | Short-term yield backed by an approved anchor buyer with trustless automatic payout | Browses anonymized market cards, funds via **Lace** (`FUNDED`), burns token at maturity to collect (`CLOSED`) |
| **Platform (ABC)** | Sustainable **1%** fee enforced on-chain inside every funding transaction | Onboards approved buyers, assigns credit grades (`A/B/C`), relays verified Midnight proofs to Cardano |

### Worked Example ([`app/lib/pricing.ts`](app/lib/pricing.ts))

> **Scenario:** *Lanka Packaging (Pvt) Ltd* invoices *Ceylon Fresh Supermarkets* (Anchor Grade **A**, `12%` p.a. demo discount rate) for **`1,000,000 tLKR`**, payable in **90 days**.

1. **Discounted Listing Price:** `1,000,000 × (1 − 0.12 × 90 / 365)` = **`970,410 tLKR`**
2. **At Funding (1 atomic Cardano tx):**
   - Supplier receives **`960,706 tLKR`** (**99%**) immediately
   - Platform receives **`9,704 tLKR`** (**1%** fee)
   - Investor receives the **Invoice NFT** (asset name = Midnight's 32-byte `id`)
3. **At Maturity (Day 90):**
   - Buyer locks **`1,000,000 tLKR`** in `repay.ak`
   - Token holder burns the NFT (`-1`) and automatically collects **`1,000,000 tLKR`** — earning **`29,590 tLKR`** (**~12.4% annualized**)

---

## 🖥 Product Showcase

ABC ships with a 4-role Next.js 15 finance dashboard connected to **Lace (Cardano Preprod)** and **Midnight Preview**, complete with live network health indicators and real-time `tLKR` / `tADA` balances.

| Supplier Dashboard — Upload & Track Invoices | Buyer Dashboard — ZK Proof Confirm & Repay |
|---|---|
| ![Supplier Dashboard](docs/screenshots/supplier.png) | ![Buyer Dashboard](docs/screenshots/buyer.png) |
| Upload off-chain invoices (`DRAFT`), track the 6-step lifecycle, test anti-fraud via **Upload again**, or **Cancel** unsold `LISTED` tokens. | Confirm invoices via **Midnight ZK proofs** (`Confirm (ZK Proof)`) and repay 100% face value (`Repay`) into the Cardano `repay` validator. |

| Investor Market — Anonymized Listings | Investor Portfolio — Burn NFT & Collect |
|---|---|
| ![Investor Market](docs/screenshots/market.png) | ![Investor Portfolio](docs/screenshots/portfolio.png) |
| Displays **only** `Approved buyer`, credit grade (`A/B/C`), amount band, due date, discounted price, and annualized return — **never buyer or supplier names**. | Reads invoice tokens directly from the connected Lace wallet and lets the holder burn the NFT (`-1`) to collect full `tLKR` payout once `REPAID`. |

---

## 🏗 System Architecture

### Component & Trust-Boundary Diagram

![ABC Component and Trust-Boundary Architecture](docs/diagrams/architecture.png)

### End-to-End 9-Step Financing Sequence

![ABC End-to-End 9-Step Financing Sequence](docs/diagrams/sequence.png)

### Enforced Invoice Lifecycle & Anti-Fraud Gate

![ABC Enforced Invoice Lifecycle State Machine](docs/diagrams/lifecycle.png)

State transitions are strictly enforced on-chain by the Midnight & Cardano smart contracts and off-chain by `canMove()` in [`app/lib/store.ts`](app/lib/store.ts). For the full architectural breakdown, see [`docs/architecture.md`](docs/architecture.md).

---

## 🔐 How We Used Cardano & Midnight

Neither chain alone solves invoice financing: a public chain alone leaks sensitive commercial relationships, while a private ledger alone forces everyone to trust one central custodian with both state and money. **ABC pairs Midnight for privacy & anti-fraud with Cardano for liquidity & settlement.**

### 1. Midnight Privacy Layer ([`contracts/midnight/invoice.compact`](contracts/midnight/invoice.compact))
*Compiled with Compact 0.37.0 (`pragma language_version 0.29`), Midnight.js 6.0.0, and Proof Server 9.0.2 on **Midnight Preview**.*

- **Anonymous Approved-Buyer Membership:** Approved buyer public keys are stored in `approvedBuyers: HistoricMerkleTree<10, Bytes<32>>`. `confirmInvoice()` proves `path.leaf == pk` and `approvedBuyers.checkRoot(...)` in zero knowledge — proving an anchor buyer approved the invoice **without revealing which buyer it is**.
- **Probe-Resistant, Amount-Independent Anti-Double-Financing:**
  ```compact
  id = persistentHash("invoicefi:invoice:", sha256(supplierAddr), sha256(UPPER(invoiceNumber)), buyerSecretKey)
  ```
  Because `id` excludes `amount` and `dueDays`, re-uploading the same invoice with altered terms generates the **identical 32-byte `id`** and is rejected (`"Invoice already registered"`). Including `buyerSecretKey` prevents outsiders from brute-forcing the public `usedInvoices` set.
- **Minimal Public Disclosure:** Only `id` (in `usedInvoices`) and `bandOf(amount)` (`1`: `<500k`, `2`: `500k–2M`, `3`: `≥2M`) are ever passed to `disclose()`.

### 2. Cardano Settlement Layer ([`contracts/cardano/`](contracts/cardano/))
*Compiled with Aiken v1.1.24 → **Plutus V3** (**12/12** unit tests passing via `aiken check`).*

| Validator | File | On-Chain Guarantees |
|---|---|---|
| **Invoice NFT Minting Policy** | [`validators/invoice_nft.ak`](contracts/cardano/validators/invoice_nft.ak) | `MintInvoice`: requires platform signature and strictly `+1` token with asset name = Midnight's 32-byte `id`. `BurnInvoice`: open to any holder burning `-1`. |
| **Marketplace Escrow** | [`validators/market.ak`](contracts/cardano/validators/market.ak) | Holds listed NFT with `MarketDatum { supplier, price, invoice_name }`. On `Buy`, enforces `paid_to(supplier) >= price - fee` and `paid_to(platform) >= fee` (`1%`). On `Cancel`, requires supplier signature. |
| **Repayment Vault** | [`validators/repay.ak`](contracts/cardano/validators/repay.ak) | Holds buyer's `100%` `tLKR` repayment with `RepayDatum { invoice_name }`. Releases payout **only** when `assets.quantity_of(self.mint, invoice_policy, d.invoice_name) == -1` in the same tx. |

### Data Privacy Boundary Matrix

| Data Field | Off-Chain Store | Midnight Private Witness | Midnight Public Ledger | Cardano Preprod |
|---|---|---|---|---|
| Buyer & supplier names, invoice #, line items, PDF | Yes (platform only) | Hash inputs only | **No** | **No** |
| Buyer secret key & Merkle path | No | Yes (local prover only) | **No** | **No** |
| Approved buyers list | Yes | Merkle leaf check | Merkle root & hashed PKs | **No** |
| Invoice fingerprint (`id`, 32 bytes) | Yes | Computed in circuit | **Yes** (`usedInvoices`) | **Yes** (NFT asset name) |
| Amount band (`1 / 2 / 3`) | Yes | Computed in circuit | **Yes** (`invoiceBand`) | **No** |
| Discounted price, face value, payouts (`tLKR`) | Yes | Checked `amount > 0` | **No** | **Yes** (Datums & UTxOs) |

---

## ⛓ Verified Live on Cardano Preprod

Every contract action and the `tLKR` test settlement token have been executed and confirmed on **Cardano Preprod**:

| Step | Action / Asset | On-Chain Explorer Proof (Cardanoscan Preprod) |
|---|---|---|
| **0** | **`tLKR` Token Policy** (`50,000,000 tLKR` minted & distributed) | Policy `eb76efa8...3423e57` · [Mint & Distribute Tx](https://preprod.cardanoscan.io/transaction/0e6d8efa2155b81da45b68ec8f3725009cd60176f7a88416689eff2b2f5101fb) |
| **1** | **`mintAndList`** (`invoice_nft.ak` mint `+1` → lock in `market.ak`) | [`c7a47963...24ac756`](https://preprod.cardanoscan.io/transaction/c7a479639a5a37550b256bf35e0453f5232aef640ee2a89b348d2d36f24ac756) |
| **2** | **`buy`** (`market.ak` atomic `99%` supplier / `1%` platform split + NFT transfer) | [`0aacfc0d...87404809`](https://preprod.cardanoscan.io/transaction/0aacfc0dfa1beab64a6098e059ad33f6bab00faa13f9f68ce7dac67d87404809) |
| **3** | **`repay`** (Buyer locks `100%` face value `tLKR` in `repay.ak`) | [`257c3d7d...8be3505`](https://preprod.cardanoscan.io/transaction/257c3d7d9ff1cd0f2b0abba016d0317befdc335a75308819309f8be7b8be3505) |
| **4** | **`redeem`** (Investor burns NFT `-1` via `invoice_nft.ak` & collects `repay.ak`) | [`312fb7ba...c13a2e4`](https://preprod.cardanoscan.io/transaction/312fb7ba4df198e0b03d8d4bf9450a705ee0ce47c75f219b6f0a9b4e6c13a2e4) |

---

## 🧩 Engineering Challenges Overcome

1. **Conway Era Plutus V3 `ScriptIntegrityHashMismatch` on Preprod:**
   Mesh SDK 1.8.14 hashed a bundled Plutus V3 cost model that differed from Cardano Preprod's live **350-entry** Conway cost model, causing script spends to fail submission. We solved this in [`app/lib/cardano.ts`](app/lib/cardano.ts) with `fixScriptDataHash()`, which dynamically fetches live protocol cost models from Blockfrost and recomputes the exact Conway `script_data_hash` before signing.
2. **Preventing Tampered Double-Financing Without Exposing Invoice Details:**
   Hashing the full invoice payload would let a fraudster tweak the amount by 1 LKR and finance the same invoice twice; hashing only the invoice number would let outsiders brute-force the public set. We engineered a domain-separated `persistentHash` keyed by `buyerSecretKey` and normalized `(supplierAddr, UPPER(invoiceNumber))` inside `contracts/midnight/invoice.compact`.
3. **Next.js 15 WASM Bundling & Lace Wallet UTxO Lag:**
   Mesh's `libsodium` and CSL WASM modules conflicted across Next.js 15 server/client bundles, and rapid back-to-back wallet transactions hit stale Lace UTxO caches. We resolved bundling in [`app/next.config.mjs`](app/next.config.mjs) and added `freshUtxos()` / `pickCollateral()` in [`app/lib/cardano.ts`](app/lib/cardano.ts) to query fresh UTxOs and select clean `tADA`-only collateral reliably.

---

## 🧰 Tech Stack

| Layer | Technologies |
|---|---|
| **Zero-Knowledge Privacy** | Midnight Preview Network · Compact `0.29` (`0.37.0`) · Midnight.js `6.0.0` · Proof Server `9.0.2` (Docker) |
| **Smart Contracts & Settlement** | Cardano Preprod · Aiken `v1.1.24` (Plutus V3) · Mesh SDK `1.8.14` · Blockfrost API · Lace Wallet (CIP-30) |
| **Application & Bridge** | Next.js `15` (App Router) · React · TypeScript · Tailwind CSS · Express (`midnight-service` `:4000`) |
| **Testing & Verification** | `aiken check` (12 validator tests) · `scripts/test-flow.ts` (live Preprod e2e) · `yarn check:offline` & `yarn check:live` |

---

## 📈 Business Model, Go-to-Market & Roadmap

### Business Model
- **Primary Revenue:** Automatic **1% platform fee** deducted on-chain inside every Cardano `buy` transaction. *(Future: modest investor servicing fee and credit-analytics subscriptions.)*
- **Unit Economics Illustration (assumptions, not forecasts):** `200` invoices/month × `LKR 1,000,000` average face value = `LKR 200M` monthly financed volume = **`LKR 2,000,000/month`** in platform fees with low marginal on-chain settlement cost.
- **Risk-Adjusted Pricing:** `price = floor(faceValue × (1 − annualRate × dueDays / 365))` using demo annual rates of **12%** (Grade A), **16%** (Grade B), and **20%** (Grade C).

### Go-to-Market
1. **Sign one anchor corporate** (major supermarket chain, manufacturer, or exporter that benefits from liquid, reliable suppliers).
2. **Onboard dozens of SME suppliers through the anchor** rather than acquiring SMEs one by one.
3. **Seed liquidity** with licensed Sri Lankan finance-company partners and professional investors first, expanding as regulatory approvals permit.
4. **Replicate** across domestic anchors, export receivables, and South Asian supply chains.

### Prototype Trust Boundaries, Risks & Mitigations

| Risk / Prototype Boundary | Mitigation & Production Path |
|---|---|
| **Centralized Midnight → Cardano relay** | Today the Next.js bridge reads Midnight's public registry before signing `mintAndList`. Because every Cardano token name equals Midnight's 32-byte `id`, anyone can audit 1:1 parity publicly; native Midnight–Cardano cross-chain verification makes this fully trustless. |
| **Demo buyer proof key (`DEMO_BUYER_SK`)** | Kept in `midnight-service/.env` for smooth hackathon demos; in production, each anchor buyer signs proofs inside its own Midnight wallet. |
| **Buyer defaults or late payment** | Approved anchor buyers only, credit grading, on-chain confirmation as verifiable evidence, planned reserve fund from fee split, and roadmap collateral escrow for smaller buyers. |
| **Securities & `LKR` fiat settlement** | Prototype settles in `tLKR` on Preprod; production launches with a licensed Sri Lankan finance partner for regulated investor access and real LKR rails. |
| **Batched market buys** | UI enforces 1 listing per tx; production `market.ak` tags outputs with `invoice_name` (or enforces single script input) to prevent double satisfaction across batched buys. |

### Roadmap
- **Hackathon MVP (Built):** Off-chain upload & PDF storage, private Midnight `InvoiceRegistry` ZK confirmation & anti-double-financing gate, Cardano Plutus V3 `invoice_nft` / `market` / `repay` contracts, supplier `Cancel`, and 4-role Lace-connected dashboard.
- **Next:** Collateral escrow validator (`130%` lock for non-anchor buyers), secondary-market investor resale, in-browser buyer Midnight wallet proving, and automated reserve-fund fee splits.
- **Pilot:** First anchor corporate, its supplier network, and a licensed Sri Lankan finance partner with live LKR settlement.

---

## 📁 Repository Layout

| Path | Contents |
|---|---|
| [`contracts/cardano/`](contracts/cardano/) | Aiken Plutus V3 validators (`lib/types.ak`, `validators/invoice_nft.ak`, `market.ak`, `repay.ak`, `plutus.json`) |
| [`contracts/midnight/`](contracts/midnight/) | Compact ZK contract (`invoice.compact` + minimal fallback `invoice-minimal.compact`) |
| [`midnight-service/`](midnight-service/) | Node + Express + Midnight.js 6 service (`:4000`), deploy script, wallet DUST sync, offline/live checks |
| [`app/`](app/) | Next.js 15 4-role dashboard (`Supplier`, `Buyer`, `Market`, `Portfolio`), Mesh SDK tx builders, `/api/*` bridge |
| [`scripts/`](scripts/) | Cardano Preprod CLI utilities (`mint-tlkr.ts`, `test-flow.ts`) |
| [`docs/`](docs/) | Detailed [`architecture.md`](docs/architecture.md), [`demo-script.md`](docs/demo-script.md), screenshots & diagrams |

---

## 🚀 Quick Start (Local Setup)

### Prerequisites
- **Node.js 22+** and npm / yarn
- **Aiken v1.1+** (`npm install -g @aiken-lang/aiken`)
- **Docker Desktop** (for `midnightntwrk/proof-server:9.0.2`) & **WSL 2 Ubuntu** (for Compact compiler & `midnight-service`)
- **Blockfrost Preprod API key** & **Lace Browser Extension** (switched to **Cardano Preprod**)

### 1. Cardano Contracts & `tLKR` Setup
```bash
cd contracts/cardano
aiken check    # runs all 12 validator unit tests
aiken build    # compiles plutus.json
```
Copy [`.env.example`](.env.example) to `app/.env.local`, set `NEXT_PUBLIC_BLOCKFROST_KEY` and `PLATFORM_MNEMONIC` (testnet-only 24-word mnemonic funded with Preprod `tADA`), then install `app/` dependencies and mint `50,000,000 tLKR`:
```bash
cd app && npm install && cd ..
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/mint-tlkr.ts
```
Paste the printed `NEXT_PUBLIC_PLATFORM_ADDR`, `NEXT_PUBLIC_PLATFORM_PKH`, and `NEXT_PUBLIC_TLKR_POLICY` into `app/.env.local`. Optionally run all 4 Plutus V3 transactions live on Preprod:
```bash
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-flow.ts
```
*(Set `FAKE_CARDANO=1` in `app/.env.local` to test the Midnight + API flow without live Cardano transactions.)*

### 2. Midnight Proof Server & Service (`:4000`)
Inside WSL Ubuntu (see [`midnight-service/README.md`](midnight-service/README.md) for full instructions):
```bash
cd midnight-service
corepack enable && yarn install
yarn compile
yarn proof:up          # starts Docker proof server on :6300
cp .env.example .env   # fill in Midnight seed, ADMIN_SK, DEMO_BUYER_SK, password
yarn check:offline     # verifies invoice-id and pricing rules locally
yarn wallet            # prints address; fund with tNIGHT from Preview faucet, then re-run for tDUST
yarn deploy            # deploys InvoiceRegistry & approves demo buyer
yarn start             # starts HTTP API on http://localhost:4000
```

### 3. Launch the Dashboard (`:3000`)
```bash
cd app
npm run dev
```
Open **`http://localhost:3000`** — switch between **Supplier · Buyer · Market · Portfolio** in the sidebar and connect **Lace (Preprod)** in the top bar.

---

## 🎥 Demo Video

_Unlisted YouTube walkthrough (2–4 minutes) — link to be added upon recording. See [`docs/demo-script.md`](docs/demo-script.md) for the live demo flow & shot list._

---

## 👥 Team, Hackathon Compliance & Sources

- **Team:** **Team 404 · University of Moratuwa** — *UniHack 2026 (Cardano + Midnight · Blockchain for Real-World Adoption)*
- **Testnet-Only Compliance:** Runs exclusively on **Cardano Preprod** and **Midnight Preview**.
- **Security Hygiene:** Zero private keys, mnemonics, `.env` files, or uploaded invoice PDFs are committed — enforced via [`.gitignore`](.gitignore) and [`.env.example`](.env.example).
- **License:** Licensed under the [Apache License 2.0](LICENSE).

### Sources
1. Ministry of Industries, Sri Lanka — [National SME Strategy Framework 2026](https://www.industry.gov.lk/web/wp-content/uploads/2026/05/National-SME-Strategy-Framework-2026-MAY-5.pdf)
2. Sunday Times (Sri Lanka), 6 July 2025 — [Access to finance stalls MSMEs in Sri Lanka, says CB Governor](https://www.sundaytimes.lk/250706/business-times/access-to-finance-stalls-msmes-in-sri-lanka-says-cb-governor-602988.html)
3. IFC / World Bank — [MSME Finance Gap in Emerging Markets and Developing Economies](https://www.ifc.org/content/dam/ifc/doc/2026/msme-finance-gap-in-emerging-markets-and-developing-economies.pdf) · [World Bank SME Finance Overview](https://www.worldbank.org/en/topic/smefinance)
