"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { CheckCircle2, Loader2, Wallet } from "lucide-react";
import { listInvoices, patchInvoice } from "@/lib/api";
import { redeem, findRepayUtxo } from "@/lib/redeem";
import {
  INVOICE_POLICY,
  isCardanoConfigured,
} from "@/lib/cardano";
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

interface PortfolioItem {
  invoiceId: string;
  heldInWallet: boolean;
  record?: InvoiceRecord;
  repayableOnChain: boolean;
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

  const rows = items.map((item) => {
    const status =
      item.record?.status ?? (item.repayableOnChain ? "REPAID" : "FUNDED");
    const canCollect =
      status === "REPAID" || (item.repayableOnChain && status !== "CLOSED");
    return { item, status, canCollect };
  });
  const open = rows.filter((r) => r.status !== "CLOSED");
  const ready = rows.filter((r) => r.canCollect);
  const closed = rows.filter((r) => r.status === "CLOSED");
  const total = (
    list: typeof rows,
    pick: (rec: InvoiceRecord) => number
  ): number =>
    list.reduce((t, r) => t + (r.item.record ? pick(r.item.record) : 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your funded invoices"
        text="Once the buyer repays, burn the invoice token to collect its full face value."
      >
        <button type="button" onClick={() => void loadPortfolio()} className={btn.plain}>
          Refresh
        </button>
      </PageHeader>

      <Stats
        items={[
          {
            label: "Invested, still open",
            value: money(total(open, (r) => r.price)),
            unit: "tLKR",
          },
          {
            label: "Ready to collect",
            value: money(total(ready, (r) => r.faceValue)),
            unit: "tLKR",
          },
          {
            label: "Profit collected",
            value: money(total(closed, (r) => r.faceValue - r.price)),
            unit: "tLKR",
            tone: "good",
          },
        ]}
      />

      {!connected && (
        <p className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 px-5 py-4 text-sm text-teal-950">
          <Wallet className="h-4 w-4 shrink-0 text-brand-teal" />
          Connect your Lace wallet at the top right to see which tokens you hold
          and to collect.
        </p>
      )}

      <InvoiceTable
        title="Invoice tokens"
        loading={loading}
        loadingText="Reading wallet assets and repay contract…"
        emptyText="No invoice tokens yet. Fund one from the Market."
        count={rows.length}
      >
        {rows.map(({ item, status, canCollect }) => {
          const rec = item.record;
          const isCollecting = collectingId === item.invoiceId;
          return (
            <InvoiceRow
              key={item.invoiceId}
              title={
                <span className="font-mono text-sm" title={item.invoiceId}>
                  {item.invoiceId.slice(0, 14)}…{item.invoiceId.slice(-8)}
                </span>
              }
              meta={
                <>
                  {rec ? `Grade ${rec.grade} · paid ${money(rec.price)} tLKR` : "Not in this app's records"}
                  {item.heldInWallet && " · held in your Lace wallet"}
                </>
              }
              amount={rec ? rec.faceValue : null}
              amountNote={rec ? `Due ${rec.dueDate}` : undefined}
              status={status}
              links={
                rec && (
                  <>
                    <span>{rec.localId}</span>
                    <TxLink tx={rec.buyTx} label="Buy Tx" />
                    <TxLink tx={rec.repayTx} label="Repay Tx" />
                    <TxLink tx={rec.redeemTx} label="Collect Tx" />
                  </>
                )
              }
              action={
                canCollect ? (
                  <button
                    type="button"
                    disabled={isCollecting}
                    onClick={() => void handleCollect(item)}
                    className={btn.primary}
                  >
                    {isCollecting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {isCollecting
                      ? "Burning and collecting…"
                      : `Collect ${rec ? `${money(rec.faceValue)} tLKR` : ""}`}
                  </button>
                ) : (
                  <span className="text-sm text-slate-500">
                    {status === "CLOSED"
                      ? "Collected, token burned"
                      : "Waiting for the buyer to repay"}
                  </span>
                )
              }
            />
          );
        })}
      </InvoiceTable>
    </div>
  );
}
