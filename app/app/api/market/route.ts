// GET /api/market -> MarketListing[]
// What investors see. Names, invoice numbers, descriptions and PDFs are stripped here:
// this is where the privacy promise becomes visible on screen.
import { NextResponse } from "next/server";
import { isLotInvoice, LOTS, lotsSold } from "../../../lib/lots";
import { bandLabel, returnPa } from "../../../lib/pricing";
import { listInvoices } from "../../../lib/store";
import type { MarketListing } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const listings: MarketListing[] = listInvoices({ status: "LISTED" })
    .filter((i) => i.id && isLotInvoice(i))
    .map((i) => ({
      id: i.id!,
      localId: i.localId,
      grade: i.grade,
      band: i.band,
      bandLabel: i.band ? bandLabel(i.band) : "Confirmed",
      faceValue: i.faceValue,
      dueDate: i.dueDate,
      dueDays: i.dueDays,
      price: i.price,
      lots: LOTS,
      lotsSold: lotsSold(i),
      returnPa: returnPa(i.faceValue, i.price, i.dueDays),
      supplierAddr: i.supplierAddr,
    }));
  return NextResponse.json(listings);
}
