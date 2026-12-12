// app/lib/repay.ts : BUYER pays face value into the repay contract, one coin per lot (no script run needed)
import { MeshTxBuilder, mConStr0, IWallet } from "@meshsdk/core";
import { LOTS } from "./lots";
import {
  provider,
  REPAY_ADDR,
  TLKR,
  assertCardanoConfigured,
  freshUtxos,
} from "./cardano";

export async function repay(
  wallet: IWallet,
  invoiceId: string,
  faceValue: number
): Promise<string> {
  assertCardanoConfigured();

  if (!/^[0-9a-fA-F]{64}$/.test(invoiceId)) {
    throw new Error("invoiceId must be a 64-character hex string");
  }

  const perLot = faceValue / LOTS;
  if (!Number.isInteger(perLot)) {
    throw new Error(`Face value must divide into ${LOTS} equal lots`);
  }

  const changeAddr = await wallet.getChangeAddress();
  const utxos = await freshUtxos(wallet);

  const tx = new MeshTxBuilder({ fetcher: provider });
  tx.setNetwork("preprod");
  for (let i = 0; i < LOTS; i++) {
    tx.txOut(REPAY_ADDR, [{ unit: TLKR, quantity: String(perLot) }])
      .txOutInlineDatumValue(mConStr0([invoiceId])); // RepayDatum
  }
  await tx
    .changeAddress(changeAddr)
    .selectUtxosFrom(utxos)
    .complete();

  const signedTx = await wallet.signTx(tx.txHex);
  return wallet.submitTx(signedTx);
}
