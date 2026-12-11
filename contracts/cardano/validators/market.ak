// validators/market.ak : holds listed invoice tokens until someone buys
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{VerificationKey, from_verification_key}
use cardano/assets.{PolicyId}
use cardano/transaction.{
  NoDatum, Output, OutputReference, Transaction, placeholder,
}
use types.{Buy, Cancel, MarketAction, MarketDatum}

validator market(
  platform: VerificationKeyHash,
  tlkr_policy: PolicyId,
  tlkr_name: ByteArray,
) {
  spend(
    datum: Option<MarketDatum>,
    redeemer: MarketAction,
    _ref: OutputReference,
    self: Transaction,
  ) {
    expect Some(d) = datum
    when redeemer is {
      Buy -> {
        let fee = d.price / 100
        // 1% platform fee
        and {
          paid_to(self, d.supplier, tlkr_policy, tlkr_name) >= d.price - fee,
          paid_to(self, platform, tlkr_policy, tlkr_name) >= fee,
        }
      }
      // supplier changes their mind before anyone buys (stretch goal)
      Cancel -> list.has(self.extra_signatories, d.supplier)
    }
  }

  else(_) {
    fail
  }
}

// total tLKR this transaction sends to a given key hash
fn paid_to(
  tx: Transaction,
  who: VerificationKeyHash,
  policy: PolicyId,
  name: ByteArray,
) -> Int {
  list.foldl(
    tx.outputs,
    0,
    fn(o, acc) {
      if o.address.payment_credential == VerificationKey(who) {
        acc + assets.quantity_of(o.value, policy, name)
      } else {
        acc
      }
    },
  )
}

test fee_is_one_percent() {
  let price = 970000
  price / 100 == 9700 && price - price / 100 == 960300
}

test buy_with_valid_split_succeeds() {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let supplier = #"11111111111111111111111111111111111111111111111111111111"
  let tlkr_policy = #"22222222222222222222222222222222222222222222222222222222"
  let tlkr_name = "tLKR"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let datum = Some(MarketDatum { supplier, price: 970000, invoice_name: inv_id })
  let ref = OutputReference { transaction_id: #"00", output_index: 0 }
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: from_verification_key(supplier),
          value: assets.from_asset(tlkr_policy, tlkr_name, 960300),
          datum: NoDatum,
          reference_script: None,
        },
        Output {
          address: from_verification_key(platform),
          value: assets.from_asset(tlkr_policy, tlkr_name, 9700),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  market.spend(platform, tlkr_policy, tlkr_name, datum, Buy, ref, tx)
}

test buy_underpaid_supplier_fails() fail {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let supplier = #"11111111111111111111111111111111111111111111111111111111"
  let tlkr_policy = #"22222222222222222222222222222222222222222222222222222222"
  let tlkr_name = "tLKR"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let datum = Some(MarketDatum { supplier, price: 970000, invoice_name: inv_id })
  let ref = OutputReference { transaction_id: #"00", output_index: 0 }
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: from_verification_key(supplier),
          value: assets.from_asset(tlkr_policy, tlkr_name, 960299),
          datum: NoDatum,
          reference_script: None,
        },
        Output {
          address: from_verification_key(platform),
          value: assets.from_asset(tlkr_policy, tlkr_name, 9700),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  market.spend(platform, tlkr_policy, tlkr_name, datum, Buy, ref, tx)
}

test buy_underpaid_platform_fails() fail {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let supplier = #"11111111111111111111111111111111111111111111111111111111"
  let tlkr_policy = #"22222222222222222222222222222222222222222222222222222222"
  let tlkr_name = "tLKR"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let datum = Some(MarketDatum { supplier, price: 970000, invoice_name: inv_id })
  let ref = OutputReference { transaction_id: #"00", output_index: 0 }
  let tx =
    Transaction {
      ..placeholder,
      outputs: [
        Output {
          address: from_verification_key(supplier),
          value: assets.from_asset(tlkr_policy, tlkr_name, 960300),
          datum: NoDatum,
          reference_script: None,
        },
        Output {
          address: from_verification_key(platform),
          value: assets.from_asset(tlkr_policy, tlkr_name, 9699),
          datum: NoDatum,
          reference_script: None,
        },
      ],
    }
  market.spend(platform, tlkr_policy, tlkr_name, datum, Buy, ref, tx)
}

test cancel_with_supplier_sig_succeeds() {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let supplier = #"11111111111111111111111111111111111111111111111111111111"
  let tlkr_policy = #"22222222222222222222222222222222222222222222222222222222"
  let tlkr_name = "tLKR"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let datum = Some(MarketDatum { supplier, price: 970000, invoice_name: inv_id })
  let ref = OutputReference { transaction_id: #"00", output_index: 0 }
  let tx = Transaction { ..placeholder, extra_signatories: [supplier] }
  market.spend(platform, tlkr_policy, tlkr_name, datum, Cancel, ref, tx)
}

test cancel_without_supplier_sig_fails() fail {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let supplier = #"11111111111111111111111111111111111111111111111111111111"
  let tlkr_policy = #"22222222222222222222222222222222222222222222222222222222"
  let tlkr_name = "tLKR"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let datum = Some(MarketDatum { supplier, price: 970000, invoice_name: inv_id })
  let ref = OutputReference { transaction_id: #"00", output_index: 0 }
  let tx = Transaction { ..placeholder, extra_signatories: [] }
  market.spend(platform, tlkr_policy, tlkr_name, datum, Cancel, ref, tx)
}
