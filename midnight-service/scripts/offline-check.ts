// Checks the rules that need no network: how invoice ids are made, and the pricing maths.
//   yarn check:offline
// Needs `yarn compile` first (it loads the compiled contract's pure circuits).
import { pureCircuits } from '../src/contract.js';
import { invoiceNumberHash, randomKey, supplierId, toHex } from '../src/util.js';
import type { Invoice } from '../src/witnesses.js';
import { bandLabel, priceFor, returnPa, split } from '../../app/lib/pricing.js';

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
}

const buyerSk = randomKey();
const otherBuyerSk = randomKey();
const buyerPk = pureCircuits.buyerKey(buyerSk);

const invoice = (over: Partial<{ addr: string; number: string; amount: bigint; dueDays: bigint }> = {}): Invoice => ({
  supplier: supplierId(over.addr ?? 'addr_test1qsupplierdemo000000000000000000000000000000'),
  buyer: buyerPk,
  invoiceNumber: invoiceNumberHash(over.number ?? 'LP-2026-0412'),
  amount: over.amount ?? 1_000_000n,
  dueDays: over.dueDays ?? 90n,
});
const id = (inv: Invoice, sk = buyerSk) => toHex(pureCircuits.invoiceId(inv, sk));

console.log('\nInvoice id (the fingerprint that blocks double financing)');
const base = id(invoice());
check('id is 64 hex characters', /^[0-9a-f]{64}$/.test(base), base.slice(0, 16) + '...');
check('same invoice gives the same id', id(invoice()) === base);
check('changing the amount does NOT change the id', id(invoice({ amount: 999_999n })) === base);
check('changing the due date does NOT change the id', id(invoice({ dueDays: 30n })) === base);
check('invoice number is matched ignoring case and spaces', id(invoice({ number: '  lp-2026-0412 ' })) === base);
check('a different invoice number gives a different id', id(invoice({ number: 'LP-2026-0413' })) !== base);
check('a different supplier gives a different id', id(invoice({ addr: 'addr_test1qothersupplier00000000000000000000000' })) !== base);
check('without the buyer key, the id cannot be reproduced', id(invoice(), otherBuyerSk) !== base);
check('buyer public key is not the secret key', toHex(buyerPk) !== toHex(buyerSk));
check('admin key and buyer key differ for the same secret', toHex(pureCircuits.adminKey(buyerSk)) !== toHex(buyerPk));

console.log('\nPricing (example from the README: LKR 1,000,000, 90 days, grade A)');
const price = priceFor(1_000_000, 90, 'A');
const { toSupplier, toPlatform } = split(price);
check('investor pays 970,410', price === 970_410, String(price));
check('supplier gets 960,706 and the platform fee is 9,704', toSupplier === 960_706 && toPlatform === 9_704, `${toSupplier} + ${toPlatform}`);
check('investor earns about 12.4% a year', Math.abs(returnPa(1_000_000, price, 90) - 0.1237) < 0.001, (returnPa(1_000_000, price, 90) * 100).toFixed(2) + '%');
check('grade C is cheaper for the investor than grade A', priceFor(1_000_000, 90, 'C') < price);
let refused = false;
try { priceFor(1_000_000, 121, 'A'); } catch { refused = true; }
check('more than 120 days is refused', refused);
check('band labels match the contract', bandLabel(1) === 'Under LKR 500k' && bandLabel(3) === 'LKR 2M and above');

console.log(failed ? `\n${failed} check(s) FAILED\n` : '\nAll offline checks passed\n');
process.exitCode = failed ? 1 : 0;
