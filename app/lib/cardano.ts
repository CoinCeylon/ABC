// app/lib/cardano.ts : load compiled Aiken scripts and work out their addresses
import {
  BlockfrostProvider,
  applyParamsToScript,
  resolveScriptHash,
  serializePlutusScript,
  stringToHex,
  type UTxO,
} from "@meshsdk/core";
import { csl } from "@meshsdk/core-csl";
import blueprint from "../../contracts/cardano/plutus.json";

const DUMMY_56_HEX = "0".repeat(56);

function isValidHex56(v: string | undefined): v is string {
  return typeof v === "string" && /^[0-9a-fA-F]{56}$/.test(v);
}

export const BLOCKFROST_KEY = process.env.NEXT_PUBLIC_BLOCKFROST_KEY ?? "";

export const provider = new BlockfrostProvider(
  BLOCKFROST_KEY || "preprod_unconfigured_placeholder"
);

type BlueprintValidator = { title: string; compiledCode: string };

const raw = (title: string): string => {
  const found = (blueprint.validators as BlueprintValidator[]).find(
    (v) => v.title === title
  );
  if (!found) {
    throw new Error(`Validator "${title}" not found in contracts/cardano/plutus.json`);
  }
  return found.compiledCode;
};

const rawPlatformPkh = process.env.NEXT_PUBLIC_PLATFORM_PKH;
const rawTlkrPolicy = process.env.NEXT_PUBLIC_TLKR_POLICY;

export const PLATFORM_PKH = isValidHex56(rawPlatformPkh)
  ? rawPlatformPkh
  : DUMMY_56_HEX;
export const PLATFORM_ADDR = process.env.NEXT_PUBLIC_PLATFORM_ADDR ?? "";
export const TLKR_POLICY = isValidHex56(rawTlkrPolicy)
  ? rawTlkrPolicy
  : DUMMY_56_HEX;
export const TLKR_NAME = stringToHex("tLKR");
export const TLKR = TLKR_POLICY + TLKR_NAME; // "unit" of tLKR

export function isCardanoConfigured(): boolean {
  return (
    Boolean(BLOCKFROST_KEY) &&
    isValidHex56(rawPlatformPkh) &&
    Boolean(PLATFORM_ADDR) &&
    isValidHex56(rawTlkrPolicy)
  );
}

export function assertCardanoConfigured(): void {
  if (!isCardanoConfigured()) {
    throw new Error(
      "Cardano Preprod env vars are not configured yet. Copy .env.example to app/.env.local and fill in Blockfrost key, platform PKH/address, and tLKR policy."
    );
  }
}

export function explorerTxUrl(txHash: string): string {
  return `https://preprod.cardanoscan.io/transaction/${txHash}`;
}

export function explorerAddressUrl(address: string): string {
  return `https://preprod.cardanoscan.io/address/${address}`;
}

let cachedPlutusV3CostModel: number[] | null = null;

async function getPlutusV3CostModel(): Promise<number[]> {
  if (cachedPlutusV3CostModel) return cachedPlutusV3CostModel;
  const params = (await provider.get("epochs/latest/parameters")) as {
    cost_models_raw?: { PlutusV3?: number[] };
  };
  const v3 = params?.cost_models_raw?.PlutusV3;
  if (!Array.isArray(v3) || v3.length === 0) {
    throw new Error("Could not fetch PlutusV3 cost model from Blockfrost");
  }
  cachedPlutusV3CostModel = v3;
  return v3;
}

/**
 * Recompute Conway script_data_hash using Preprod's live PlutusV3 cost model
 * (Preprod upgraded to 350 PlutusV3 cost-model entries, newer than Mesh 1.8.14's built-in table).
 */
export async function fixScriptDataHash(txHex: string): Promise<string> {
  const cslTx = csl.Transaction.from_hex(txHex);
  const ws = cslTx.witness_set();
  const redeemers = ws.redeemers();
  if (!redeemers) return txHex;

  const v3 = await getPlutusV3CostModel();
  const cm = csl.CostModel.new();
  v3.forEach((val, idx) => cm.set(idx, csl.Int.from_str(String(val))));
  const cms = csl.Costmdls.new();
  cms.insert(csl.Language.new_plutus_v3(), cm);

  const body = cslTx.body();
  const hash = csl.hash_script_data(redeemers, cms, ws.plutus_data());
  body.set_script_data_hash(hash);
  return csl.Transaction.new(body, ws, cslTx.auxiliary_data()).to_hex();
}

