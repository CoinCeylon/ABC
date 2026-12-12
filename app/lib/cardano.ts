// app/lib/cardano.ts : load compiled Aiken scripts and work out their addresses
import {
  BlockfrostProvider,
  applyParamsToScript,
  resolveScriptHash,
  resolveTxHash,
  serializePlutusScript,
  stringToHex,
  type UTxO,
} from "@meshsdk/core";
import { csl } from "@meshsdk/core-csl";
import blueprint from "../../contracts/cardano/plutus.json";
import { errorText, isSpentCoinError } from "./errors";
import { HOLD_MS, coinRef, inputsOf, noteSpent, spentCoins, whileWaiting } from "./pending";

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

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Read from Blockfrost. Null means "not found"; a busy or unreachable server is tried again, then throws. */
async function lookUp<T>(path: string): Promise<T | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await provider.get(path)) as T;
    } catch (e) {
      if (/"status(_code)?":\s*404/.test(errorText(e))) return null;
      if (attempt === 4) throw new Error("Couldn't reach Cardano just now. Nothing was sent. Try again in a moment.");
      await pause(attempt * 1000);
    }
  }
}

/**
 * The coins at an address. Use this, never provider.fetchAddressUTxOs: that one answers "no coins" when the
 * request fails, so a short network problem looked like an empty wallet or an invoice nobody had minted.
 */
export async function utxosAt(address: string, unit?: string): Promise<UTxO[]> {
  type Coin = {
    tx_hash: string;
    output_index: number;
    amount: { unit: string; quantity: string }[];
    data_hash: string | null;
    inline_datum: string | null;
    reference_script_hash: string | null;
  };
  const coins: UTxO[] = [];
  for (let page = 1; ; page++) {
    const list = (await lookUp<Coin[]>(`addresses/${address}/utxos${unit ? `/${unit}` : ""}?page=${page}`)) ?? [];
    for (const c of list) {
      if (c.reference_script_hash) continue; // holds someone's script: not ours to spend
      coins.push({
        input: { txHash: c.tx_hash, outputIndex: c.output_index },
        output: {
          address,
          amount: c.amount,
          dataHash: c.data_hash ?? undefined,
          plutusData: c.inline_datum ?? undefined,
        },
      });
    }
    if (list.length < 100) return coins;
  }
}

/** The transaction that first minted this token, or null if it was never minted. */
export async function mintTxOf(unit: string): Promise<string | null> {
  return (await lookUp<{ initial_mint_tx_hash: string }>(`assets/${unit}`))?.initial_mint_tx_hash ?? null;
}

async function addressesOf(wallet: BrowserWalletLike): Promise<string[]> {
  return [
    ...new Set<string>([
      await wallet.getChangeAddress(),
      ...(await Promise.resolve(wallet.getUsedAddresses()).catch(() => [] as string[])),
    ]),
  ];
}

const coinsAt = async (addrs: string[]): Promise<UTxO[]> =>
  (await Promise.all(addrs.map((a) => utxosAt(a)))).flat();

/** Coins spent by transactions waiting to be confirmed, including ones sent from Lace itself. */
async function notePending(addrs: string[]): Promise<void> {
  type Waiting = { inputs: { tx_hash: string; output_index: number; collateral?: boolean }[] };
  await Promise.all(
    addrs.map(async (addr) => {
      const txs = (await provider.get(`mempool/addresses/${addr}`)) as { tx_hash: string }[];
      for (const { tx_hash } of txs) {
        const { inputs } = (await provider.get(`mempool/${tx_hash}`)) as Waiting;
        noteSpent(inputs.filter((i) => !i.collateral).map((i) => `${i.tx_hash}#${i.output_index}`));
      }
    })
  ).catch(() => undefined); // only an extra check: our own transactions are noted when they are sent
}

/**
 * The wallet's coins as the chain sees them right now. Lace can keep listing coins it already spent
 * for a minute or two, so read the wallet's addresses from Blockfrost instead. If an earlier transaction
 * is still being confirmed, wait for it. Falls back to the wallet's own list.
 */
export async function freshUtxos(wallet: BrowserWalletLike): Promise<UTxO[]> {
  const addrs = await addressesOf(wallet);
  const look = async () => {
    await notePending(addrs); // first, so a transaction confirmed in between isn't missed
    const coins = await coinsAt(addrs);
    const spent = spentCoins();
    return { coins, waiting: coins.some((c) => spent.has(coinRef(c))) };
  };

  let seen = await look();
  if (seen.waiting) {
    await whileWaiting(async () => {
      const giveUp = Date.now() + HOLD_MS;
      while (seen.waiting) {
        if (Date.now() > giveUp) {
          throw new Error("Your last transaction is taking unusually long to be confirmed. Nothing new was sent. Try again in a few minutes.");
        }
        await pause(4000);
        seen = await look();
      }
    });
  }
  return seen.coins.length > 0 ? seen.coins : await wallet.getUtxos();
}

