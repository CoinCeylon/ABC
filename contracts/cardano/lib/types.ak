// lib/types.ak : shared types for all three validators
use aiken/crypto.{VerificationKeyHash}

// Redeemer for the invoice token policy
pub type MintAction {
  MintInvoice  // constructor 0 -> mConStr0([]) in Mesh
  BurnInvoice  // constructor 1 -> mConStr1([])
}

// Datum stored with a listed invoice token in the market contract
pub type MarketDatum {
  supplier: VerificationKeyHash,  // who gets paid when it sells
  price: Int,                     // price in tLKR (e.g. 970000)
  invoice_name: ByteArray,        // 32-byte invoice id = token name
}

pub type MarketAction {
  Buy     // constructor 0
  Cancel  // constructor 1
}

// Datum stored with the buyer's repayment
pub type RepayDatum {
  invoice_name: ByteArray,
}
