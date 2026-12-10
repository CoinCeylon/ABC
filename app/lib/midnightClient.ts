// Calls midnight-service (runs in WSL on port 4000). SERVER ONLY.
const BASE = process.env.MIDNIGHT_SERVICE_URL ?? "http://localhost:4000";

export type ConfirmResult = { id: string; band: number | null; txId?: string };
export type StatusResult = { id: string; confirmed: boolean; band: number | null };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
  } catch {
    throw new Error(`midnight-service is not reachable at ${BASE}. Is it running? (cd midnight-service && yarn start)`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `midnight-service error ${res.status}`);
  return body as T;
}

export const confirmOnMidnight = (input: {
  supplierAddr: string;
  invoiceNumber: string;
  amount: number;
  dueDays: number;
}) => call<ConfirmResult>("/confirm", { method: "POST", body: JSON.stringify(input) });

export const midnightStatus = (id: string) => call<StatusResult>(`/status/${id}`);

export const midnightHealth = () => call<{ ok: boolean; contractAddress: string | null }>("/health");
