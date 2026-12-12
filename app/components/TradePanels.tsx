"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, Lock, Tag, Undo2 } from "lucide-react";
import {
  fairLot,
  lotFace,
  lotPrice,
  lotWord,
  offerProblem,
  position,
  returnAt,
  suggestedPrice,
} from "@/lib/lots";
import { split } from "@/lib/pricing";
import type { InvoiceRecord, Offer, TradeListing } from "@/lib/types";
import { LotStepper, btn, field, money } from "./ui";

// The parts of the Trade screen: price board, lots for sale, and the sell form.

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const panel = "overflow-hidden rounded-xl border border-slate-200 bg-white";
const heading =
  "border-b border-slate-200 px-5 py-3.5 text-base font-semibold text-brand-navy";
const empty = "px-5 py-8 text-center text-sm text-slate-500";

/** Lowest price a lot can be bought at now: from another investor, or new from the supplier. */
export function lowestPrice(item: TradeListing): number | null {
  if (item.status === "REPAID") return null;
  const prices = item.offers.map((o) => o.price);
  if (item.lotsLeft > 0) prices.push(lotPrice(item));
  return prices.length ? Math.min(...prices) : null;
}

/** What a lot last sold for between investors, or its first sale price if it has never been resold. */
export const priceNow = (item: TradeListing) =>
  item.trades[item.trades.length - 1]?.price ?? lotPrice(item);

/** The company that will pay, if it chose to show its name. */
export const payerName = (item: TradeListing) => item.buyerName ?? "Private buyer";

/** Change since the first sale, with a sign so it never depends on color alone. */
function Change({ item }: { item: TradeListing }) {
  if (!item.trades.length) return <span className="text-slate-500">Not resold yet</span>;
  const change = priceNow(item) / lotPrice(item) - 1;
  const text = `${Math.abs(change * 100).toFixed(2)}%`;
  if (text === "0.00%") return <span className="text-slate-500">{text}</span>;
  return change > 0 ? (
    <span className="text-emerald-700">+{text}</span>
  ) : (
    <span className="text-red-700">−{text}</span>
  );
}

