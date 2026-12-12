"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@meshsdk/react";
import { CheckCircle2, Loader2, Tag, Wallet } from "lucide-react";
import { listInvoices, recordEvent } from "@/lib/api";
import { redeemLots } from "@/lib/redeem";
import { INVOICE_POLICY, isCardanoConfigured } from "@/lib/cardano";
import { LOTS, isLotInvoice, lotFace, lotWord, lotsSold, position } from "@/lib/lots";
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
  record?: InvoiceRecord;
  held: number; // lot tokens in the connected wallet right now
  // this wallet's position (everyone's together when no wallet is connected)
  owned: number; // in the wallet or offered for sale
  offered: number;
  collected: number;
  sold: number;
  perLot: number; // average price paid
  invested: number;
  profit: number;
}

export default function PortfolioPage() {
  const { connected, wallet } = useWallet();
  const { showToast } = useToast();
  const { triggerBalanceRefresh, refreshTick } = useWalletRefresh();

  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [collectingId, setCollectingId] = useState<string | null>(null);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    try {
      const invList = await listInvoices().catch(() => [] as InvoiceRecord[]);
      const held = new Map<string, number>();
      let me: string | null = null;
      if (connected && wallet && isCardanoConfigured()) {
        me = await wallet.getChangeAddress();
        for (const a of await wallet.getAssets()) {
          if (a.policyId.toLowerCase() === INVOICE_POLICY.toLowerCase()) {
            held.set(a.assetName.toLowerCase(), Number(a.quantity));
          }
        }
      }

      const nextItems: PortfolioItem[] = [];
      for (const record of invList) {
        if (!record.id) continue;
        const id = record.id.toLowerCase();
        const inWallet = held.get(id) ?? 0;
        held.delete(id);

        if (!isLotInvoice(record)) {
          // sold whole, before lots existed: history only
          if (record.status === "CLOSED" && (!me || record.investorAddr === me)) {
            nextItems.push({
              invoiceId: id,
              record,
              held: 0,
              owned: 0,
              offered: 0,
              collected: LOTS,
              sold: 0,
              perLot: 0,
              invested: 0,
              profit: record.faceValue - record.price,
            });
          }
          continue;
        }
        const p = position(record, me);
        if (p.owned + p.collected + p.sold + inWallet > 0) {
          nextItems.push({ invoiceId: id, record, held: inWallet, ...p });
        }
      }
      // tokens in the wallet that this app has no record of
      for (const [invoiceId, n] of held) {
        nextItems.push({
          invoiceId,
          held: n,
          owned: n,
          offered: 0,
          collected: 0,
          sold: 0,
          perLot: 0,
          invested: 0,
          profit: 0,
        });
      }

      setItems(nextItems);
      setMe(me);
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
    const rec = item.record;
    if (!rec) return;
    if (!connected || !wallet) {
      showToast({
        type: "error",
        title: "Wallet not connected",
        message: "Connect the Investor Lace wallet holding these lots.",
      });
      return;
    }

    setCollectingId(item.invoiceId);
    try {
      const txHash = await redeemLots(wallet, item.invoiceId, item.held, lotFace(rec));
      await recordEvent(rec.localId, {
        event: "COLLECTED",
        tx: txHash,
        lots: item.held,
        addr: await wallet.getChangeAddress(),
      });
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: `Collected ${lotWord(item.held)}`,
        message: `${money(lotFace(rec) * item.held)} tLKR sent to your wallet, and the lot tokens were burned.`,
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

  const rows = items.map((item) => ({
    item,
    status: item.record?.status ?? ("FUNDED" as const),
    canCollect: item.record?.status === "REPAID" && item.held > 0,
  }));
  const total = (pick: (rec: InvoiceRecord, item: PortfolioItem) => number) =>
    items.reduce((t, i) => t + (i.record ? pick(i.record, i) : 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your funded invoices"
        text="Once the buyer repays, collect the full value of every lot you hold. Each lot token is burned as you collect."
      >
        <button type="button" onClick={() => void loadPortfolio()} className={btn.plain}>
          Refresh
        </button>
      </PageHeader>

      <Stats
        items={[
          {
            label: "Invested, still open",
            value: money(total((_, i) => i.invested)),
            unit: "tLKR",
          },
          {
            label: "Ready to collect",
            value: money(
              total((r, i) =>
                r.status === "REPAID" ? lotFace(r) * (connected ? i.held : i.owned) : 0
              )
            ),
            unit: "tLKR",
          },
          {
            label: "Profit so far",
            value: money(total((_, i) => i.profit)),
            unit: "tLKR",
            tone: "good",
          },
        ]}
      />

      {!connected && (
        <p className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 px-5 py-4 text-sm text-teal-950">
          <Wallet className="h-4 w-4 shrink-0 text-brand-teal" />
          Connect your Lace wallet at the top right to see your own lots and to
          collect. Until then, this shows everyone's.
        </p>
      )}

      <InvoiceTable
        title="Invoice lots"
        loading={loading}
        loadingText="Reading your wallet…"
        emptyText="No lots yet. Buy some from the Market."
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
                  {rec
                    ? isLotInvoice(rec)
                      ? [
                          `${item.owned + item.collected} of ${lotWord(LOTS)}`,
                          rec.showBuyer && rec.buyerName,
                          `Grade ${rec.grade}`,
                          item.perLot > 0 && `${money(item.perLot)} tLKR each`,
                          item.offered > 0 && `${item.offered} offered for sale`,
                          item.sold > 0 && `${item.sold} resold`,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : `Whole invoice · Grade ${rec.grade} · paid ${money(rec.price)} tLKR`
                    : `${lotWord(item.held)}, not in this app's records`}
                  {rec && item.held > 0 && ` · ${item.held} in your Lace wallet`}
                </>
              }
              amount={rec ? lotFace(rec) * (item.owned + item.collected) : null}
              amountNote={rec ? `Due ${rec.dueDate}` : undefined}
              status={status}
              links={
                rec && (
                  <>
                    <span>{rec.localId}</span>
                    {rec.status === "LISTED" && (
                      <span>{lotsSold(rec)} of {lotWord(LOTS)} sold so far</span>
                    )}
                    <TxLink tx={rec.buyTx} label="Buy Tx" />
                    {rec.purchases?.filter((p) => !me || p.addr === me).map((p) => (
                      <TxLink key={p.tx} tx={p.tx} label={`Bought ${p.lots}`} />
                    ))}
                    <TxLink tx={rec.repayTx} label="Repay Tx" />
                    <TxLink tx={rec.redeemTx} label="Collect Tx" />
                    {rec.collections?.filter((c) => !me || c.addr === me).map((c) => (
                      <TxLink key={c.tx} tx={c.tx} label={`Collected ${c.lots}`} />
                    ))}
                  </>
                )
              }
              action={
                rec && connected && status === "REPAID" && item.offered > 0 ? (
                  <Link href={`/trade?invoice=${rec.localId}`} className={btn.plain}>
                    Take back {lotWord(item.offered)} first
                  </Link>
                ) : rec && item.held > 0 && (status === "LISTED" || status === "FUNDED") ? (
                  <Link href={`/trade?invoice=${rec.localId}`} className={btn.plain}>
                    <Tag className="h-4 w-4" /> Sell before the due date
                  </Link>
                ) : canCollect ? (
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
                      : `Collect ${rec ? `${money(lotFace(rec) * item.held)} tLKR` : ""}`}
                  </button>
                ) : (
                  <span className="text-sm text-slate-500">
                    {item.owned === 0
                      ? item.collected > 0
                        ? "Collected, tokens burned"
                        : "All your lots are resold"
                      : status === "REPAID"
                      ? "Repaid, ready for the lot holder to collect"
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
