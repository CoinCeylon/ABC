"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { CheckCircle2, AlertCircle, ExternalLink, Loader2, X } from "lucide-react";
import { explorerTxUrl } from "@/lib/cardano";
import { onWaiting } from "@/lib/pending";

export interface ToastItem {
  id: string;
  type: "success" | "error" | "info";
  title: string;
  message?: string;
  txHash?: string;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => onWaiting(setWaiting), []);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { ...toast, id }]);
      setTimeout(() => {
        dismiss(id);
      }, 9000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-md flex-col gap-2 px-4 sm:px-0">
        {waiting && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-teal-950 shadow-lg"
          >
            <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-brand-teal" />
            <div>
              <p className="text-sm font-semibold">Waiting for Cardano</p>
              <p className="mt-0.5 text-[13px]">
                An earlier transaction is still being confirmed, usually within a minute. This step
                carries on by itself, so keep this page open.
              </p>
            </div>
          </div>
        )}
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border p-4 shadow-lg backdrop-blur-sm transition-all ${
              t.type === "error"
                ? "border-red-200 bg-red-50/95 text-red-900"
                : t.type === "success"
                ? "border-emerald-200 bg-emerald-50/95 text-emerald-950"
                : "border-slate-200 bg-white/95 text-slate-900"
            }`}
          >
            <div className="flex items-start gap-3">
              {t.type === "error" ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{t.title}</p>
                {t.message && (
                  <p className="mt-0.5 max-h-32 overflow-y-auto break-words text-[13px] opacity-90">
                    {t.message}
                  </p>
                )}
                {t.txHash && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[11px]">
                      {t.txHash.slice(0, 12)}…{t.txHash.slice(-8)}
                    </code>
                    <a
                      href={explorerTxUrl(t.txHash)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      View on Preprod Explorer
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="rounded p-0.5 opacity-60 hover:bg-black/5 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
