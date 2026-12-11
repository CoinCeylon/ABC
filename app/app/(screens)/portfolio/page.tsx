"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { Wallet, CheckCircle2, Loader2, ExternalLink } from "lucide-react";
import { listInvoices, patchInvoice } from "@/lib/api";
import { redeem, findRepayUtxo } from "@/lib/redeem";
import {
  INVOICE_POLICY,
  isCardanoConfigured,
  explorerTxUrl,
} from "@/lib/cardano";
import type { InvoiceRecord } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { useWalletRefresh } from "@/components/Providers";

interface PortfolioItem {
  invoiceId: string;
  heldInWallet: boolean;
  record?: InvoiceRecord;
  repayableOnChain: boolean;
}

function isRealTx(tx?: string | null): tx is string {
  return Boolean(tx && !tx.startsWith("fake-"));
}

export default function PortfolioPage() {
  const { connected, wallet } = useWallet();
  const { showToast } = useToast();
  const { triggerBalanceRefresh, refreshTick } = useWalletRefresh();

  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [collectingId, setCollectingId] = useState<string | null>(null);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    try {
      const invList = await listInvoices().catch(() => [] as InvoiceRecord[]);
      const byId = new Map<string, InvoiceRecord>();
      for (const rec of invList) {
        if (rec.id) byId.set(rec.id.toLowerCase(), rec);
      }

      const walletAssetIds = new Set<string>();
      if (connected && wallet && isCardanoConfigured()) {
        const assets = await wallet.getAssets();
        for (const a of assets) {
          if (a.policyId.toLowerCase() === INVOICE_POLICY.toLowerCase()) {
            walletAssetIds.add(a.assetName.toLowerCase());
          }
        }
      }

      const combinedIds = new Set<string>(walletAssetIds);
      for (const rec of invList) {
        if (
          rec.id &&
          (rec.status === "FUNDED" ||
            rec.status === "REPAID" ||
            rec.status === "CLOSED")
        ) {
          combinedIds.add(rec.id.toLowerCase());
        }
      }

      const nextItems: PortfolioItem[] = [];
      for (const id of combinedIds) {
        const rec = byId.get(id);
        let repayableOnChain = rec?.status === "REPAID";
        if (
          !repayableOnChain &&
          isCardanoConfigured() &&
          rec?.status !== "CLOSED"
        ) {
          const utxo = await findRepayUtxo(id, rec?.repayTx).catch(
            () => undefined
          );
          if (utxo) repayableOnChain = true;
        }
        nextItems.push({
          invoiceId: id,
          heldInWallet: walletAssetIds.has(id),
          record: rec,
          repayableOnChain,
        });
      }

      setItems(nextItems);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load portfolio",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  }, [connected, wallet, showToast]);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio, refreshTick]);

  async function handleCollect(item: PortfolioItem) {
    if (!connected || !wallet) {
      showToast({
        type: "error",
        title: "Wallet not connected",
        message: "Connect the Investor Lace wallet holding this invoice token.",
      });
      return;
    }

    setCollectingId(item.invoiceId);
    try {
      const txHash = await redeem(
        wallet,
        item.invoiceId,
        item.record?.repayTx
      );
      if (item.record?.localId) {
        await patchInvoice(item.record.localId, {
          status: "CLOSED",
          redeemTx: txHash,
        });
      }
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: "Collected Repayment & Burned Invoice Token",
        message: "Full face value tLKR has been sent to your wallet.",
        txHash,
      });
      await loadPortfolio();
    } catch (err) {
      showToast({
        type: "error",
        title: "Collect failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCollectingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Investor Portfolio
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Invoice tokens read from your connected Lace wallet. Once the buyer
            repays, burn the token to collect face value automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPortfolio()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh Portfolio
        </button>
      </div>

      {!connected && (
        <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900">
          <Wallet className="h-4 w-4 shrink-0 text-blue-600" />
          Connect your Investor Lace wallet in the top right to inspect held
          invoice tokens on Preprod.
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Reading wallet assets and repay contract…
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No invoice tokens found in this wallet yet. Visit the Market tab to
          fund an invoice.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const rec = item.record;
            const status =
              rec?.status ?? (item.repayableOnChain ? "REPAID" : "FUNDED");
            const canCollect =
              status === "REPAID" ||
              (item.repayableOnChain && status !== "CLOSED");
            const isCollecting = collectingId === item.invoiceId;

            return (
              <div
                key={item.invoiceId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <StatusBadge status={status} />
                    {item.heldInWallet && (
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-blue-200">
                        Held in connected Lace wallet
                      </span>
                    )}
                    {rec && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        Grade {rec.grade}
                      </span>
                    )}
                  </div>

                  <p className="font-mono text-xs text-slate-600">
                    Token ID: {item.invoiceId}
                  </p>

                  {rec && (
                    <p className="text-sm text-slate-700">
                      Expected payout:{" "}
                      <strong className="text-slate-900">
                        {rec.faceValue.toLocaleString()} tLKR
                      </strong>{" "}
                      · Paid{" "}
                      <strong className="text-slate-800">
                        {rec.price.toLocaleString()} tLKR
                      </strong>{" "}
                      · Due {rec.dueDate}
                    </p>
                  )}

                  {(rec?.buyTx || rec?.repayTx || rec?.redeemTx) && (
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                      {isRealTx(rec.buyTx) && (
                        <a
                          href={explorerTxUrl(rec.buyTx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                        >
                          Buy Tx <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {isRealTx(rec.repayTx) && (
                        <a
                          href={explorerTxUrl(rec.repayTx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                        >
                          Repay Tx <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {isRealTx(rec.redeemTx) && (
                        <a
                          href={explorerTxUrl(rec.redeemTx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                        >
                          Collect Tx <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  {canCollect ? (
                    <button
                      type="button"
                      disabled={isCollecting}
                      onClick={() => void handleCollect(item)}
                      className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60"
                    >
                      {isCollecting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Burning & Collecting…
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4" />
                          Collect{" "}
                          {rec ? `${rec.faceValue.toLocaleString()} tLKR` : ""}
                        </>
                      )}
                    </button>
                  ) : status === "CLOSED" ? (
                    <span className="text-xs font-semibold text-teal-700">
                      Collected & Burned
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Waiting for buyer repayment
                    </span>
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
