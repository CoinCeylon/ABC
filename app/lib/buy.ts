// app/lib/buy.ts : runs in the INVESTOR's browser (or the seller's, to offer lots or take them back), signed with Lace
import {
  MeshTxBuilder,
  mConStr0,
  mConStr1,
  IWallet,
  UTxO,
  deserializeDatum,
  deserializeAddress,
} from "@meshsdk/core";
import {
  provider,
  marketCode,
  MARKET_ADDR,
  INVOICE_POLICY,
  PLATFORM_ADDR,
  TLKR,
  assertCardanoConfigured,
  assertEnoughTlkr,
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
import { lotWord } from "./lots";
import { split } from "./pricing";

/** Lots this seller has in the market contract. Each is its own coin, holding one token. */
export async function findLots(
  invoiceId: string,
  sellerAddr: string,
  price: number // price of one lot; a lot at any other price is skipped
): Promise<UTxO[]> {
  const seller = deserializeAddress(sellerAddr).pubKeyHash;
  const coins = await utxosAt(MARKET_ADDR, INVOICE_POLICY + invoiceId);
  return coins.filter((u) => {
    if (!u.output.plutusData) return false;
    try {
      const d = deserializeDatum<{
        fields: [{ bytes: string }, { int: number | bigint }, { bytes: string }];
      }>(u.output.plutusData);
      return (
        d.fields[0].bytes === seller && Number(d.fields[1].int) === price
      );
    } catch {
      return false;
    }
  });
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Buy some lots in one transaction: seller paid, platform fee paid, lot tokens to the investor.
 *  The seller is the supplier, or an investor reselling. */
export async function buyLots(
  wallet: IWallet,
  invoiceId: string,
  lots: number,
  lotPrice: number,
  sellerAddr: string
): Promise<string> {
  assertCardanoConfigured();

  const me = await wallet.getChangeAddress();
  const mine = await freshUtxos(wallet); // first: it may wait for an earlier transaction
  assertEnoughTlkr(mine, lotPrice * lots);
  const col = await pickCollateral(wallet);
  const coins = nonCollateralUtxos(mine, col);
  const listed = await settledCoins(
    () => findLots(invoiceId, sellerAddr, lotPrice),
    (found) => found.length >= lots // an offer made seconds ago may still be on its way
  );
  const { toSupplier: toSeller, toPlatform } = split(lotPrice);

  const txHex = await buildSkippingSpent(async (usable) => {
    const available = listed.filter(usable);
    if (available.length < lots) {
      throw new Error(
        available.length === 0
          ? "None of these lots are left. Refresh the page."
          : `Only ${lotWord(available.length)} left: someone else just bought some. Refresh the page and try again.`
      );
    }
    // Random lots, so two investors buying at the same moment rarely pick the same ones
    const picked = shuffled(available).slice(0, lots);

    const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
    tx.setNetwork("preprod");
    for (const lot of picked) {
      tx.spendingPlutusScriptV3()
        .txIn(lot.input.txHash, lot.input.outputIndex, lot.output.amount, lot.output.address)
        .txInInlineDatumPresent()
        .txInRedeemerValue(mConStr0([])) // Buy
        .txInScript(marketCode);
    }
    tx.txOut(sellerAddr, [{ unit: TLKR, quantity: String(toSeller * lots) }]);
    // under 100 tLKR a lot, 1% rounds down to nothing
    if (toPlatform > 0) tx.txOut(PLATFORM_ADDR, [{ unit: TLKR, quantity: String(toPlatform * lots) }]);
    await tx
      .txOut(me, [{ unit: INVOICE_POLICY + invoiceId, quantity: String(lots) }])
      .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
      .changeAddress(me)
      .selectUtxosFrom(coins.filter(usable), ...picking(3))
      .complete();
    return tx.txHex;
  });

  const signedTx = await wallet.signTx(await fixScriptDataHash(txHex), true);
  return submit(wallet, signedTx);
}

/** Put lots I own up for sale to other investors: each goes into the market contract at my price. */
export async function offerLots(
  wallet: IWallet,
  invoiceId: string,
  lots: number,
  price: number
): Promise<string> {
  assertCardanoConfigured();

  const me = await wallet.getChangeAddress();
  const coins = await freshUtxos(wallet);
  const tx = new MeshTxBuilder({ fetcher: provider });
  tx.setNetwork("preprod");
  for (let i = 0; i < lots; i++) {
    tx.txOut(MARKET_ADDR, [{ unit: INVOICE_POLICY + invoiceId, quantity: "1" }])
      .txOutInlineDatumValue(mConStr0([deserializeAddress(me).pubKeyHash, price, invoiceId])); // MarketDatum
  }
  await tx.changeAddress(me).selectUtxosFrom(coins, ...picking(lots)).complete();
  return submit(wallet, await wallet.signTx(tx.txHex));
}

/** Take my own lots at this price back out of the market: a supplier's unsold lots, or a resale offer. */
export async function takeBackLots(
  wallet: IWallet,
  invoiceId: string,
  price: number,
  expected: number
): Promise<string> {
  assertCardanoConfigured();

  const me = await wallet.getChangeAddress();
  const coins = await freshUtxos(wallet); // first: it may wait for an earlier transaction
  const unsold = await settledCoins(
    () => findLots(invoiceId, me, price),
    (found) => found.length === expected // someone may have bought one seconds ago
  );
  if (unsold.length === 0) {
    throw new Error(
      "None of this wallet's lots are in the market at that price. Connect the wallet that listed them."
    );
  }
  if (unsold.length !== expected) {
    throw new Error(
      `Cardano shows ${lotWord(unsold.length)} unsold, but this page expected ${expected}. Wait a minute, refresh and try again.`
    );
  }
  const col = await pickCollateral(wallet);

  const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  tx.setNetwork("preprod");
  for (const lot of unsold) {
    tx.spendingPlutusScriptV3()
      .txIn(lot.input.txHash, lot.input.outputIndex, lot.output.amount, lot.output.address)
      .txInInlineDatumPresent()
      .txInRedeemerValue(mConStr1([])) // Cancel
      .txInScript(marketCode);
  }
  await tx
    .txOut(me, [{ unit: INVOICE_POLICY + invoiceId, quantity: String(unsold.length) }])
    .requiredSignerHash(deserializeAddress(me).pubKeyHash)
    .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
    .changeAddress(me)
    .selectUtxosFrom(nonCollateralUtxos(coins, col), ...picking(1))
    .complete();

  const signedTx = await wallet.signTx(await fixScriptDataHash(tx.txHex), true);
  return submit(wallet, signedTx);
}
