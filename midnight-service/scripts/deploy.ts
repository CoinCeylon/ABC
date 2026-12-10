// One-off: deploy InvoiceRegistry and approve the demo buyer.
//   yarn deploy
import { init, deploy, addBuyer, buyerPublicKey, readLedger, stop, logger } from '../src/midnight.js';
import { fromHex, requireEnv, toHex } from '../src/util.js';

try {
  await init();
  const address = await deploy();

  const pk = buyerPublicKey(fromHex(requireEnv('DEMO_BUYER_SK'), 'DEMO_BUYER_SK'));
  await addBuyer(pk);
  logger.info(`Demo buyer approved. Public key: ${toHex(pk)}`);

  const l: any = await readLedger();
  logger.info(`Approved-buyer tree is ${l.approvedBuyers.isFull() ? 'full' : 'ready'}`);
  logger.info(`Done. Contract address ${address} saved to deployment.json`);
} catch (e) {
  logger.error(e instanceof Error ? e.stack ?? e.message : String(e));
  process.exitCode = 1;
} finally {
  await stop().catch(() => undefined);
}
