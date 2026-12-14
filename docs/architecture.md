# Architecture

ABC (Anchor-Backed Credit) is private invoice financing on two chains, each with one job:

- **Midnight** answers "is this invoice real, confirmed by an approved buyer, and never financed before?" without revealing the invoice.
- **Cardano** holds the invoice as 10 equal lot tokens that investors can buy, and pays each lot's holder once the buyer has repaid.

A small platform backend connects them, and it only acts on Cardano after Midnight has said yes.

## Components

```mermaid
flowchart LR
  subgraph People
    S[Supplier]:::p
    B[Buyer]:::p
    I[Investor]:::p
  end
  subgraph Platform
    UI[Next.js screens]
    API[Next.js API routes<br/>app/app/api]
    ST[(invoices.json<br/>+ PDFs, off-chain)]
    MS[midnight-service<br/>Node, port 4000]
    PS[Proof server<br/>Docker, port 6300]
  end
  subgraph Midnight Preview
    MC[InvoiceRegistry<br/>Compact contract]
  end
  subgraph Cardano Preprod
    NFT[invoice_nft policy]
    MK[market validator]
    RP[repay validator]
  end
  S & B & I --> UI --> API
  API --> ST
  API -->|confirm / status| MS
  MS -->|build proof| PS
  MS -->|tx + ledger reads| MC
  API -->|mint + list| NFT --> MK
  I -->|buy lots| MK
  B -->|repay face value| RP
  I -->|burn lots, collect| RP
  classDef p fill:#fff,stroke:#999
```

| Part | Where | What it does |
|---|---|---|
| Next.js screens | `app/` | Supplier upload, buyer confirm, investor market, trading between investors, repay and collect |
| API routes | `app/app/api/` | Validates input, keeps the off-chain record, runs the Midnight-then-Cardano bridge |
| Invoice store | `app/lib/store.ts` | JSON file with the full invoice record; PDFs stay on disk |
| Lot rules | `app/lib/lots.ts` | Lot prices, fair value, each investor's position, and which step may follow which |
| midnight-service | `midnight-service/` | Holds the platform's Midnight wallet, builds zero-knowledge proofs, submits transactions, reads the public registry |
| Proof server | Docker `midnightntwrk/proof-server:9.0.2` | Generates the proofs locally, so private inputs never leave the machine |
| InvoiceRegistry | `contracts/midnight/invoice.compact` | Approved-buyer list, used-invoice registry, amount bands |
| Cardano validators | `contracts/cardano/` | Invoice token policy, market (buy splits payment to supplier and platform), repay (pays the token holder) |

## The invoice's journey

```mermaid
stateDiagram-v2
  [*] --> DRAFT: supplier uploads
  DRAFT --> CONFIRMED: buyer's ZK proof accepted on Midnight
  DRAFT --> REJECTED: proof refused (e.g. already registered)
  CONFIRMED --> LISTED: 10 lot tokens minted and put in market contract
  LISTED --> LISTED: an investor buys some lots, supplier paid in the same tx
  LISTED --> FUNDED: last lot sold, or supplier closes the sale and keeps the rest
  FUNDED --> REPAID: buyer pays face value into repay contract, one coin per lot
  LISTED --> REPAID: buyer repays with lots unsold, and the supplier takes those back
  REPAID --> CLOSED: every lot burned and collected
```

`applyEvent` in `app/lib/lots.ts` refuses any other move, so a screen can't skip a step or record more lots than exist.

### The open market: 10 lots per invoice
- **Minting.** The platform mints exactly 10 tokens with the same name (the Midnight id). Each is listed as its own coin, so two investors can buy at the same moment without competing for one coin.
- **Buying.** An investor takes any number of lots in one transaction. The market contract adds up what *all* the lots in the transaction cost and checks that the supplier and the platform received it.
- **Closing the sale.** The supplier can take the unsold lots back at any time. They then collect on those lots like any other holder.
- **Trading.** An investor can put lots into the same market contract at their own price, and another investor buys them the same way. The contract pays whoever listed the lot, and only they can take it back. The 1% fee applies to resales too.
- **Repaying.** The buyer pays the full face value in one transaction, as 10 equal coins, whether or not every lot was sold. The app stops selling the rest, and the supplier takes them back and collects on them. The holder of each lot collects on their own, without waiting for the others.

**Fair value.** The Trade screen shows what a lot is worth today: `payout × (1 − grade's yearly rate × days left / 365)`. It rises in a straight line to the full payout on the due date. It is a guide; sellers set their own price, up to the payout.

Plutus runs the contract once per coin, and every run sees the same outputs, so a contract that only checks its own coin can be cheated: one payment could cover several lots ("double satisfaction"). Both contracts count every coin they hold in the transaction instead:

| Attempt | Why it fails |
|---|---|
| Take two lots, pay for one | `market` requires the sum for all lots taken |
| Add a fake lot with a negative price to lower the sum | `market` requires every price to be above 0 |
| Withdraw a lot someone else is selling | `market` requires the signature of whoever listed it |
| Burn one lot token, take two repayment coins | `repay` requires one burned token per coin |
| Mint extra lots | `invoice_nft` requires exactly 10 tokens of one name and the platform's signature |

`aiken check` in `contracts/cardano/` tests each of these.

