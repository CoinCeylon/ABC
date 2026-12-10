// SHARED between Person A (screens, Cardano) and Person B (backend). Tell the other person before changing.
import type { Grade } from "./pricing";

export type Status =
  | "DRAFT"      // supplier uploaded, nothing on-chain
  | "CONFIRMED"  // buyer proved it on Midnight (id + band known), not yet minted
  | "LISTED"     // invoice token minted and sitting in the market contract
  | "FUNDED"     // investor bought the token, supplier paid
  | "REPAID"     // buyer paid face value into the repay contract
  | "CLOSED"     // investor burned the token and collected
  | "REJECTED";  // Midnight refused it, e.g. "Invoice already registered"

export type Company = { id: string; name: string };
export type Supplier = Company & { sector: string; city: string; cardanoAddr?: string };
export type Buyer = Company & { grade: Grade; paymentTermsDays: number };

// One invoice in data/invoices.json (full record, platform-only)
export type InvoiceRecord = {
  localId: string;            // "inv-0007", used before the Midnight id exists
  id: string | null;          // 64-hex Midnight invoice id = Cardano token name
  status: Status;
  rejectReason?: string;

  invoiceNumber: string;      // supplier's own number, e.g. "LP-2026-0412"
  description: string;
  supplierId: string;
  supplierName: string;
  supplierAddr: string;       // Cardano address that receives tLKR
  buyerId: string;
  buyerName: string;
  grade: Grade;

  faceValue: number;          // LKR / tLKR due at maturity
  dueDate: string;            // YYYY-MM-DD
  dueDays: number;            // days from upload to due date
  price: number;              // what the investor pays
  band: number | null;        // from Midnight: 1 / 2 / 3

  pdfPath: string | null;     // uploads/..., never on-chain
  createdAt: string;

  confirmTx?: string;         // Midnight tx
  mintTx?: string;            // Cardano txs
  buyTx?: string;
  repayTx?: string;
  redeemTx?: string;
  investorAddr?: string;
};

// What investors see on the market: NO names, NO invoice number, NO PDF
export type MarketListing = {
  id: string;
  localId: string;
  grade: Grade;
  band: number | null;
  bandLabel: string;
  faceValue: number;
  dueDate: string;
  dueDays: number;
  price: number;
  returnPa: number;           // e.g. 0.1237 = 12.37% a year
  supplierAddr: string;       // needed to build the Buy transaction (an address, not a name)
};
