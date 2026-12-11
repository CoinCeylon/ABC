// app/lib/buy.ts : runs in the INVESTOR's (or SUPPLIER's for cancel) browser, signed with Lace
import {
  MeshTxBuilder,
  mConStr0,
  mConStr1,
  IWallet,
  deserializeDatum,
  deserializeAddress,
  pubKeyAddress,
  serializeAddressObj,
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
} from "./cardano";

function resolveSupplierAddressFromDatum(
  plutusData: string | undefined
): string | null {
  if (!plutusData) return null;
  try {
    const decoded = deserializeDatum<{
      fields?: Array<{ bytes?: string }>;
    }>(plutusData);
    const supplierPkh = decoded?.fields?.[0]?.bytes;
    if (!supplierPkh) return null;
    return serializeAddressObj(pubKeyAddress(supplierPkh), 0);
  } catch {
    return null;
  }
}

export async function buy(
  wallet: IWallet,
  invoiceId: string,
  price: number,
  supplierAddr?: string,
  platformAddr?: string
): Promise<string> {
  assertCardanoConfigured();

  const unit = INVOICE_POLICY + invoiceId;
  const [listing] = await provider.fetchAddressUTxOs(MARKET_ADDR, unit);
  if (!listing) {
    throw new Error(
      `Listing UTxO not found at market contract for invoice ${invoiceId.slice(0, 12)}…`
    );
  }

  const resolvedSupplierAddr =
    supplierAddr || resolveSupplierAddressFromDatum(listing.output.plutusData);
  if (!resolvedSupplierAddr) {
    throw new Error("Could not determine supplier address from listing or datum");
  }

  const resolvedPlatformAddr = platformAddr || PLATFORM_ADDR;
  if (!resolvedPlatformAddr) {
    throw new Error("Platform address is not configured");
  }

  const me = await wallet.getChangeAddress();
  const collateral = await wallet.getCollateral();
  const col = collateral[0];
  if (!col) {
    throw new Error(
      "No collateral UTxO set in Lace. Open Lace settings and set 5 tADA collateral."
    );
  }

  const fee = Math.floor(price / 100);

  const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  await tx
    .setNetwork("preprod")
    .spendingPlutusScriptV3()
    .txIn(
      listing.input.txHash,
      listing.input.outputIndex,
      listing.output.amount,
      listing.output.address
    )
    .txInInlineDatumPresent()
    .txInRedeemerValue(mConStr0([])) // Buy
    .txInScript(marketCode)
    .txOut(resolvedSupplierAddr, [{ unit: TLKR, quantity: String(price - fee) }])
    .txOut(resolvedPlatformAddr, [{ unit: TLKR, quantity: String(fee) }])
    .txOut(me, [{ unit, quantity: "1" }]) // the invoice token comes to investor
    .txInCollateral(
      col.input.txHash,
      col.input.outputIndex,
      col.output.amount,
      col.output.address
    )
    .changeAddress(me)
    .selectUtxosFrom(nonCollateralUtxos(await wallet.getUtxos(), col))
    .complete();

  const fixedHex = await fixScriptDataHash(tx.txHex);
  const signedTx = await wallet.signTx(fixedHex, true);
  return wallet.submitTx(signedTx);
}

// Stretch goal (4.4 #1): supplier cancels listing before anyone buys
export async function cancelListing(
  wallet: IWallet,
  invoiceId: string
): Promise<string> {
  assertCardanoConfigured();

  const unit = INVOICE_POLICY + invoiceId;
  const [listing] = await provider.fetchAddressUTxOs(MARKET_ADDR, unit);
  if (!listing) {
    throw new Error("Listing UTxO not found at market contract");
  }

  const me = await wallet.getChangeAddress();
  const supplierPkh = deserializeAddress(me).pubKeyHash;
  const collateral = await wallet.getCollateral();
  const col = collateral[0];
  if (!col) {
    throw new Error("No collateral UTxO set in Lace.");
  }

  const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  await tx
    .setNetwork("preprod")
    .spendingPlutusScriptV3()
    .txIn(
      listing.input.txHash,
      listing.input.outputIndex,
      listing.output.amount,
      listing.output.address
    )
    .txInInlineDatumPresent()
    .txInRedeemerValue(mConStr1([])) // Cancel
    .txInScript(marketCode)
    .requiredSignerHash(supplierPkh)
    .txInCollateral(
      col.input.txHash,
      col.input.outputIndex,
      col.output.amount,
      col.output.address
    )
    .changeAddress(me)
    .selectUtxosFrom(nonCollateralUtxos(await wallet.getUtxos(), col))
    .complete();

  const fixedHex = await fixScriptDataHash(tx.txHex);
  const signedTx = await wallet.signTx(fixedHex, true);
  return wallet.submitTx(signedTx);
}
