# Midnight contract: InvoiceRegistry

| File | Use |
|---|---|
| `invoice.compact` | Main contract: approved-buyer proof (Merkle tree), invoice rules, no-double-financing registry, amount band |
| `invoice-minimal.compact` | Minimal version, kept for reference: only the private hash + no-double-financing registry |

Targets Compact language 0.29 (compiler 0.37.0). Compile from the repo root, inside WSL:

```bash
compact compile contracts/midnight/invoice.compact midnight-service/managed/invoice
```

## Circuits
- `addBuyer(pk)`: admin only. Adds a buyer public key to `approvedBuyers`.
- `confirmInvoice()`: buyer only. Private inputs come from witnesses. Returns the 32-byte invoice id (also the Cardano token name).
- Pure helpers available in TypeScript as `pureCircuits`: `invoiceId(inv, buyerSecretKey)`, `buyerKey(sk)`, `adminKey(sk)`.

## Witnesses (TypeScript side)
Each witness returns `[privateState, value]`:
- `buyerSecretKey`, `adminSecretKey`: 32 random bytes held in the private state.
- `invoiceDetails`: the invoice being confirmed (`privateState.pending`).
- `buyerPath(pk)`: `context.ledger.approvedBuyers.findPathForLeaf(pk)!`

## Public state the backend reads
- `usedInvoices.member(id)`: has the invoice been confirmed?
- `invoiceBand.lookup(id)`: 1 = under 500k, 2 = 500k to 2M, 3 = 2M and above.
