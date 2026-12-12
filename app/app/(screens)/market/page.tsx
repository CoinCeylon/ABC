"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { Loader2, Lock, Minus, Plus, ShieldCheck, TrendingUp } from "lucide-react";
import { listMarket, recordEvent } from "@/lib/api";
import { buyLots } from "@/lib/buy";
import { lotFace, lotPrice, lotWord, splitLots } from "@/lib/lots";
import type { MarketListing } from "@/lib/types";
import { LotsBar, PageHeader, Stats, btn, money } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { useWalletRefresh } from "@/components/Providers";

export default function MarketPage() {
  const { connected, wallet } = useWallet();
  const { showToast } = useToast();
  const { triggerBalanceRefresh } = useWalletRefresh();

  const [listings, setListings] = useState<MarketListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [fundingId, setFundingId] = useState<string | null>(null);

  const loadMarket = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listMarket();
      setListings(data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load market",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadMarket();
  }, [loadMarket]);

  const lotsLeft = (l: MarketListing) => l.lots - l.lotsSold;
  const picked = (l: MarketListing) => Math.min(picks[l.id] ?? 1, lotsLeft(l));

  async function handleFund(item: MarketListing) {
    const lots = picked(item);
    if (!connected || !wallet) {
      showToast({
        type: "error",
        title: "Wallet not connected",
        message: "Connect the Investor Lace wallet (Preprod) to fund this invoice.",
      });
      return;
    }

    setFundingId(item.id);
    try {
      const txHash = await buyLots(
        wallet,
        item.id,
        lots,
        lotPrice(item),
        item.supplierAddr
      );
      await recordEvent(item.localId, {
        event: "BOUGHT",
        tx: txHash,
        lots,
        addr: await wallet.getChangeAddress(),
      });
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: `${lotWord(lots)} funded. Supplier paid in the same transaction`,
        message: `You collect ${money(lotFace(item) * lots)} tLKR when the buyer repays.`,
        txHash,
      });
      await loadMarket();
    } catch (err) {
      showToast({
        type: "error",
        title: "Fund transaction failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setFundingId(null);
    }
  }

  const totalPrice = listings.reduce((total, l) => total + lotPrice(l) * lotsLeft(l), 0);
  const bestReturn = Math.max(0, ...listings.map((l) => l.returnPa));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices you can fund"
        text="Every invoice is split into 10 equal lots. Buy as many as you like below face value, and collect the full amount when the buyer repays."
      >
        <button type="button" onClick={() => void loadMarket()} className={btn.plain}>
          Refresh
        </button>
      </PageHeader>

      <Stats
        items={[
          { label: "Invoices listed", value: String(listings.length) },
          { label: "Still to fund", value: money(totalPrice), unit: "tLKR" },
          {
            label: "Best return",
            value: listings.length ? `${(bestReturn * 100).toFixed(1)}%` : "0%",
            unit: "a year",
            tone: "good",
          },
        ]}
      />

      <p className="flex items-start gap-3 rounded-xl bg-violet-100 px-5 py-4 text-sm text-violet-950">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-violet-700" />
        <span>
          <strong>Names stay private.</strong> Midnight proved that an approved
          buyer confirmed each invoice, without showing who the buyer or
          supplier is.
        </span>
      </p>

      {loading && listings.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading listed invoice tokens…
        </p>
      ) : listings.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
          No invoices are listed right now. One appears here after a buyer
          confirms it.
        </p>
      ) : (
        <div className="space-y-4">
          {listings.map((item) => {
            const isFunding = fundingId === item.id;
            const lots = picked(item);
            const { toSupplier, toPlatform } = splitLots(item.price, lots);
            const pay = lotPrice(item) * lots;
            const collect = lotFace(item) * lots;
            const pick = (n: number) =>
              setPicks((p) => ({ ...p, [item.id]: n }));
            const step =
              "flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40";
            return (
              <article
                key={item.id}
                className="grid overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-[minmax(0,1fr)_17rem]"
              >
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="rounded-md bg-brand-navy px-2 py-0.5 font-bold text-white">
                      Grade {item.grade}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-brand-teal">
                      <ShieldCheck className="h-4 w-4" /> Approved buyer
                    </span>
                    <span className="text-slate-500">{item.bandLabel}</span>
                  </div>
                  <div className="mt-5">
                    <LotsBar sold={item.lotsSold} total={item.lots} />
                  </div>
                  <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                    <div>
                      <dt className="text-[13px] text-slate-500">You collect</dt>
                      <dd className="text-lg font-bold tabular-nums text-brand-navy">
                        {money(collect)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[13px] text-slate-500">Your profit</dt>
                      <dd className="text-lg font-bold tabular-nums text-brand-teal">
                        +{money(collect - pay)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[13px] text-slate-500">
                        Due in {item.dueDays} days
                      </dt>
                      <dd className="text-lg font-bold tabular-nums text-brand-navy">
                        {item.dueDate}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-5 border-t border-slate-100 pt-4 text-[13px] text-slate-500">
                    Whole invoice: {money(item.faceValue)} tLKR. Your payment splits in
                    one transaction: {money(toSupplier)} tLKR to the
                    supplier, {money(toPlatform)} tLKR (1%) platform fee. Token{" "}
                    <span className="font-mono text-xs" title={item.id}>
                      {item.id.slice(0, 10)}…{item.id.slice(-6)}
                    </span>
                  </p>
                </div>
                <div className="flex flex-col justify-between gap-5 border-t border-slate-200 bg-slate-50 p-5 sm:p-6 md:border-l md:border-t-0">
                  <div>
                    <p className="text-[13px] text-slate-500">Lots to buy</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="One lot fewer"
                        disabled={isFunding || lots <= 1}
                        onClick={() => pick(lots - 1)}
                        className={step}
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span
                        aria-live="polite"
                        className="w-8 text-center text-xl font-bold tabular-nums text-brand-navy"
                      >
                        {lots}
                      </span>
                      <button
                        type="button"
                        aria-label="One lot more"
                        disabled={isFunding || lots >= lotsLeft(item)}
                        onClick={() => pick(lots + 1)}
                        className={step}
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isFunding || lots >= lotsLeft(item)}
                        onClick={() => pick(lotsLeft(item))}
                        className="min-h-10 px-2 text-sm font-semibold text-brand-teal hover:underline disabled:opacity-40"
                      >
                        All {lotsLeft(item)}
                      </button>
                    </div>
                    <p className="mt-4 text-[13px] text-slate-500">You pay today</p>
                    <p className="text-[28px] font-bold leading-tight tabular-nums tracking-tight text-brand-navy">
                      {money(pay)}
                      <span className="ml-1 text-sm font-medium text-slate-500">
                        tLKR
                      </span>
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-brand-teal">
                      <TrendingUp className="h-4 w-4" />
                      {(item.returnPa * 100).toFixed(1)}% a year
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isFunding}
                    onClick={() => void handleFund(item)}
                    className={`${btn.primary} w-full`}
                  >
                    {isFunding && <Loader2 className="h-4 w-4 animate-spin" />}
                    {isFunding ? "Signing in Lace…" : `Fund ${lotWord(lots)}`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
