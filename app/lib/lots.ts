// An invoice is sold as equal lots, so many investors can fund one invoice.
// One Cardano token = one lot. LOTS must match lots_per_invoice in contracts/cardano/lib/types.ak.
import { split } from "./pricing";
import type { InvoiceRecord } from "./types";

export const LOTS = 10;

export const lotPrice = (inv: { price: number }) => inv.price / LOTS;
export const lotFace = (inv: { faceValue: number }) => inv.faceValue / LOTS;
export const lotWord = (n: number) => `${n} ${n === 1 ? "lot" : "lots"}`;

// What the Buy transaction pays out for this many lots (must match market.ak: 1% of each lot).
export function splitLots(price: number, lots: number) {
  const one = split(price / LOTS);
  return { toSupplier: one.toSupplier * lots, toPlatform: one.toPlatform * lots };
}

// Invoices listed before lots existed have no `lots`: they were sold whole, as one token.
export const isLotInvoice = (inv: InvoiceRecord) => inv.lots === LOTS;

const sum = (list: { lots: number }[] = []) => list.reduce((t, x) => t + x.lots, 0);
export const lotsSold = (inv: InvoiceRecord) => sum(inv.purchases);
export const lotsCollected = (inv: InvoiceRecord) => sum(inv.collections);

export function cashReceived(inv: InvoiceRecord): number {
  if (isLotInvoice(inv)) return splitLots(inv.price, lotsSold(inv)).toSupplier;
  return ["FUNDED", "REPAID", "CLOSED"].includes(inv.status) ? split(inv.price).toSupplier : 0;
}

// What the screens report after a wallet transaction succeeds.
export type InvoiceEvent =
  | { event: "BOUGHT"; tx: string; lots: number; addr: string }
  | { event: "SALE_CLOSED"; tx: string } // supplier took the unsold lots back
  | { event: "REPAID"; tx: string }
  | { event: "COLLECTED"; tx: string; lots: number; addr: string };

/** The record after this event. Throws when the invoice isn't at that step, so no step can be skipped. */
export function applyEvent(inv: InvoiceRecord, e: InvoiceEvent): Partial<InvoiceRecord> {
  if (!isLotInvoice(inv)) throw new Error("This invoice was listed before lots existed");
  if (typeof e.tx !== "string" || !e.tx) throw new Error("tx is required");
  const seen = [inv.closeTx, inv.repayTx, ...(inv.purchases ?? []).map((p) => p.tx), ...(inv.collections ?? []).map((c) => c.tx)];
  if (seen.includes(e.tx)) throw new Error("This transaction is already recorded");
  const at = (status: InvoiceRecord["status"]) => {
    if (inv.status !== status) throw new Error(`Invoice is ${inv.status}, expected ${status}`);
  };
  const entry = (max: number) => {
    const { lots, addr } = e as { lots: number; addr: string };
    if (!Number.isInteger(lots) || lots < 1 || lots > max) throw new Error(`lots must be 1-${max}`);
    if (typeof addr !== "string" || !addr) throw new Error("addr is required");
    return { tx: e.tx, lots, addr };
  };

  switch (e.event) {
    case "BOUGHT": {
      at("LISTED");
      const purchases = [...(inv.purchases ?? []), entry(LOTS - lotsSold(inv))];
      return { purchases, status: sum(purchases) === LOTS ? "FUNDED" : "LISTED" };
    }
    case "SALE_CLOSED":
      at("LISTED");
      return { status: "FUNDED", closeTx: e.tx, lotsKept: LOTS - lotsSold(inv) };
    case "REPAID":
      at("FUNDED");
      return { status: "REPAID", repayTx: e.tx };
    case "COLLECTED": {
      at("REPAID");
      const collections = [...(inv.collections ?? []), entry(LOTS - lotsCollected(inv))];
      return { collections, status: sum(collections) === LOTS ? "CLOSED" : "REPAID" };
    }
    default:
      throw new Error("event must be BOUGHT, SALE_CLOSED, REPAID or COLLECTED");
  }
}
