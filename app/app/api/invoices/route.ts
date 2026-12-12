// GET  /api/invoices?supplierId=sup-1 | ?buyerId=buy-1 | ?status=LISTED   -> InvoiceRecord[]
// POST /api/invoices  (multipart form)                                     -> InvoiceRecord (DRAFT)
//   fields: supplierId, supplierAddr, buyerId, invoiceNumber, faceValue, dueDate (YYYY-MM-DD),
//           description, pdf (optional file)
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { LOTS } from "../../../lib/lots";
import { daysUntil, priceFor } from "../../../lib/pricing";
import { findBuyer, findSupplier, insertInvoice, listInvoices, nextLocalId, UPLOAD_DIR } from "../../../lib/store";
import type { Status } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  return NextResponse.json(
    listInvoices({
      supplierId: q.get("supplierId") ?? undefined,
      buyerId: q.get("buyerId") ?? undefined,
      status: (q.get("status") as Status) ?? undefined,
    }),
  );
}

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return bad("Send the invoice as multipart form data");
  const text = (k: string) => String(form.get(k) ?? "").trim();

  const supplier = findSupplier(text("supplierId"));
  const buyer = findBuyer(text("buyerId"));
  const supplierAddr = text("supplierAddr");
  const invoiceNumber = text("invoiceNumber");
  const faceValue = Number(text("faceValue"));
  const dueDate = text("dueDate");
  const dueDays = daysUntil(dueDate);

  if (!supplier) return bad("Unknown supplier");
  if (!buyer) return bad("Unknown buyer: choose an approved buyer");
  if (!/^addr_test1[0-9a-z]+$/.test(supplierAddr)) return bad("supplierAddr must be a Cardano testnet address (addr_test1...)");
  if (!invoiceNumber) return bad("Invoice number is required");
  if (!Number.isInteger(faceValue) || faceValue <= 0) return bad("Amount must be a whole number of rupees above 0");
  if (faceValue % LOTS !== 0) return bad(`Amount must be a multiple of ${LOTS}, so it splits into ${LOTS} equal lots`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDays < 1) return bad("Due date must be in the future");
  if (dueDays > 120) return bad("Due date must be within 120 days");

  const localId = nextLocalId();
  let pdfPath: string | null = null;
  const pdf = form.get("pdf");
  if (pdf instanceof File && pdf.size > 0) {
    if (pdf.type !== "application/pdf") return bad("The attachment must be a PDF");
    if (pdf.size > 5 * 1024 * 1024) return bad("PDF must be under 5 MB");
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    pdfPath = path.join("uploads", `${localId}.pdf`);
    fs.writeFileSync(path.join(process.cwd(), pdfPath), Buffer.from(await pdf.arrayBuffer()));
  }

  const rec = insertInvoice({
    localId,
    id: null,
    status: "DRAFT",
    invoiceNumber,
    description: text("description"),
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierAddr,
    buyerId: buyer.id,
    buyerName: buyer.name,
    grade: buyer.grade,
    faceValue,
    dueDate,
    dueDays,
    // rounded down so every lot has the same whole-number price
    price: Math.floor(priceFor(faceValue, dueDays, buyer.grade) / LOTS) * LOTS,
    lots: LOTS,
    band: null,
    pdfPath,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json(rec, { status: 201 });
}
