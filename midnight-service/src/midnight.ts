// Everything that talks to Midnight: wallet, providers, deploy, addBuyer, confirmInvoice, status.
// Provider and wallet setup follows midnightntwrk/example-hello-world (Midnight.js 6.0.0).
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocket } from 'ws';
import pino from 'pino';
import { deployContract, submitCallTx } from '@midnightntwrk/midnight-js-contracts';
import { ContractState } from '@midnightntwrk/midnight-js-protocol/v9/compact-runtime';
import { indexerPublicDataProvider } from '@midnightntwrk/midnight-js-indexer-public-data-provider';
import { httpClientProofProvider } from '@midnightntwrk/midnight-js-http-client-proof-provider';
import { NodeZkConfigProvider } from '@midnightntwrk/midnight-js-node-zk-config-provider';
import { levelPrivateStateProvider } from '@midnightntwrk/midnight-js-level-private-state-provider';
import type { MidnightProviders } from '@midnightntwrk/midnight-js-types';
import { type EnvironmentConfiguration, waitForFunds } from '@midnightntwrk/testkit-js';

import { getConfig } from './config.js';
import { buildWallet, saveWalletState, syncWallet, type MidnightWalletProvider, type WalletSecret } from './wallet.js';
import {
  CompiledInvoiceContract,
  ledger,
  pureCircuits,
  zkConfigPath,
  PRIVATE_STATE_ID,
  type InvoiceCircuits,
} from './contract.js';
import type { Invoice, PrivateState } from './witnesses.js';
import { fromHex, requireEnv, serial, toHex } from './util.js';

// Needed for the indexer's GraphQL subscriptions in Node.js
// @ts-expect-error WebSocket global assignment
globalThis.WebSocket = WebSocket;

export const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info', transport: { target: 'pino-pretty' } });

const DEPLOYMENT_FILE = path.resolve(new URL(import.meta.url).pathname, '..', '..', 'deployment.json');
const network = process.env['MIDNIGHT_NETWORK'] ?? 'preview';
const config = getConfig();

let wallet: MidnightWalletProvider;
let providers: MidnightProviders<any>;

function resolveSecret(): WalletSecret {
  if (network === 'local') {
    return { kind: 'seed', value: '0000000000000000000000000000000000000000000000000000000000000001' };
  }
  const upper = network.toUpperCase();
  const mnemonic = process.env[`MIDNIGHT_${upper}_MNEMONIC`]?.trim().replace(/\s+/g, ' ');
  const seed = process.env[`MIDNIGHT_${upper}_SEED`]?.trim();
  if (mnemonic && seed) throw new Error(`Set only one of MIDNIGHT_${upper}_MNEMONIC or MIDNIGHT_${upper}_SEED`);
  if (mnemonic) return { kind: 'mnemonic', value: mnemonic };
  if (seed) return { kind: 'seed', value: seed };
  throw new Error(`Set MIDNIGHT_${upper}_MNEMONIC or MIDNIGHT_${upper}_SEED in midnight-service/.env`);
}

function basePrivateState(): PrivateState {
  return {
    adminSecretKey: fromHex(requireEnv('ADMIN_SK'), 'ADMIN_SK'),
    buyerSecretKey: fromHex(requireEnv('DEMO_BUYER_SK'), 'DEMO_BUYER_SK'),
  };
}

/** Start the wallet, wait for sync and funds, and build the Midnight.js providers. */
export async function init(): Promise<void> {
  const envConfig: EnvironmentConfiguration = {
    walletNetworkId: config.networkId,
    networkId: config.networkId,
    indexer: config.indexer,
    indexerWS: config.indexerWS,
    node: config.node,
    nodeWS: config.nodeWS,
    faucet: config.faucet,
    proofServer: config.proofServer,
  };

  wallet = await buildWallet(logger, envConfig, resolveSecret());
  await wallet.start(false);
  await syncWallet(logger, wallet.wallet, network === 'local' ? 10 * 60_000 : 60 * 60_000);

  if (network !== 'local') {
    const night = await waitForFunds(wallet.wallet, envConfig, false, wallet.unshieldedKeystore);
    logger.info(`Wallet NIGHT balance on ${network}: ${night}`);
  }

  const zkConfigProvider = new NodeZkConfigProvider<InvoiceCircuits>(zkConfigPath);
  providers = {
    privateStateProvider: levelPrivateStateProvider({
      privateStateStoreName: 'invoicefi-private-state',
      privateStoragePasswordProvider: () => requireEnv('PRIVATE_STATE_PASSWORD'),
      accountId: wallet.getCoinPublicKey(),
    }),
    publicDataProvider: indexerPublicDataProvider(config.indexer, config.indexerWS),
    zkConfigProvider,
    proofProvider: httpClientProofProvider(config.proofServer, zkConfigProvider),
    walletProvider: wallet,
    config: { networkId: config.networkId, ttlSeconds: 3600 },
    midnightProvider: wallet,
  } as MidnightProviders<any>;
  logger.info(`Midnight providers ready on '${network}'`);
}