/** What the wallet holds of each token, straight from the chain (Lace itself can lag a minute behind). */
export async function walletBalances(wallet: BrowserWalletLike): Promise<Map<string, number>> {
  const coins = await coinsAt(await addressesOf(wallet));
  const held = new Map<string, number>();
  for (const { unit, quantity } of (coins.length > 0 ? coins : await wallet.getUtxos()).flatMap((u) => u.output.amount)) {
    held.set(unit.toLowerCase(), (held.get(unit.toLowerCase()) ?? 0) + Number(quantity));
  }
  return held;
}

/** Lots in the wallet: invoice id -> number of lot tokens. */
export async function lotsHeld(wallet: BrowserWalletLike): Promise<Map<string, number>> {
  const policy = INVOICE_POLICY.toLowerCase();
  return new Map(
    [...(await walletBalances(wallet))]
      .filter(([unit]) => unit.startsWith(policy))
      .map(([unit, n]) => [unit.slice(policy.length), n])
  );
}

/**
 * Read coins at a contract until they are as the app expects, for up to 90 seconds. Someone else's
 * transaction may still be being confirmed. Returns the last reading either way; the caller checks it.
 */
export async function settledCoins(
  read: () => Promise<UTxO[]>,
  asExpected: (coins: UTxO[]) => boolean
): Promise<UTxO[]> {
  const look = async () => {
    const spent = spentCoins();
    return (await read()).filter((c) => !spent.has(coinRef(c)));
  };
  let coins = await look();
  if (asExpected(coins)) return coins;
  return whileWaiting(async () => {
    for (const end = Date.now() + 90_000; Date.now() < end && !asExpected(coins); ) {
      await pause(4000);
      coins = await look();
    }
    return coins;
  });
}

const isOnChain = async (txHash: string) =>
  (await provider.fetchUTxOs(txHash).catch(() => [] as UTxO[])).length > 0;

const isPending = (txHash: string) =>
  provider.get(`mempool/${txHash}`).then(() => true, () => false);

let lastTx: { txHash: string; wallet: BrowserWalletLike } | null = null;

/** Send a signed transaction and remember the coins it spends. */
export async function submit(
  wallet: BrowserWalletLike & { submitTx(tx: string): Promise<string> },
  signedTx: string
): Promise<string> {
  let txHash: string;
  try {
    txHash = await wallet.submitTx(signedTx);
  } catch (e) {
    // "All inputs are spent" can also mean that this same transaction already went through
    const own = resolveTxHash(signedTx);
    if (!isSpentCoinError(errorText(e)) || !((await isOnChain(own)) || (await isPending(own)))) throw e;
    txHash = own;
  }
  noteSpent(inputsOf(signedTx));
  lastTx = { txHash, wallet };
  return txHash;
}

/** Wait until the last transaction sent from this page is confirmed and the wallet's balance shows it.
 *  False if that takes too long. */
export async function lastTxConfirmed(): Promise<boolean> {
  if (!lastTx) return false;
  const { txHash, wallet } = lastTx;
  const spent = new Set<string>();
  for (const end = Date.now() + HOLD_MS; Date.now() < end; ) {
    if (await isOnChain(txHash)) {
      spentCoins().forEach((ref) => spent.add(ref));
      // Blockfrost updates the address a few seconds after the transaction itself
      const coins = await addressesOf(wallet).then(coinsAt).catch(() => null);
      if (coins && !coins.some((c) => spent.has(coinRef(c)))) return true;
    }
    await pause(4000);
  }
  return false;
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
  const gone = spentCoins();
  let tries = 0;
  for (;;) {
    try {
      return await build((u) => !gone.has(coinRef(u)));
    } catch (e) {
      const text = errorText(e);
      const named = [...text.matchAll(/missing from UTxO set\): ([0-9a-f]{64}#\d+)/g)].map((m) => m[1]);
      const before = gone.size;
      named.forEach((ref) => gone.add(ref));
      if (gone.size === before || ++tries > 20) throw e; // some other problem
    }
  }
}

/**
 * How to pick coins for a transaction with this many outputs. Every output must carry a little tADA. Mesh sets
 * aside a flat 5 tADA for all of them, so a wallet full of small coins could fail with plenty of tADA in it.
 */
export const picking = (outputs: number) =>
  ["experimental", String(4_000_000 + outputs * 1_600_000)] as const;

/** Say exactly what is missing, before the wallet is asked to sign anything. */
export function assertEnoughTlkr(coins: UTxO[], needed: number): void {
  const has = coins
    .flatMap((u) => u.output.amount)
    .filter((a) => a.unit === TLKR)
    .reduce((t, a) => t + Number(a.quantity), 0);
  if (has < needed) {
    throw new Error(
      `This needs ${needed.toLocaleString("en-US")} tLKR, but the connected wallet has ${has.toLocaleString("en-US")}. Nothing was sent.`
    );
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
