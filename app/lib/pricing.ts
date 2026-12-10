// Invoice pricing: what an investor pays today for an invoice due later.
// price = faceValue x (1 - annualRate x dueDays / 365), rounded down.

export type Grade = "A" | "B" | "C";

// Annual discount rate by the buyer's credit grade (demo values).
export const RATES: Record<Grade, number> = { A: 0.12, B: 0.16, C: 0.2 };

export const PLATFORM_FEE = 0.01; // 1% of the price, paid by the supplier

export function priceFor(faceValue: number, dueDays: number, grade: Grade): number {
  if (faceValue <= 0) throw new Error("faceValue must be positive");
  if (dueDays <= 0 || dueDays > 120) throw new Error("dueDays must be 1-120");
  return Math.floor(faceValue * (1 - (RATES[grade] * dueDays) / 365));
}

// Annualised return the investor earns if the buyer pays on time.
export function returnPa(faceValue: number, price: number, dueDays: number): number {
  return (faceValue / price - 1) * (365 / dueDays);
}

// How the investor's payment is split in the Buy transaction (must match market.ak).
export function split(price: number) {
  const fee = Math.floor(price / 100);
  return { toSupplier: price - fee, toPlatform: fee };
}

// Amount band published by Midnight (must match bandOf in invoice.compact).
export function bandLabel(band: number): string {
  return band === 1 ? "Under LKR 500k" : band === 2 ? "LKR 500k - 2M" : "LKR 2M and above";
}

export function daysUntil(dueDate: string, from = new Date()): number {
  return Math.ceil((new Date(dueDate).getTime() - from.getTime()) / 86_400_000);
}
