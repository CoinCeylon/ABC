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
        <div className="flex items-center gap-2.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-white">
          <Coins className="h-3.5 w-3.5 text-teal-300" />
          <div className="flex items-center gap-2">
            <span>
              <strong className="font-semibold text-teal-200">
                {tlkrBalance}
              </strong>{" "}
              tLKR
            </span>
            <span className="text-white/30">|</span>
            <span className="text-slate-200">{adaBalance} tADA</span>
          </div>
          <button
            type="button"
            onClick={() => void loadBalances()}
            title="Refresh wallet balances"
            className="rounded p-0.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <RefreshCw
              className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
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