### Confirm: the bridge (`POST /api/invoices/:localId/confirm`)
1. **Midnight first.** The API asks midnight-service to run `confirmInvoice`. The service puts the invoice in the contract's private state, the proof server builds a proof, and the transaction goes to Midnight Preview.
2. **Check the public registry.** The API reads `/status/:id` and continues only if the registry shows the id as confirmed.
3. **Cardano second.** Only then are the 10 lot tokens minted with the Midnight id as their token name and listed at one tenth of the computed price each.

If step 3 fails, the invoice stays `CONFIRMED` and the same call retries only the Cardano step. The Midnight step never runs twice for one invoice, and if it did, the contract would refuse it.

## What the Midnight contract proves

`confirmInvoice()` takes no public arguments. Everything comes from private witnesses, and the circuit checks:

| Check | Error if it fails |
|---|---|
| The caller holds the secret key of a buyer in the approved-buyer Merkle tree | `Buyer is not approved` / `Path is not for this buyer` |
| The invoice is addressed to that buyer | `This invoice is not addressed to this buyer` |
| Amount is above 0 | `Amount must be positive` |
| Due date is at most 120 days away | `Due date is more than 120 days away` |
| This invoice id has never been registered | `Invoice already registered` |

Then it publishes two things: the invoice id into `usedInvoices`, and the amount band (1, 2 or 3) into `invoiceBand`.

### The invoice id
`id = persistentHash("invoicefi:invoice:", supplier, invoiceNumber, buyerSecretKey)`

- **Same invoice, same id.** Uploading it again, even with a different amount or due date, gives the same id, so the registry rejects it. This is the double-financing check.
- **Outsiders can't compute ids.** The buyer's secret key is part of the hash, so nobody can test "did supplier X invoice buyer Y?" against the public registry.
- `supplier` is SHA-256 of the supplier's Cardano address; `invoiceNumber` is SHA-256 of the supplier's own number, trimmed and upper-cased.

`yarn check:offline` in `midnight-service/` tests these rules.

## What is public and what stays private

| Data | Midnight | Cardano | Platform only |
|---|---|---|---|
| Supplier name | no | no | yes |
| Buyer name | no | no | yes; investors see it only if the buyer ticks "Show my company name to investors" when confirming |
| Invoice number, description, PDF | no | no | yes |
| Exact amount | no | price of each lot when listed, face value when repaid | yes |
| Amount band (under 500k / 500k–2M / 2M+) | yes | no | yes |
| Invoice id (fingerprint) | yes | yes, as the token name | yes |
| Approved buyers | Merkle root and hashed public keys only | no | yes |
| Supplier's Cardano address | no (only its hash, inside the proof) | yes, it receives the payment | yes |

The investor market (`GET /api/market`) and trade screen (`GET /api/trade`) strip supplier names, invoice numbers, descriptions and PDFs, and the buyer's name unless the buyer chose to show it.

## Trust and its limits (prototype)

- **Demo buyer key.** In the prototype the demo buyer's secret key lives in midnight-service (`DEMO_BUYER_SK`), so the platform makes the buyer's proof. In production each buyer proves from its own wallet and the platform never sees the key.
- **The bridge is the platform.** Cardano can't read Midnight state yet, so the platform reads the Midnight registry and then mints. The registry is public, so anyone can check that every minted token name is a registered Midnight id. When a trustless bridge exists, this step can move on-chain.
- **One transaction at a time.** midnight-service queues Midnight transactions (`serial` in `src/util.ts`) so they don't compete for the same wallet coins.

- **Transactions sent close together.** Cardano needs up to a minute to confirm a transaction, and until then Blockfrost and the wallet still list the coins it spent. The app remembers those coins (`app/lib/pending.ts`) and makes the next transaction wait, showing a notice.
- **Nothing is paid or minted twice.** Before repaying or minting, the app checks whether Cardano already has that repayment or token. If a transaction goes through but saving it fails, the browser keeps it and saves it on the next visit.
- **Only Midnight's own rules reject an invoice.** A temporary failure, such as a slow proof server, leaves the invoice as it was so the buyer can try again.
- **No logins yet.** The prototype has one shared `GET /api/invoices` for the supplier, buyer and portfolio screens, so anyone who can open the app can read the full records. In production each company signs in and sees only its own invoices.
- **Trade records come from the app.** The chain decides who owns which lot. The list of offers and past trades is the app's own record of its transactions, so an offer made outside the app isn't shown.
- **Offers end at repayment.** After the buyer repays, a seller takes unsold lots back and collects on them.
- **Unsold lots after repayment.** The app hides them at once, but the market contract doesn't know the invoice was repaid. Until whoever listed a lot takes it back, someone building their own transaction could still buy it at the listed price and collect the full payout. The seller gets that price but misses the rest of the return. The next contract version should refuse sales once the repayment has arrived.

## Networks and versions

| Item | Value |
|---|---|
| Midnight network | Preview (indexer `indexer.preview.midnight.network/api/v4`) |
| Cardano network | Preprod |
| Compact compiler | 0.37.0 |
| Midnight.js | 6.0.0, wallet SDK 2.0.1 |
| Proof server | `midnightntwrk/proof-server:9.0.2` |
| Fees | Midnight: tDUST, generated by tNIGHT registered for DUST. Cardano: test ADA |
