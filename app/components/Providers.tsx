"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { MeshProvider } from "@meshsdk/react";
import { sendUnsent } from "@/lib/api";
import { lastTxConfirmed } from "@/lib/cardano";
import { ToastProvider } from "./Toast";

interface WalletRefreshContextValue {
  refreshTick: number;
  triggerBalanceRefresh: () => void;
}

const WalletRefreshContext = createContext<WalletRefreshContextValue>({
  refreshTick: 0,
  triggerBalanceRefresh: () => {},
});

export function useWalletRefresh() {
  return useContext(WalletRefreshContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [refreshTick, setRefreshTick] = useState(0);
  const triggerBalanceRefresh = useCallback(() => {
    const refresh = () => setRefreshTick((t) => t + 1);
    refresh();
    void lastTxConfirmed().then((ok) => ok && refresh()); // and again once Cardano has confirmed it
  }, []);

  // save anything an earlier visit couldn't
  useEffect(() => {
    void sendUnsent().then((saved) => saved > 0 && setRefreshTick((t) => t + 1));
  }, []);

  return (
    <MeshProvider>
      <WalletRefreshContext.Provider
        value={{ refreshTick, triggerBalanceRefresh }}
      >
        <ToastProvider>{children}</ToastProvider>
      </WalletRefreshContext.Provider>
    </MeshProvider>
  );
}
