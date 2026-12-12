# Demo video script (target 3:30, limit 2–4 minutes)

One story, start to finish: **Lanka Packaging** sells LKR 1,000,000 of cartons to **Ceylon Fresh Supermarkets** (grade A, 90-day terms), gets paid today, and an investor is repaid on the due date. All companies are fictional demo data.

## Before recording
- [ ] Docker running, proof server healthy: `curl http://localhost:6300/health`
- [ ] midnight-service running (`yarn start` in WSL) and `/health` shows a contract address
- [ ] Next.js app running, `/api/health` shows `midnight.ok: true` and `fakeCardano: false`
- [ ] Lace (Midnight Preview) and the Cardano Preprod wallet unlocked, with test funds
- [ ] Fresh invoice number ready, e.g. `LP-2026-0412-V1`. Each recording needs a new one, because the old one is already registered (that's the point)
- [ ] Browser tabs: app home, Midnight Preview explorer, Cardano Preprod explorer (Cardanoscan)
- [ ] Notifications off, browser zoom 110%, screen 1920×1080

## Shot list

| Time | Screen | What we say |
|---|---|---|
| 0:00–0:20 | Title card, then the supplier dashboard | "In Sri Lanka, small suppliers often wait 90 days to be paid by big buyers. The money is earned, but they can't use it, and banks want collateral they don't have. We let them sell the invoice instead, privately. This is ABC: Anchor-Backed Credit." |
| 0:20–0:45 | **Supplier → Upload invoice.** Fill LP-2026-0412-V1, LKR 1,000,000, due in 90 days, buyer Ceylon Fresh, attach PDF. Submit | "Lanka Packaging uploads an invoice to Ceylon Fresh. The details and the PDF stay off-chain. The app already shows the price: about LKR 970,000 today." |
| 0:45–1:25 | **Buyer → Confirm.** Click Confirm; show the proving spinner; then the Midnight tx on the Preview explorer | "Ceylon Fresh confirms it with a zero-knowledge proof on Midnight. The proof shows it is an approved buyer, the invoice is addressed to it, and the due date is within 120 days. On-chain, there is no name, no price and no invoice number: only a fingerprint and an amount band." |
| 1:25–1:50 | **Try again.** Upload the same invoice number with a different amount and confirm. Show **"Invoice already registered"** | "Now the classic fraud: selling the same invoice twice, even with a different amount. Midnight rejects it, because the fingerprint is already in the registry. Anyone can check the registry; nobody can read it." |
| 1:50–2:10 | **Investor → Market.** Show the listing: grade A, band LKR 500k–2M, ~12.4% a year, **0 of 10 lots sold**. Note what's missing: no names | "The confirmed invoice is now on Cardano, split into ten lots. You don't need a million rupees to take part: one lot is about 97,000. Investors see the grade, the price and the return, but not who the supplier or buyer is." |
| 2:10–2:50 | **Buy some lots, then the rest** (best from a second wallet). Sign in Lace; show the bar move to "10 of 10"; show one tx on Cardanoscan with outputs to the supplier (99%) and the platform (1%) | "Each purchase pays the supplier in the same transaction, less a 1% fee. Several investors can fund one invoice, and nobody can take two lots for the price of one: the contract counts them. Lanka Packaging has its cash today, with no loan on its books." |
| *Optional, 10 s* | **Trade.** Show the price board and the rising fair value line | "Investors aren't locked in. They can sell a lot to another investor before the due date, and its value climbs every day." |
| 2:50–3:15 | **Buyer → Repay**, then **Portfolio → Collect.** Show the burn tx | "On the due date Ceylon Fresh pays LKR 1,000,000 into the repay contract. Each investor burns their lots and collects their share. No collection agent, no reconciliation." |
| 3:15–3:30 | Closing card: architecture diagram + repo URL | "Midnight keeps the business data private and blocks double financing. Cardano makes the invoice liquid and the payout automatic. ABC: Anchor-Backed Credit, private invoice financing for SMEs." |

## If something is slow
- A Midnight proof plus transaction takes about a minute. Record it in full, then cut the wait down in editing and show a small "proof generating, ~1 min" caption.
- Leave **Show my company name to investors** unticked in the main take, because the Market step says "no names". If a judge asks how investors trust an unnamed buyer, show this choice: privacy is the default, and the company controls it.
- If Cardano minting fails during recording, the invoice stays `CONFIRMED` and pressing Confirm again retries only the Cardano step.

## Numbers used (check before recording)
| | LKR |
|---|---|
| Face value | 1,000,000 |
| Price (grade A, 12% a year, 90 days) | 970,410 |
| One lot: price / pays back | 97,041 / 100,000 |
| One lot: to supplier / platform fee (1%) | 96,071 / 970 |
| Profit per lot | 2,959 (about 12.4% a year) |
| Supplier gets if all 10 lots sell | 960,710 |

These come from `app/lib/pricing.ts` and `app/lib/lots.ts`.
