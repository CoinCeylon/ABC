"use client";

import React, { useEffect, useRef, useState } from "react";
import { fairLot, lotFace } from "@/lib/lots";
import type { TradeListing } from "@/lib/types";
import { money } from "./ui";

const LINE = "#0D9488";
const DOT = "#7C3AED";
const DAY = 86_400_000;
const H = 260;
const PAD = { top: 26, right: 18, bottom: 30, left: 62 };

const shortDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Fair value of one lot from upload to due date, with every resale marked on it. */
export function PriceChart({ item }: { item: TradeListing }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null); // day number

  useEffect(() => {
    if (!box.current) return;
    const seen = new ResizeObserver(([e]) =>
      setWidth(Math.max(260, e.contentRect.width))
    );
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);

  const end = new Date(item.dueDate).getTime();
  const start = Math.min(new Date(item.createdAt).getTime(), end - DAY);
  const days = Math.round((end - start) / DAY);
  const dateOf = (day: number) => new Date(day >= days ? end : start + day * DAY);
  const dayOf = (time: number) => Math.min(days, Math.max(0, (time - start) / DAY));
  const fair = Array.from({ length: days + 1 }, (_, d) => fairLot(item, dateOf(d)));

  const top = lotFace(item);
  const lowest = Math.min(fair[0], ...item.trades.map((t) => t.price));
  const low = lowest - Math.max(1, (top - lowest) * 0.15);
  const x = (day: number) => PAD.left + (day / days) * (width - PAD.left - PAD.right);
  const y = (price: number) =>
    PAD.top + ((top - price) / (top - low)) * (H - PAD.top - PAD.bottom);

  const now = Math.round(dayOf(Date.now()));
  const ticks = [0, 1, 2, 3].map((i) => Math.round(lowest + ((top - lowest) * i) / 3));
  const line = (from: number, to: number) =>
    fair
      .slice(from, to + 1)
      .map((p, i) => `${i ? "L" : "M"}${x(from + i)},${y(p)}`)
      .join("");

  const tradesOn = (day: number) =>
    item.trades.filter((t) => Math.round(dayOf(new Date(t.at).getTime())) === day);
  const tipLeft = hover === null ? 0 : Math.min(Math.max(x(hover), 90), width - 90);

  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[13px]">
        <span className="text-slate-500">tLKR for one lot</span>
        <span className="flex gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4" style={{ background: LINE }} /> Fair value
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: DOT }} /> Trades
          </span>
        </span>
      </figcaption>
      <div ref={box} className="relative mt-2">
        <svg
          width={width}
          height={H}
          role="img"
          tabIndex={0}
          aria-label={`Fair value of one lot rises from ${money(fair[0])} tLKR to ${money(top)} tLKR on ${item.dueDate}. Trades so far: ${item.trades.length}. Use the arrow keys to read each day.`}
          className="block max-w-full touch-pan-y rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-teal"
          onPointerMove={(e) => {
            const left = e.currentTarget.getBoundingClientRect().left;
            const at = (e.clientX - left - PAD.left) / (width - PAD.left - PAD.right);
            setHover(Math.round(Math.min(1, Math.max(0, at)) * days));
          }}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            const move = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!move) return;
            e.preventDefault();
            setHover((h) => Math.min(days, Math.max(0, (h ?? now) + move)));
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="#E2E8F0" />
              <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="#64748B">
                {money(t)}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={H - 8} fontSize="12" fill="#64748B">
            {shortDate(dateOf(0))}
          </text>
          <text x={width - PAD.right} y={H - 8} fontSize="12" textAnchor="end" fill="#64748B">
            {shortDate(dateOf(days))}, buyer pays
          </text>

          <path d={line(0, now)} fill="none" stroke={LINE} strokeWidth="2" />
          <path d={line(now, days)} fill="none" stroke={LINE} strokeWidth="2" strokeDasharray="5 5" />
          <line x1={x(now)} x2={x(now)} y1={PAD.top - 8} y2={H - PAD.bottom} stroke="#94A3B8" />
          <text
            x={x(now)}
            y={PAD.top - 12}
            fontSize="12"
            fontWeight="600"
            fill="#334155"
            textAnchor={now / days > 0.85 ? "end" : now / days < 0.15 ? "start" : "middle"}
          >
            Today
          </text>

          {item.trades.map((t) => (
            <circle
              key={t.tx}
              cx={x(dayOf(new Date(t.at).getTime()))}
              cy={y(t.price)}
              r="5"
              fill={DOT}
              stroke="#fff"
              strokeWidth="2"
            />
          ))}
          {hover !== null && (
            <g pointerEvents="none">
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={H - PAD.bottom}
                stroke="#64748B"
                strokeDasharray="2 3"
              />
              <circle cx={x(hover)} cy={y(fair[hover])} r="4" fill={LINE} stroke="#fff" strokeWidth="2" />
            </g>
          )}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-6 w-44 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] shadow-md"
            style={{ left: tipLeft }}
          >
            <p className="text-slate-500">{shortDate(dateOf(hover))}</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {money(fair[hover])} fair value
            </p>
            {tradesOn(hover)
              .slice(-3)
              .map((t) => (
                <p key={t.tx} className="tabular-nums text-slate-700">
                  {t.lots} sold at {money(t.price)}
                </p>
              ))}
          </div>
        )}
      </div>
    </figure>
  );
}
