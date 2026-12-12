// An invoice is sold as equal lots, so many investors can fund one invoice.
// One Cardano token = one lot. LOTS must match lots_per_invoice in contracts/cardano/lib/types.ak.
import { daysUntil, RATES, returnPa, split, type Grade } from "./pricing";
import type { InvoiceRecord, Offer } from "./types";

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
/** Lots still in the market contract from the first sale: not bought, and not taken back by the supplier. */
export const lotsUnsold = (inv: InvoiceRecord) =>
  ["LISTED", "REPAID"].includes(inv.status) ? LOTS - lotsSold(inv) - (inv.lotsKept ?? 0) : 0;
export const lotsCollected = (inv: InvoiceRecord) => sum(inv.collections);

export function cashReceived(inv: InvoiceRecord): number {
  if (isLotInvoice(inv)) return splitLots(inv.price, lotsSold(inv)).toSupplier;
  return ["FUNDED", "REPAID", "CLOSED"].includes(inv.status) ? split(inv.price).toSupplier : 0;
}

/** What one lot is worth on a day: it climbs in a straight line to its full value on the due date. */
export function fairLot(inv: { faceValue: number; grade: Grade; dueDate: string }, at = new Date()): number {
  const days = Math.max(0, daysUntil(inv.dueDate, at));
  return Math.floor(lotFace(inv) * (1 - (RATES[inv.grade] * days) / 365));
}

/** Yearly return for someone who pays this price for a lot today and holds it to the due date. */
export function returnAt(inv: { faceValue: number; dueDate: string }, price: number, at = new Date()): number {
  return returnPa(lotFace(inv), price, Math.max(1, daysUntil(inv.dueDate, at)));
}

const isBy = (addr: string | null) => (e: { addr: string }) => !addr || e.addr === addr;

/**
 * Where one investor stands on an invoice (everyone together when addr is null):
 * lots still owned (in the wallet or offered for sale), lots collected, money still in, profit so far.
 */
export function position(inv: InvoiceRecord, addr: string | null) {
  const bought = sum(inv.purchases?.filter(isBy(addr)));
  const kept = !addr || addr === inv.supplierAddr ? inv.lotsKept ?? 0 : 0;
  const resales = addr ? inv.trades ?? [] : []; // between investors, these cancel out
  const got = resales.filter((t) => t.to === addr);
  const gave = resales.filter((t) => t.from === addr);
  const collected = sum(inv.collections?.filter(isBy(addr)));

  const lotsIn = bought + kept + sum(got);
  const cost = (bought + kept) * lotPrice(inv) + got.reduce((t, x) => t + x.lots * x.price, 0);
  const perLot = lotsIn ? cost / lotsIn : 0; // average price paid
  const received =
    collected * lotFace(inv) + gave.reduce((t, x) => t + x.lots * split(x.price).toSupplier, 0);
  const owned = Math.max(0, lotsIn - sum(gave) - collected);
  return {
    owned,
    offered: sum(inv.offers?.filter(isBy(addr))),
    collected,
    sold: sum(gave),
    perLot: Math.round(perLot),
    invested: Math.round(perLot * owned),
    profit: Math.round(received - perLot * (collected + sum(gave))),
  };
}

/** Why a lot can't be offered at this price, or null when it can. */
export function offerProblem(
  inv: { faceValue: number; price: number; supplierAddr: string },
  price: number,
  seller: string
): string | null {
  const most = lotFace(inv);
  if (!Number.isInteger(price) || price < 1) return "The price must be a whole number above 0";
  if (price > most) return `A lot pays out ${most.toLocaleString("en-US")} tLKR, so nobody would pay more than that`;
  // the contract can't tell these apart from the supplier's own unsold lots
  if (seller === inv.supplierAddr && price === lotPrice(inv)) {
    return `This wallet is also the supplier, whose unsold lots use exactly ${price.toLocaleString("en-US")} tLKR. Pick any other price, even 1 tLKR more or less`;
  }
  return null;
}

/** The price the sell form starts with: fair value, or 1 tLKR more if this seller can't use that one. */
export function suggestedPrice(inv: Parameters<typeof fairLot>[0] & Parameters<typeof offerProblem>[0], seller: string): number {
  const fair = fairLot(inv);
  return offerProblem(inv, fair, seller) ? fair + 1 : fair;
}

