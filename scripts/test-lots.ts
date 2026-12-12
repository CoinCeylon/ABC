// scripts/test-lots.ts : offline checks of the lot rules (no network, no wallet)
// Run from the repo root: app/node_modules/.bin/tsx scripts/test-lots.ts
import { applyEvent, cashReceived, lotsSold, LOTS, splitLots, type InvoiceEvent } from "../app/lib/lots";
import type { InvoiceRecord } from "../app/lib/types";

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? "  ok  " : "  FAIL"} ${name}`); if (!ok) failed++; };
const base = { status: "LISTED", lots: LOTS, price: 970_410, faceValue: 1_000_000 } as InvoiceRecord;
const run = (start: InvoiceRecord, ...events: InvoiceEvent[]) => events.reduce((i, e) => ({ ...i, ...applyEvent(i, e) }), start);
const refuses = (inv: InvoiceRecord, e: unknown) => { try { applyEvent(inv, e as InvoiceEvent); return false; } catch { return true; } };
const buy = (tx: string, lots: number): InvoiceEvent => ({ event: "BOUGHT", tx, lots, addr: "a" });
const collect = (tx: string, lots: number): InvoiceEvent => ({ event: "COLLECTED", tx, lots, addr: "a" });

const part = run(base, buy("t1", 3), buy("t2", 3));
check("6 of 10 sold: still on the market", part.status === "LISTED" && lotsSold(part) === 6);
check("buying more lots than are left is refused", refuses(part, buy("t3", 5)));
check("the same transaction can't be recorded twice", refuses(part, buy("t1", 1)));
check("zero, part and negative lots are refused", [0, 1.5, -1].every((n) => refuses(part, buy("x", n))));
check("repaying before funding ends is refused", refuses(part, { event: "REPAID", tx: "r" }));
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

console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll lot checks passed");
process.exitCode = failed ? 1 : 0;
