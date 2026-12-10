// GET   /api/invoices/:localId   -> InvoiceRecord
// PATCH /api/invoices/:localId   { status, buyTx?, repayTx?, redeemTx?, investorAddr? }
//   Called by the screens after a wallet transaction succeeds:
//   LISTED -> FUNDED (buyTx), FUNDED -> REPAID (repayTx), REPAID -> CLOSED (redeemTx).
import { NextResponse } from "next/server";
import { canMove, getInvoice, updateInvoice } from "../../../../lib/store";
import type { Status } from "../../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ localId: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { localId } = await params;
  const inv = getInvoice(localId);
  return inv ? NextResponse.json(inv) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

// Which tx hash each screen-driven move must carry
const REQUIRED_TX: Partial<Record<Status, "buyTx" | "repayTx" | "redeemTx">> = {
  FUNDED: "buyTx",
  REPAID: "repayTx",
  CLOSED: "redeemTx",
};

export async function PATCH(req: Request, { params }: Ctx) {
  const { localId } = await params;
  const inv = getInvoice(localId);
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const to = body.status as Status;
  const txField = REQUIRED_TX[to];
  if (!txField) return NextResponse.json({ error: "Screens may only set FUNDED, REPAID or CLOSED" }, { status: 400 });
  if (!canMove(inv.status, to)) {
    return NextResponse.json({ error: `Can't move from ${inv.status} to ${to}` }, { status: 409 });
  }
  if (typeof body[txField] !== "string" || !body[txField]) {
    return NextResponse.json({ error: `${txField} is required` }, { status: 400 });
  }

  const patch: Record<string, unknown> = { status: to, [txField]: body[txField] };
  if (to === "FUNDED" && typeof body.investorAddr === "string") patch.investorAddr = body.investorAddr;
  return NextResponse.json(updateInvoice(localId, patch));
}
