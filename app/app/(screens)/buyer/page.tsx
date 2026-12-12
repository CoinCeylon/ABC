"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { Banknote, Loader2, ShieldCheck } from "lucide-react";
import {
  confirmInvoice,
  fetchCompanies,
  listInvoices,
  recordEvent,
  type CompaniesResponse,
} from "@/lib/api";
import { LOTS, isLotInvoice, lotWord, lotsSold } from "@/lib/lots";
import { repay } from "@/lib/repay";
import type { InvoiceRecord } from "@/lib/types";
import {
  InvoiceRow,
  InvoiceTable,
  PageHeader,
  Stats,
  TxLink,
  btn,
  money,
} from "@/components/ui";
import { useToast } from "@/components/Toast";
import { useWalletRefresh } from "@/components/Providers";

function isRealTx(tx?: string | null): tx is string {
  return Boolean(tx && !tx.startsWith("fake-"));
}

export default function BuyerPage() {
  const { connected, wallet } = useWallet();
  const { showToast } = useToast();
  const { triggerBalanceRefresh } = useWalletRefresh();

  const [buyers, setBuyers] = useState<CompaniesResponse["buyers"]>([]);
  const [selectedBuyerId, setSelectedBuyerId] = useState<string>("");
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showName, setShowName] = useState<Record<string, boolean>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [repayingId, setRepayingId] = useState<string | null>(null);

  useEffect(() => {
    fetchCompanies()
      .then((d) => setBuyers(d.buyers))
      .catch(() => {});
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listInvoices(
        selectedBuyerId ? { buyerId: selectedBuyerId } : undefined
      );
      setInvoices(list);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load buyer invoices",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  }, [selectedBuyerId, showToast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  // hidden unless the buyer ticks the box; a retry keeps the earlier choice
  const namePicked = (inv: InvoiceRecord) =>
    showName[inv.localId] ?? inv.showBuyer ?? false;

  async function handleConfirm(inv: InvoiceRecord) {
    setConfirmingId(inv.localId);
    try {
      const updated = await confirmInvoice(inv.localId, namePicked(inv));
      showToast({
        type: "success",
        title: "Midnight ZK Proof Verified & Listed on Cardano",
        message: updated.id
          ? `Fingerprint ${updated.id.slice(0, 12)}… minted into market.`
          : "Listed on market.",
        txHash: isRealTx(updated.mintTx) ? updated.mintTx : undefined,
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Midnight Confirmation Rejected",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setConfirmingId(null);
      await loadList();
    }
  }

  async function handleRepay(inv: InvoiceRecord) {
    if (!connected || !wallet) {
      showToast({
        type: "error",
        title: "Wallet not connected",
        message: "Connect the Buyer Lace wallet (Preprod) to repay.",
      });
      return;
    }
    if (!inv.id) {
      showToast({
        type: "error",
        title: "Missing invoice ID",
        message: "This invoice has not been confirmed on Midnight yet.",
      });
      return;
    }

    setRepayingId(inv.localId);
    try {
      const txHash = await repay(wallet, inv.id, inv.faceValue);
      await recordEvent(inv.localId, { event: "REPAID", tx: txHash });
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: `Repaid ${inv.faceValue.toLocaleString()} tLKR into Repay Contract`,
        message: `Paid as ${LOTS} equal parts. Everyone holding lots can now collect their share.${
          inv.status === "LISTED" ? " The unsold lots go back to the supplier." : ""
        }`,
        txHash,
      });
      await loadList();
    } catch (err) {
      showToast({
        type: "error",
        title: "Repayment failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setRepayingId(null);
    }
  }

  // the buyer owes the full amount however many lots were sold
  const canRepay = (i: InvoiceRecord) =>
    isLotInvoice(i) && (i.status === "LISTED" || i.status === "FUNDED");
  const sum = (list: InvoiceRecord[]) =>
    list.reduce((total, i) => total + i.faceValue, 0);
  const toConfirm = invoices.filter(
    (i) => i.status === "DRAFT" || i.status === "CONFIRMED"
  );
  const toRepay = invoices.filter((i) => canRepay(i));
  const repaid = invoices.filter(
    (i) => i.status === "REPAID" || i.status === "CLOSED"
  );
  const rejected = invoices.filter((i) => i.status === "REJECTED");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices to confirm and repay"
        text="Confirm a supplier's invoice with a private Midnight proof, then repay its face value on the due date."
      >
        <select
          aria-label="Filter by buyer"
          value={selectedBuyerId}
          onChange={(e) => setSelectedBuyerId(e.target.value)}
          className="min-h-10 max-w-60 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700"
        >
          <option value="">All buyers</option>
          {buyers.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} (Grade {b.grade})
            </option>
          ))}
        </select>
        <button type="button" onClick={() => void loadList()} className={btn.plain}>
          Refresh
        </button>
      </PageHeader>

      <Stats
        items={[
          { label: "Waiting for you to confirm", value: String(toConfirm.length) },
          { label: "Left to repay", value: money(sum(toRepay)), unit: "tLKR" },
          { label: "Repaid", value: money(sum(repaid)), unit: "tLKR", tone: "good" },
          {
            label: "Rejected",
            value: String(rejected.length),
            tone: rejected.length ? "bad" : "default",
          },
        ]}
      />

      <InvoiceTable
        title="Invoices"
        loading={loading}
        loadingText="Loading invoices addressed to you…"
        emptyText="No invoices to confirm or repay yet. They appear here once a supplier uploads one."
        count={invoices.length}
      >
        {invoices.map((inv) => {
          const isConfirming = confirmingId === inv.localId;
          const isRepaying = repayingId === inv.localId;
          return (
            <InvoiceRow
              key={inv.localId}
              title={inv.supplierName}
              meta={
                <>
                  {inv.invoiceNumber} · {inv.description && `${inv.description} · `}
                  to {inv.buyerName}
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
                  {inv.status === "LISTED" && isLotInvoice(inv) && (
                    <span>{lotsSold(inv)} of {lotWord(LOTS)} sold</span>
                  )}
                  {inv.id && (
                    <span className="font-mono text-xs" title={inv.id}>
                      {inv.id.slice(0, 10)}…{inv.id.slice(-6)}
                    </span>
                  )}
                  {inv.mintTx && (
                    <span>
                      Company name {inv.showBuyer ? "shown to" : "hidden from"} investors
                    </span>
                  )}
                  <TxLink tx={inv.mintTx} label="Mint Tx" />
                  <TxLink tx={inv.repayTx} label="Repay Tx" />
                </>
              }
              action={
                inv.status === "DRAFT" || inv.status === "CONFIRMED" ? (
                  <>
                    <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-700 sm:mr-2">
                      <input
                        type="checkbox"
                        checked={namePicked(inv)}
                        disabled={isConfirming}
                        onChange={(e) =>
                          setShowName((s) => ({ ...s, [inv.localId]: e.target.checked }))
                        }
                        className="h-4 w-4 accent-violet-700"
                      />
                      Show my company name to investors
                    </label>
                    <button
                      type="button"
                      disabled={isConfirming}
                      onClick={() => void handleConfirm(inv)}
                      className={btn.midnight}
                    >
                      {isConfirming ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                      {isConfirming
                        ? "Generating zero-knowledge proof…"
                        : inv.status === "CONFIRMED"
                        ? "Retry Cardano Mint"
                        : "Confirm (ZK Proof)"}
                    </button>
                  </>
                ) : canRepay(inv) ? (
                  <button
                    type="button"
                    disabled={isRepaying}
                    onClick={() => void handleRepay(inv)}
                    className={btn.primary}
                  >
                    {isRepaying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Banknote className="h-4 w-4" />
                    )}
                    {isRepaying
                      ? "Signing in Lace…"
                      : `Repay ${money(inv.faceValue)} tLKR`}
                  </button>
                ) : null
              }
            />
          );
        })}
      </InvoiceTable>
    </div>
  );
}
