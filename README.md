<div align="left">
  <img src="app/app/icon.svg" alt="ABC logo" width="48" height="48" />
</div>

# ABC: Anchor-Backed Credit

**Private invoice financing for Sri Lankan SMEs — powered by Cardano and Midnight**

> **Team 404 · University of Moratuwa** · UniHack 2026 · Cardano + Midnight · Blockchain for Real-World Adoption

**Quick Links:** [Demo Video](#demo-video) · [Screenshots](#screenshots) · [Architecture](#system-architecture) · [Smart Contracts](#smart-contracts--technical-deep-dive) · [Running Locally](#running-locally) · [Architecture Docs](docs/architecture.md) · [Demo Script](docs/demo-script.md)

**The name:** in supply-chain finance, the large, creditworthy buyer is the *anchor*. Suppliers receive immediate working capital backed by an invoice their anchor has confirmed. Because the invoice is **sold (factored)** rather than borrowed against, no new loan appears on the supplier's balance sheet.

Small suppliers wait 60–120 days to be paid by big buyers. **ABC** turns a buyer-confirmed invoice into a tradable token on **Cardano** that investors buy at a discount, so the supplier gets cash today and the token holder collects automatically at maturity. **Midnight** proves with zero-knowledge cryptography that the invoice is genuine, addressed to an approved anchor buyer, and **never financed before** — without revealing who the buyer is, the exact invoice amount, or what was sold.

---

## How It Works

1. **Upload off-chain (`DRAFT`):** The supplier uploads the invoice details and PDF. Nothing touches any blockchain yet.
2. **Prove on Midnight (`CONFIRMED`):** The anchor buyer confirms the invoice with a zero-knowledge proof via `midnight-service`. Only a 32-byte invoice fingerprint (`id`) and a coarse amount band (`1 / 2 / 3`) are published to Midnight's public ledger.
3. **Mint & list on Cardano (`LISTED`):** After verifying the Midnight registry, the platform mints one invoice NFT (asset name = Midnight's 32-byte `id`) and locks it in the Cardano `market` validator at the discounted price.
4. **Investor funds (`FUNDED`):** An investor clicks **Fund** in Lace. In one atomic transaction, the `market` validator sends **99%** of the price in `tLKR` to the supplier, **1%** to the platform, and delivers the invoice token to the investor.
5. **Repay & collect (`REPAID` → `CLOSED`):** On the due date, the buyer sends full face value in `tLKR` into the `repay` validator. Whoever holds the invoice token burns it (`-1`) and collects the repayment automatically — no collection agent or manual reconciliation required.

---

## The Problem

Small and medium enterprises are the backbone of Sri Lanka's economy: MSMEs make up over **75%** of registered businesses, contribute more than **52%** of GDP, and employ nearly **45%** of the workforce [[1]](#sources). Yet the Governor of the Central Bank of Sri Lanka has called access to finance *"the primary barrier"* for local MSMEs [[2]](#sources). Across emerging economies, the MSME finance gap is roughly **US$5.7 trillion**, or about **19% of GDP** [[3]](#sources).

A typical scenario: a packaging or spice supplier delivers goods to a major supermarket chain or manufacturer on **60–120 day payment terms**. The revenue is earned, but the supplier cannot use it to pay salaries or buy raw materials. Banks demand immovable collateral the SME does not have, forcing suppliers to turn down orders or borrow informally at punitive rates.

Unpaid invoices from reliable corporate buyers could be financed, except three barriers block traditional and single-chain solutions:
- **Commercial privacy:** Corporates and suppliers will not expose customer lists, unit prices, or trading volumes to outside financiers — and certainly not on a public ledger.
- **Double-financing fraud:** Selling the same invoice to two different financiers is the classic factoring fraud; without a shared registry, no financier can detect it.
- **Verification & collection overhead:** Manual diligence and payout reconciliation make smaller SME invoices uneconomical to finance.

---

## Our Solution

ABC converts a **buyer-confirmed receivable into a privacy-preserving, tradable short-term debt instrument**:

| Player | What they gain | What they do in ABC |
|---|---|---|
| **Supplier (SME)** | Immediate working capital today instead of waiting 90 days, with zero new debt on its books | Uploads invoice off-chain; receives `99%` of discounted price immediately upon funding |
| **Anchor Buyer (Large Corporate)** | Healthier, reliable suppliers while keeping standard 60–120 day payment terms | Confirms invoice privately via Midnight ZK proof; repays face value at maturity |
| **Investor** | Short-term yield backed by an approved anchor buyer, with trustless automatic payout | Browses anonymized market cards, funds via Lace, burns token at maturity to collect |
| **Platform (ABC)** | Sustainable `1%` transaction fee on every financed invoice | Onboards approved buyers, sets credit grades, relays verified Midnight proofs to Cardano |

### Worked Example (`app/lib/pricing.ts`)
- **Invoice:** `LKR 1,000,000` face value · Anchor Buyer Grade **A** (`12%` p.a. demo discount rate) · `90` days to maturity
- **Discounted listing price:** `1,000,000 × (1 − 0.12 × 90 / 365)` = **`970,410 tLKR`**
- **At funding (atomic Cardano tx):** Supplier receives **`960,706 tLKR`** (`99%`) · Platform receives **`9,704 tLKR`** (`1%` fee) · Investor receives the invoice token
- **At maturity (day 90):** Buyer repays **`1,000,000 tLKR`** → Investor burns the token and collects **`1,000,000 tLKR`**, earning **`29,590 tLKR`** (**~12.4% annualized**)

---

## Why Cardano and Midnight

- **Midnight provides commercial privacy and anti-fraud:** A buyer confirms an invoice inside a zero-knowledge circuit proving it is an approved buyer (via Merkle path membership), the invoice is addressed to it, the amount is positive, the due date is within 120 days, and the invoice fingerprint has never been registered before. Neither names nor exact amounts touch Midnight's public state.
- **Cardano provides liquidity and automatic settlement:** The invoice token is a native Plutus V3 asset. Investors can hold or transfer it freely; the `repay` validator pays out solely to whoever burns the matching token in the same transaction.
- **Neither chain is enough alone:** A public chain alone leaks sensitive commercial relationships. A private database alone forces suppliers and investors to trust one central operator with both the ledger and the money.

### What Goes Where (Privacy Boundary)

| Data | Off-Chain (`invoices.json` + PDFs) | Midnight Private Witness | Midnight Public Ledger | Cardano Preprod |
|---|---|---|---|---|
| Buyer & supplier names, invoice number, description, PDF | Yes (platform only) | Hash inputs only | **No** | **No** |
| Buyer secret key & Merkle path | No | Yes (buyer/service only) | **No** | **No** |
| Approved buyers | Yes | Merkle leaf check | Merkle root & hashed PKs only | **No** |
| Invoice fingerprint (`id`, 32 bytes) | Yes | Computed in circuit | **Yes** (`usedInvoices` set) | **Yes** (Cardano token name) |
| Amount band (`1`: `<500k`, `2`: `500k–2M`, `3`: `2M+`) | Yes | Computed in circuit | **Yes** (`invoiceBand` map) | **No** |
| Listing price, face value, supplier PKH, payouts | Yes | Exact amount checked `> 0` | **No** | **Yes** (`MarketDatum` / `tLKR` UTxOs) |

---

## Screenshots

| Supplier Dashboard — Upload & Track Invoices | Buyer Dashboard — ZK Proof Confirm & Repay |
|---|---|
| ![Supplier Dashboard](docs/screenshots/supplier.png) | ![Buyer Dashboard](docs/screenshots/buyer.png) |
| Upload off-chain invoices (`DRAFT`), monitor 6-step progress, trigger **Upload again** for double-financing checks, or **Cancel** `LISTED` tokens. | Confirm supplier invoices with Midnight ZK proofs (`Confirm (ZK Proof)`) and repay face value (`Repay`) into the Cardano repay validator. |

| Investor Market — Privacy-Preserving Listings | Investor Portfolio — Burn Token & Collect |
|---|---|
| ![Investor Market](docs/screenshots/market.png) | ![Investor Portfolio](docs/screenshots/portfolio.png) |
| Displays **only** `Approved buyer`, credit grade (`A/B/C`), amount band, due date, discounted price, and annualized return — **no buyer or supplier names**. | Reads invoice tokens held in the connected Lace wallet and lets the holder burn the token (`-1`) to collect full `tLKR` payout once `REPAID`. |

---

## System Architecture

### Component & Trust-Boundary Diagram

```mermaid
flowchart LR
  subgraph Users["Users (Browser + Lace Wallet)"]
    S[Supplier SME]
    B[Anchor Buyer]
    I[Investor]
  end

  subgraph App["Next.js App & Bridge (app/)"]
    UI["Dashboard Screens\nSupplier · Buyer · Market · Portfolio"]
    API["Next.js API Routes\n/api/invoices · /confirm · /market · /health"]
    ST[("Off-chain Store\ndata/invoices.json + uploads/")]
  end

  subgraph MidnightStack["Midnight Stack (midnight-service/)"]
    MS["midnight-service\nExpress API :4000"]
    PS["Midnight Proof Server\nDocker :6300"]
    MC["Midnight Preview\nInvoiceRegistry (Compact)"]
  end

  subgraph CardanoStack["Cardano Preprod (contracts/cardano/)"]
    NFT["invoice_nft\nMinting Policy"]
    MK["market\nSpending Validator"]
    RP["repay\nSpending Validator"]
  end

  S & B & I --> UI --> API
  API --> ST
  API -->|"1. Confirm / Status"| MS
  MS -->|"ZK Proofs"| PS
  MS -->|"Tx & Ledger Reads"| MC
  API -->|"2. mintAndList (if confirmed)"| NFT --> MK
  I -->|"Buy (99% / 1%)"| MK
  B -->|"Repay Face Value"| RP
  I -->|"Burn Token & Collect"| RP
```

### End-to-End Flow (Sequence Diagram)

```mermaid
sequenceDiagram
  autonumber
  actor S as Supplier (SME)
  actor B as Anchor Buyer
  actor I as Investor
  participant App as ABC App + API Bridge
  participant MN as Midnight (Preview)
  participant CD as Cardano (Preprod)

  S->>App: Upload invoice + PDF (stays off-chain, DRAFT)
  B->>App: Click "Confirm (ZK Proof)"
  App->>MN: confirmInvoice() via midnight-service + Docker Proof Server
  Note over MN: Proves approved buyer (Merkle), due <= 120d,<br/>and id not in usedInvoices.<br/>Publishes ONLY 32-byte id + amount band.
  App->>MN: Read public ledger (/status/:id)
  App->>CD: mintAndList(id, supplierAddr, price) -> LISTED
  I->>CD: Fund via Lace (market.ak Buy)
  CD-->>S: 99% of price in tLKR (same tx)
  CD-->>App: 1% platform fee in tLKR (same tx)
  CD-->>I: Invoice token transferred to Investor (FUNDED)
  B->>CD: Repay 100% face value to repay.ak (REPAID)
  I->>CD: Burn invoice token (-1) via repay.ak -> collect face value (CLOSED)
```

### Enforced Invoice Lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT: Supplier uploads invoice
  DRAFT --> CONFIRMED: Buyer ZK proof accepted on Midnight
  DRAFT --> REJECTED: Proof refused (e.g. "Invoice already registered")
  CONFIRMED --> LISTED: Platform mints invoice NFT & locks in market
  LISTED --> FUNDED: Investor buys; supplier & fee paid atomically
  FUNDED --> REPAID: Buyer locks face value in repay contract
  REPAID --> CLOSED: Token holder burns NFT and collects
```

Transition rules are enforced both on-chain (by the validators) and off-chain by `canMove()` in [app/lib/store.ts](app/lib/store.ts). For full technical details, see [docs/architecture.md](docs/architecture.md).

---

## Smart Contracts & Technical Deep Dive

### Midnight Contract (`contracts/midnight/invoice.compact`)
Compiled with **Compact 0.37.0** (`pragma language_version 0.29`), running on **Midnight.js 6.0.0** and **Midnight Proof Server 9.0.2** (`Preview` network):
- **Anonymous Buyer Membership:** Approved buyer keys live in `approvedBuyers: HistoricMerkleTree<10, Bytes<32>>`. `confirmInvoice()` checks both `path.leaf == pk` and `approvedBuyers.checkRoot(...)`, proving the buyer is approved without revealing which buyer it is.
- **Probe-Resistant, Amount-Independent Double-Financing Check:**
  ```
  id = persistentHash("invoicefi:invoice:", sha256(supplierAddr), sha256(UPPER(invoiceNumber)), buyerSecretKey)
  ```
  Because `id` excludes `amount` and `dueDays`, re-uploading the same invoice with a modified amount still yields the exact same `id` and is rejected (`"Invoice already registered"`). Because `buyerSecretKey` is inside the hash, outsiders cannot brute-force or probe the public `usedInvoices` set.
- **Minimal Public Disclosure:** Only `id` (in `usedInvoices`) and `bandOf(amount)` (`1` `< 500k`, `2` `500k–2M`, `3` `>= 2M`, in `invoiceBand`) are ever passed to `disclose()`.

### Cardano Contracts (`contracts/cardano/`, Aiken v1.1.24 → Plutus V3)
Compiled with **Aiken v1.1.24** (`aiken check`: **12/12 unit tests passing**):
- **`validators/invoice_nft.ak` (`MintInvoice` / `BurnInvoice`):** Only the platform key can mint, and strictly `1` token per transaction (using Midnight's 32-byte `id` as the Cardano asset name). Burning (`qty < 0`) is open to anyone holding the token.
- **`validators/market.ak` (`Buy` / `Cancel`):** Holds listed invoice tokens with `MarketDatum { supplier, price, invoice_name }`. On `Buy`, verifies `paid_to(supplier) >= price - fee` and `paid_to(platform) >= fee` (`fee = price / 100`, 1%). On `Cancel`, requires `supplier` signature.
- **`validators/repay.ak`:** Holds the buyer's `tLKR` repayment with `RepayDatum { invoice_name }`. Releases funds only if `assets.quantity_of(self.mint, invoice_policy, d.invoice_name) == -1` — proving the collector burned the exact invoice token.
- **Preprod Conway Compatibility:** In [app/lib/cardano.ts](app/lib/cardano.ts), `fixScriptDataHash()` dynamically fetches Preprod's live `PlutusV3` cost model (`350` entries) from Blockfrost to compute Conway `script_data_hash` accurately, and `freshUtxos()` / `pickCollateral()` handle Lace UTxO cache lag and collateral selection automatically.

### Verified Live on Cardano Preprod
All 4 Plutus V3 lifecycle transactions and the `tLKR` minting policy were executed and confirmed on **Cardano Preprod**:
- **`tLKR` Policy ID:** `eb76efa89ead3d05980a854cba7cab7c3b4bb4ebac2989d0e3423e57` ([Mint + Distribute Tx](https://preprod.cardanoscan.io/transaction/0e6d8efa2155b81da45b68ec8f3725009cd60176f7a88416689eff2b2f5101fb))
- **`1) mintAndList`:** [c7a47963...24ac756](https://preprod.cardanoscan.io/transaction/c7a479639a5a37550b256bf35e0453f5232aef640ee2a89b348d2d36f24ac756)
- **`2) buy` (`market` 99%/1% split):** [0aacfc0d...87404809](https://preprod.cardanoscan.io/transaction/0aacfc0dfa1beab64a6098e059ad33f6bab00faa13f9f68ce7dac67d87404809)
- **`3) repay` (`repay` lock):** [257c3d7d...8be3505](https://preprod.cardanoscan.io/transaction/257c3d7d9ff1cd0f2b0abba016d0317befdc335a75308819309f8be7b8be3505)
- **`4) redeem` (`repay` spend + NFT burn):** [312fb7ba...c13a2e4](https://preprod.cardanoscan.io/transaction/312fb7ba4df198e0b03d8d4bf9450a705ee0ce47c75f219b6f0a9b4e6c13a2e4)

### Prototype Trust Boundaries (and Production Path)
- **Midnight → Cardano bridge:** Today the Next.js backend reads Midnight's public registry and then signs Cardano minting (`mintAndList`). Because every Cardano token name equals Midnight's 32-byte `id`, anyone can publicly audit that every listed token corresponds to a confirmed Midnight entry. When native Midnight–Cardano cross-chain verification is available, this relay step becomes trustless.
- **Buyer proof key:** In the hackathon demo, `DEMO_BUYER_SK` sits in `midnight-service/.env` so the **Confirm** button generates proofs smoothly; in production, each corporate buyer signs proofs inside its own Midnight wallet.
- **Single-listing market buys:** The UI enforces buying one listing per transaction; a production `market.ak` upgrade would tag payment outputs with `invoice_name` or enforce a single script input to prevent double satisfaction across batched buys.

---

## Business Model, Go-to-Market & Risks

### Business Model
- **Primary revenue:** A **1% platform fee** deducted automatically inside the Cardano `buy` transaction. *(Future: modest investor servicing fee and credit-analytics subscriptions.)*
- **Unit-economics illustration (assumptions, not forecasts):** `200` invoices/month × `LKR 1,000,000` average face value = `LKR 200M` monthly financed volume = **`LKR 2,000,000/month`** in platform fees, with low marginal transaction costs.
- **Risk-adjusted pricing:** `price = faceValue × (1 − annualRate × dueDays / 365)`, rounded down, using demo annual rates of **12%** (Grade A), **16%** (Grade B), and **20%** (Grade C).
- **Planned reserve fund:** A small fraction of each fee allocated to a pool absorbing late-payment delays.

### Go-to-Market
1. **Sign one anchor buyer** (a large supermarket chain, manufacturer, or exporter that benefits from liquid, reliable suppliers).
2. **Onboard its SME suppliers through the anchor** — acquiring dozens of suppliers per anchor rather than one by one.
3. **Seed liquidity** with licensed finance-company partners and professional investors first, expanding investor access as regulatory approvals permit.
4. **Replicate** across additional domestic anchors, export receivables, and regional South Asian markets.

### Risks & Mitigations

| Risk | Mitigation |
|---|---|
| **Buyer defaults or pays late** | Approved anchor buyers only, credit grading, on-chain confirmation as verifiable evidence for recovery, planned reserve fund, and roadmap collateral escrow for smaller buyers. |
| **Securities / debt regulation** | Invoice tokens resemble short-term debt instruments; launch via a licensed finance-company partner with professional investors before retail expansion. |
| **Rupee (`LKR`) settlement** | Prototype uses `tLKR` on Preprod; production fiat settlement routes through a licensed banking/finance partner. |
| **Centralized Midnight–Cardano relay** | Publicly auditable via matching 32-byte IDs today; replaceable with a native trustless Midnight–Cardano bridge once available. |

### Roadmap
- **Hackathon MVP (Built):** Off-chain upload & PDF storage, private Midnight `InvoiceRegistry` ZK confirmation & anti-double-financing registry, Cardano `invoice_nft` / `market` / `repay` Plutus V3 contracts, `Cancel` listing, and 4-role Lace-connected Next.js dashboard.
- **Next:** Collateral escrow validator (`130%` lock for non-anchor buyers), secondary-market investor resale, in-browser buyer Midnight wallet proving, and automated reserve-fund fee splits.
- **Pilot:** First anchor corporate, its supplier network, and a licensed Sri Lankan finance partner with real LKR settlement.

---

## Repository Layout

| Path | Contents |
|---|---|
| [`contracts/cardano/`](contracts/cardano/) | Aiken Plutus V3 project (`lib/types.ak`, `validators/invoice_nft.ak`, `market.ak`, `repay.ak`, `plutus.json`) |
| [`contracts/midnight/`](contracts/midnight/) | Compact ZK contract (`invoice.compact` + minimal fallback `invoice-minimal.compact`) |
| [`midnight-service/`](midnight-service/) | Node + Express + Midnight.js 6 service (`:4000`), deploy script, wallet DUST sync, offline/live checks |
| [`app/`](app/) | Next.js 15 dashboard (`Supplier`, `Buyer`, `Market`, `Portfolio`), Mesh SDK transaction builders, and `/api/*` bridge routes |
| [`scripts/`](scripts/) | Cardano Preprod CLI utilities (`mint-tlkr.ts`, `test-flow.ts`) |
| [`docs/`](docs/) | Detailed [architecture.md](docs/architecture.md) and [demo-script.md](docs/demo-script.md) |

---

## Running Locally

### 1. Prerequisites
- **Node.js 22+** and npm/yarn
- **Aiken v1.1+** (`npm install -g @aiken-lang/aiken`)
- **Docker Desktop** (for `midnightntwrk/proof-server:9.0.2`) and **WSL 2 Ubuntu** (for the Compact compiler & `midnight-service`)
- **Blockfrost Preprod API key**
- **Lace Browser Extension** switched to **Cardano Preprod** (and **Midnight Preview** if funding the Midnight wallet directly)

### 2. Cardano Smart Contracts & `tLKR` Setup
```bash
cd contracts/cardano
aiken check    # runs all 12 validator unit tests
aiken build    # compiles plutus.json
```
Copy [`.env.example`](.env.example) to `app/.env.local`, set `NEXT_PUBLIC_BLOCKFROST_KEY` (Preprod) and `PLATFORM_MNEMONIC` (testnet-only 24-word mnemonic funded with Preprod `tADA`), then install `app/` dependencies and mint `50,000,000 tLKR`:
```bash
cd app && npm install && cd ..
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/mint-tlkr.ts
```
Copy the printed `NEXT_PUBLIC_PLATFORM_ADDR`, `NEXT_PUBLIC_PLATFORM_PKH`, and `NEXT_PUBLIC_TLKR_POLICY` into `app/.env.local`, fund Buyer and Investor Lace Preprod wallets with `tADA` + `tLKR`, and optionally verify all 4 Plutus V3 transactions end-to-end on Preprod:
```bash
app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-flow.ts
```
*(Set `FAKE_CARDANO=1` in `app/.env.local` if you want to test the Midnight and API flow without live Cardano transactions.)*

### 3. Midnight Proof Server & `midnight-service` (port `4000`)
Inside WSL Ubuntu (see [midnight-service/README.md](midnight-service/README.md) for full details):
```bash
cd midnight-service
corepack enable && yarn install
yarn compile
yarn proof:up          # starts Docker proof server on :6300
cp .env.example .env   # fill in Midnight seed, ADMIN_SK, DEMO_BUYER_SK, password
yarn check:offline     # verifies invoice-id and pricing rules locally
yarn wallet            # prints address; fund with tNIGHT from Preview faucet, then re-run to register tDUST
yarn deploy            # deploys InvoiceRegistry & approves the demo buyer
yarn start             # starts HTTP API on http://localhost:4000
yarn check:live        # optional (2nd terminal): tests live confirm + duplicate rejection
```

### 4. Next.js Finance Dashboard (port `3000`)
```bash
cd app
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). The sidebar provides the **Supplier · Buyer · Market · Portfolio** role switcher alongside live **Midnight** & **Cardano** connection indicators (`NetworkStatus`), and the top bar connects your **Lace** wallet with live `tLKR` and `tADA` balances.

---

## Demo Video

_Unlisted YouTube walkthrough (2–4 minutes) — link to be added upon recording. See [docs/demo-script.md](docs/demo-script.md) for the recording shot list._

---

## Sources

1. Ministry of Industries, Sri Lanka: [National SME Strategy Framework 2026](https://www.industry.gov.lk/web/wp-content/uploads/2026/05/National-SME-Strategy-Framework-2026-MAY-5.pdf)
2. Sunday Times (Sri Lanka), 6 July 2025: [Access to finance stalls MSMEs in Sri Lanka, says CB Governor](https://www.sundaytimes.lk/250706/business-times/access-to-finance-stalls-msmes-in-sri-lanka-says-cb-governor-602988.html)
3. IFC / World Bank: [MSME Finance Gap in Emerging Markets and Developing Economies](https://www.ifc.org/content/dam/ifc/doc/2026/msme-finance-gap-in-emerging-markets-and-developing-economies.pdf) · [World Bank SME Finance Overview](https://www.worldbank.org/en/topic/smefinance)

---

## Hackathon Rules Compliance

- Runs **exclusively on testnets** (Cardano **Preprod** and Midnight **Preview**).
- **No private keys, seed phrases, `.env` files, or uploaded PDFs** are committed: see [`.gitignore`](.gitignore) and [`.env.example`](.env.example).

## License

Licensed under the [Apache License 2.0](LICENSE).
