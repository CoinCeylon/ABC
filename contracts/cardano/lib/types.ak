// lib/types.ak : shared types for all three validators
use aiken/crypto.{VerificationKeyHash}

// Every invoice is split into this many equal lots. One token = one lot.
pub const lots_per_invoice = 10

// Redeemer for the invoice token policy
pub type MintAction {
  MintInvoice
  // constructor 0 -> mConStr0([]) in Mesh
  BurnInvoice
}

// constructor 1 -> mConStr1([])

// Datum stored with each listed lot in the market contract
pub type MarketDatum {
  supplier: VerificationKeyHash,
  // who gets paid when it sells
  price: Int,
  // price of ONE lot in tLKR (e.g. 97000)
  invoice_name: ByteArray,
}

// 32-byte invoice id = token name

pub type MarketAction {
  Buy
  // constructor 0
  Cancel
}

// constructor 1

// Datum stored with each lot of the buyer's repayment
pub type RepayDatum {
  invoice_name: ByteArray,
}
