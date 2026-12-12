import React from "react";
import { ExternalLink, Loader2, Minus, Plus } from "lucide-react";
import { explorerTxUrl } from "@/lib/cardano";
import type { Status } from "@/lib/types";

// Shared building blocks for the four screens.

const BTN =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-teal disabled:cursor-not-allowed disabled:opacity-60";

export const btn = {
  primary: `${BTN} bg-brand-teal text-white hover:bg-teal-800`,
  midnight: `${BTN} bg-violet-700 text-white hover:bg-violet-800`,
  plain: `${BTN} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`,
  danger: `${BTN} border border-red-200 bg-white text-red-700 hover:bg-red-50`,
};

export const field =
  "mt-1.5 w-full min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-teal-100";

export const money = (n: number) => n.toLocaleString("en-US");

export function PageHeader({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-brand-navy">
          {title}
        </h1>
        <p className="mt-1.5 text-[15px] text-slate-600">{text}</p>
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      )}
    </div>
  );
}

export interface Stat {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  tone?: "default" | "good" | "bad";
}

export function Stats({ items }: { items: Stat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
      {items.map((s) => (
        <div key={s.label} className="bg-white px-5 py-4 max-md:last:odd:col-span-2">
          <dt className="text-[13px] font-medium text-slate-500">{s.label}</dt>
          <dd
            className={`mt-1 text-2xl font-bold tabular-nums tracking-tight ${
              s.tone === "good"
                ? "text-brand-teal"
                : s.tone === "bad"
                ? "text-red-700"
                : "text-brand-navy"
            }`}
          >
            {s.value}
            {s.unit && (
              <span className="ml-1 text-sm font-medium text-slate-500">
                {s.unit}
              </span>
            )}
          </dd>
          {s.note && <p className="mt-0.5 text-[13px] text-slate-500">{s.note}</p>}
        </div>
      ))}
    </dl>
  );
}

const STEPS: { status: Status; label: string }[] = [
  { status: "DRAFT", label: "Draft" },
  { status: "CONFIRMED", label: "Confirmed" },
  { status: "LISTED", label: "Listed" },
  { status: "FUNDED", label: "Funded" },
  { status: "REPAID", label: "Repaid" },
  { status: "CLOSED", label: "Closed" },
];

/** Where an invoice is on its way from upload to payout. */
export function Progress({ status }: { status: Status }) {
  if (status === "REJECTED") {
    return (
      <div>
        <p className="text-sm font-semibold text-red-700">Rejected</p>
        <div className="mt-1.5 h-1.5 rounded-full bg-red-200" />
      </div>
    );
  }
  const at = STEPS.findIndex((s) => s.status === status);
  return (
    <div>
      <p className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-slate-900">{STEPS[at]?.label}</span>
        <span className="text-[13px] text-slate-500">
          {at + 1} of {STEPS.length}
        </span>
      </p>
      <div className="mt-1.5 flex gap-1" aria-hidden="true">
        {STEPS.map((s, i) => (
          <span
            key={s.status}
            title={s.label}
            className={`h-1.5 flex-1 rounded-full ${
              i <= at ? "bg-brand-teal" : "bg-slate-200"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

/** Ten small blocks: filled = sold. */
export function LotsBar({ sold, total }: { sold: number; total: number }) {
  return (
    <div>
      <p className="text-sm">
        <span className="font-semibold text-slate-900">
          {sold} of {total}
        </span>{" "}
        <span className="text-slate-500">lots sold</span>
      </p>
      <div className="mt-1.5 flex max-w-xs gap-1" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-2 flex-1 rounded-sm ${
              i < sold ? "bg-brand-teal" : "bg-slate-200"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

/** Choose how many lots: minus, plus, or all of them. */
export function LotStepper({
  value,
  max,
  disabled,
  onChange,
}: {
  value: number;
  max: number;
  disabled?: boolean;
  onChange: (n: number) => void;
}) {
  const step =
    "flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <button
        type="button"
        aria-label="One lot fewer"
        disabled={disabled || value <= 1}
        onClick={() => onChange(value - 1)}
        className={step}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span
        aria-live="polite"
        className="w-8 text-center text-xl font-bold tabular-nums text-brand-navy"
      >
        {value}
      </span>
      <button
        type="button"
        aria-label="One lot more"
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
        className={step}
      >
        <Plus className="h-4 w-4" />
      </button>
      <button
        type="button"
        disabled={disabled || value >= max}
        onClick={() => onChange(max)}
        className="min-h-10 px-2 text-sm font-semibold text-brand-teal hover:underline disabled:opacity-40"
      >
        All {max}
      </button>
    </div>
  );
}

export function TxLink({ tx, label }: { tx?: string | null; label: string }) {
  if (!tx || tx.startsWith("fake-")) return null;
  return (
    <a
      href={explorerTxUrl(tx)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-medium text-brand-teal hover:underline"
    >
      {label} <ExternalLink className="h-3 w-3" />
    </a>
  );
}

/** The white panel that holds a list of invoices. */
export function InvoiceTable({
  title,
  loading,
  loadingText,
  emptyText,
  count,
  children,
}: {
  title: string;
  loading: boolean;
  loadingText: string;
  emptyText: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <h2 className="text-base font-semibold text-brand-navy">{title}</h2>
        {loading && count > 0 && (
          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
        )}
      </div>
      {loading && count === 0 ? (
        <p className="flex items-center gap-2 px-5 py-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          {loadingText}
        </p>
      ) : count === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-slate-500">
          {emptyText}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">{children}</ul>
      )}
    </section>
  );
}

/** One invoice: who and what, how much, how far along, and the next action. */
export function InvoiceRow({
  title,
  meta,
  amount,
  amountNote,
  status,
  error,
  links,
  action,
}: {
  title: React.ReactNode;
  meta: React.ReactNode;
  amount: number | null;
  amountNote?: string;
  status: Status;
  error?: string;
  links?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <li className="px-5 py-4">
      <div className="grid items-center gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_8.5rem_9rem]">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{title}</p>
          <p className="mt-0.5 text-[13px] text-slate-500">{meta}</p>
        </div>
        <div className="sm:text-right">
          <p className="text-lg font-bold tabular-nums text-brand-navy">
            {amount === null ? "Unknown" : money(amount)}
            {amount !== null && (
              <span className="ml-1 text-xs font-medium text-slate-500">
                tLKR
              </span>
            )}
          </p>
          {amountNote && (
            <p className="text-[13px] text-slate-500">{amountNote}</p>
          )}
        </div>
        <div className="sm:col-span-2 md:col-span-1">
          <Progress status={status} />
        </div>
      </div>
      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      {(links || action) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-500">
            {links}
          </div>
          {action && (
            <div className="flex flex-wrap items-center gap-2">{action}</div>
          )}
        </div>
      )}
    </li>
  );
}
