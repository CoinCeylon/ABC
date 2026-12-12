"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CardanoWallet, useWallet } from "@meshsdk/react";
import { RefreshCw, Coins } from "lucide-react";
import { TLKR, isCardanoConfigured } from "@/lib/cardano";
import { useWalletRefresh } from "./Providers";

export function WalletBar() {
  const { connected, wallet } = useWallet();
  const { refreshTick } = useWalletRefresh();
  const [tlkrBalance, setTlkrBalance] = useState<string>("0");
  const [adaBalance, setAdaBalance] = useState<string>("0");
  const [loading, setLoading] = useState(false);

  const loadBalances = useCallback(async () => {
    if (!connected || !wallet) {
      setTlkrBalance("0");
      setAdaBalance("0");
      return;
    }
    setLoading(true);
    try {
      const balances = await wallet.getBalance();
      const lovelaceItem = balances.find((b) => b.unit === "lovelace");
      const lovelace = lovelaceItem ? Number(lovelaceItem.quantity) : 0;
      setAdaBalance((lovelace / 1_000_000).toFixed(2));

      if (isCardanoConfigured()) {
        const tlkrItem = balances.find((b) => b.unit === TLKR);
        setTlkrBalance(
          tlkrItem ? Number(tlkrItem.quantity).toLocaleString() : "0"
        );
      } else {
        setTlkrBalance("—");
      }
    } catch {
      // Wallet may still be initializing or switching accounts
    } finally {
      setLoading(false);
    }
  }, [connected, wallet]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances, refreshTick]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {connected && (
        <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-700">
          <Coins className="h-3.5 w-3.5 text-brand-teal" />
          <div className="flex items-center gap-2">
            <span>
              <strong className="font-bold tabular-nums text-brand-navy">
                {tlkrBalance}
              </strong>{" "}
              tLKR
            </span>
            <span className="text-slate-300">|</span>
            <span className="tabular-nums">{adaBalance} tADA</span>
          </div>
          <button
            type="button"
            onClick={() => void loadBalances()}
            title="Refresh wallet balances"
            aria-label="Refresh wallet balances"
            className="rounded p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      )}
      <div className="[&_button]:!rounded-lg [&_button]:!py-1.5 [&_button]:!text-xs">
        <CardanoWallet isDark={false} />
      </div>
    </div>
  );
}