/** Save the wallet's sync progress so the next start resumes quickly. */
export async function saveProgress(): Promise<void> {
  if (wallet) await saveWalletState(wallet);
}

export async function stop(): Promise<void> {
  if (!wallet) return;
  await saveWalletState(wallet).catch((e) => logger.warn(`Could not save wallet progress: ${String(e)}`));
  await wallet.stop();
}

export function contractAddress(): string {
  if (!fs.existsSync(DEPLOYMENT_FILE)) throw new Error('No deployment.json: run `yarn deploy` first');
  return JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, 'utf8')).contractAddress;
}

/** Deploy a fresh InvoiceRegistry. The constructor stores the hash of the admin key. */
export async function deploy(): Promise<string> {
  const ps = basePrivateState();
  const deployed = await deployContract(providers, {
    compiledContract: CompiledInvoiceContract,
    privateStateId: PRIVATE_STATE_ID,
    initialPrivateState: ps,
    args: [pureCircuits.adminKey(ps.adminSecretKey)],
  } as any);
  const address = deployed.deployTxData.public.contractAddress;
  fs.writeFileSync(DEPLOYMENT_FILE, JSON.stringify({ network, contractAddress: address }, null, 2));
  logger.info(`InvoiceRegistry deployed at ${address}`);
  return address;
}

/** Read the contract's public ledger. */
export async function readLedger() {
  const read = await providers.publicDataProvider.queryContractState(contractAddress());
  if (!read) throw new Error('Contract state not found on the indexer');
  return ledger(read.contractState.deserialize({ v9: ContractState }).data);
}

async function call(circuitId: InvoiceCircuits, args: unknown[], pending?: Invoice) {
  await providers.privateStateProvider.forContract(contractAddress()).set(PRIVATE_STATE_ID, { ...basePrivateState(), pending });
  return submitCallTx(providers, {
    compiledContract: CompiledInvoiceContract,
    contractAddress: contractAddress(),
    privateStateId: PRIVATE_STATE_ID,
    circuitId,
    args,
  } as any);
}

/** Public key of a buyer secret key, as stored in the approved-buyers tree. */
export const buyerPublicKey = (sk: Uint8Array): Uint8Array => pureCircuits.buyerKey(sk);

/** Admin approves a buyer (by public key). */
export function addBuyer(pk: Uint8Array) {
  return serial(async () => {
    const tx: any = await call('addBuyer', [pk]);
    return { txId: tx?.public?.txId as string | undefined };
  });
}

/**
 * The buyer confirms an invoice. The id is computed locally with the contract's own pure circuit,
 * so it is identical to the one the circuit publishes. Same supplier + invoice number = same id.
 */
export function confirmInvoice(inv: Invoice) {
  return serial(async () => {
    const id = toHex(pureCircuits.invoiceId(inv, basePrivateState().buyerSecretKey));
    const tx: any = await call('confirmInvoice', [], inv);
    const s = await status(id);
    return { id, band: s.band, txId: tx?.public?.txId as string | undefined };
  });
}

/** Has this invoice id been confirmed, and what is its amount band? */
export async function status(idHex: string) {
  const id = fromHex(idHex, 'id');
  const l: any = await readLedger();
  const confirmed: boolean = l.usedInvoices.member(id);
  const band = confirmed && l.invoiceBand.member(id) ? Number(l.invoiceBand.lookup(id)) : null;
  return { id: idHex, confirmed, band };
}
