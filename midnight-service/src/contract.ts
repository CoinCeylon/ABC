// Loads the compiled InvoiceRegistry contract (output of `yarn compile`) and attaches our witnesses.
import { CompiledContract } from '@midnightntwrk/midnight-js-protocol/v9/compact-js';
import path from 'node:path';
import { Contract } from '../managed/invoice/contract/index.js';
import { witnesses } from './witnesses.js';

export {
  Contract,
  ledger,
  pureCircuits,
  type Ledger,
} from '../managed/invoice/contract/index.js';

const here = path.resolve(new URL(import.meta.url).pathname, '..');
export const zkConfigPath = path.resolve(here, '..', 'managed', 'invoice');

export const CompiledInvoiceContract = CompiledContract.make('InvoiceRegistry', Contract).pipe(
  CompiledContract.withWitnesses(witnesses as any),
  CompiledContract.withCompiledFileAssets(zkConfigPath),
);

export type InvoiceCircuits = 'addBuyer' | 'confirmInvoice';
export const PRIVATE_STATE_ID = 'invoicefi-platform';
