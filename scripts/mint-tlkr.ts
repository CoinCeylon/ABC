// scripts/mint-tlkr.ts : run once on Thursday or Friday.
// Creates 50,000,000 tLKR in the platform wallet and prints env vars for app/.env.local.
import path from "node:path";
import dotenv from "dotenv";
import {
  MeshWallet,
  MeshTxBuilder,
  ForgeScript,
  resolveScriptHash,
  stringToHex,
  deserializeAddress,
} from "@meshsdk/core";
import { provider, explorerTxUrl } from "../app/lib/cardano";

dotenv.config({ path: path.resolve(process.cwd(), "app/.env.local") });

async function main() {
  const mnemonic = process.env.PLATFORM_MNEMONIC;
  if (!mnemonic) {
    throw new Error("PLATFORM_MNEMONIC is missing in app/.env.local");
  }
  if (!process.env.NEXT_PUBLIC_BLOCKFROST_KEY) {
    throw new Error("NEXT_PUBLIC_BLOCKFROST_KEY is missing in app/.env.local");
  }

  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: mnemonic.trim().split(/\s+/) },
  });

  const used = await wallet.getUsedAddresses();
  const unused = await wallet.getUnusedAddresses();
  const addr = used[0] ?? unused[0];
  if (!addr) {
    throw new Error("Could not derive platform address from mnemonic");
  }

  const pkh = deserializeAddress(addr).pubKeyHash;
  const forging = ForgeScript.withOneSignature(addr);
  const tlkrPolicy = resolveScriptHash(forging);

  console.log("NEXT_PUBLIC_PLATFORM_ADDR=" + addr);
  console.log("NEXT_PUBLIC_PLATFORM_PKH=" + pkh);
  console.log("NEXT_PUBLIC_TLKR_POLICY=" + tlkrPolicy);

  const utxos = await wallet.getUtxos();
  if (utxos.length === 0) {
    throw new Error(
      `Platform wallet (${addr}) has no UTxOs. Fund it with tADA from the Preprod faucet first.`
    );
  }

  const tx = new MeshTxBuilder({ fetcher: provider });
  await tx
    .mint("50000000", tlkrPolicy, stringToHex("tLKR"))
    .mintingScript(forging)
    .changeAddress(addr)
    .selectUtxosFrom(utxos)
    .complete();

  const signed = await wallet.signTx(tx.txHex);
  const txHash = await wallet.submitTx(signed);

  console.log("Minted 50,000,000 tLKR!");
  console.log("tx:", txHash);
  console.log("explorer:", explorerTxUrl(txHash));
  console.log(
    "\nNext: copy NEXT_PUBLIC_PLATFORM_ADDR, NEXT_PUBLIC_PLATFORM_PKH, and NEXT_PUBLIC_TLKR_POLICY into app/.env.local, and send ~5,000,000 tLKR each to Buyer and Investor Lace wallets."
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
