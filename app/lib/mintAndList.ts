// app/lib/mintAndList.ts : SERVER ONLY. Called by Person B's API after Midnight confirms.
import {
  MeshWallet,
  MeshTxBuilder,
  mConStr0,
  deserializeAddress,
} from "@meshsdk/core";
import { LOTS } from "./lots";
import {
  provider,
  nftCode,
  INVOICE_POLICY,
  MARKET_ADDR,
  assertCardanoConfigured,
  fixScriptDataHash,
  nonCollateralUtxos,
} from "./cardano";

/** Mint all lots of one invoice and list each as its own coin, so investors can buy them separately. */
export async function mintAndList(
  invoiceId: string,
  supplierAddr: string,
  lotPrice: number
): Promise<string> {
  if (process.env.FAKE_CARDANO === "1") {
    console.log(
      `[FAKE_CARDANO] would mint ${LOTS} lots of ${invoiceId} for ${supplierAddr} at ${lotPrice} tLKR each`
    );
    return "fake-" + invoiceId.slice(0, 16);
  }

  assertCardanoConfigured();

  if (!Number.isInteger(lotPrice) || lotPrice <= 0) {
    throw new Error(`Lot price must be a whole number above 0, got ${lotPrice}`);
  }
  if (!/^[0-9a-fA-F]{64}$/.test(invoiceId)) {
    throw new Error(
      `invoiceId must be a 32-byte (64-char) hex string, got "${invoiceId}"`
    );
  }
  const mnemonic = process.env.PLATFORM_MNEMONIC;
  if (!mnemonic) {
    throw new Error("PLATFORM_MNEMONIC is not set in environment");
  }

  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: mnemonic.trim().split(/\s+/) },
  });

  const used = await wallet.getUsedAddresses();
  const unused = await wallet.getUnusedAddresses();
  const me = used[0] ?? unused[0];
  if (!me) {
    throw new Error("Platform wallet has no addresses");
  }

  const collateral = await wallet.getCollateral();
  const col = collateral[0];
  if (!col) {
    throw new Error(
      "Platform wallet has no collateral UTxO. Keep a pure 5 tADA UTxO as collateral."
    );
  }

  const supplierPkh = deserializeAddress(supplierAddr).pubKeyHash;
  const platformPkh = deserializeAddress(me).pubKeyHash;

  const tx = new MeshTxBuilder({ fetcher: provider, evaluator: provider });
  tx.setNetwork("preprod")
    .mintPlutusScriptV3()
    .mint(String(LOTS), INVOICE_POLICY, invoiceId) // token name = 32-byte invoice id (64 hex)
    .mintingScript(nftCode)
    .mintRedeemerValue(mConStr0([])); // MintInvoice
  for (let i = 0; i < LOTS; i++) {
    tx.txOut(MARKET_ADDR, [{ unit: INVOICE_POLICY + invoiceId, quantity: "1" }])
      .txOutInlineDatumValue(mConStr0([supplierPkh, lotPrice, invoiceId])); // MarketDatum
  }
  await tx
    .requiredSignerHash(platformPkh)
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
  const signedTx = await wallet.signTx(fixedHex);
  return wallet.submitTx(signedTx); // returns the tx hash
}
