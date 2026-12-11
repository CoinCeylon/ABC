// validators/repay.ak : holds the buyer's repayment until the token holder collects
use cardano/assets.{PolicyId}
use cardano/transaction.{OutputReference, Transaction, placeholder}
use types.{RepayDatum}

validator repay(invoice_policy: PolicyId) {
  spend(
    datum: Option<RepayDatum>,
    _redeemer: Data,
    _ref: OutputReference,
    self: Transaction,
  ) {
    expect Some(d) = datum
    // you can only take the money if you burn the matching invoice token
    // in the same transaction, which proves you were holding it
    assets.quantity_of(self.mint, invoice_policy, d.invoice_name) == -1
  }

  else(_) {
    fail
  }
}

test redeem_with_matching_burn_succeeds() {
  let invoice_policy = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let datum = Some(RepayDatum { invoice_name: inv_id })
  let ref = OutputReference { transaction_id: #"00", output_index: 0 }
  let tx =
    Transaction {
      ..placeholder,
      mint: assets.from_asset(invoice_policy, inv_id, -1),
    }
  repay.spend(invoice_policy, datum, Void, ref, tx)
}

test redeem_without_burn_fails() fail {
  let invoice_policy = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let datum = Some(RepayDatum { invoice_name: inv_id })
  let ref = OutputReference { transaction_id: #"00", output_index: 0 }
  let tx = Transaction { ..placeholder, mint: assets.zero }
  repay.spend(invoice_policy, datum, Void, ref, tx)
}