/** Every open invoice with its prices, like a stock list. */
export function PriceBoard({
  items,
  picked,
  onPick,
}: {
  items: TradeListing[];
  picked: string;
  onPick: (localId: string) => void;
}) {
  const head = "px-3 py-2.5 text-right font-medium";
  const cell = "px-3 py-3 text-right tabular-nums";
  return (
    <section className={panel}>
      <h2 className={heading}>Prices for one lot (tLKR)</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] sm:min-w-[50rem] text-sm">
          <thead>
            <tr className="text-[13px] text-slate-500">
              <th className="px-5 py-2.5 text-left font-medium">Buyer who pays</th>
              <th className={head}>Price now</th>
              <th className={head}>Fair value today</th>
              <th className={head}>Lowest price</th>
              <th className={head}>Return a year</th>
              <th className={`${head} pr-5`}>Pays on due date</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const low = lowestPrice(i);
              const active = i.localId === picked;
              return (
                <tr
                  key={i.localId}
                  onClick={() => onPick(i.localId)}
                  className={`cursor-pointer border-t border-slate-100 ${
                    active ? "bg-teal-50" : "hover:bg-slate-50"
                  }`}
                >
                  <td className="px-5 py-3">
                    <button
                      type="button"
                      aria-pressed={active}
                      className="flex items-center gap-3 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-teal"
                    >
                      <span
                        aria-hidden="true"
                        className={`hidden h-9 w-9 shrink-0 sm:flex items-center justify-center rounded-lg text-[13px] font-semibold ${
                          i.buyerName ? "bg-brand-navy text-white" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {i.buyerName ? (
                          i.buyerName.split(" ").slice(0, 2).map((w) => w[0]).join("")
                        ) : (
                          <Lock className="h-4 w-4" />
                        )}
                      </span>
                      <span>
                        <span className="block font-semibold text-slate-900">{payerName(i)}</span>
                        <span className="block text-[13px] text-slate-500">
                          {i.localId} · Grade {i.grade}
                          <span className="block sm:inline"><span className="hidden sm:inline"> · </span>Due {i.dueDate}</span>
                        </span>
                      </span>
                    </button>
                  </td>
                  <td className={cell}>
                    <span className="block font-semibold text-brand-navy">{money(priceNow(i))}</span>
                    <span className="block text-[13px]">
                      <Change item={i} />
                    </span>
                  </td>
                  <td className={cell}>{money(fairLot(i))}</td>
                  <td className={cell}>{low ? money(low) : "None for sale"}</td>
                  <td className={`${cell} font-semibold text-brand-teal`}>
                    {low ? pct(returnAt(i, low)) : ""}
                  </td>
                  <td className={`${cell} pr-5`}>{money(lotFace(i))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-5 py-3 text-[13px] text-slate-500">
        Price now is what a lot last sold for between investors, or its first sale price if it has
        never been resold. The change is since the first sale. These are prices for lots of an
        invoice, not shares in the company.
      </p>
    </section>
  );
}

/** Lots for sale, cheapest first. My own offers can be taken back. */
export function OfferList({
  item,
  me,
  busy,
  onBuy,
  onWithdraw,
}: {
  item: TradeListing;
  me: string | null;
  busy: string | null;
  onBuy: (o: Offer, lots: number) => void;
  onWithdraw: (o: Offer) => void;
}) {
  const [picks, setPicks] = useState<Record<string, number>>({});
  const repaid = item.status === "REPAID";
  const offers = [...item.offers].sort((a, b) => a.price - b.price);
  const isBusy = busy !== null;

  return (
    <section className={panel}>
      <h2 className={heading}>For sale</h2>
      {item.lotsLeft > 0 && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <p className="font-semibold tabular-nums text-slate-900">
              {money(lotPrice(item))} tLKR
            </p>
            <p className="text-[13px] text-slate-500">
              {lotWord(item.lotsLeft)}, new from the supplier
            </p>
          </div>
          <Link href="/market" className={btn.plain}>
            Market <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
      {offers.length === 0 ? (
        <p className={empty}>No investor is selling this invoice right now.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {offers.map((o) => {
            const key = `${o.addr}-${o.price}`;
            const want = Math.min(picks[key] ?? 1, o.lots);
            const mine = o.addr === me;
            const signing = busy === key;
            return (
              <li key={key} className="space-y-3 px-5 py-4">
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold tabular-nums text-slate-900">
                      {money(o.price)} tLKR
                    </p>
                    {!repaid && (
                      <p className="text-[13px] font-semibold text-brand-teal">
                        {pct(returnAt(item, o.price))} a year
                      </p>
                    )}
                  </div>
                  <p className="text-[13px] text-slate-500">
                    {lotWord(o.lots)} from{" "}
                    {mine ? "you" : `investor …${o.addr.slice(-6)}`}
                  </p>
                </div>
                {mine ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onWithdraw(o)}
                    className={`${btn.plain} w-full`}
                  >
                    {signing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Undo2 className="h-4 w-4" />
                    )}
                    {signing ? "Signing in Lace…" : `Take back ${lotWord(o.lots)}`}
                  </button>
                ) : repaid ? (
                  <p className="text-[13px] text-slate-500">
                    The buyer has repaid. Only the seller can take these back.
                  </p>
                ) : (
                  <>
                    <LotStepper
                      value={want}
                      max={o.lots}
                      disabled={isBusy}
                      onChange={(n) => setPicks((p) => ({ ...p, [key]: n }))}
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onBuy(o, want)}
                      className={`${btn.primary} w-full`}
                    >
                      {signing && <Loader2 className="h-4 w-4 animate-spin" />}
                      {signing
                        ? "Signing in Lace…"
                        : `Buy ${lotWord(want)} for ${money(o.price * want)}`}
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Put my own lots up for sale at my price, with the result spelled out before signing. */
export function SellForm({
  item,
  me,
  held,
  record,
  busy,
  onSell,
}: {
  item: TradeListing;
  me: string | null;
  held: number;
  record?: InvoiceRecord;
  busy: string | null;
  onSell: (lots: number, price: number) => void;
}) {
  const [wanted, setWanted] = useState(1);
  const [typed, setTyped] = useState<string | null>(null);

  const mine = me && record ? position(record, me) : null;
  // the wallet can lag a minute behind, so never offer more than the records say is free
  const free = mine ? Math.min(held, mine.owned - mine.offered) : 0;

  if (!me || !mine || free < 1) {
    return (
      <section className={panel}>
        <h2 className={heading}>Sell your lots</h2>
        <p className={empty}>
          {!me
            ? "Connect Lace at the top right to sell lots you own."
            : mine && mine.owned > mine.offered
            ? "Your lots are on the way to your wallet. Refresh in a minute."
            : "You have no lots of this invoice to sell."}
        </p>
      </section>
    );
  }

  const lots = Math.min(wanted, free);
  const price = typed === null ? suggestedPrice(item, me) : Number(typed);
  const problem = offerProblem(item, price, me);
  const each = problem ? 0 : split(price).toSupplier;
  const gain = (each - mine.perLot) * lots;

  return (
    <section className={panel}>
      <h2 className={heading}>Sell your lots</h2>
      <form
        className="space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) onSell(lots, price);
        }}
      >
        <div>
          <p className="text-[13px] font-medium text-slate-700">Lots to sell</p>
          <LotStepper
            value={lots}
            max={free}
            disabled={busy !== null}
            onChange={setWanted}
          />
        </div>
        <label className="block text-[13px] font-medium text-slate-700">
          Your price for one lot (tLKR)
          <input
            type="number"
            value={typed ?? price}
            onChange={(e) => setTyped(e.target.value)}
            className={`${field} tabular-nums`}
          />
        </label>
        {problem ? (
          <p role="alert" className="text-[13px] text-red-700">
            {problem}.
          </p>
        ) : (
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">You receive, after 1% fee</dt>
              <dd className="font-semibold tabular-nums">{money(each * lots)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">
                {gain < 0 ? "Your loss" : "Your profit"}
              </dt>
              <dd
                className={`font-semibold tabular-nums ${
                  gain < 0 ? "text-red-700" : "text-brand-teal"
                }`}
              >
                {money(Math.abs(gain))}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">The next owner earns</dt>
              <dd className="tabular-nums">{pct(returnAt(item, price))} a year</dd>
            </div>
          </dl>
        )}
        <button
          type="submit"
          disabled={busy !== null || problem !== null}
          className={`${btn.primary} w-full`}
        >
          {busy === "sell" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Tag className="h-4 w-4" />
          )}
          {busy === "sell" ? "Signing in Lace…" : `Offer ${lotWord(lots)} for sale`}
        </button>
      </form>
    </section>
  );
}
