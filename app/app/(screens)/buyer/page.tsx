"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import {
  ShieldCheck,
  Banknote,
  Loader2,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import {
  confirmInvoice,
  fetchCompanies,
  listInvoices,
  patchInvoice,
  type CompaniesResponse,
} from "@/lib/api";
import { repay } from "@/lib/repay";
import { explorerTxUrl } from "@/lib/cardano";
import type { InvoiceRecord } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";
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

  async function handleConfirm(inv: InvoiceRecord) {
    setConfirmingId(inv.localId);
    try {
      const updated = await confirmInvoice(inv.localId);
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
      await patchInvoice(inv.localId, { status: "REPAID", repayTx: txHash });
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: `Repaid ${inv.faceValue.toLocaleString()} tLKR into Repay Contract`,
        message: "The token holder can now burn their token and collect.",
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Buyer Portal (Anchor Corporate)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Confirm supplier invoices privately using a Midnight zero-knowledge
            proof, and repay face value on the due date.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedBuyerId}
            onChange={(e) => setSelectedBuyerId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All buyers</option>
            {buyers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} (Grade {b.grade})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadList()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading invoices addressed to you…
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No invoices pending confirmation or repayment.
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.map((inv) => {
            const isConfirming = confirmingId === inv.localId;
            const isRepaying = repayingId === inv.localId;
            return (
              <div
                key={inv.localId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      {inv.localId}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                      {inv.invoiceNumber}
                    </span>
                    <StatusBadge status={inv.status} />
                    <span className="text-xs text-slate-500">
                      Buyer:{" "}
                      <strong className="text-slate-700">{inv.buyerName}</strong>
                    </span>
                  </div>
                  <p className="text-base font-semibold text-slate-900">
                    Supplier: {inv.supplierName}
                  </p>
                  {inv.description && (
                    <p className="text-xs text-slate-500">{inv.description}</p>
                  )}
                  <p className="text-sm text-slate-600">
                    Amount:{" "}
                    <strong className="text-slate-900">
                      {inv.faceValue.toLocaleString()} tLKR
                    </strong>{" "}
                    · Due {inv.dueDate} ({inv.dueDays} days)
                  </p>

                  {inv.status === "REJECTED" && inv.rejectReason && (
                    <div className="mt-2 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-800">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                      <span>{inv.rejectReason}</span>
                    </div>
                  )}

                  {(inv.id || inv.mintTx || inv.repayTx) && (
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500">
                      {inv.id && (
                        <span className="font-mono">
                          Fingerprint: {inv.id.slice(0, 14)}…{inv.id.slice(-8)}
                        </span>
                      )}
                      {isRealTx(inv.mintTx) && (
                        <a
                          href={explorerTxUrl(inv.mintTx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                        >
                          Mint Tx <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {isRealTx(inv.repayTx) && (
                        <a
                          href={explorerTxUrl(inv.repayTx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                        >
                          Repay Tx <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {(inv.status === "DRAFT" || inv.status === "CONFIRMED") && (
                    <button
                      type="button"
                      disabled={isConfirming}
                      onClick={() => void handleConfirm(inv)}
                      className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-purple-800 disabled:opacity-70"
                    >
                      {isConfirming ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Generating zero-knowledge proof…
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-4 w-4" />
                          {inv.status === "CONFIRMED"
                            ? "Retry Cardano Mint"
                            : "Confirm (ZK Proof)"}
                        </>
                      )}
                    </button>
                  )}

                  {inv.status === "FUNDED" && (
                    <button
                      type="button"
                      disabled={isRepaying}
                      onClick={() => void handleRepay(inv)}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-70"
                    >
                      {isRepaying ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Signing in Lace…
                        </>
                      ) : (
                        <>
                          <Banknote className="h-4 w-4" />
                          Repay {inv.faceValue.toLocaleString()} tLKR
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
