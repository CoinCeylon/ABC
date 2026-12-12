// validators/repay.ak : holds the buyer's repayment, one coin per lot, until lot holders collect
use aiken/collection/list
use cardano/address.{Credential, from_script}
use cardano/assets.{PolicyId}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, find_input,
  placeholder,
}
use types.{RepayDatum}

validator repay(invoice_policy: PolicyId) {
  spend(
    datum: Option<RepayDatum>,
    _redeemer: Data,
    ref: OutputReference,
    self: Transaction,
  ) {
    expect Some(d) = datum
    expect Some(own) = find_input(self.inputs, ref)
    // Each repayment coin taken needs its own burned lot token, which proves you were holding it.
    // Counting every coin of this invoice stops one burned token from unlocking several coins.
    let taken = coins_taken(
      self.inputs,
      own.output.address.payment_credential,
      d.invoice_name,
    )
    assets.quantity_of(self.mint, invoice_policy, d.invoice_name) == -taken
  }

  else(_) {
    fail
  }
}

// how many repayment coins of this invoice the transaction takes
fn coins_taken(
  inputs: List<Input>,
  repay_contract: Credential,
  invoice_name: ByteArray,
) -> Int {
  list.count(
    inputs,
    fn(i) {
      if i.output.address.payment_credential == repay_contract {
        expect InlineDatum(raw) = i.output.datum
        expect coin: RepayDatum = raw
        coin.invoice_name == invoice_name
      } else {
        False
      }
    },
  )
}

const t_policy = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const t_repay = #"55555555555555555555555555555555555555555555555555555555"

fn t_coin(index: Int, invoice_name: ByteArray) -> Input {
  Input {
    output_reference: OutputReference {
      transaction_id: #"00",
      output_index: index,
    },
    output: Output {
      address: from_script(t_repay),
      value: assets.zero,
      datum: InlineDatum(RepayDatum { invoice_name }),
      reference_script: None,
    },
  }
}

// collect these coins of invoice "inv-a" (and others) while burning this many "inv-a" tokens
fn t_collect(inputs: List<Input>, burned: Int) -> Bool {
  repay.spend(
    t_policy,
    Some(RepayDatum { invoice_name: "inv-a" }),
    Void,
    OutputReference { transaction_id: #"00", output_index: 0 },
    Transaction {
      ..placeholder,
      inputs,
      mint: assets.from_asset(t_policy, "inv-a", -burned),
    },
  )
}

test collect_one_lot_succeeds() {
  t_collect([t_coin(0, "inv-a")], 1)
}

test collect_without_burn_fails() {
  !t_collect([t_coin(0, "inv-a")], 0)
}

test collect_three_lots_succeeds() {
  t_collect([t_coin(0, "inv-a"), t_coin(1, "inv-a"), t_coin(2, "inv-a")], 3)
}

// the gap this contract closes: two coins taken, only one token burned
test collect_two_lots_with_one_burn_fails() {
  !t_collect([t_coin(0, "inv-a"), t_coin(1, "inv-a")], 1)
}

test coins_of_another_invoice_are_counted_separately() {
  t_collect([t_coin(0, "inv-a"), t_coin(1, "inv-b")], 1)
}

test collect_all_ten_lots_succeeds() {
  t_collect(list.map(list.range(0, 9), fn(i) { t_coin(i, "inv-a") }), 10)
}
