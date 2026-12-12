// SHARED between Person A (screens, Cardano) and Person B (backend). Tell the other person before changing.
import type { Grade } from "./pricing";

export type Status =
  | "DRAFT"      // supplier uploaded, nothing on-chain
  | "CONFIRMED"  // buyer proved it on Midnight (id + band known), not yet minted
  | "LISTED"     // lot tokens minted; unsold lots sit in the market contract
  | "FUNDED"     // every lot sold (or the supplier kept the rest)
  | "REPAID"     // buyer paid face value into the repay contract, one coin per lot
  | "CLOSED"     // every lot token burned and collected
  | "REJECTED";  // Midnight refused it, e.g. "Invoice already registered"

export type Company = { id: string; name: string };
export type Supplier = Company & { sector: string; city: string; cardanoAddr?: string };
export type Buyer = Company & { grade: Grade; paymentTermsDays: number };

// One Buy or Collect transaction
export type LotEntry = { tx: string; lots: number; addr: string };

// Lots an investor has put up for sale, and lots that changed hands between investors. Price is per lot.
export type Offer = { addr: string; lots: number; price: number };
export type Trade = { tx: string; lots: number; price: number; from: string; to: string; at: string };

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
  showBuyer?: boolean;        // the buyer chose to show its name to investors (off unless true)
  grade: Grade;

  faceValue: number;          // LKR / tLKR due at maturity
  dueDate: string;            // YYYY-MM-DD
  dueDays: number;            // days from upload to due date
  price: number;              // what investors pay for the whole invoice
  band: number | null;        // from Midnight: 1 / 2 / 3

  pdfPath: string | null;     // uploads/..., never on-chain
  createdAt: string;

  lots?: number;              // equal parts it is sold in; missing on invoices sold whole, before lots existed
  purchases?: LotEntry[];     // who bought how many lots
  collections?: LotEntry[];   // who collected how many lots
  offers?: Offer[];           // resale offers still open, one per seller and price
  trades?: Trade[];           // finished resales, oldest first
  offerTxs?: string[];        // Cardano txs that opened or withdrew an offer
  lotsKept?: number;          // unsold lots the supplier took back, before or after the buyer repaid

  confirmTx?: string;         // Midnight tx
  mintTx?: string;            // Cardano txs
  closeTx?: string;
  repayTx?: string;
  buyTx?: string;             // these three only on invoices sold whole
  redeemTx?: string;
  investorAddr?: string;
};

// What investors see on the market: NO supplier name, NO invoice number, NO PDF,
// and the buyer's name only if the buyer chose to show it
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
  lots: number;
  lotsSold: number;
  buyerName?: string;
  returnPa: number;           // e.g. 0.1237 = 12.37% a year
  supplierAddr: string;       // needed to build the Buy transaction (an address, not a name)
};

// One invoice on the Trade screen: what every investor may see. Addresses, and the buyer's name only if it chose to show it.
export type TradeListing = {
  id: string;
  localId: string;
  status: Status;
  grade: Grade;
  bandLabel: string;
  faceValue: number;
  price: number;
  createdAt: string;
  dueDate: string;
  dueDays: number;
  lotsLeft: number;           // unsold lots the supplier still offers on the Market
  supplierAddr: string;
  offers: Offer[];
  trades: Trade[];
  buyerName?: string;
};
