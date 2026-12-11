// Shows the platform wallet's address and balances, and registers its NIGHT for DUST.
//   yarn wallet
// Run it once to get the address to fund, then again after sending tNIGHT to it.
import 'dotenv/config';
import { WebSocket } from 'ws';
import * as Rx from 'rxjs';
import { waitForFunds, type EnvironmentConfiguration } from '@midnightntwrk/testkit-js';
import { getConfig } from '../src/config.js';
import { buildWallet, saveWalletState, syncWallet, type WalletSecret } from '../src/wallet.js';
import { logger } from '../src/midnight.js';

// @ts-expect-error WebSocket global assignment
globalThis.WebSocket = WebSocket;

const network = process.env['MIDNIGHT_NETWORK'] ?? 'preview';
const config = getConfig();
const upper = network.toUpperCase();
const seed = process.env[`MIDNIGHT_${upper}_SEED`]?.trim();
const mnemonic = process.env[`MIDNIGHT_${upper}_MNEMONIC`]?.trim().replace(/\s+/g, ' ');
if (!seed && !mnemonic) throw new Error(`Set MIDNIGHT_${upper}_SEED or MIDNIGHT_${upper}_MNEMONIC in .env`);
const secret: WalletSecret = mnemonic ? { kind: 'mnemonic', value: mnemonic } : { kind: 'seed', value: seed! };

const env: EnvironmentConfiguration = {
  walletNetworkId: config.networkId,
  networkId: config.networkId,
  indexer: config.indexer,
  indexerWS: config.indexerWS,
  node: config.node,
  nodeWS: config.nodeWS,
  faucet: config.faucet,
  proofServer: config.proofServer,
};

const provider = await buildWallet(logger, env, secret);
// A fresh wallet reads every DUST event on the chain; save progress often so a later run resumes from it.
const syncMinutes = Number(process.env['WALLET_SYNC_MINUTES'] ?? 180);
let saver: NodeJS.Timeout | undefined;
const save = async (why: string) => {
  try {
    const s: any = await Rx.firstValueFrom(provider.wallet.state());
    const d = s.dust.progress ?? {};
    const part = (p: any) => (p.progress.isStrictlyComplete() ? 'done' : 'syncing');
    console.log(
      `[${new Date().toLocaleTimeString()}] progress saved (${why}): DUST events ${d.appliedIndex ?? '?'} / ${d.highestIndex ?? '?'}, ` +
        `shielded ${part(s.shielded)}, unshielded ${part(s.unshielded)}`,
    );
    await saveWalletState(provider);
  } catch (e) {
    logger.warn(`Could not save wallet progress: ${e instanceof Error ? e.message : String(e)}`);
  }
};
try {
  await provider.start(false);
  const address = provider.unshieldedKeystore.getBech32Address().asString();
  console.log(`\nPlatform wallet address (fund this from Lace): ${address}\nSyncing with ${network}, this can take a few minutes...\n`);
  saver = setInterval(() => void save('every 2 min'), 120_000);
  await syncWallet(logger, provider.wallet, syncMinutes * 60_000);
  clearInterval(saver);
  await save('sync complete');

  const state: any = await Rx.firstValueFrom(provider.wallet.state());
  const night = Object.values(state.unshielded.balances as Record<string, bigint>).reduce((a, b) => a + b, 0n);
  const dust: bigint = state.dust.balance(new Date());

  console.log('\n================ PLATFORM WALLET ================');
  console.log(`Network : ${network}`);
  console.log(`Address : ${address}`);
  console.log(`tNIGHT  : ${night}`);
  console.log(`tDUST   : ${dust}`);
  console.log('=================================================\n');

  if (night === 0n) {
    console.log('No tNIGHT yet. In Lace, Send some tNIGHT (e.g. 1000) to the address above, wait a few');
    console.log('minutes, then run `yarn wallet` again to register it for DUST.');
  } else if (dust === 0n) {
    console.log('Registering this wallet\'s NIGHT for DUST generation...');
    await waitForFunds(provider.wallet, env, false, provider.unshieldedKeystore);
    console.log('Registration submitted. DUST now accrues over time; run `yarn wallet` later to check.');
  } else {
    console.log('Wallet is funded and generating DUST. Ready for `yarn deploy`.');
  }
} catch (e) {
  logger.error(e instanceof Error ? e.stack ?? e.message : String(e));
  process.exitCode = 1;
} finally {
  if (saver) clearInterval(saver);
  await save('before exit');
  await provider.stop().catch(() => undefined);
}
