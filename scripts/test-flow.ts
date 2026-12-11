// scripts/test-flow.ts : Friday CLI smoke test for Cardano Preprod contracts.
// Tests mintAndList -> buy -> repay -> redeem using a random 64-hex invoice ID.
import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import {
  MeshWallet,
  MeshTxBuilder,
  mConStr0,
  mConStr1,
  deserializeAddress,
} from "@meshsdk/core";
import {
  provider,
  INVOICE_POLICY,
  MARKET_ADDR,
  REPAY_ADDR,
  TLKR,
  marketCode,
  repayCode,
  nftCode,
  explorerTxUrl,
} from "../app/lib/cardano";
import { mintAndList } from "../app/lib/mintAndList";

dotenv.config({ path: path.resolve(process.cwd(), "app/.env.local") });

async function waitForTx(txHash: string) {
  console.log(`Waiting for confirmation of ${txHash}...`);
  for (let i = 0; i < 40; i++) {
    try {
      const utxos = await provider.fetchUTxOs(txHash);
      if (utxos.length > 0) return;
    } catch {
      // not indexed yet
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`Timed out waiting for tx ${txHash}`);
}

async function main() {
  const mnemonic = process.env.PLATFORM_MNEMONIC;
  if (!mnemonic) throw new Error("PLATFORM_MNEMONIC missing in app/.env.local");

  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: mnemonic.trim().split(/\s+/) },
  });

  const me = (await wallet.getUsedAddresses())[0] ?? (await wallet.getUnusedAddresses())[0];
  const col = (await wallet.getCollateral())[0];
  if (!col) throw new Error("Set collateral UTxO on platform wallet first");

  const invoiceId = crypto.randomBytes(32).toString("hex");
  const price = 970_000;
  const faceValue = 1_000_000;
  const unit = INVOICE_POLICY + invoiceId;

  console.log("Testing full Cardano flow with random invoiceId:", invoiceId);

  // 1. Mint and list
  const mintTx = await mintAndList(invoiceId, me, price);
  console.log("1) mintAndList:", explorerTxUrl(mintTx));
  await waitForTx(mintTx);

  // 2. Buy
  const [listing] = await provider.fetchAddressUTxOs(MARKET_ADDR, unit);
  const fee = Math.floor(price / 100);
  const buyTxBuilder = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  await buyTxBuilder
    .spendingPlutusScriptV3()
    .txIn(listing.input.txHash, listing.input.outputIndex, listing.output.amount, listing.output.address)
    .txInInlineDatumPresent()
    .txInRedeemerValue(mConStr0([]))
    .txInScript(marketCode)
    .txOut(me, [{ unit: TLKR, quantity: String(price - fee) }])
    .txOut(me, [{ unit: TLKR, quantity: String(fee) }])
    .txOut(me, [{ unit, quantity: "1" }])
    .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
    .changeAddress(me)
    .selectUtxosFrom(await wallet.getUtxos())
    .complete();
  const buyTx = await wallet.submitTx(await wallet.signTx(buyTxBuilder.txHex, true));
  console.log("2) buy:", explorerTxUrl(buyTx));
  await waitForTx(buyTx);

  // 3. Repay
  const repayTxBuilder = new MeshTxBuilder({ fetcher: provider });
  await repayTxBuilder
    .txOut(REPAY_ADDR, [{ unit: TLKR, quantity: String(faceValue) }])
    .txOutInlineDatumValue(mConStr0([invoiceId]))
    .changeAddress(me)
    .selectUtxosFrom(await wallet.getUtxos())
    .complete();
  const repayTx = await wallet.submitTx(await wallet.signTx(repayTxBuilder.txHex));
  console.log("3) repay:", explorerTxUrl(repayTx));
  await waitForTx(repayTx);

  // 4. Redeem
  const [payment] = (await provider.fetchAddressUTxOs(REPAY_ADDR)).filter(
    (u) => u.output.plutusData && u.output.plutusData.includes(invoiceId)
  );
  const redeemTxBuilder = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  await redeemTxBuilder
    .spendingPlutusScriptV3()
    .txIn(payment.input.txHash, payment.input.outputIndex, payment.output.amount, payment.output.address)
    .txInInlineDatumPresent()
    .txInRedeemerValue(mConStr0([]))
    .txInScript(repayCode)
    .mintPlutusScriptV3()
    .mint("-1", INVOICE_POLICY, invoiceId)
    .mintingScript(nftCode)
    .mintRedeemerValue(mConStr1([]))
    .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
    .changeAddress(me)
    .selectUtxosFrom(await wallet.getUtxos())
    .complete();
  const redeemTx = await wallet.submitTx(await wallet.signTx(redeemTxBuilder.txHex, true));
  console.log("4) redeem:", explorerTxUrl(redeemTx));
  await waitForTx(redeemTx);

  console.log("All 4 Cardano transactions succeeded! PKH:", deserializeAddress(me).pubKeyHash);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
