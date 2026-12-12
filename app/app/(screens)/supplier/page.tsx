"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { CopyCheck, FileUp, Loader2, Undo2, XCircle } from "lucide-react";
import {
  createInvoice,
  fetchCompanies,
  listInvoices,
  recordEvent,
  type CompaniesResponse,
} from "@/lib/api";
import { takeBackLots } from "@/lib/buy";
import {
  LOTS,
  cashReceived,
  isLotInvoice,
  lotPrice,
  lotWord,
  lotsSold,
  lotsUnsold,
  splitLots,
} from "@/lib/lots";
import { bandLabel, daysUntil, priceFor } from "@/lib/pricing";
import type { InvoiceRecord } from "@/lib/types";
import {
  InvoiceRow,
  InvoiceTable,
  PageHeader,
  Stats,
  TxLink,
  btn,
  field,
  money,
} from "@/components/ui";
import { useToast } from "@/components/Toast";
import { useWalletRefresh } from "@/components/Providers";

function defaultDueDate(daysAhead = 90): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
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
    const price = priceFor(numericFaceValue, dueDays, selectedBuyer.grade);
    return Math.floor(price / LOTS) * LOTS;
  }, [numericFaceValue, dueDays, selectedBuyer]);

  const estSplit = useMemo(
    () => (estPrice !== null ? splitLots(estPrice, LOTS) : null),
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
    if (!Number.isInteger(numericFaceValue / LOTS) || numericFaceValue <= 0) {
      showToast({
        type: "error",
        title: "Invalid amount",
        message: `Face value must be a multiple of ${LOTS} tLKR, so it splits into ${LOTS} equal lots.`,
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

  async function handleCloseSale(inv: InvoiceRecord) {
    if (!connected || !wallet) {
      showToast({
        type: "error",
        title: "Wallet not connected",
        message: "Connect the Supplier Lace wallet to take the unsold lots back.",
      });
      return;
    }
    if (!inv.id || !/^[0-9a-fA-F]{64}$/.test(inv.id)) return;

    setBusyId(inv.localId);
    try {
      const kept = lotsUnsold(inv);
      const repaid = inv.status === "REPAID";
      const txHash = await takeBackLots(wallet, inv.id, lotPrice(inv), kept);
      await recordEvent(inv.localId, { event: "SALE_CLOSED", tx: txHash });
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: repaid
          ? `${lotWord(kept)} back in your wallet`
          : `Sale closed. You keep ${lotWord(kept)}`,
        message: repaid
          ? "The buyer has already repaid. Wait a minute, then collect them from Portfolio."
          : "Collect them from Portfolio after the buyer repays.",
        txHash,
      });
      await loadList();
    } catch (err) {
      showToast({
        type: "error",
        title: "Taking the unsold lots back failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyId(null);
    }
  }

  const waiting = invoices.filter((i) =>
    ["DRAFT", "CONFIRMED", "LISTED"].includes(i.status)
  );
  const rejected = invoices.filter((i) => i.status === "REJECTED");
  const label = "block text-[13px] font-medium text-slate-700";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Get your invoices paid early"
        text="Upload an unpaid invoice. Once your buyer confirms it, investors can buy it in 10 equal lots, and you are paid the moment each lot sells."
      />

      <Stats
        items={[
          {
            label: "Cash received",
            value: money(
              invoices.reduce((t, i) => t + cashReceived(i), 0)
            ),
            unit: "tLKR",
            tone: "good",
          },
          { label: "In progress", value: String(waiting.length) },
          {
            label: "Rejected",
            value: String(rejected.length),
            tone: rejected.length ? "bad" : "default",
          },
        ]}
      />

      <div className="grid items-start gap-6 xl:grid-cols-[21rem_minmax(0,1fr)]">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white"
        >
          <h2 className="border-b border-slate-200 px-5 py-3.5 text-base font-semibold text-brand-navy">
            Upload an invoice
          </h2>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <label className={`${label} sm:col-span-2 md:col-span-1 xl:col-span-2`}>
              Supplier company
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className={field}
              >
                {companies.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className={`${label} sm:col-span-2 md:col-span-1 xl:col-span-2`}>
              Approved buyer
              <select
                value={buyerId}
                onChange={(e) => setBuyerId(e.target.value)}
                className={field}
              >
                {companies.buyers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} (Grade {b.grade})
                  </option>
                ))}
              </select>
            </label>

            <label className={label}>
              Invoice number
              <input
                type="text"
                required
                placeholder="LP-2026-0412"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className={field}
              />
            </label>

            <label className={label}>
              Description
              <input
                type="text"
                placeholder="Goods or services"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={field}
              />
            </label>

            <label className={label}>
              Face value (tLKR)
              <input
                type="number"
                min={LOTS}
                step={LOTS}
                required
                value={faceValue}
                onChange={(e) => setFaceValue(e.target.value)}
                className={`${field} tabular-nums`}
              />
            </label>

            <label className={label}>
              Due date ({dueDays} days)
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={field}
              />
            </label>

            <label className={`${label} sm:col-span-2`}>
              Your Cardano address (Preprod)
              <input
                type="text"
                required
                placeholder="addr_test1..."
                value={supplierAddr}
                onChange={(e) => setSupplierAddr(e.target.value)}
                className={`${field} font-mono text-[13px]`}
              />
              <span className="mt-1 block text-[13px] font-normal text-slate-500">
                Filled in when you connect Lace. Your money arrives here.
              </span>
            </label>

            <label className={`${label} sm:col-span-2`}>
              Invoice PDF (optional, never goes on-chain)
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full text-[13px] text-slate-600 file:mr-3 file:min-h-10 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:text-[13px] file:font-medium file:text-slate-700 hover:file:bg-slate-200"
              />
            </label>
          </div>

          <div className="space-y-4 border-t border-slate-200 bg-slate-50 p-5">
            {estPrice !== null && estSplit && selectedBuyer && (
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-[13px] text-slate-500">You receive about</p>
                  <p className="text-2xl font-bold tabular-nums tracking-tight text-brand-teal">
                    {money(estSplit.toSupplier)}
                    <span className="ml-1 text-sm font-medium text-slate-500">
                      tLKR
                    </span>
                  </p>
                </div>
                <p className="text-[13px] text-slate-500">
                  Price {money(estPrice)} at grade {selectedBuyer.grade}, less 1%
                  fee
                </p>
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              className={`${btn.primary} w-full`}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileUp className="h-4 w-4" />
              )}
              {submitting ? "Uploading…" : "Upload invoice"}
            </button>
          </div>
        </form>

        <InvoiceTable
          title="My invoices"
          loading={loadingList}
          loadingText="Loading invoices…"
          emptyText="No invoices for this supplier yet. Upload the first one with the form."
          count={invoices.length}
        >
          {invoices.map((inv) => (
            <InvoiceRow
              key={inv.localId}
              title={inv.buyerName}
              meta={
                <>
                  {inv.invoiceNumber}
                  {inv.description && ` · ${inv.description}`} · Grade {inv.grade}
                  {inv.band ? ` · ${bandLabel(inv.band)}` : ""}
                </>
              }
              amount={inv.faceValue}
              amountNote={`Due ${inv.dueDate}`}
              status={inv.status}
              error={
                inv.status === "REJECTED" && inv.rejectReason
                  ? `Midnight refused this invoice: ${inv.rejectReason}`
                  : undefined
              }
              links={
                <>
                  <span>{inv.localId}</span>
                  <span>Price {money(inv.price)}</span>
                  {isLotInvoice(inv) && ["LISTED", "FUNDED", "REPAID", "CLOSED"].includes(inv.status) && (
                    <span className="font-medium text-slate-700">
                      {lotsSold(inv)} of {lotWord(LOTS)} sold
                      {inv.lotsKept ? `, ${inv.lotsKept} kept` : ""}
                    </span>
                  )}
                  {!isLotInvoice(inv) && inv.status === "LISTED" && (
                    <span>Listed whole, before lots</span>
                  )}
                  <TxLink tx={inv.mintTx} label="Mint Tx" />
                  <TxLink tx={inv.buyTx} label="Funded Tx" />
                  {inv.purchases?.map((p) => (
                    <TxLink key={p.tx} tx={p.tx} label={`${lotWord(p.lots)} sold`} />
                  ))}
                </>
              }
              action={
                <>
                  <button
                    type="button"
                    disabled={busyId === inv.localId}
                    onClick={() => void handleUploadAgain(inv)}
                    title="Upload the same invoice again to show Midnight rejecting it"
                    className={btn.plain}
                  >
                    <CopyCheck className="h-4 w-4 text-violet-700" />
                    Upload again
                  </button>
                  {isLotInvoice(inv) &&
                    lotsUnsold(inv) > 0 &&
                    inv.id &&
                    /^[0-9a-fA-F]{64}$/.test(inv.id) && (
                      <button
                        type="button"
                        disabled={busyId === inv.localId}
                        onClick={() => void handleCloseSale(inv)}
                        className={inv.status === "REPAID" ? btn.primary : btn.danger}
                      >
                        {inv.status === "REPAID" ? (
                          <>
                            <Undo2 className="h-4 w-4" />
                            Take back {lotWord(lotsUnsold(inv))} to collect
                          </>
                        ) : (
                          <>
                            <XCircle className="h-4 w-4" />
                            Close sale, keep {lotWord(lotsUnsold(inv))}
                          </>
                        )}
                      </button>
                    )}
                </>
              }
            />
          ))}
        </InvoiceTable>
      </div>
    </div>
  );
}
