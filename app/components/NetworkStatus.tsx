"use client";

import { useEffect, useState } from "react";

interface Health {
  midnight?: { ok?: boolean };
  fakeCardano?: boolean;
}

/** Live state of the two chains' connections, read from /api/health. */
export function NetworkStatus() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      fetch("/api/health")
        .then((r) => r.json())
        .then((h: Health) => active && setHealth(h))
        // No answer from our own server says nothing about Midnight: keep the last known state.
        .catch(() => {});
    void load();
    const timer = setInterval(load, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const midnightUp = Boolean(health?.midnight?.ok);
  const rows = [
    {
      name: "Midnight",
      text: !health ? "Checking" : midnightUp ? "Connected" : "Offline",
      dot: !health ? "bg-slate-500" : midnightUp ? "bg-teal-400" : "bg-red-400",
    },
    {
      name: "Cardano",
      text: health?.fakeCardano ? "Simulated" : "Preprod",
      dot: health?.fakeCardano ? "bg-amber-400" : "bg-teal-400",
    },
  ];

  return (
    <dl className="space-y-2 text-[13px]">
      {rows.map((r) => (
        <div key={r.name} className="flex items-center justify-between">
          <dt className="text-slate-300">{r.name}</dt>
          <dd className="flex items-center gap-2 text-white">
            <span className={`h-2 w-2 rounded-full ${r.dot}`} />
            {r.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}
