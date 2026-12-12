// Client-side API wrapper for Person B's live Next.js backend routes.

import type { InvoiceEvent } from "./lots";
import type { Grade } from "./pricing";
import type { InvoiceRecord, MarketListing, Status, TradeListing } from "./types";

export interface CompaniesResponse {
  suppliers: Array<{ id: string; name: string }>;
  buyers: Array<{ id: string; name: string; grade: Grade }>;
}

export async function fetchCompanies(): Promise<CompaniesResponse> {
  const res = await fetch("/api/companies", { cache: "no-store" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to load companies");
  return json as CompaniesResponse;
}

export async function createInvoice(formData: FormData): Promise<InvoiceRecord> {
  const res = await fetch("/api/invoices", {
    method: "POST",
    body: formData,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to upload invoice");
  return json as InvoiceRecord;
}

export async function listInvoices(filter?: {
  supplierId?: string;
  buyerId?: string;
  status?: Status;
}): Promise<InvoiceRecord[]> {
  const params = new URLSearchParams();
  if (filter?.supplierId) params.set("supplierId", filter.supplierId);
  if (filter?.buyerId) params.set("buyerId", filter.buyerId);
  if (filter?.status) params.set("status", filter.status);
  const qs = params.toString();
  const res = await fetch(`/api/invoices${qs ? `?${qs}` : ""}`, {
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to load invoices");
  return Array.isArray(json) ? (json as InvoiceRecord[]) : [];
}

export async function confirmInvoice(
  localId: string,
  showBuyer: boolean
): Promise<InvoiceRecord> {
  const res = await fetch(
    `/api/invoices/${encodeURIComponent(localId)}/confirm`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ showBuyer }),
    }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.rejectReason || json.error || "Confirmation failed");
  }
  return json as InvoiceRecord;
}

export async function listMarket(): Promise<MarketListing[]> {
  const res = await fetch("/api/market", { cache: "no-store" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to load market");
  return Array.isArray(json) ? (json as MarketListing[]) : [];
}

export async function listTrade(): Promise<TradeListing[]> {
  const res = await fetch("/api/trade", { cache: "no-store" });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to load the trade screen");
  return Array.isArray(json) ? (json as TradeListing[]) : [];
}

/** Tell the backend about a wallet transaction that succeeded. */
export async function recordEvent(
  localId: string,
  event: InvoiceEvent
): Promise<InvoiceRecord> {
  const res = await fetch(`/api/invoices/${encodeURIComponent(localId)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(event),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to update invoice");
  return json as InvoiceRecord;
}
