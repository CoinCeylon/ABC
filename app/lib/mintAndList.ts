// app/lib/mintAndList.ts : SERVER ONLY. Called by Person B's API after Midnight confirms.
import {
  MeshWallet,
  MeshTxBuilder,
  mConStr0,
  deserializeAddress,
} from "@meshsdk/core";
import {
  provider,
  nftCode,
  INVOICE_POLICY,
  MARKET_ADDR,
  assertCardanoConfigured,
  fixScriptDataHash,
  nonCollateralUtxos,
} from "./cardano";

export async function mintAndList(
  invoiceId: string,
  supplierAddr: string,
  price: number
): Promise<string> {
  if (process.env.FAKE_CARDANO === "1") {
    console.log(
      `[FAKE_CARDANO] would mint ${invoiceId} for ${supplierAddr} at ${price} tLKR`
    );
    return "fake-" + invoiceId.slice(0, 16);
  }

  assertCardanoConfigured();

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
  await tx
    .setNetwork("preprod")
    .mintPlutusScriptV3()
    .mint("1", INVOICE_POLICY, invoiceId) // token name = 32-byte invoice id (64 hex)
    .mintingScript(nftCode)
    .mintRedeemerValue(mConStr0([])) // MintInvoice
    .txOut(MARKET_ADDR, [{ unit: INVOICE_POLICY + invoiceId, quantity: "1" }])
    .txOutInlineDatumValue(mConStr0([supplierPkh, price, invoiceId])) // MarketDatum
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
