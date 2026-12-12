// scripts/test-flow.ts : full open-market flow on Cardano Preprod, using the app's own functions.
// Two investors fund one invoice, the supplier keeps the unsold lots, the buyer repays, all collect.
// Also tries to take two lots while paying for one, which the contract must refuse.
// Run from the repo root: app/node_modules/.bin/tsx --env-file=app/.env.local scripts/test-flow.ts
import crypto from "node:crypto";
import { MeshWallet, MeshTxBuilder, mConStr0, type IWallet } from "../app/node_modules/@meshsdk/core";
import {
  provider, INVOICE_POLICY, MARKET_ADDR, PLATFORM_ADDR, TLKR, marketCode,
  explorerTxUrl, freshUtxos, nonCollateralUtxos, pickCollateral,
} from "../app/lib/cardano";
import { buyLots, closeSale, findLots } from "../app/lib/buy";
import { LOTS } from "../app/lib/lots";
import { mintAndList } from "../app/lib/mintAndList";
import { split } from "../app/lib/pricing";
import { redeemLots } from "../app/lib/redeem";
import { repay } from "../app/lib/repay";

const PRICE = 97_000; // one lot
const FACE = 100_000;

const words = process.env.PLATFORM_MNEMONIC?.trim().split(/\s+/);
if (!words) throw new Error("PLATFORM_MNEMONIC missing in app/.env.local");

// Test wallets are further accounts of the platform phrase, so there is nothing extra to keep safe.
const account = (accountIndex: number) =>
  new MeshWallet({ networkId: 0, accountIndex, fetcher: provider, submitter: provider, key: { type: "mnemonic", words } });

