// app/lib/pending.ts : remembers coins that transactions still being confirmed have already spent.
//
// A transaction takes about a minute to be confirmed. Until then Blockfrost and Lace still list the coins it
// spent, so a second transaction built from them fails with "All inputs are spent". We note the coins each
// of our transactions spends, and freshUtxos (cardano.ts) waits until they have left the list.
import type { UTxO } from "@meshsdk/core";
import { csl } from "@meshsdk/core-csl";

const KEY = "abc-spent-coins";
export const HOLD_MS = 5 * 60_000; // a transaction not confirmed by then is taken as lost

type Spent = Record<string, number>; // "txHash#index" -> when we learned that it was spent

export const coinRef = (u: UTxO) => `${u.input.txHash}#${u.input.outputIndex}`;

let memory: Spent = {};

function read(): Spent {
  let all = memory;
  if (typeof window !== "undefined") {
    // shared by every tab of this browser, and kept when the page reloads
    try {
      all = { ...memory, ...(JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Spent) };
    } catch {
      /* storage is off or unreadable: this tab's memory still works */
    }
  }
  const now = Date.now();
  return Object.fromEntries(Object.entries(all).filter(([, at]) => now - at < HOLD_MS));
}

export function noteSpent(refs: string[]): void {
  if (refs.length === 0) return;
  const next = read();
  for (const ref of refs) next[ref] ??= Date.now(); // keep the first time, so the wait always ends
  memory = next;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* as above */
  }
}

export const spentCoins = (): Set<string> => new Set(Object.keys(read()));

/** The coins a transaction spends, as "txHash#index". */
export function inputsOf(txHex: string): string[] {
  const inputs = csl.Transaction.from_hex(txHex).body().inputs();
  return Array.from({ length: inputs.len() }, (_, i) => {
    const input = inputs.get(i);
    return `${input.transaction_id().to_hex()}#${input.index()}`;
  });
}

// The toast area shows a notice while something is waiting for an earlier transaction
let waiters = 0;
const listeners = new Set<(waiting: boolean) => void>();

export function onWaiting(listener: (waiting: boolean) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export async function whileWaiting<T>(work: () => Promise<T>): Promise<T> {
  waiters++;
  listeners.forEach((l) => l(true));
  try {
    return await work();
  } finally {
    waiters--;
    if (waiters === 0) listeners.forEach((l) => l(false));
  }
}
