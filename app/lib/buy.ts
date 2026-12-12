// app/lib/buy.ts : runs in the INVESTOR's browser (or the SUPPLIER's, to close a sale), signed with Lace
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
  fixScriptDataHash,
  nonCollateralUtxos,
  pickCollateral,
  freshUtxos,
} from "./cardano";
import { lotWord } from "./lots";
import { split } from "./pricing";

/** The unsold lots of an invoice: each is its own coin in the market contract, holding one token. */
export async function findLots(
  invoiceId: string,
  supplierAddr: string,
  price?: number // price of one lot; a lot at any other price is skipped
): Promise<UTxO[]> {
  const supplier = deserializeAddress(supplierAddr).pubKeyHash;
  // Blockfrost answers 404 when nothing is there (any more)
  const coins = await provider
    .fetchAddressUTxOs(MARKET_ADDR, INVOICE_POLICY + invoiceId)
    .catch(() => [] as UTxO[]);
  return coins.filter((u) => {
    if (!u.output.plutusData) return false;
    try {
      const d = deserializeDatum<{
        fields: [{ bytes: string }, { int: number | bigint }, { bytes: string }];
      }>(u.output.plutusData);
      return (
        d.fields[0].bytes === supplier &&
        (price === undefined || Number(d.fields[1].int) === price)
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

/** Buy some lots in one transaction: supplier paid, platform fee paid, lot tokens to the investor. */
export async function buyLots(
  wallet: IWallet,
  invoiceId: string,
  lots: number,
  lotPrice: number,
  supplierAddr: string
): Promise<string> {
  assertCardanoConfigured();

  const available = await findLots(invoiceId, supplierAddr, lotPrice);
  if (available.length < lots) {
    throw new Error(
      available.length === 0
        ? "No lots of this invoice are left on the market. Refresh the page."
        : `Only ${lotWord(available.length)} left: someone else just bought some. Refresh the page and try again.`
    );
  }
  // Random lots, so two investors buying at the same moment rarely pick the same ones
  const picked = shuffled(available).slice(0, lots);

  const me = await wallet.getChangeAddress();
  const col = await pickCollateral(wallet);
  const { toSupplier, toPlatform } = split(lotPrice);

  const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  tx.setNetwork("preprod");
  for (const lot of picked) {
    tx.spendingPlutusScriptV3()
      .txIn(lot.input.txHash, lot.input.outputIndex, lot.output.amount, lot.output.address)
      .txInInlineDatumPresent()
      .txInRedeemerValue(mConStr0([])) // Buy
      .txInScript(marketCode);
  }
  await tx
    .txOut(supplierAddr, [{ unit: TLKR, quantity: String(toSupplier * lots) }])
    .txOut(PLATFORM_ADDR, [{ unit: TLKR, quantity: String(toPlatform * lots) }])
    .txOut(me, [{ unit: INVOICE_POLICY + invoiceId, quantity: String(lots) }])
    .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
    .changeAddress(me)
    .selectUtxosFrom(nonCollateralUtxos(await freshUtxos(wallet), col))
    .complete();

  const signedTx = await wallet.signTx(await fixScriptDataHash(tx.txHex), true);
  return wallet.submitTx(signedTx);
}

/** Supplier ends the sale early: every unsold lot goes back to their wallet. */
export async function closeSale(
  wallet: IWallet,
  invoiceId: string,
  expected: number
): Promise<string> {
  assertCardanoConfigured();

  const me = await wallet.getChangeAddress();
  const unsold = await findLots(invoiceId, me);
  if (unsold.length === 0) {
    throw new Error(
      "No unsold lots found for this wallet. Connect the wallet whose address is on the invoice."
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
    .selectUtxosFrom(nonCollateralUtxos(await freshUtxos(wallet), col))
    .complete();

  const signedTx = await wallet.signTx(await fixScriptDataHash(tx.txHex), true);
  return wallet.submitTx(signedTx);
}
