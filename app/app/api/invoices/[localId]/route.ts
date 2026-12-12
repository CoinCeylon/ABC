// GET   /api/invoices/:localId   -> InvoiceRecord
// PATCH /api/invoices/:localId   InvoiceEvent (see lib/lots.ts) -> InvoiceRecord
//   Called by the screens after a wallet transaction succeeds:
//   BOUGHT (some lots), SALE_CLOSED (supplier keeps the rest), REPAID, COLLECTED (some lots).
import { NextResponse } from "next/server";
import { applyEvent, type InvoiceEvent } from "../../../../lib/lots";
import { getInvoice, updateInvoice } from "../../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ localId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { localId } = await params;
  const inv = getInvoice(localId);
  return inv ? NextResponse.json(inv) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { localId } = await params;
  const event = ((await req.json().catch(() => null)) ?? {}) as InvoiceEvent;
  // read and write without waiting in between, so two investors can't overwrite each other
  const inv = getInvoice(localId);
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    return NextResponse.json(updateInvoice(localId, applyEvent(inv, event)));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 409 });
  }
}
