# Private Invoice Financing for SMEs

> UniHack 2026 · Cardano + Midnight · Blockchain for Real-World Adoption

Small suppliers wait 60–120 days to be paid by big buyers. We turn a buyer-confirmed invoice into a token on **Cardano** that investors can buy at a discount, so the supplier gets cash today and the investor is repaid automatically on the due date. **Midnight** proves the invoice is genuine, addressed to an approved buyer and **never financed before**, without revealing the buyer, the exact amount or what was sold.

## How it works
1. Supplier uploads an invoice (details stay off-chain).
2. Buyer confirms it with a zero-knowledge proof on Midnight; only an invoice fingerprint and an amount band become public.
3. The platform mints one invoice token on Cardano and lists it in the market contract.
4. An investor buys the token; the supplier is paid in the same transaction (1% platform fee).
5. On the due date the buyer repays into the repay contract; the token holder burns the token and collects.

## The problem
Small and medium enterprises are the backbone of Sri Lanka's economy: MSMEs make up over 75% of registered businesses, contribute more than 52% of GDP and employ nearly 45% of the workforce [1]. Yet the Governor of the Central Bank of Sri Lanka has called access to finance "the primary barrier" for local MSMEs [2]. Across emerging economies the MSME finance gap is about US$5.7 trillion, roughly 19% of GDP [3].

A typical case: a supplier delivers goods to a large retailer or manufacturer and is paid 60–120 days later. The money is earned, but the supplier can't use it. Banks ask for collateral the supplier doesn't have, so the supplier delays salaries, turns down new orders, or borrows informally at high cost.

Unpaid invoices from large, reliable buyers could be financed. In practice that rarely happens, for three reasons:
- **Data privacy:** buyers and suppliers won't expose prices, volumes and trading relationships to outside financiers, and certainly not on a public blockchain.
- **Fraud:** the classic invoice-finance fraud is **double financing**, where the same invoice is sold to two financiers. Without a shared registry, nobody can check.
- **Cost:** verifying, tracking and collecting each invoice by hand makes small invoices unprofitable to finance.

## Our solution
We turn a **buyer-confirmed invoice into a tradable token**, a tokenised short-term receivable:

| Who | What they get |
|---|---|
| **Supplier (SME)** | Cash today instead of in 90 days, with no new loan on its books (it sells the invoice; it doesn't borrow) |
| **Buyer (large company)** | Healthier, more reliable suppliers, while keeping its normal payment terms |
| **Investor** | A short-term return backed by a large company's promise to pay, with an automatic payout at maturity |
| **Platform (us)** | A fee on every financed invoice |

**Example:** a LKR 1,000,000 invoice due in 90 days sells to an investor for about LKR 970,000. The supplier receives the cash immediately. On day 90 the buyer pays LKR 1,000,000 and the token holder collects it: about a 12% annualised return.

## Why Cardano and Midnight
- **Midnight makes the data private.** The buyer confirms an invoice with a zero-knowledge proof showing that it is an approved buyer, the invoice is addressed to it, the amount falls within a range and the due date is within 120 days. The proof reveals no names, prices or exact amount. Only an invoice fingerprint and an amount band become public.
- **Midnight makes double financing impossible.** Every confirmed invoice's fingerprint enters a public registry, and a second attempt to register the same invoice is rejected. Anyone can check against the registry without learning what's in it.
- **Cardano makes the claim liquid and the payout automatic.** The invoice token is a real on-chain asset that can be held or resold. The repay contract releases the buyer's payment only to whoever burns the token, so there is no collection agent and no manual reconciliation.
- **Neither chain is enough alone.** A public chain alone exposes commercial data. A private database alone means trusting one company with both the money and the records.

## Business model
- **Revenue:** a 1% platform fee on each financed invoice, deducted when the investor buys. Later we may add a small investor-side fee and premium credit analytics for financiers.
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
| **The buyer doesn't pay** | Only approved buyers with credit grades are allowed. The buyer's on-chain confirmation is evidence for recovery. A reserve fund absorbs losses. Smaller, unknown buyers can lock collateral in an escrow contract that goes to the investor if they miss the due date (roadmap). |
| **Regulation** | An invoice token is a debt-like instrument. We launch with a licensed finance-company partner and professional investors only, and get regulatory approval before opening to the public. |
| **Settlement in rupees** | The demo uses a test token (tLKR). In production, LKR settlement goes through our licensed partner. |
| **The Midnight–Cardano link** | Today the platform reads the Midnight result and then authorises the Cardano token. When a native bridge is available, this step becomes trustless. |

## Roadmap
- **Hackathon MVP:** private buyer confirmation, the double-financing registry, the token marketplace, and automatic repayment.
- **Next:** collateral escrow for smaller buyers, resale of invoice tokens between investors, buyers generating proofs in their own wallets, and the reserve fund.
- **Pilot:** one anchor buyer, its suppliers, and a licensed finance partner, with real LKR settlement.

## Sources
1. Ministry of Industries, Sri Lanka: [National SME Strategy Framework 2026](https://www.industry.gov.lk/web/wp-content/uploads/2026/05/National-SME-Strategy-Framework-2026-MAY-5.pdf)
2. Sunday Times (Sri Lanka), 6 July 2025: [Access to finance stalls MSMEs in Sri Lanka, says CB Governor](https://www.sundaytimes.lk/250706/business-times/access-to-finance-stalls-msmes-in-sri-lanka-says-cb-governor-602988.html)
3. IFC / World Bank: [MSME Finance Gap in Emerging Markets and Developing Economies](https://www.ifc.org/content/dam/ifc/doc/2026/msme-finance-gap-in-emerging-markets-and-developing-economies.pdf); see also the [World Bank SME finance overview](https://www.worldbank.org/en/topic/smefinance)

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
