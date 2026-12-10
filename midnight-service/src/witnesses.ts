// Private inputs for the circuits in contracts/midnight/invoice.compact.
// Each witness receives a context ({ privateState, ledger, ... }) and returns [newPrivateState, value].
// Nothing here is ever sent to the chain: only the zero-knowledge proof built from it is.

// Matches `struct Invoice` in invoice.compact (Bytes<32> -> Uint8Array, Uint<n> -> bigint).
export type Invoice = {
  supplier: Uint8Array;
  buyer: Uint8Array;
  invoiceNumber: Uint8Array;
  amount: bigint;
  dueDays: bigint;
};

export type PrivateState = {
  buyerSecretKey: Uint8Array;
  adminSecretKey: Uint8Array;
  pending?: Invoice; // the invoice being confirmed right now
};

type Ctx = { privateState: PrivateState; ledger: any };

export const witnesses = {
  buyerSecretKey: ({ privateState }: Ctx): [PrivateState, Uint8Array] => [
    privateState,
    privateState.buyerSecretKey,
  ],

  adminSecretKey: ({ privateState }: Ctx): [PrivateState, Uint8Array] => [
    privateState,
    privateState.adminSecretKey,
  ],

  invoiceDetails: ({ privateState }: Ctx): [PrivateState, Invoice] => {
    if (!privateState.pending) throw new Error('No pending invoice in private state');
    return [privateState, privateState.pending];
  },

  // Merkle path from this buyer's key to the approved-buyers root.
  buyerPath: ({ privateState, ledger }: Ctx, pk: Uint8Array): [PrivateState, unknown] => {
    const path = ledger.approvedBuyers.findPathForLeaf(pk);
    if (!path) throw new Error('Buyer is not in the approved-buyers tree (run addBuyer first)');
    return [privateState, path];
  },
};
