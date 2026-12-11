// Adapted from midnightntwrk/example-hello-world (Apache-2.0).
import type { FacadeState } from '@midnightntwrk/wallet-sdk-facade';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  createKeystore,
  DustWallet,
  InMemoryTransactionHistoryStorage,
  mergeWalletEntries,
  ShieldedWallet,
  UnshieldedWallet,
  WalletEntrySchema,
  WalletFacade,
} from '@midnightntwrk/wallet-sdk';
import {
  type DustWalletOptions,
  type EnvironmentConfiguration,
  FluentWalletBuilder,
  MidnightWalletProvider,
  syncWallet as testkitSyncWallet,
  type WalletSeeds,
} from '@midnightntwrk/testkit-js';
import { LedgerParameters } from '@midnightntwrk/midnight-js-protocol/v9';
import type { UnshieldedKeystore } from '@midnightntwrk/wallet-sdk';
import type { Logger } from 'pino';

export { MidnightWalletProvider };

export type WalletSecret =
  | { kind: 'seed'; value: string }
  | { kind: 'mnemonic'; value: string };

/**
 * Builds testkit's era-aware wallet provider (it declares `supportedEras` and
 * balances/submits for ledger 9) from a seed or mnemonic, without starting it.
 */
export async function buildWallet(
  logger: Logger,
  env: EnvironmentConfiguration,
  secret: WalletSecret,
): Promise<MidnightWalletProvider> {
  const dustOptions: DustWalletOptions = {
    ledgerParams: LedgerParameters.initialParameters(),
    additionalFeeOverhead: 1_000n,
    feeBlocksMargin: 5,
  };
  const fluent = FluentWalletBuilder.forEnvironment(env);
  // Fresh starts on a chain past the v9 fork skip the ledger-8 dust history (the chain re-emitted its dust as v9
  // events when it crossed), so DUST syncs from the boundary instead of replaying every older event. Dust only; the
  // wallet's ledger-8 dust transaction history is not recorded. testkit does not expose the option, so set it on the
  // config it spreads into the dust wallet. Disable with MIDNIGHT_FULL_DUST_HISTORY=1.
  if (process.env['MIDNIGHT_FULL_DUST_HISTORY'] !== '1') {
    (fluent as unknown as { config: Record<string, unknown> }).config['skipLedgerV8DustHistory'] = true;
  }
  const base = fluent.withDustOptions(dustOptions);
  const builder =
    secret.kind === 'mnemonic' ? base.withMnemonic(secret.value) : base.withSeed(secret.value);

  const restored = await restoreFromSnapshots(logger, builder, dustOptions);
  const { wallet, seeds, keystore } =
    restored ??
    ((await builder.buildWithoutStarting()) as {
      wallet: WalletFacade;
      seeds: WalletSeeds;
      keystore: UnshieldedKeystore;
    });
  logger.info(`Wallet built from ${secret.kind}${restored ? ' (resumed from saved sync progress)' : ''}`);
  const provider = await MidnightWalletProvider.withWallet(logger, env, wallet, seeds, keystore);
  providerSeeds.set(provider, { seeds, networkId: (builder as unknown as BuilderInternals).networkId });
  return provider;
}

const providerSeeds = new WeakMap<object, { seeds: WalletSeeds; networkId: string }>();

// ---------------------------------------------------------------------------------------------------------------
// Saved sync progress. A fresh wallet reads every DUST event on the chain, which can take longer than one run.
// Each of the three wallets can serialize its state and be restored from it, so a run resumes where the last stopped.
// The files hold wallet state (balances, coins), so they live in .wallet-state/ (git-ignored, owner-only).
// ---------------------------------------------------------------------------------------------------------------

const STATE_DIR = process.env['WALLET_STATE_DIR'] ?? '.wallet-state';
const PARTS = ['shielded', 'unshielded', 'dust'] as const;

function stateFolder(seeds: WalletSeeds, networkId: string): string {
  const tag = createHash('sha256').update(seeds.shielded).digest('hex').slice(0, 12);
  return path.join(STATE_DIR, `${networkId}-${tag}`);
}

type BuilderInternals = {
  config: Record<string, unknown>;
  networkId: string;
  seeds?: WalletSeeds;
};

async function restoreFromSnapshots(
  logger: Logger,
  builder: FluentWalletBuilder,
  dustOptions: DustWalletOptions,
): Promise<{ wallet: WalletFacade; seeds: WalletSeeds; keystore: UnshieldedKeystore } | undefined> {
  if (process.env['WALLET_FRESH_SYNC'] === '1') return undefined;
  const { config, networkId, seeds } = builder as unknown as BuilderInternals;
  if (!seeds) return undefined;
  const folder = stateFolder(seeds, networkId);
  let snaps: Record<(typeof PARTS)[number], string>;
  try {
    const [shielded, unshielded, dust] = await Promise.all(
      PARTS.map((p) => readFile(path.join(folder, `${p}.json`), 'utf8')),
    );
    snaps = { shielded: shielded!, unshielded: unshielded!, dust: dust! };
  } catch {
    return undefined; // no complete snapshot yet: start fresh
  }
  try {
    const keystore = createKeystore({ kind: 'schnorr', secret: seeds.unshielded }, networkId as never);
    const anyConfig = config as never;
    const shielded = ShieldedWallet(anyConfig).restore(snaps.shielded);
    const unshielded = UnshieldedWallet({
      ...(config as object),
      txHistoryStorage: new InMemoryTransactionHistoryStorage(WalletEntrySchema, mergeWalletEntries),
    } as never).restore(snaps.unshielded);
    const dust = DustWallet({
      ...(config as object),
      costParameters: {
        ledgerParams: dustOptions.ledgerParams,
        additionalFeeOverhead: dustOptions.additionalFeeOverhead,
        feeBlocksMargin: dustOptions.feeBlocksMargin,
      },
    } as never).restore(snaps.dust);
    const wallet = await WalletFacade.init({
      configuration: anyConfig,
      shielded: () => shielded as never,
      unshielded: () => unshielded as never,
      dust: () => dust as never,
    });
    logger.info(`Restored wallet sync progress from ${folder}`);
    return { wallet, seeds, keystore };
  } catch (e) {
    logger.warn(`Could not restore saved sync progress (${e instanceof Error ? e.message : String(e)}); starting fresh`);
    return undefined;
  }
}

/** Writes each wallet's serialized state so the next run resumes its sync from here. */
export async function saveWalletState(provider: MidnightWalletProvider): Promise<void> {
  const known = providerSeeds.get(provider);
  if (!known) throw new Error('saveWalletState: provider was not built by buildWallet');
  const facade = provider.wallet as unknown as Record<(typeof PARTS)[number], { serializeState(): Promise<string> }>;
  const folder = stateFolder(known.seeds, known.networkId);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  for (const part of PARTS) {
    const data = await facade[part].serializeState();
    const file = path.join(folder, `${part}.json`);
    await writeFile(`${file}.tmp`, data, { mode: 0o600 });
    await rename(`${file}.tmp`, file);
  }
}

/** Waits for all three wallet variants to finish syncing (testkit's progress-aware implementation). */
export async function syncWallet(
  logger: Logger,
  wallet: WalletFacade,
  timeout = 300_000,
): Promise<FacadeState> {
  logger.info('Syncing wallet...');
  return testkitSyncWallet(wallet, 1_000, timeout);
}
