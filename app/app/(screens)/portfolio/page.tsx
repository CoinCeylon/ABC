"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { CheckCircle2, Loader2, Wallet } from "lucide-react";
import { listInvoices, recordEvent } from "@/lib/api";
import { redeemLots } from "@/lib/redeem";
import { INVOICE_POLICY, isCardanoConfigured } from "@/lib/cardano";
import { LOTS, isLotInvoice, lotFace, lotPrice, lotWord, lotsSold } from "@/lib/lots";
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
  mine: number; // lots this wallet bought, kept or collected (everyone's when no wallet is connected)
  collected: number;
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
            nextItems.push({ invoiceId: id, record, held: 0, mine: LOTS, collected: LOTS });
          }
          continue;
        }
        const count = (list: { lots: number; addr: string }[] = []) =>
          list.filter((e) => !me || e.addr === me).reduce((t, e) => t + e.lots, 0);
        const collected = count(record.collections);
        // right after buying, the wallet can take a minute to show the new tokens
        const mine = Math.max(count(record.purchases), inWallet + collected);
        if (mine > 0) nextItems.push({ invoiceId: id, record, held: inWallet, mine, collected });
      }
      // tokens in the wallet that this app has no record of
      for (const [invoiceId, n] of held) {
        nextItems.push({ invoiceId, held: n, mine: n, collected: 0 });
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
            value: money(total((r, i) => lotPrice(r) * (i.mine - i.collected))),
            unit: "tLKR",
          },
          {
            label: "Ready to collect",
            value: money(
              total((r, i) =>
                r.status === "REPAID" ? lotFace(r) * (connected ? i.held : i.mine - i.collected) : 0
              )
            ),
            unit: "tLKR",
          },
          {
            label: "Profit collected",
            value: money(total((r, i) => (lotFace(r) - lotPrice(r)) * i.collected)),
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
                      ? `${item.mine} of ${lotWord(LOTS)} · Grade ${rec.grade} · ${money(lotPrice(rec))} tLKR each`
                      : `Whole invoice · Grade ${rec.grade} · paid ${money(rec.price)} tLKR`
                    : `${lotWord(item.held)}, not in this app's records`}
                  {rec && item.held > 0 && ` · ${item.held} in your Lace wallet`}
                </>
              }
              amount={rec ? lotFace(rec) * item.mine : null}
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
                    {rec.purchases?.map((p) => (
                      <TxLink key={p.tx} tx={p.tx} label={`Bought ${p.lots}`} />
                    ))}
                    <TxLink tx={rec.repayTx} label="Repay Tx" />
                    <TxLink tx={rec.redeemTx} label="Collect Tx" />
                    {rec.collections?.map((c) => (
                      <TxLink key={c.tx} tx={c.tx} label={`Collected ${c.lots}`} />
                    ))}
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
                      : `Collect ${rec ? `${money(lotFace(rec) * item.held)} tLKR` : ""}`}
                  </button>
                ) : (
                  <span className="text-sm text-slate-500">
                    {item.mine > 0 && item.collected === item.mine
                      ? "Collected, tokens burned"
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
