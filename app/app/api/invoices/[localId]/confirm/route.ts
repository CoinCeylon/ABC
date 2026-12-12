// POST /api/invoices/:localId/confirm   THE BRIDGE: Midnight first, Cardano second.
//   1. midnight-service runs confirmInvoice (zero-knowledge proof).
//      Duplicate invoice -> REJECTED "Invoice already registered".
//   2. Double-check the public Midnight registry.
//   3. Only then mint the invoice's lot tokens on Cardano and list them (Person A's mintAndList).
// Body (optional): { showBuyer: true } if the buyer lets investors see its company name. The name is only
// ever shown in the app; it never goes to Midnight or Cardano.
// Returns the updated InvoiceRecord. If minting fails, the invoice stays CONFIRMED and this
// endpoint can be called again to retry the Cardano step only.
import { NextResponse } from "next/server";
import { confirmOnMidnight, midnightStatus } from "../../../../../lib/midnightClient";
import { isLotInvoice, lotPrice } from "../../../../../lib/lots";
import { mintAndList } from "../../../../../lib/mintAndList";
import { plainError } from "../../../../../lib/errors";
import { getInvoice, updateInvoice } from "../../../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The rules in invoice.compact. Only these mean the invoice itself is refused; anything else (a slow proof
// server, a lost connection) is temporary, and the buyer can try again.
const REFUSALS = [
  "Invoice already registered",
  "Buyer is not approved",
  "This invoice is not addressed to this buyer",
  "Amount must be positive",
  "Due date is more than 120 days away",
];

// Invoices being confirmed right now. Without this, a second click after reloading the page would be
// refused by Midnight as a duplicate and mark a good invoice REJECTED.
const confirming = new Set<string>();

type Ctx = { params: Promise<{ localId: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const { localId } = await params;
  if (confirming.has(localId)) {
    return NextResponse.json({ error: "This invoice is already being confirmed. It takes a minute or two." }, { status: 409 });
  }
  confirming.add(localId);
  try {
    return await confirm(req, localId);
  } finally {
    confirming.delete(localId);
  }
}

async function confirm(req: Request, localId: string) {
  let inv = getInvoice(localId);
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!isLotInvoice(inv)) {
    return NextResponse.json({ error: "This invoice was uploaded before lots existed. Upload it again." }, { status: 409 });
  }

  if (inv.status === "DRAFT" || inv.status === "CONFIRMED") {
    const body = await req.json().catch(() => null);
    inv = updateInvoice(localId, { showBuyer: body?.showBuyer === true });
  }

  // Step 1: Midnight (skipped on a retry, when it's already CONFIRMED)
  if (inv.status === "DRAFT") {
    try {
      const r = await confirmOnMidnight({
        supplierAddr: inv.supplierAddr,
        invoiceNumber: inv.invoiceNumber,
        amount: inv.faceValue,
        dueDays: inv.dueDays,
      });
      inv = updateInvoice(localId, { status: "CONFIRMED", id: r.id, band: r.band, confirmTx: r.txId });
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      if (reason.includes("not reachable")) {
        return NextResponse.json({ error: reason }, { status: 503 }); // service down: leave it DRAFT
      }
      if (!REFUSALS.includes(reason)) {
        console.error(`Midnight confirm failed for ${localId}:`, reason);
        return NextResponse.json({ error: "Midnight couldn't finish the proof this time. The invoice is unchanged: wait a minute and confirm again." }, { status: 502 });
      }
      inv = updateInvoice(localId, { status: "REJECTED", rejectReason: reason });
      return NextResponse.json(inv, { status: 422 });
    }
  } else if (inv.status !== "CONFIRMED") {
    return NextResponse.json({ error: `Invoice is ${inv.status}, nothing to confirm` }, { status: 409 });
  }

  // Step 2: the public registry must agree before anything happens on Cardano
  const s = await midnightStatus(inv.id!).catch(() => null);
  if (!s?.confirmed) {
    return NextResponse.json({ error: "Midnight registry does not show this invoice yet; try again shortly" }, { status: 409 });
  }

  // Step 3: Cardano
  try {
    const mintTx = await mintAndList(inv.id!, inv.supplierAddr, lotPrice(inv));
    inv = updateInvoice(localId, { status: "LISTED", band: s.band ?? inv.band, mintTx });
    return NextResponse.json(inv);
  } catch (e) {
    return NextResponse.json(
      { error: `Confirmed on Midnight, but listing on Cardano failed: ${plainError(e)} Confirm again to retry only this step.`, invoice: inv },
      { status: 502 },
    );
  }
}
