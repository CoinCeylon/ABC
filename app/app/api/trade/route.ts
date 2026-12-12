// GET /api/trade -> TradeListing[]
// Invoices whose lots investors can trade, plus repaid ones with offers still to take back.
// The same details are left out as on the market.
import { NextResponse } from "next/server";
import { isLotInvoice, LOTS, lotsSold } from "../../../lib/lots";
import { bandLabel } from "../../../lib/pricing";
import { listInvoices } from "../../../lib/store";
import type { TradeListing } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const listings: TradeListing[] = listInvoices()
    .filter((i) => i.id && isLotInvoice(i))
    .filter((i) => ["LISTED", "FUNDED"].includes(i.status) || (i.status === "REPAID" && i.offers?.length))
    .map((i) => ({
      id: i.id!,
      localId: i.localId,
      status: i.status,
      grade: i.grade,
      bandLabel: i.band ? bandLabel(i.band) : "Confirmed",
      faceValue: i.faceValue,
      price: i.price,
      createdAt: i.createdAt,
      dueDate: i.dueDate,
      dueDays: i.dueDays,
      lotsLeft: i.status === "LISTED" ? LOTS - lotsSold(i) : 0,
      supplierAddr: i.supplierAddr,
      offers: i.offers ?? [],
      trades: i.trades ?? [],
      buyerName: i.showBuyer ? i.buyerName : undefined,
    }));
  return NextResponse.json(listings);
}
