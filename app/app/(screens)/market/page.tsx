"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { Lock, TrendingUp, Loader2 } from "lucide-react";
import { listMarket, patchInvoice } from "@/lib/api";
import { buy } from "@/lib/buy";
import { split } from "@/lib/pricing";
import type { MarketListing } from "@/lib/types";
import { useToast } from "@/components/Toast";
import { useWalletRefresh } from "@/components/Providers";

export default function MarketPage() {
  const { connected, wallet } = useWallet();
  const { showToast } = useToast();
  const { triggerBalanceRefresh } = useWalletRefresh();

  const [listings, setListings] = useState<MarketListing[]>([]);
  const [loading, setLoading] = useState(true);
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

  async function handleFund(item: MarketListing) {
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
      const txHash = await buy(
        wallet,
        item.id,
        item.price,
        item.supplierAddr
      );
      const investorAddr = await Promise.resolve(wallet.getChangeAddress()).catch(
        () => undefined
      );
      await patchInvoice(item.localId, {
        status: "FUNDED",
        buyTx: txHash,
        investorAddr,
      });
      triggerBalanceRefresh();
      showToast({
        type: "success",
        title: "Invoice Funded! Supplier paid in the same transaction",
        message: `You now hold invoice token ${item.id.slice(0, 12)}…`,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Invoice Market (Investor)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Buy verified short-term receivables at a discount. Payout at
            maturity is automatic on Cardano.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadMarket()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Refresh Market
        </button>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-purple-200 bg-purple-50/70 p-4 text-xs text-purple-950">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-purple-700" />
        <p>
          <strong>Midnight Privacy Guarantee:</strong> Buyer and supplier names
          are never exposed here or on-chain. You see only the verified status (
          <em>Approved buyer</em>), credit grade, amount band, due date, and
          discounted Cardano price.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading listed invoice tokens…
        </div>
      ) : listings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No invoice tokens are currently listed in the market contract.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {listings.map((item) => {
            const isFunding = fundingId === item.id;
            const { toSupplier, toPlatform } = split(item.price);
            const returnPct = (item.returnPa * 100).toFixed(1);
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      Approved buyer
                    </span>
                    <span className="rounded-full bg-brand-navy px-2.5 py-0.5 text-xs font-bold text-white">
                      Grade {item.grade}
                    </span>
                  </div>

                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                      {item.bandLabel} band
                    </p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {item.price.toLocaleString()}{" "}
                      <span className="text-sm font-medium text-slate-500">
                        tLKR
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      Face value at maturity:{" "}
                      <strong className="text-slate-700">
                        {item.faceValue.toLocaleString()} tLKR
                      </strong>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="text-slate-500">Due date</span>
                      <p className="font-semibold text-slate-900">
                        {item.dueDate} ({item.dueDays}d)
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Return</span>
                      <p className="flex items-center gap-1 font-semibold text-emerald-700">
                        <TrendingUp className="h-3.5 w-3.5" />
                        {returnPct}% p.a.
                      </p>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-400">
                    <span className="font-mono">
                      Token: {item.id.slice(0, 10)}…{item.id.slice(-6)}
                    </span>
                  </div>
                </div>

                <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                  <p className="text-[11px] text-slate-500">
                    Atomic split: {toSupplier.toLocaleString()} tLKR to supplier
                    · {toPlatform.toLocaleString()} tLKR (1%) platform fee
                  </p>
                  <button
                    type="button"
                    disabled={isFunding}
                    onClick={() => void handleFund(item)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isFunding ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Signing in Lace…
                      </>
                    ) : (
                      "Fund"
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
