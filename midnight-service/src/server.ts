// HTTP API that the Next.js backend calls. Runs inside WSL on port 4000.
//
//   GET  /health                -> { ok, contractAddress }
//   POST /buyers   { buyerSecretKeyHex? }   -> approve a buyer (default: the demo buyer)
//   POST /confirm  { supplierAddr, invoiceNumber, amount, dueDays }
//                               -> { id, band, txId }   or 400 { error }
//   GET  /status/:id            -> { id, confirmed, band }
import express from 'express';
import { init, addBuyer, buyerPublicKey, confirmInvoice, contractAddress, status, logger, saveProgress, stop } from './midnight.js';
import { fromHex, invoiceNumberHash, requireEnv, supplierId, toHex } from './util.js';

const app = express();
app.use(express.json());

const demoBuyerSk = () => fromHex(requireEnv('DEMO_BUYER_SK'), 'DEMO_BUYER_SK');

// Compact assert messages arrive inside the error text, e.g. "Invoice already registered".
function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const known = [
    'Invoice already registered',
    'Buyer is not approved',
    'This invoice is not addressed to this buyer',
    'Amount must be positive',
    'Due date is more than 120 days away',
    'Only the platform can add buyers',
  ].find((k) => msg.includes(k));
  return known ?? msg;
}

// The SDK wraps the real failure in `cause` (sometimes several levels deep): log the whole chain.
function causeChain(e: unknown): string {
  const parts: string[] = [];
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 6; depth++) {
    if (cur instanceof Error) {
      parts.push(`${cur.name}: ${cur.message}`);
      cur = (cur as { cause?: unknown }).cause;
    } else {
      parts.push(typeof cur === 'object' ? JSON.stringify(cur, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) : String(cur));
      break;
    }
  }
  return parts.join('\n  caused by: ');
}

app.get('/health',(_req, res) => {
  let address: string | null = null;
  try { address = contractAddress(); } catch { /* not deployed yet */ }
  res.json({ ok: true, contractAddress: address });
});

app.post('/buyers', async (req, res) => {
  try {
    const sk = req.body?.buyerSecretKeyHex ? fromHex(req.body.buyerSecretKeyHex) : demoBuyerSk();
    const pk = buyerPublicKey(sk);
    const out = await addBuyer(pk);
    res.json({ publicKey: toHex(pk), ...out });
  } catch (e) {
    res.status(400).json({ error: errorText(e) });
  }
});

app.post('/confirm', async (req, res) => {
  try {
    const { supplierAddr, invoiceNumber, amount, dueDays } = req.body ?? {};
    if (typeof supplierAddr !== 'string' || !supplierAddr) throw new Error('supplierAddr is required');
    if (typeof invoiceNumber !== 'string' || !invoiceNumber.trim()) throw new Error('invoiceNumber is required');
    if (!Number.isInteger(amount) || !Number.isInteger(dueDays)) throw new Error('amount and dueDays must be integers');

    const out = await confirmInvoice({
      supplier: supplierId(supplierAddr),
      buyer: buyerPublicKey(demoBuyerSk()),
      invoiceNumber: invoiceNumberHash(invoiceNumber),
      amount: BigInt(amount),
      dueDays: BigInt(dueDays),
    });
    res.json(out);
  } catch (e) {
    logger.warn(`confirm failed: ${causeChain(e)}`);
    res.status(400).json({ error: errorText(e) });
  }
});

app.get('/status/:id', async (req, res) => {
  try {
    res.json(await status(req.params.id));
  } catch (e) {
    res.status(400).json({ error: errorText(e) });
  }
});

const port = Number(process.env['PORT'] ?? 4000);
await init();
const server = app.listen(port, () => logger.info(`midnight-service listening on http://localhost:${port}`));

// Keep the saved wallet progress fresh, and save it on Ctrl-C so the next start is quick.
const saver = setInterval(() => void saveProgress().catch(() => undefined), 5 * 60_000);
let closing = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    if (closing) return;
    closing = true;
    logger.info('Shutting down: saving wallet progress...');
    clearInterval(saver);
    server.close();
    stop().finally(() => process.exit(0));
  });
}