async function done(step: string, txHash: string) {
  console.log(`${step}: ${explorerTxUrl(txHash)}`);
  for (let i = 0; i < 60; i++) {
    const seen = await provider.fetchUTxOs(txHash).catch(() => []);
    if (seen.length > 0) {
      await new Promise((r) => setTimeout(r, 8000)); // let Blockfrost's address index catch up
      return;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`Timed out waiting for ${txHash}`);
}

const balance = async (addr: string, unit: string) =>
  (await provider.fetchAddressUTxOs(addr).catch(() => []))
    .flatMap((u) => u.output.amount)
    .filter((a) => a.unit === unit)
    .reduce((t, a) => t + Number(a.quantity), 0);

// Blockfrost's address index can lag a block or two behind, so look again before calling it wrong.
async function expectEqual(what: string, read: () => Promise<number>, want: number) {
  let got = await read();
  for (let i = 0; i < 18 && got !== want; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    got = await read();
  }
  if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`);
  console.log(`   ok  ${what} = ${got.toLocaleString("en-US")}`);
}

async function main() {
  const platform = account(0);
  const people = { supplier: account(1), ann: account(2), ben: account(3) };
  const addr = {
    supplier: await people.supplier.getChangeAddress(),
    ann: await people.ann.getChangeAddress(),
    ben: await people.ben.getChangeAddress(),
  };
  if (process.argv.includes("--balance")) {
    console.log("platform tADA", (await balance(PLATFORM_ADDR, "lovelace")) / 1e6, "tLKR", await balance(PLATFORM_ADDR, TLKR));
    for (const [n, a] of Object.entries(addr)) console.log(n, (await balance(a, "lovelace")) / 1e6, await balance(a, TLKR));
    return;
  }

  const before = { supplier: await balance(addr.supplier, TLKR), ann: await balance(addr.ann, TLKR), ben: await balance(addr.ben, TLKR) };
  const fund = new MeshTxBuilder({ fetcher: provider });
  fund.setNetwork("preprod").txOut(PLATFORM_ADDR, [{ unit: "lovelace", quantity: "5000000" }]);
  for (const a of Object.values(addr)) {
    fund.txOut(a, [{ unit: "lovelace", quantity: "5000000" }]); // collateral
    fund.txOut(a, [{ unit: "lovelace", quantity: "15000000" }, { unit: TLKR, quantity: "600000" }]);
  }
  await fund.changeAddress(PLATFORM_ADDR).selectUtxosFrom(await freshUtxos(platform)).complete();
  await done("0) test wallets funded", await platform.submitTx(await platform.signTx(fund.txHex)));
  const start = { supplier: before.supplier + 600_000, ann: before.ann + 600_000, ben: before.ben + 600_000 };

  const id = crypto.randomBytes(32).toString("hex");
  const unit = INVOICE_POLICY + id;
  const lotsOf = (a: string) => balance(a, unit);
  console.log("invoice", id);

  await done(`1) ${LOTS} lots minted and listed`, await mintAndList(id, addr.supplier, PRICE));
  await expectEqual("lots on the market", async () => await lotsOf(MARKET_ADDR), LOTS);

  // Attack: take two lots, pay for one. The same transaction paying for both must be fine, so the
  // payment is the only thing that can make the difference. Nothing is submitted here.
  const two = (await findLots(id, addr.supplier, PRICE)).slice(0, 2);
  const col = await pickCollateral(people.ann);
  const coins = nonCollateralUtxos(await freshUtxos(people.ann), col);
  const one = split(PRICE);
  const takeTwoPayingFor = async (paid: number): Promise<string> => {
    const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
    tx.setNetwork("preprod");
    for (const l of two) {
      tx.spendingPlutusScriptV3()
        .txIn(l.input.txHash, l.input.outputIndex, l.output.amount, l.output.address)
        .txInInlineDatumPresent().txInRedeemerValue(mConStr0([])).txInScript(marketCode);
    }
    return tx
      .txOut(addr.supplier, [{ unit: TLKR, quantity: String(one.toSupplier * paid) }])
      .txOut(PLATFORM_ADDR, [{ unit: TLKR, quantity: String(one.toPlatform * paid) }])
      .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
      .changeAddress(addr.ann)
      .selectUtxosFrom(coins)
      .complete()
      .then(() => "accepted", (e: unknown) => {
        const why = e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);
        return why.includes("ScriptFailures") ? "refused by the contract" : `failed: ${why}`;
      });
  };
  for (const [paid, want] of [[2, "accepted"], [1, "refused by the contract"]] as const) {
    const got = await takeTwoPayingFor(paid);
    if (got !== want) throw new Error(`Two lots, ${paid} paid: expected "${want}", got "${got}"`);
    console.log(`   ok  two lots, ${paid} paid: ${got}`);
  }

  const w = people as unknown as Record<keyof typeof people, IWallet>;
  await done("2) Ann buys 3 lots", await buyLots(w.ann, id, 3, PRICE, addr.supplier));
  await done("3) Ben buys 5 lots", await buyLots(w.ben, id, 5, PRICE, addr.supplier));
  await expectEqual("Ann's lots", async () => await lotsOf(addr.ann), 3);
  await expectEqual("Ben's lots", async () => await lotsOf(addr.ben), 5);
  await expectEqual("supplier received", async () => (await balance(addr.supplier, TLKR)) - start.supplier, 8 * one.toSupplier);

  await done("4) supplier closes the sale", await closeSale(w.supplier, id, 2));
  await expectEqual("supplier's kept lots", async () => await lotsOf(addr.supplier), 2);
  await expectEqual("lots on the market", async () => await lotsOf(MARKET_ADDR), 0);

  await done("5) buyer repays", await repay(platform as unknown as IWallet, id, FACE * LOTS));
  await done("6) Ann collects", await redeemLots(w.ann, id, 3, FACE));
  await done("7) Ben collects", await redeemLots(w.ben, id, 5, FACE));
  await done("8) supplier collects", await redeemLots(w.supplier, id, 2, FACE));
  await expectEqual("Ann's profit", async () => (await balance(addr.ann, TLKR)) - start.ann, 3 * (FACE - PRICE));
  await expectEqual("Ben's profit", async () => (await balance(addr.ben, TLKR)) - start.ben, 5 * (FACE - PRICE));
  await expectEqual("supplier total", async () => (await balance(addr.supplier, TLKR)) - start.supplier, 8 * one.toSupplier + 2 * FACE);
  for (const a of Object.values(addr)) await expectEqual("lot tokens left", () => lotsOf(a), 0);
  console.log("\nOpen market flow passed on Preprod.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
