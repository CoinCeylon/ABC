"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@meshsdk/react";
import {
  FileUp,
  CopyCheck,
  ExternalLink,
  Loader2,
  XCircle,
  AlertCircle,
} from "lucide-react";
import {
  createInvoice,
  fetchCompanies,
  listInvoices,
  type CompaniesResponse,
} from "@/lib/api";
import { cancelListing } from "@/lib/buy";
import { explorerTxUrl } from "@/lib/cardano";
import { bandLabel, daysUntil, priceFor, split } from "@/lib/pricing";
import type { InvoiceRecord } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { useWalletRefresh } from "@/components/Providers";

function defaultDueDate(daysAhead = 90): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

function isRealTx(tx?: string | null): tx is string {
  return Boolean(tx && !tx.startsWith("fake-"));
}

export default function SupplierPage() {
  const { connected, wallet } = useWallet();
  const { showToast } = useToast();
  const { triggerBalanceRefresh } = useWalletRefresh();

  const [companies, setCompanies] = useState<CompaniesResponse>({
    suppliers: [
      { id: "sup-1", name: "Lanka Packaging (Pvt) Ltd" },
      { id: "sup-2", name: "Green Valley Spices" },
      { id: "sup-3", name: "Ruhuna Fresh Produce" },
    ],
    buyers: [
      { id: "buy-1", name: "Ceylon Fresh Supermarkets", grade: "A" },
      { id: "buy-2", name: "Island Foods Manufacturing", grade: "B" },
    ],
  });
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [supplierId, setSupplierId] = useState("sup-1");
  const [supplierAddr, setSupplierAddr] = useState("");
  const [buyerId, setBuyerId] = useState("buy-1");
  const [invoiceNumber, setInvoiceNumber] = useState("LP-2026-0412");
  const [description, setDescription] = useState("4,000 printed cartons");
  const [faceValue, setFaceValue] = useState("1000000");
  const [dueDate, setDueDate] = useState(() => defaultDueDate(90));
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const selectedBuyer = useMemo(
    () =>
      companies.buyers.find((b) => b.id === buyerId) ?? companies.buyers[0],
    [companies.buyers, buyerId]
  );

  const dueDays = useMemo(() => daysUntil(dueDate), [dueDate]);
  const numericFaceValue = Number(faceValue) || 0;

  const estPrice = useMemo(() => {
    if (
      !selectedBuyer ||
      !Number.isInteger(numericFaceValue) ||
      numericFaceValue <= 0 ||
      dueDays <= 0 ||
      dueDays > 120
    ) {
      return null;
    }
    return priceFor(numericFaceValue, dueDays, selectedBuyer.grade);
  }, [numericFaceValue, dueDays, selectedBuyer]);

  const estSplit = useMemo(
    () => (estPrice !== null ? split(estPrice) : null),
    [estPrice]
  );

  useEffect(() => {
    fetchCompanies()
      .then((data) => {
        setCompanies(data);
        if (data.suppliers[0]) setSupplierId((prev) => prev || data.suppliers[0].id);
        if (data.buyers[0]) setBuyerId((prev) => prev || data.buyers[0].id);
      })
      .catch(() => {});
  }, []);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listInvoices({ supplierId });
      setInvoices(list);
    } catch (e) {
      showToast({
        type: "error",
        title: "Failed to load invoices",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setLoadingList(false);
    }
  }, [supplierId, showToast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    let active = true;
    if (connected && wallet && !supplierAddr) {
      Promise.resolve(wallet.getChangeAddress())
        .then((addr) => {
          if (active && addr) setSupplierAddr(addr);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [connected, wallet, supplierAddr]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^addr_test1[0-9a-z]+$/.test(supplierAddr.trim())) {
      showToast({
        type: "error",
        title: "Preprod address required",
        message:
          "Connect your Supplier Lace wallet (Preprod) or paste a valid addr_test1... address.",
      });
      return;
    }
    if (!Number.isInteger(numericFaceValue) || numericFaceValue <= 0) {
      showToast({
        type: "error",
        title: "Invalid amount",
        message: "Face value must be a whole number greater than 0 tLKR.",
      });
      return;
    }
    if (dueDays < 1 || dueDays > 120) {
      showToast({
        type: "error",
        title: "Invalid due date",
        message: `Midnight contract enforces 1–120 days until due date (currently ${dueDays} days).`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("supplierId", supplierId);
      fd.set("supplierAddr", supplierAddr.trim());
      fd.set("buyerId", buyerId);
      fd.set("invoiceNumber", invoiceNumber.trim());
      fd.set("description", description.trim());
      fd.set("faceValue", String(numericFaceValue));
      fd.set("dueDate", dueDate);
      if (pdfFile) fd.set("pdf", pdfFile);

      const rec = await createInvoice(fd);
      showToast({
        type: "success",
        title: `Invoice ${rec.localId} uploaded (DRAFT)`,
        message:
          "Details stay off-chain. Switch to Buyer to confirm with a Midnight ZK proof.",
      });
      setPdfFile(null);
      await loadList();
    } catch (err) {
      showToast({
        type: "error",
        title: "Upload failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadAgain(inv: InvoiceRecord) {
    setBusyId(inv.localId);
    try {
      const fd = new FormData();
      fd.set("supplierId", inv.supplierId);
      fd.set("supplierAddr", inv.supplierAddr);
      fd.set("buyerId", inv.buyerId);
      fd.set("invoiceNumber", inv.invoiceNumber);
      fd.set("description", inv.description);
      fd.set("faceValue", String(inv.faceValue));
      fd.set("dueDate", inv.dueDate);

      const rec = await createInvoice(fd);
      showToast({
        type: "info",
        title: `Duplicate invoice ${rec.localId} created (${inv.invoiceNumber})`,
        message:
          "Switch to Buyer and click Confirm to trigger the Midnight double-financing rejection.",
      });
      await loadList();
    } catch (err) {
      showToast({
        type: "error",
        title: "Upload again failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelListing(inv: InvoiceRecord) {
    if (!connected || !wallet) {
      showToast({
        type: "error",
        title: "Wallet not connected",
        message: "Connect the Supplier Lace wallet to cancel this listing.",
      });
      return;
    }
    if (!inv.id || !/^[0-9a-fA-F]{64}$/.test(inv.id)) return;

    setBusyId(inv.localId);
    try {
      const txHash = await cancelListing(wallet, inv.id);
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: "Listing cancelled on Cardano",
        txHash,
      });
      await loadList();
    } catch (err) {
      showToast({
        type: "error",
        title: "Cancel failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Supplier Portal (SME)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload an unpaid invoice off-chain. Once your buyer proves it on
          Midnight, investors can fund it immediately on Cardano.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Upload New Invoice
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Supplier Company
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              {companies.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Supplier Cardano Address (Preprod)
            </label>
            <input
              type="text"
              required
              placeholder="addr_test1..."
              value={supplierAddr}
              onChange={(e) => setSupplierAddr(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-blue-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Auto-filled when Lace is connected. Receives 99% of funding tLKR.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Approved Buyer
            </label>
            <select
              value={buyerId}
              onChange={(e) => setBuyerId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              {companies.buyers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} (Grade {b.grade})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Invoice Number
              </label>
              <input
                type="text"
                required
                placeholder="LP-2026-0412"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Description
              </label>
              <input
                type="text"
                placeholder="Goods / services"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Face Value (LKR / tLKR)
              </label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={faceValue}
                onChange={(e) => setFaceValue(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Due Date ({dueDays}d)
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Invoice PDF (optional, kept off-chain)
            </label>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-200"
            />
          </div>

          {estPrice !== null && estSplit && selectedBuyer && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
              <div className="flex justify-between">
                <span>Listing price (Grade {selectedBuyer.grade})</span>
                <span className="font-semibold">
                  {estPrice.toLocaleString()} tLKR
                </span>
              </div>
              <div className="mt-1 flex justify-between text-emerald-700">
                <span>Estimated payout to you (99%)</span>
                <span className="font-semibold">
                  {estSplit.toSupplier.toLocaleString()} tLKR
                </span>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileUp className="h-4 w-4" />
            )}
            {submitting ? "Uploading…" : "Upload Invoice (Off-Chain Draft)"}
          </button>
        </form>

        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              My Invoices
            </h2>
            <button
              type="button"
              onClick={() => void loadList()}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Refresh
            </button>
          </div>

          {loadingList ? (
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading invoices…
            </div>
          ) : invoices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No invoices uploaded for this supplier yet. Use the form on the
              left to submit one.
            </div>
          ) : (
            <div className="space-y-3">
              {invoices.map((inv) => (
                <div
                  key={inv.localId}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {inv.localId}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                          {inv.invoiceNumber}
                        </span>
                        <StatusBadge status={inv.status} />
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          Grade {inv.grade}
                          {inv.band ? ` · ${bandLabel(inv.band)}` : ""}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-slate-900">
                        To: {inv.buyerName}
                      </p>
                      {inv.description && (
                        <p className="text-xs text-slate-500">
                          {inv.description}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">
                        Face value:{" "}
                        <strong className="text-slate-800">
                          {inv.faceValue.toLocaleString()} tLKR
                        </strong>{" "}
                        · Price:{" "}
                        <strong className="text-slate-800">
                          {inv.price.toLocaleString()} tLKR
                        </strong>{" "}
                        · Due {inv.dueDate} ({inv.dueDays}d)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === inv.localId}
                        onClick={() => void handleUploadAgain(inv)}
                        title="Re-upload exact same invoice to demonstrate Midnight double-financing rejection"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <CopyCheck className="h-3.5 w-3.5 text-purple-600" />
                        Upload again
                      </button>

                      {inv.status === "LISTED" &&
                        inv.id &&
                        /^[0-9a-fA-F]{64}$/.test(inv.id) && (
                          <button
                            type="button"
                            disabled={busyId === inv.localId}
                            onClick={() => void handleCancelListing(inv)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        )}
                    </div>
                  </div>

                  {inv.status === "REJECTED" && inv.rejectReason && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                      <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                      <span>Rejected by Midnight: {inv.rejectReason}</span>
                    </div>
                  )}

                  {(inv.id || inv.mintTx || inv.buyTx) && (
                    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                      {inv.id && (
                        <span className="font-mono">
                          ID: {inv.id.slice(0, 14)}…{inv.id.slice(-8)}
                        </span>
                      )}
                      {isRealTx(inv.mintTx) ? (
                        <a
                          href={explorerTxUrl(inv.mintTx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                        >
                          Mint Tx <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : inv.mintTx ? (
                        <span className="font-mono text-slate-400">
                          {inv.mintTx}
                        </span>
                      ) : null}
                      {isRealTx(inv.buyTx) && (
                        <a
                          href={explorerTxUrl(inv.buyTx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                        >
                          Funded Tx <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
