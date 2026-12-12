"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWallet } from "@meshsdk/react";
import { listInvoices, listTrade, recordEvent } from "@/lib/api";
import { buyLots, offerLots, takeBackLots } from "@/lib/buy";
import { INVOICE_POLICY, isCardanoConfigured } from "@/lib/cardano";
import { fairLot, lotFace, lotWord } from "@/lib/lots";
import type { InvoiceRecord, Offer, TradeListing } from "@/lib/types";
import { PageHeader, Stats, TxLink, btn, money } from "@/components/ui";
import { PriceChart } from "@/components/PriceChart";
import { OfferList, PriceBoard, SellForm, lowestPrice } from "@/components/TradePanels";
import { useToast } from "@/components/Toast";
import { useWalletRefresh } from "@/components/Providers";

const panel = "overflow-hidden rounded-xl border border-slate-200 bg-white";

export default function TradePage() {
  const { connected, wallet } = useWallet();
  const { showToast } = useToast();
  const { triggerBalanceRefresh, refreshTick } = useWalletRefresh();

  const [items, setItems] = useState<TradeListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [held, setHeld] = useState<Record<string, number>>({});
  const [records, setRecords] = useState<InvoiceRecord[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listTrade());
      if (connected && wallet && isCardanoConfigured()) {
        const lots: Record<string, number> = {};
        for (const a of await wallet.getAssets()) {
          if (a.policyId.toLowerCase() === INVOICE_POLICY.toLowerCase()) {
            lots[a.assetName.toLowerCase()] = Number(a.quantity);
          }
        }
        setHeld(lots);
        setRecords(await listInvoices());
        setMe(await wallet.getChangeAddress());
      } else {
        setHeld({});
        setMe(null);
      }
    } catch (err) {
      showToast({
        type: "error",
        title: "Failed to load the trade screen",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  }, [connected, wallet, showToast]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  // the Portfolio links here with the invoice to sell
  useEffect(() => {
    setPickedId(new URLSearchParams(window.location.search).get("invoice"));
  }, []);

  const item = items.find((i) => i.localId === pickedId) ?? items[0];

  /** Send one wallet transaction, record it, then refresh. */
  async function run(
    key: string,
    failed: string,
    work: (addr: string) => Promise<{ title: string; message: string; txHash: string }>
  ) {
    if (!connected || !wallet) {
      showToast({
        type: "error",
        title: "Wallet not connected",
        message: "Connect Lace (Preprod) at the top right to trade.",
      });
      return;
    }
    setBusy(key);
    try {
      const done = await work(await wallet.getChangeAddress());
      showToast({ type: "success", ...done });
      triggerBalanceRefresh(); // also reloads this page
    } catch (err) {
      showToast({
        type: "error",
        title: failed,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(null);
    }
  }

  const buy = (t: TradeListing, o: Offer, lots: number) =>
    run(`${o.addr}-${o.price}`, "Buying failed", async (addr) => {
      const txHash = await buyLots(wallet, t.id, lots, o.price, o.addr);
      await recordEvent(t.localId, {
        event: "RESOLD",
        tx: txHash,
        lots,
        price: o.price,
        from: o.addr,
        addr,
      });
      return {
        title: `Bought ${lotWord(lots)} from another investor`,
        message: `You collect ${money(lotFace(t) * lots)} tLKR when the buyer repays.`,
        txHash,
      };
    });

  const withdraw = (t: TradeListing, o: Offer) =>
    run(`${o.addr}-${o.price}`, "Taking the lots back failed", async () => {
      const txHash = await takeBackLots(wallet, t.id, o.price, o.lots);
      await recordEvent(t.localId, {
        event: "OFFER_WITHDRAWN",
        tx: txHash,
        price: o.price,
        addr: o.addr,
      });
      return {
        title: `${lotWord(o.lots)} back in your wallet`,
        message: "Your offer is no longer for sale.",
        txHash,
      };
    });

  const sell = (t: TradeListing, lots: number, price: number) =>
    run("sell", "Offering the lots failed", async (addr) => {
      const txHash = await offerLots(wallet, t.id, lots, price);
      await recordEvent(t.localId, { event: "OFFERED", tx: txHash, lots, price, addr });
      return {
        title: `${lotWord(lots)} offered at ${money(price)} tLKR each`,
        message: "You are paid the moment another investor buys. You can take them back any time.",
        txHash,
      };
    });

  const trades = item ? [...item.trades].reverse() : [];
  const low = item ? lowestPrice(item) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trade lots with other investors"
        text="Sell before the due date if you need your money back early, or buy lots from someone who does."
      >
        <button type="button" onClick={() => void load()} className={btn.plain}>
          Refresh
        </button>
      </PageHeader>

      {!item ? (
        <p className={`${panel} px-5 py-12 text-center text-sm text-slate-500`}>
          {loading
            ? "Loading prices…"
            : "Nothing to trade yet. Lots appear here once an invoice is listed on the Market."}
        </p>
      ) : (
        <>
          <PriceBoard items={items} picked={item.localId} onPick={setPickedId} />

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="min-w-0 space-y-6">
              <Stats
                items={[
                  { label: "Fair value today", value: money(fairLot(item)), unit: "tLKR" },
                  {
                    label: "Last trade",
                    value: trades[0] ? money(trades[0].price) : "None",
                    unit: trades[0] && "tLKR",
                  },
                  {
                    label: "Lowest price",
                    value: low ? money(low) : "None",
                    unit: low ? "tLKR" : undefined,
                  },
                ]}
              />

              <section className={`${panel} p-5`}>
                <h2 className="mb-1 text-base font-semibold text-brand-navy">
                  {item.localId}: price until the due date
                </h2>
                <PriceChart item={item} />
                <p className="mt-2 text-[13px] text-slate-500">
                  Fair value is the full payout less grade {item.grade}&apos;s
                  yearly rate for the days left. Sellers can ask for more or
                  less.
                </p>
              </section>

              <section className={panel}>
                <h2 className="border-b border-slate-200 px-5 py-3.5 text-base font-semibold text-brand-navy">
                  Recent trades
                </h2>
                {trades.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm text-slate-500">
                    No lots of this invoice have been resold yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {trades.slice(0, 8).map((t) => (
                      <li
                        key={t.tx}
                        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3"
                      >
                        <span className="text-slate-500">
                          {new Date(t.at).toLocaleString("en-GB", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900">
                          {lotWord(t.lots)} at {money(t.price)}
                        </span>
                        <TxLink tx={t.tx} label="Trade Tx" />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <div className="space-y-6">
              <OfferList
                key={`offers-${item.localId}`}
                item={item}
                me={me}
                busy={busy}
                onBuy={(o, lots) => void buy(item, o, lots)}
                onWithdraw={(o) => void withdraw(item, o)}
              />
              {item.status !== "REPAID" && (
                <SellForm
                  key={`sell-${item.localId}`}
                  item={item}
                  me={me}
                  held={held[item.id.toLowerCase()] ?? 0}
                  record={records.find((r) => r.localId === item.localId)}
                  busy={busy}
                  onSell={(lots, price) => void sell(item, lots, price)}
                />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
