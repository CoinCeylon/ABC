"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { MeshProvider } from "@meshsdk/react";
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
    setRefreshTick((t) => t + 1);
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