// What the screens report after a wallet transaction succeeds.
export type InvoiceEvent =
  | { event: "BOUGHT"; tx: string; lots: number; addr: string }
  | { event: "SALE_CLOSED"; tx: string } // supplier took the unsold lots back
  | { event: "OFFERED"; tx: string; lots: number; price: number; addr: string } // investor puts lots up for sale
  | { event: "OFFER_WITHDRAWN"; tx: string; price: number; addr: string }
  | { event: "RESOLD"; tx: string; lots: number; price: number; from: string; addr: string } // addr = new owner
  | { event: "REPAID"; tx: string }
  | { event: "COLLECTED"; tx: string; lots: number; addr: string };

/** The record after this event. Throws when the invoice isn't at that step, so no step can be skipped. */
export function applyEvent(inv: InvoiceRecord, e: InvoiceEvent): Partial<InvoiceRecord> {
  if (!isLotInvoice(inv)) throw new Error("This invoice was listed before lots existed");
  if (typeof e.tx !== "string" || !e.tx) throw new Error("tx is required");
  const seen = [inv.closeTx, inv.repayTx, ...(inv.purchases ?? []).map((p) => p.tx), ...(inv.collections ?? []).map((c) => c.tx), ...(inv.trades ?? []).map((t) => t.tx), ...(inv.offerTxs ?? [])];
  if (seen.includes(e.tx)) throw new Error("This transaction is already recorded");
  const at = (...allowed: InvoiceRecord["status"][]) => {
    if (!allowed.includes(inv.status)) throw new Error(`Invoice is ${inv.status}, expected ${allowed.join(" or ")}`);
  };
  const offers = inv.offers ?? [];
  const offerAt = (addr: string, price: number): Offer => {
    const found = offers.find((o) => o.addr === addr && o.price === price);
    if (!found) throw new Error("No open offer from this seller at this price");
    return found;
  };
  // the same offers with this one changed, dropped when it has no lots left
  const withLots = (offer: Offer, lots: number) =>
    offers.flatMap((o) => (o !== offer ? [o] : lots > 0 ? [{ ...o, lots }] : []));
  const entry = (max: number) => {
    const { lots, addr } = e as { lots: number; addr: string };
    if (!Number.isInteger(lots) || lots < 1 || lots > max) throw new Error(`lots must be 1-${max}`);
    if (typeof addr !== "string" || !addr) throw new Error("addr is required");
    return { tx: e.tx, lots, addr };
  };

  switch (e.event) {
    case "BOUGHT": {
      // REPAID: a purchase already being signed when the buyer repaid is real, so it must still be recorded
      at("LISTED", "REPAID");
      const purchases = [...(inv.purchases ?? []), entry(lotsUnsold(inv))];
      if (inv.status === "REPAID") return { purchases };
      return { purchases, status: sum(purchases) === LOTS ? "FUNDED" : "LISTED" };
    }
    case "SALE_CLOSED":
      at("LISTED", "REPAID");
      if (lotsUnsold(inv) < 1) throw new Error("There are no unsold lots to take back");
      return {
        status: inv.status === "REPAID" ? "REPAID" : "FUNDED",
        closeTx: e.tx,
        lotsKept: lotsUnsold(inv),
      };
    case "OFFERED": {
      at("LISTED", "FUNDED");
      const { owned, offered } = position(inv, e.addr);
      const { lots, addr } = entry(owned - offered);
      const problem = offerProblem(inv, e.price, addr);
      if (problem) throw new Error(problem);
      const open = offers.find((o) => o.addr === addr && o.price === e.price);
      return {
        offers: open ? withLots(open, open.lots + lots) : [...offers, { addr, lots, price: e.price }],
        offerTxs: [...(inv.offerTxs ?? []), e.tx],
      };
    }
    case "OFFER_WITHDRAWN":
      at("LISTED", "FUNDED", "REPAID");
      return { offers: withLots(offerAt(e.addr, e.price), 0), offerTxs: [...(inv.offerTxs ?? []), e.tx] };
    case "RESOLD": {
      at("LISTED", "FUNDED");
      const offer = offerAt(e.from, e.price);
      const { lots, addr } = entry(offer.lots);
      const trade = { tx: e.tx, lots, price: e.price, from: e.from, to: addr, at: new Date().toISOString() };
      return { offers: withLots(offer, offer.lots - lots), trades: [...(inv.trades ?? []), trade] };
    }
    case "REPAID": // unsold lots stop selling, and the supplier takes them back
      at("LISTED", "FUNDED");
      return { status: "REPAID", repayTx: e.tx };
    case "COLLECTED": {
      at("REPAID");
      const collections = [...(inv.collections ?? []), entry(LOTS - lotsCollected(inv))];
      return { collections, status: sum(collections) === LOTS ? "CLOSED" : "REPAID" };
    }
    default:
      throw new Error("unknown event");
  }
}
