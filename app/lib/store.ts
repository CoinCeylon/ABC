// Off-chain invoice store: a JSON file, no database to install.
// SERVER ONLY (uses fs). data/invoices.json is created on first use and is gitignored.
import fs from "node:fs";
import path from "node:path";
import demo from "../data/demo-companies.json";
import type { Buyer, InvoiceRecord, Status, Supplier } from "./types";

const DATA_FILE = path.join(process.cwd(), "data", "invoices.json");
export const UPLOAD_DIR = path.join(process.cwd(), "uploads");

export const suppliers: Supplier[] = demo.suppliers;
export const buyers: Buyer[] = demo.buyers as Buyer[];

export const findSupplier = (id: string) => suppliers.find((s) => s.id === id);
export const findBuyer = (id: string) => buyers.find((b) => b.id === id);

function readAll(): InvoiceRecord[] {
  if (!fs.existsSync(DATA_FILE)) return [];
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as InvoiceRecord[];
}

function writeAll(list: InvoiceRecord[]) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, DATA_FILE); // atomic replace: no half-written file
}

export function listInvoices(filter: { supplierId?: string; buyerId?: string; status?: Status } = {}) {
  return readAll()
    .filter((i) => !filter.supplierId || i.supplierId === filter.supplierId)
    .filter((i) => !filter.buyerId || i.buyerId === filter.buyerId)
    .filter((i) => !filter.status || i.status === filter.status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const getInvoice = (localId: string) => readAll().find((i) => i.localId === localId);

export function nextLocalId(): string {
  const n = readAll().reduce((m, i) => Math.max(m, Number(i.localId.split("-")[1]) || 0), 0) + 1;
  return `inv-${String(n).padStart(4, "0")}`;
}

export function insertInvoice(rec: InvoiceRecord) {
  const all = readAll();
  if (all.some((i) => i.localId === rec.localId)) throw new Error(`${rec.localId} already exists`);
  writeAll([...all, rec]);
  return rec;
}

export function updateInvoice(localId: string, patch: Partial<InvoiceRecord>) {
  const all = readAll();
  const idx = all.findIndex((i) => i.localId === localId);
  if (idx < 0) throw new Error(`${localId} not found`);
  all[idx] = { ...all[idx], ...patch, localId };
  writeAll(all);
  return all[idx];
}

// Allowed status moves. Anything else is refused, so the screens can't skip a step.
const NEXT: Record<Status, Status[]> = {
  DRAFT: ["CONFIRMED", "REJECTED"],
  CONFIRMED: ["LISTED"],
  LISTED: ["FUNDED"],
  FUNDED: ["REPAID"],
  REPAID: ["CLOSED"],
  CLOSED: [],
  REJECTED: [],
};
export const canMove = (from: Status, to: Status) => NEXT[from].includes(to);
