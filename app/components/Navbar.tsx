"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BadgeCheck,
  Briefcase,
  FileText,
  ShieldCheck,
  Store,
} from "lucide-react";
import { NetworkStatus } from "./NetworkStatus";
import { WalletBar } from "./WalletBar";

const ROLES = [
  { href: "/supplier", label: "Supplier", hint: "Upload invoices", icon: FileText },
  { href: "/buyer", label: "Buyer", hint: "Confirm and repay", icon: BadgeCheck },
  { href: "/market", label: "Market", hint: "Fund invoices", icon: Store },
  { href: "/trade", label: "Trade", hint: "Buy and sell lots", icon: ArrowLeftRight },
  { href: "/portfolio", label: "Portfolio", hint: "Collect payouts", icon: Briefcase },
];

function Logo() {
  return (
    <Link href="/supplier" className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-teal text-white">
        <ShieldCheck className="h-5 w-5" />
      </span>
      <span>
        <span className="block text-lg font-bold leading-none tracking-tight text-white">
          ABC
        </span>
        <span className="mt-1 block text-[13px] leading-none text-slate-300">
          Anchor-Backed Credit
        </span>
      </span>
    </Link>
  );
}

/** Sidebar on wide screens, a top strip on narrow ones. */
export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="bg-brand-navy text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col">
      <div className="px-5 pb-3 pt-5 lg:pb-8">
        <Logo />
      </div>
      <nav
        aria-label="Role switcher"
        className="grid grid-cols-5 gap-1 px-3 pb-3 lg:flex lg:flex-col lg:pb-0"
      >
        {ROLES.map(({ href, label, hint, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-11 items-center justify-center gap-3 rounded-lg px-1 py-2 transition sm:px-3 lg:justify-start ${
                active
                  ? "bg-white text-brand-navy"
                  : "text-slate-200 hover:bg-white/10"
              }`}
            >
              <Icon className="hidden h-[18px] w-[18px] shrink-0 sm:block" />
              <span>
                <span className="block text-[13px] font-semibold leading-tight sm:text-[15px]">
                  {label}
                </span>
                <span
                  className={`hidden text-[13px] leading-tight lg:block ${
                    active ? "text-slate-500" : "text-slate-400"
                  }`}
                >
                  {hint}
                </span>
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto hidden border-t border-white/10 p-5 lg:block">
        <NetworkStatus />
      </div>
    </aside>
  );
}

export function TopBar() {
  return (
    <header className="sticky top-0 z-40 flex min-h-16 items-center justify-end border-b border-slate-200 bg-white px-4 py-2.5 text-slate-900 sm:px-8">
      <WalletBar />
    </header>
  );
}
