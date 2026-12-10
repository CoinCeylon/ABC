import { createHash, randomBytes } from 'node:crypto';

export const toHex = (b: Uint8Array): string => Buffer.from(b).toString('hex');

export function fromHex(h: string, name = 'value'): Uint8Array {
  const clean = h.trim().replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) throw new Error(`${name} must be 64 hex characters (32 bytes)`);
  return new Uint8Array(Buffer.from(clean, 'hex'));
}

export const randomKey = (): Uint8Array => new Uint8Array(randomBytes(32));

// Supplier id used inside the invoice: SHA-256 of their Cardano address.
export const supplierId = (cardanoAddr: string): Uint8Array =>
  new Uint8Array(createHash('sha256').update(cardanoAddr).digest());

// Invoice number inside the invoice: SHA-256 of the supplier's own invoice number (e.g. "LP-2026-0412").
export const invoiceNumberHash = (invoiceNumber: string): Uint8Array =>
  new Uint8Array(createHash('sha256').update(invoiceNumber.trim().toUpperCase()).digest());

export function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing ${name} in midnight-service/.env (see .env.example)`);
  return v;
}

// Run Midnight transactions one at a time so they don't fight over the wallet's coins.
let queue: Promise<unknown> = Promise.resolve();
export function serial<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}
