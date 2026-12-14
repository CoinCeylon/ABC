# Demo walkthrough

[Watch the demo video (3:50)](https://youtu.be/j90-m3NLNYQ)

One invoice from start to finish: **Lanka Packaging** sells LKR 1,000,000 of cartons to **Ceylon Fresh Supermarkets** (grade A, 90-day terms) and gets paid early. Investors collect after the buyer repays. All companies are fictional demo data, the wallets are test wallets, and the due date is simulated.

To run it yourself, follow [Running Locally](../README.md#running-locally).

| Step | Page | What happens |
|---|---|---|
| 1 | **Supplier** | Upload the invoice and its PDF. Both stay off-chain. The app shows the price: 970,410 tLKR today. |
| 2 | **Buyer** | **Confirm (ZK Proof)** proves on Midnight that an approved buyer confirmed this invoice. Only a fingerprint and an amount band become public. The proof and its transaction take about a minute. |
| 3 | **Supplier**, then **Buyer** | Upload the same invoice again with a different amount and confirm it. Midnight rejects it: "Invoice already registered". |
| 4 | **Market** | The invoice is listed on Cardano in 10 lots. Investors see the grade, price and return. The supplier's name is hidden, and the buyer's name is hidden unless the buyer chose to show it. |
| 5 | **Market** | Investors choose how many lots to buy and approve in Lace. The same transaction pays the supplier 99% and the platform 1%. |
| 6 | **Trade** | An investor offers a lot to other investors before the due date. The chart shows its fair value rising towards the payout. |
| 7 | **Buyer** | **Repay** locks the full face value in the repay contract. |
| 8 | **Portfolio** | **Collect** burns an investor's lots and pays their share. |

## Numbers used

| | LKR |
|---|---|
| Face value | 1,000,000 |
| Price (grade A, 12% a year, 90 days) | 970,410 |
| One lot: price / pays back | 97,041 / 100,000 |
| One lot: to supplier / platform fee (1%) | 96,071 / 970 |
| Profit per lot | 2,959 (about 12.4% a year) |
| Supplier gets if all 10 lots sell | 960,710 |

These come from `app/lib/pricing.ts` and `app/lib/lots.ts`.
