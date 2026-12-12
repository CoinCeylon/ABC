// scripts/test-lots.ts : offline checks of the lot rules (no network, no wallet)
// Run from the repo root: app/node_modules/.bin/tsx scripts/test-lots.ts
import { applyEvent, cashReceived, fairLot, lotsSold, lotsUnsold, LOTS, position, splitLots, suggestedPrice, type InvoiceEvent } from "../app/lib/lots";
import type { InvoiceRecord } from "../app/lib/types";

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? "  ok  " : "  FAIL"} ${name}`); if (!ok) failed++; };
const base = { status: "LISTED", lots: LOTS, price: 970_410, faceValue: 1_000_000, grade: "A", dueDate: "2027-03-12", supplierAddr: "sup" } as InvoiceRecord;
const run = (start: InvoiceRecord, ...events: InvoiceEvent[]) => events.reduce((i, e) => ({ ...i, ...applyEvent(i, e) }), start);
const refuses = (inv: InvoiceRecord, e: unknown) => { try { applyEvent(inv, e as InvoiceEvent); return false; } catch { return true; } };
const buy = (tx: string, lots: number): InvoiceEvent => ({ event: "BOUGHT", tx, lots, addr: "a" });
const collect = (tx: string, lots: number): InvoiceEvent => ({ event: "COLLECTED", tx, lots, addr: "a" });

const part = run(base, buy("t1", 3), buy("t2", 3));
check("6 of 10 sold: still on the market", part.status === "LISTED" && lotsSold(part) === 6);
check("buying more lots than are left is refused", refuses(part, buy("t3", 5)));
check("the same transaction can't be recorded twice", refuses(part, buy("t1", 1)));
check("zero, part and negative lots are refused", [0, 1.5, -1].every((n) => refuses(part, buy("x", n))));
const early = run(part, { event: "REPAID", tx: "r" });
check("the buyer can repay with 4 lots unsold", early.status === "REPAID" && lotsUnsold(early) === 4);
check("the supplier then takes the 4 back, once", (() => {
  const b = run(early, { event: "SALE_CLOSED", tx: "s" });
  return b.status === "REPAID" && b.lotsKept === 4 && lotsUnsold(b) === 0 && refuses(b, { event: "SALE_CLOSED", tx: "s2" }) && refuses(b, buy("late", 1));
})());
check("investors can collect before the supplier takes lots back", run(early, collect("c1", 6)).status === "REPAID");
check("all collected after an early repayment: closed", run(early, collect("c1", 6), { event: "SALE_CLOSED", tx: "s" }, collect("c2", 4)).status === "CLOSED");
check("a purchase signed just before repayment is still recorded", lotsUnsold(run(early, buy("late", 1))) === 3 && refuses(early, buy("late", 5)));
check("repaying twice is refused", refuses(early, { event: "REPAID", tx: "r2" }));
check("collecting before repayment is refused", refuses(part, collect("c", 1)));
check("an unknown event is refused", refuses(part, { event: "CLOSED", tx: "z" }) && refuses(part, {}));
const full = run(part, buy("t3", 4));
check("10 of 10 sold: funded", full.status === "FUNDED");
check("supplier got 99% of every lot", cashReceived(full) === splitLots(970_410, 10).toSupplier);
const kept = run(part, { event: "SALE_CLOSED", tx: "s" });
check("closing the sale keeps the 4 unsold lots", kept.status === "FUNDED" && kept.lotsKept === 4);
const repaid = run(kept, { event: "REPAID", tx: "r" });
const some = run(repaid, collect("c1", 6));
check("6 of 10 collected: not closed yet", some.status === "REPAID");
check("collecting more than is left is refused", refuses(some, collect("c2", 5)));
check("all collected: closed", run(some, collect("c2", 4)).status === "CLOSED");
check("an invoice from before lots is refused", refuses({ ...base, lots: undefined }, buy("t", 1)));
const one = splitLots(970_410, 1);
check("fee and supplier share add up to the lot price", one.toPlatform === 970 && one.toSupplier === 96_071);

// Trading between investors: ann holds 3, ben 5, the supplier keeps 2
const offer = (tx: string, lots: number, price: number, addr = "ann"): InvoiceEvent => ({ event: "OFFERED", tx, lots, price, addr });
const resale = (tx: string, lots: number, price: number, from: string, addr: string): InvoiceEvent => ({ event: "RESOLD", tx, lots, price, from, addr });
const held = run(base,
  { event: "BOUGHT", tx: "b1", lots: 3, addr: "ann" }, { event: "BOUGHT", tx: "b2", lots: 5, addr: "ben" }, { event: "SALE_CLOSED", tx: "b3" });
check("offering more lots than you own is refused", refuses(held, offer("o", 4, 98_000)));
check("offering lots you never had is refused", refuses(held, offer("o", 1, 98_000, "eve")));
check("a price above the payout, zero or part-rupee is refused", [100_001, 0, 98_000.5].every((p) => refuses(held, offer("o", 1, p))));
check("the supplier can't resell at the first sale price", refuses(held, offer("o", 1, 97_041, "sup")) && !refuses(held, offer("o", 1, 98_000, "sup")));
const dayOne = { ...base, dueDate: new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10) };
dayOne.price = fairLot(dayOne) * LOTS;
check("the sell form never suggests a refused price", suggestedPrice(dayOne, "ann") === fairLot(dayOne) && suggestedPrice(dayOne, "sup") === fairLot(dayOne) + 1);
const open = run(held, offer("o1", 2, 98_000));
check("lots already offered can't be offered twice", refuses(open, offer("o2", 2, 99_000)) && !refuses(open, offer("o2", 1, 99_000)));
check("buying at another price or from another seller is refused", refuses(open, resale("r", 1, 97_000, "ann", "ben")) && refuses(open, resale("r", 1, 98_000, "ben", "cat")));
check("buying more than is offered is refused", refuses(open, resale("r", 3, 98_000, "ann", "ben")));
const resold = run(open, resale("r1", 1, 98_000, "ann", "ben"));
check("a resale moves the lot", position(resold, "ann").owned === 2 && position(resold, "ben").owned === 6 && resold.offers?.[0].lots === 1);
check("seller's profit is after the 1% fee", position(resold, "ann").profit === 98_000 - 980 - 97_041);
const back = run(resold, { event: "OFFER_WITHDRAWN", tx: "w1", price: 98_000, addr: "ann" });
check("a withdrawn offer is gone and the lots stay mine", back.offers?.length === 0 && position(back, "ann").owned === 2);
const paid = run(resold, { event: "REPAID", tx: "p1" });
check("no new offers or resales after repayment, only taking back", refuses(paid, offer("o3", 1, 99_000)) && refuses(paid, resale("r2", 1, 98_000, "ann", "ben")) && !refuses(paid, { event: "OFFER_WITHDRAWN", tx: "w", price: 98_000, addr: "ann" }));
const end = run(paid, { event: "COLLECTED", tx: "c1", lots: 2, addr: "ann" }, { event: "COLLECTED", tx: "c2", lots: 6, addr: "ben" }, { event: "COLLECTED", tx: "c3", lots: 2, addr: "sup" });
check("ben's profit counts both prices he paid", position(end, "ben").profit === 600_000 - 5 * 97_041 - 98_000);
check("everything collected: closed, nobody owns a lot", end.status === "CLOSED" && position(end, null).owned === 0);
check("fair value starts at the sale price and ends at the payout", fairLot(base, new Date("2026-12-12")) === 97_041 && fairLot(base, new Date("2027-03-12")) === 100_000 && fairLot(base, new Date("2027-05-01")) === 100_000);

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll lot checks passed");
process.exitCode = failed ? 1 : 0;
