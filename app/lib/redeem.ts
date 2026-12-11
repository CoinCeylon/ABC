// app/lib/redeem.ts : INVESTOR burns the invoice token and takes the repayment
import {
  MeshTxBuilder,
  mConStr0,
  mConStr1,
  IWallet,
  UTxO,
} from "@meshsdk/core";
import {
  provider,
  repayCode,
  REPAY_ADDR,
  nftCode,
  INVOICE_POLICY,
  assertCardanoConfigured,
  fixScriptDataHash,
  nonCollateralUtxos,
} from "./cardano";

export async function findRepayUtxo(
  invoiceId: string,
  repayTxHash?: string | null
): Promise<UTxO | undefined> {
  const repayUtxos = await provider.fetchAddressUTxOs(REPAY_ADDR);
  const byDatum = repayUtxos.find(
    (u) =>
      u.output.plutusData &&
      u.output.plutusData.toLowerCase().includes(invoiceId.toLowerCase())
  );
  if (byDatum) return byDatum;

  if (repayTxHash) {
    const txUtxos = await provider.fetchUTxOs(repayTxHash);
    const byTx = txUtxos.find((u) => u.output.address === REPAY_ADDR);
    if (byTx) return byTx;
  }

  return undefined;
}

export async function redeem(
  wallet: IWallet,
  invoiceId: string,
  repayTxHash?: string | null
): Promise<string> {
  assertCardanoConfigured();

  const payment = await findRepayUtxo(invoiceId, repayTxHash);
  if (!payment) {
    throw new Error(
      "Could not find repayment UTxO at the repay contract for this invoice yet."
    );
  }

  const me = await wallet.getChangeAddress();
  const collateral = await wallet.getCollateral();
  const col = collateral[0];
  if (!col) {
    throw new Error(
      "No collateral UTxO set in Lace. Open Lace settings and set 5 tADA collateral."
    );
  }

  const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  await tx
    .setNetwork("preprod")
    .spendingPlutusScriptV3()
    .txIn(
      payment.input.txHash,
      payment.input.outputIndex,
      payment.output.amount,
      payment.output.address
    )
    .txInInlineDatumPresent()
    .txInRedeemerValue(mConStr0([]))
    .txInScript(repayCode)
    .mintPlutusScriptV3()
    .mint("-1", INVOICE_POLICY, invoiceId) // burn my invoice token
    .mintingScript(nftCode)
    .mintRedeemerValue(mConStr1([])) // BurnInvoice
    .txInCollateral(
      col.input.txHash,
      col.input.outputIndex,
      col.output.amount,
      col.output.address
    )
    .changeAddress(me) // the faceValue tLKR lands here
    .selectUtxosFrom(nonCollateralUtxos(await wallet.getUtxos(), col))
    .complete();

  const fixedHex = await fixScriptDataHash(tx.txHex);
  const signedTx = await wallet.signTx(fixedHex, true);
  return wallet.submitTx(signedTx);
}
