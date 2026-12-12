// app/lib/redeem.ts : INVESTOR burns lot tokens and takes one repayment coin for each
import { MeshTxBuilder, mConStr0, mConStr1, IWallet, UTxO, deserializeDatum } from "@meshsdk/core";
import {
  provider,
  repayCode,
  REPAY_ADDR,
  nftCode,
  INVOICE_POLICY,
  TLKR,
  assertCardanoConfigured,
  buildSkippingSpent,
  fixScriptDataHash,
  nonCollateralUtxos,
  pickCollateral,
  picking,
  freshUtxos,
  settledCoins,
  submit,
  utxosAt,
} from "./cardano";

/** Repayment coins still waiting for this invoice. Anyone can send the contract a junk coin, so only
 *  coins holding the full value of a lot count. */
export async function findRepayments(invoiceId: string, lotFace: number): Promise<UTxO[]> {
  const coins = await utxosAt(REPAY_ADDR);
  return coins.filter((u) => {
    const paid = Number(u.output.amount.find((a) => a.unit === TLKR)?.quantity ?? 0);
    if (!u.output.plutusData || paid < lotFace) return false;
    try {
      const d = deserializeDatum<{ fields: [{ bytes: string }] }>(u.output.plutusData);
      return d.fields[0].bytes === invoiceId.toLowerCase();
    } catch {
      return false;
    }
  });
}

/** Burn this many lot tokens and collect the same number of repayment coins. */
export async function redeemLots(
  wallet: IWallet,
  invoiceId: string,
  lots: number,
  lotFace: number
): Promise<string> {
  assertCardanoConfigured();

  const me = await wallet.getChangeAddress();
  const mine = await freshUtxos(wallet); // first: it may wait for an earlier transaction
  const col = await pickCollateral(wallet);
  const coins = nonCollateralUtxos(mine, col);
  const repaid = await settledCoins(
    () => findRepayments(invoiceId, lotFace),
    (found) => found.length >= lots // the buyer may have repaid seconds ago
  );

  const txHex = await buildSkippingSpent(async (usable) => {
    // coins another investor has just collected are skipped: there is one for every lot
    const payments = repaid.filter(usable).slice(0, lots);
    if (payments.length < lots) {
      throw new Error(
        "The repayment still isn't confirmed on Cardano. Nothing was sent. Try Collect again in a few minutes."
      );
    }

    const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
    tx.setNetwork("preprod");
    for (const coin of payments) {
      tx.spendingPlutusScriptV3()
        .txIn(coin.input.txHash, coin.input.outputIndex, coin.output.amount, coin.output.address)
        .txInInlineDatumPresent()
        .txInRedeemerValue(mConStr0([]))
        .txInScript(repayCode);
    }
    await tx
      .mintPlutusScriptV3()
      .mint(String(-lots), INVOICE_POLICY, invoiceId) // burn my lot tokens
      .mintingScript(nftCode)
      .mintRedeemerValue(mConStr1([])) // BurnInvoice
      .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
      .changeAddress(me) // the repaid tLKR lands here
      .selectUtxosFrom(coins.filter(usable), ...picking(0))
      .complete();
    return tx.txHex;
  });

  const signedTx = await wallet.signTx(await fixScriptDataHash(txHex), true);
  return submit(wallet, signedTx);
}
