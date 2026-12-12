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

// Transactions the backend hasn't heard about yet. Kept in the browser until it has, because the
// money has already moved: losing one would leave the app out of step with Cardano.
const UNSENT = "abc-unsent-events";
type Unsent = { localId: string; event: InvoiceEvent };

function unsent(change?: (list: Unsent[]) => Unsent[]): Unsent[] {
  try {
    const list = JSON.parse(localStorage.getItem(UNSENT) ?? "[]") as Unsent[];
    const next = change ? change(list) : list;
    if (change) localStorage.setItem(UNSENT, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

async function send({ localId, event }: Unsent): Promise<InvoiceRecord> {
  const res = await fetch(`/api/invoices/${encodeURIComponent(localId)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(event),
  });
  if (res.status >= 500) throw new Error("The app's server had a problem");
  unsent((list) => list.filter((u) => u.event.tx !== event.tx)); // heard, whether accepted or refused
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`The transaction went through on Cardano, but the app couldn't record it: ${json.error || "unknown reason"}`);
  }
  return json as InvoiceRecord;
}

/** Tell the backend about a wallet transaction that succeeded. Tries again if the server doesn't answer. */
export async function recordEvent(
  localId: string,
  event: InvoiceEvent
): Promise<InvoiceRecord> {
  const item = { localId, event };
  unsent((list) => [...list, item]);
  for (let attempt = 1; ; attempt++) {
    try {
      return await send(item);
    } catch (e) {
      const waiting = unsent().some((u) => u.event.tx === event.tx);
      if (!waiting) throw e; // the backend answered
      if (attempt === 3) {
        throw new Error("The transaction went through on Cardano, but the app's server didn't answer. Don't repeat it: it will be saved when you reload this page.");
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

/** Send anything left over from an earlier visit. Returns how many were saved. */
export async function sendUnsent(): Promise<number> {
  let saved = 0;
  for (const item of unsent()) {
    await send(item).then(() => saved++, () => undefined);
  }
  return saved;
}
