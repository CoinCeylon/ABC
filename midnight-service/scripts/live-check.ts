// End-to-end check against the running service on Midnight Preview.
//   yarn start            (in one terminal; needs `yarn deploy` done)
//   yarn check:live       (in another)
// Uses a new invoice number each run, so it can be repeated. Each confirmation is a real
// Preview transaction (it costs a little tDUST and takes about a minute).
export {};

const BASE = process.env['MIDNIGHT_SERVICE_URL'] ?? `http://localhost:${process.env['PORT'] ?? 4000}`;

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
}

async function call(path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

const invoice = {
  supplierAddr: 'addr_test1qlivecheck00000000000000000000000000000000000',
  invoiceNumber: `CHECK-${Date.now()}`,
  amount: 1_000_000,
  dueDays: 90,
};

try {
  const health = await call('/health');
  check('service is up', health.status === 200 && health.json.ok === true);
  check('contract is deployed', !!health.json.contractAddress, health.json.contractAddress ?? 'run yarn deploy');
  if (!health.json.contractAddress) throw new Error('stop');

  console.log(`\nConfirming ${invoice.invoiceNumber} (zero-knowledge proof + Preview transaction, about a minute)...`);
  const first = await call('/confirm', invoice);
  check('buyer can confirm a new invoice', first.status === 200 && /^[0-9a-f]{64}$/.test(first.json.id ?? ''), first.json.error ?? first.json.id);
  check('amount band is published as 2 (LKR 500k - 2M)', first.json.band === 2, String(first.json.band));

  if (first.status === 200) {
    const s = await call(`/status/${first.json.id}`);
    check('public registry shows it as confirmed', s.json.confirmed === true);

    console.log('\nTrying to finance the same invoice again...');
    const again = await call('/confirm', invoice);
    check('same invoice is rejected', again.status === 400 && again.json.error === 'Invoice already registered', again.json.error);

    const changedAmount = await call('/confirm', { ...invoice, amount: 900_000 });
    check('same invoice with a different amount is also rejected', changedAmount.status === 400 && changedAmount.json.error === 'Invoice already registered', changedAmount.json.error);
  }

  const tooLong = await call('/confirm', { ...invoice, invoiceNumber: `${invoice.invoiceNumber}-LONG`, dueDays: 121 });
  check('due date over 120 days is rejected', tooLong.status === 400 && tooLong.json.error === 'Due date is more than 120 days away', tooLong.json.error);

  const unknown = await call(`/status/${'0'.repeat(64)}`);
  check('an unknown id is not confirmed', unknown.json.confirmed === false);
} catch (e) {
  if (!(e instanceof Error && e.message === 'stop')) {
    check('service reachable', false, `${BASE}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

console.log(failed ? `\n${failed} check(s) FAILED\n` : '\nAll live checks passed\n');
process.exitCode = failed ? 1 : 0;