type BrowserWalletLike = {
  getCollateral(): UTxO[] | Promise<UTxO[]>;
  getUtxos(): UTxO[] | Promise<UTxO[]>;
  getChangeAddress(): string | Promise<string>;
  getUsedAddresses(): string[] | Promise<string[]>;
};

/**
 * The wallet's coins as the chain sees them right now. Lace can keep listing coins it already spent
 * for a minute or two after a transaction, which makes the next transaction fail with "All inputs are
 * spent", so read the wallet's addresses from Blockfrost instead. Falls back to the wallet's own list.
 */
export async function freshUtxos(wallet: BrowserWalletLike): Promise<UTxO[]> {
  const addrs = new Set<string>([
    await wallet.getChangeAddress(),
    ...(await Promise.resolve(wallet.getUsedAddresses()).catch(() => [] as string[])),
  ]);
  const lists = await Promise.all(
    [...addrs].map((a) => provider.fetchAddressUTxOs(a).catch(() => [] as UTxO[]))
  );
  const all = lists.flat();
  return all.length > 0 ? all : await wallet.getUtxos();
}

/**
 * Collateral for a script transaction. Uses the wallet's own collateral setting when it has one;
 * otherwise (some Lace versions have no Collateral setting) picks the smallest ADA-only UTxO of at
 * least 5 tADA from the wallet. Collateral is only taken if a script fails, which our validators
 * are checked against before submitting.
 */
export async function pickCollateral(wallet: BrowserWalletLike): Promise<UTxO> {
  const set = await Promise.resolve()
    .then(() => wallet.getCollateral())
    .catch(() => [] as UTxO[]);
  if (set[0]) return set[0];
  const adaOnly = (await freshUtxos(wallet))
    .filter((u) => u.output.amount.length === 1 && u.output.amount[0].unit === "lovelace")
    .filter((u) => BigInt(u.output.amount[0].quantity) >= 5_000_000n)
    .sort((a, b) => (BigInt(a.output.amount[0].quantity) < BigInt(b.output.amount[0].quantity) ? -1 : 1));
  if (adaOnly[0]) return adaOnly[0];
  throw new Error(
    "No collateral: the wallet needs a UTxO holding only tADA (5 tADA or more). Send 5 tADA to yourself in Lace, then try again."
  );
}

/**
 * Build a transaction, and rebuild it without any coin that turns out to be gone. When several
 * investors buy or collect at the same moment, Blockfrost can still list a coin someone else has just
 * taken; checking the transaction names that coin, so leave it out and pick another.
 * `build` must ignore every coin that `usable` turns down.
 */
export async function buildSkippingSpent(
  build: (usable: (u: UTxO) => boolean) => Promise<string>
): Promise<string> {
  const gone = new Set<string>();
  for (;;) {
    try {
      return await build((u) => !gone.has(`${u.input.txHash}#${u.input.outputIndex}`));
    } catch (e) {
      const text = e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);
      const named = [...text.matchAll(/missing from UTxO set\): ([0-9a-f]{64}#\d+)/g)].map((m) => m[1]);
      const before = gone.size;
      named.forEach((ref) => gone.add(ref));
      if (gone.size === before || gone.size > 20) throw e; // some other problem
    }
  }
}

export function nonCollateralUtxos(utxos: UTxO[], col: UTxO): UTxO[] {
  const filtered = utxos.filter(
    (u) =>
      !(
        u.input.txHash === col.input.txHash &&
        u.input.outputIndex === col.input.outputIndex
      )
  );
  return filtered.length > 0 ? filtered : utxos;
}

// Apply the validator parameters, then hash / address them (Plutus V3)
export const nftCode = applyParamsToScript(raw("invoice_nft.invoice_nft.mint"), [
  PLATFORM_PKH,
]);
export const INVOICE_POLICY = resolveScriptHash(nftCode, "V3");

export const marketCode = applyParamsToScript(raw("market.market.spend"), [
  PLATFORM_PKH,
  TLKR_POLICY,
  TLKR_NAME,
]);
export const MARKET_ADDR = serializePlutusScript(
  { code: marketCode, version: "V3" },
  undefined,
  0
).address;

export const repayCode = applyParamsToScript(raw("repay.repay.spend"), [
  INVOICE_POLICY,
]);
export const REPAY_ADDR = serializePlutusScript(
  { code: repayCode, version: "V3" },
  undefined,
  0
).address;
