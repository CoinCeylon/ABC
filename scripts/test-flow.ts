// scripts/test-flow.ts : Friday CLI smoke test for Cardano Preprod contracts.
// Tests mintAndList -> buy -> repay -> redeem using a random 64-hex invoice ID.
// Run: app\node_modules\.bin\tsx --env-file=app/.env.local scripts/test-flow.ts
import crypto from "node:crypto";
import {
  MeshWallet,
  MeshTxBuilder,
  mConStr0,
  mConStr1,
  deserializeAddress,
} from "../app/node_modules/@meshsdk/core";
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
  fixScriptDataHash,
  nonCollateralUtxos,
} from "../app/lib/cardano";
import { mintAndList } from "../app/lib/mintAndList";

async function waitForTx(txHash: string) {
  console.log(`Waiting for confirmation of ${txHash}...`);
  for (let i = 0; i < 40; i++) {
    try {
      const utxos = await provider.fetchUTxOs(txHash);
      if (utxos.length > 0) {
        // Give Blockfrost's address UTxO index a brief moment to sync
        await new Promise((r) => setTimeout(r, 6000));
        return;
      }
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

  const used = await wallet.getUsedAddresses();
  const unused = await wallet.getUnusedAddresses();
  const me = used[0] ?? unused[0];
  if (!me) throw new Error("Platform wallet has no address");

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
  const buyCol = (await wallet.getCollateral())[0];
  if (!buyCol) throw new Error("Set collateral UTxO on platform wallet first");
  const [listing] = await provider.fetchAddressUTxOs(MARKET_ADDR, unit);
  const fee = Math.floor(price / 100);
  const buyTxBuilder = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  await buyTxBuilder
    .setNetwork("preprod")
    .spendingPlutusScriptV3()
    .txIn(listing.input.txHash, listing.input.outputIndex, listing.output.amount, listing.output.address)
    .txInInlineDatumPresent()
    .txInRedeemerValue(mConStr0([]))
    .txInScript(marketCode)
    .txOut(me, [{ unit: TLKR, quantity: String(price - fee) }])
    .txOut(me, [{ unit: TLKR, quantity: String(fee) }])
    .txOut(me, [{ unit, quantity: "1" }])
    .txInCollateral(buyCol.input.txHash, buyCol.input.outputIndex, buyCol.output.amount, buyCol.output.address)
    .changeAddress(me)
    .selectUtxosFrom(nonCollateralUtxos(await wallet.getUtxos(), buyCol))
    .complete();
  const fixedBuyHex = await fixScriptDataHash(buyTxBuilder.txHex);
  const buyTx = await wallet.submitTx(await wallet.signTx(fixedBuyHex, true));
  console.log("2) buy:", explorerTxUrl(buyTx));
  await waitForTx(buyTx);

  // 3. Repay
  const repayTxBuilder = new MeshTxBuilder({ fetcher: provider });
  await repayTxBuilder
    .setNetwork("preprod")
    .txOut(REPAY_ADDR, [{ unit: TLKR, quantity: String(faceValue) }])
    .txOutInlineDatumValue(mConStr0([invoiceId]))
    .changeAddress(me)
    .selectUtxosFrom(await wallet.getUtxos())
    .complete();
  const repayTx = await wallet.submitTx(await wallet.signTx(repayTxBuilder.txHex));
  console.log("3) repay:", explorerTxUrl(repayTx));
  await waitForTx(repayTx);

  // 4. Redeem
  const redeemCol = (await wallet.getCollateral())[0];
  if (!redeemCol) throw new Error("Set collateral UTxO on platform wallet first");
  const [payment] = (await provider.fetchAddressUTxOs(REPAY_ADDR)).filter(
    (u) => u.output.plutusData && u.output.plutusData.includes(invoiceId)
  );
  const redeemTxBuilder = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  await redeemTxBuilder
    .setNetwork("preprod")
    .spendingPlutusScriptV3()
    .txIn(payment.input.txHash, payment.input.outputIndex, payment.output.amount, payment.output.address)
    .txInInlineDatumPresent()
    .txInRedeemerValue(mConStr0([]))
    .txInScript(repayCode)
    .mintPlutusScriptV3()
    .mint("-1", INVOICE_POLICY, invoiceId)
    .mintingScript(nftCode)
    .mintRedeemerValue(mConStr1([]))
    .txInCollateral(redeemCol.input.txHash, redeemCol.input.outputIndex, redeemCol.output.amount, redeemCol.output.address)
    .changeAddress(me)
    .selectUtxosFrom(nonCollateralUtxos(await wallet.getUtxos(), redeemCol))
    .complete();
  const fixedRedeemHex = await fixScriptDataHash(redeemTxBuilder.txHex);
  const redeemTx = await wallet.submitTx(await wallet.signTx(fixedRedeemHex, true));
  console.log("4) redeem:", explorerTxUrl(redeemTx));
  await waitForTx(redeemTx);

  console.log("All 4 Cardano transactions succeeded! PKH:", deserializeAddress(me).pubKeyHash);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
