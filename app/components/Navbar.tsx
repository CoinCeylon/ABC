"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { WalletBar } from "./WalletBar";

const ROLES = [
  { href: "/supplier", label: "Supplier", hint: "SME" },
  { href: "/buyer", label: "Buyer", hint: "Confirm & Repay" },
  { href: "/market", label: "Market", hint: "Investor" },
  { href: "/portfolio", label: "Portfolio", hint: "Collect" },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-brand-navy text-white shadow-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/supplier" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight">
                  ABC
                </span>
                <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-200 ring-1 ring-blue-400/30">
                  Preprod
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Private Invoice Financing · Cardano + Midnight
              </p>
            </div>
          </Link>

          <nav
            aria-label="Role switcher"
            className="flex items-center gap-1 rounded-xl bg-white/10 p-1"
          >
            {ROLES.map((role) => {
              const active = pathname === role.href;
              return (
                <Link
                  key={role.href}
                  href={role.href}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-white text-brand-navy shadow-sm"
                      : "text-slate-200 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span>{role.label}</span>
                  <span
                    className={`ml-1.5 hidden text-[10px] sm:inline ${
                      active ? "text-slate-500" : "text-slate-400"
                    }`}
                  >
                    ({role.hint})
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        <WalletBar />
      </div>
    </header>
  );
}
