// scripts/test-fast.ts : someone clicking as fast as they can, on Cardano Preprod.
// Every step starts the moment the one before it is sent, without waiting for it to be confirmed. The app
// has to do the waiting. Also checks that repaying or minting again never pays or mints twice.
// Run from the repo root, after scripts/test-flow.ts has funded the test wallets:
//   app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-fast.ts
import crypto from "node:crypto";
import { MeshWallet, resolveTxHash, type IWallet } from "../app/node_modules/@meshsdk/core";
import { provider, INVOICE_POLICY, MARKET_ADDR, TLKR, lastTxConfirmed, lotsHeld, mintTxOf, submit, utxosAt, walletBalances } from "../app/lib/cardano";
import { buyLots, offerLots, takeBackLots } from "../app/lib/buy";
import { plainError } from "../app/lib/errors";
import { LOTS } from "../app/lib/lots";
import { mintAndList } from "../app/lib/mintAndList";
import { onWaiting } from "../app/lib/pending";
import { split } from "../app/lib/pricing";
import { redeemLots } from "../app/lib/redeem";
import { repay } from "../app/lib/repay";

const PRICE = 970;
const FACE = 1_000;
const words = process.env.PLATFORM_MNEMONIC?.trim().split(/\s+/);
if (!words) throw new Error("PLATFORM_MNEMONIC missing in app/.env.local");
const account = (accountIndex: number) =>
  new MeshWallet({ networkId: 0, accountIndex, fetcher: provider, submitter: provider, key: { type: "mnemonic", words } }) as unknown as IWallet;

const began = Date.now();
const say = (text: string) => console.log(`${String(Math.round((Date.now() - began) / 1000)).padStart(4)}s  ${text}`);
const check = (what: string, ok: boolean) => {
  if (!ok) throw new Error(`FAILED: ${what}`);
  say(`ok  ${what}`);
};
const step = async (what: string, work: Promise<string>) => {
  const tx = await work;
  say(`${what}: ${tx}`);
  return tx;
};

async function main() {
  // the errors people actually see
  const spent = `BAD_REQUEST ({"error":"Bad Request","message":"{\\"error\\":[\\"ConwayMempoolFailure \\\\\\"All inputs are spent. Transaction has probably already been included"})`;
  check("spent coins are explained", plainError(new Error(spent)).startsWith("An earlier transaction"));
  check("a wallet's own error object is explained", plainError({ code: 2, info: "user declined sign tx" }).startsWith("You cancelled"));
  check("raw data never reaches the screen", !plainError({ weird: { deep: 1 } }).includes("{"));
  check("a clear message is left alone", plainError(new Error("Invoice already registered")) === "Invoice already registered");

  let waits = 0;
  onWaiting((on) => { if (on) waits++; });

  const platform = account(0), supplier = account(1), ann = account(2), ben = account(3);
  const supplierAddr = await supplier.getChangeAddress();
  const annAddr = await ann.getChangeAddress();
  const [a, b] = [0, 1].map(() => crypto.randomBytes(32).toString("hex"));
  const before = { ann: await walletBalances(ann), supplier: await walletBalances(supplier) };

  const [mintA] = await Promise.all([
    step("invoice A listed", mintAndList(a, supplierAddr, PRICE)),
    step("invoice B listed, confirmed at the same moment", mintAndList(b, supplierAddr, PRICE)),
  ]);
  check("listing A again doesn't mint again", (await mintAndList(a, supplierAddr, PRICE)) === mintA);
  check("Cardano itself knows A was minted", (await mintTxOf(INVOICE_POLICY + a)) === mintA);

  await step("Ann buys 3 of A", buyLots(ann, a, 3, PRICE, supplierAddr));
  await step("Ann buys 2 of B straight after", buyLots(ann, b, 2, PRICE, supplierAddr));
  await step("Ann offers 3 of A", offerLots(ann, a, 3, 980));
  await step("Ben buys 1 of them before the offer is confirmed", buyLots(ben, a, 1, 980, annAddr));
  await step("Ann takes the other 2 back before his purchase is confirmed", takeBackLots(ann, a, 980, 2));

  // what failed in the app: repay right after another transaction
  const paidA = await step("buyer repays A", repay(platform, a, FACE * LOTS));
  await step("buyer repays B straight after", repay(platform, b, FACE * LOTS));
  check("repaying A again doesn't pay again", (await repay(platform, a, FACE * LOTS)) === paidA);

  await step("Ann collects A", redeemLots(ann, a, 2, FACE));
  await step("Ben collects A", redeemLots(ben, a, 1, FACE));
  await step("supplier takes back 7 of A", takeBackLots(supplier, a, PRICE, 7));
  await step("Ann collects B", redeemLots(ann, b, 2, FACE));
  await step("supplier takes back 8 of B", takeBackLots(supplier, b, PRICE, 8));
  await step("supplier collects A", redeemLots(supplier, a, 7, FACE));
  await step("supplier collects B", redeemLots(supplier, b, 8, FACE));
  check("the last transaction is confirmed", await lastTxConfirmed());

  const now = { ann: await walletBalances(ann), supplier: await walletBalances(supplier) };
  const gained = (who: "ann" | "supplier") => (now[who].get(TLKR.toLowerCase()) ?? 0) - (before[who].get(TLKR.toLowerCase()) ?? 0);
  const annShould = 4 * FACE + split(980).toSupplier - 5 * PRICE;
  check(`Ann gained ${annShould}`, gained("ann") === annShould);
  check("the supplier got every sale and every kept lot", gained("supplier") === 5 * split(PRICE).toSupplier + 15 * FACE);
  for (const [name, w] of [["Ann", ann], ["Ben", ben], ["the supplier", supplier]] as const) {
    const held = await lotsHeld(w);
    check(`${name} has no lot tokens left`, !held.has(a) && !held.has(b));
  }
  for (const id of [a, b]) {
    const left = await utxosAt(MARKET_ADDR, INVOICE_POLICY + id);
    check("nothing left on the market", left.length === 0);
  }
  check(`the app waited by itself ${waits} times`, waits > 0);

  // sending the very same transaction again is recognised, not reported as a failure
  let sent = "";
  const keep = { submitTx: async (tx: string) => { sent = tx; return platform.submitTx(tx); } };
  const again = Object.create(platform, { submitTx: { value: keep.submitTx } }) as IWallet;
  const c = crypto.randomBytes(32).toString("hex");
  const first = await step("a payment", repay(again, c, 10 * LOTS));
  check("its id is worked out correctly", resolveTxHash(sent) === first);
  check("sending it twice reports the same payment", (await submit(platform, sent)) === first);

  console.log("\nFast clicking passed on Preprod.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
