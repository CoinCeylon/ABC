// validators/market.ak : holds listed invoice lots until investors buy them
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{
  Credential, VerificationKey, from_script, from_verification_key,
}
use cardano/assets.{PolicyId}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, find_input,
  placeholder,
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
    ref: OutputReference,
    self: Transaction,
  ) {
    expect Some(d) = datum
    when redeemer is {
      Buy -> {
        // This runs once per lot, but every run sees the same outputs. So each run checks the
        // payment for ALL lots taken in the transaction, or one payment could cover several lots.
        expect Some(own) = find_input(self.inputs, ref)
        let (supplier_due, platform_due) = amounts_due(
          self.inputs,
          own.output.address.payment_credential,
          d.supplier,
        )
        and {
          paid_to(self, d.supplier, tlkr_policy, tlkr_name) >= supplier_due,
          paid_to(self, platform, tlkr_policy, tlkr_name) >= platform_due,
        }
      }
      // the supplier takes unsold lots back
      Cancel -> list.has(self.extra_signatories, d.supplier)
    }
  }

  else(_) {
    fail
  }
}

// What the lots in this transaction cost: (owed to this supplier, owed to the platform).
// The platform fee is 1% of each lot's price.
fn amounts_due(
  inputs: List<Input>,
  market: Credential,
  supplier: VerificationKeyHash,
) -> (Int, Int) {
  list.foldl(
    inputs,
    (0, 0),
    fn(i, acc) {
      if i.output.address.payment_credential == market {
        expect InlineDatum(raw) = i.output.datum
        expect lot: MarketDatum = raw
        // anyone can send a coin with any datum here: a negative price must not cancel out a real one
        expect lot.price > 0
        let fee = lot.price / 100
        let (to_supplier, to_platform) = acc
        if lot.supplier == supplier {
          (to_supplier + lot.price - fee, to_platform + fee)
        } else {
          (to_supplier, to_platform + fee)
        }
      } else {
        acc
      }
    },
  )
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

const t_platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"

const t_supplier = #"11111111111111111111111111111111111111111111111111111111"

const t_other = #"33333333333333333333333333333333333333333333333333333333"

const t_policy = #"22222222222222222222222222222222222222222222222222222222"

const t_market = #"44444444444444444444444444444444444444444444444444444444"

const t_invoice =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

fn t_lot(index: Int, supplier: VerificationKeyHash, price: Int) -> Input {
  Input {
    output_reference: OutputReference {
      transaction_id: #"00",
      output_index: index,
    },
    output: Output {
      address: from_script(t_market),
      value: assets.zero,
      datum: InlineDatum(
        MarketDatum { supplier, price, invoice_name: t_invoice },
      ),
      reference_script: None,
    },
  }
}

fn t_pay(who: VerificationKeyHash, amount: Int) -> Output {
  Output {
    address: from_verification_key(who),
    value: assets.from_asset(t_policy, "tLKR", amount),
    datum: NoDatum,
    reference_script: None,
  }
}

// run the validator for the first lot of the transaction, as the ledger would
fn t_buy(inputs: List<Input>, outputs: List<Output>) -> Bool {
  expect [first, ..] = inputs
  expect InlineDatum(raw) = first.output.datum
  expect d: MarketDatum = raw
  market.spend(
    t_platform,
    t_policy,
    "tLKR",
    Some(d),
    Buy,
    first.output_reference,
    Transaction { ..placeholder, inputs, outputs },
  )
}

// lot price 97,000: 970 to the platform, 96,030 to the supplier
test buy_one_lot_succeeds() {
  t_buy(
    [t_lot(0, t_supplier, 97000)],
    [t_pay(t_supplier, 96030), t_pay(t_platform, 970)],
  )
}

test buy_one_lot_underpaid_supplier_fails() {
  !t_buy(
    [t_lot(0, t_supplier, 97000)],
    [t_pay(t_supplier, 96029), t_pay(t_platform, 970)],
  )
}

test buy_one_lot_underpaid_platform_fails() {
  !t_buy(
    [t_lot(0, t_supplier, 97000)],
    [t_pay(t_supplier, 96030), t_pay(t_platform, 969)],
  )
}

test buy_three_lots_succeeds() {
  t_buy(
    [
      t_lot(0, t_supplier, 97000),
      t_lot(1, t_supplier, 97000),
      t_lot(2, t_supplier, 97000),
    ],
    [t_pay(t_supplier, 288090), t_pay(t_platform, 2910)],
  )
}

// the gap this contract closes: two lots taken, only one paid for
test buy_two_lots_with_one_payment_fails() {
  !t_buy(
    [t_lot(0, t_supplier, 97000), t_lot(1, t_supplier, 97000)],
    [t_pay(t_supplier, 96030), t_pay(t_platform, 970)],
  )
}

test buy_from_two_suppliers_pays_each() {
  t_buy(
    [t_lot(0, t_supplier, 97000), t_lot(1, t_other, 50000)],
    [t_pay(t_supplier, 96030), t_pay(t_other, 49500), t_pay(t_platform, 1470)],
  )
}

test buy_from_two_suppliers_with_one_fee_fails() {
  !t_buy(
    [t_lot(0, t_supplier, 97000), t_lot(1, t_other, 50000)],
    [t_pay(t_supplier, 96030), t_pay(t_other, 49500), t_pay(t_platform, 970)],
  )
}

// an attacker adds a fake lot priced -97,000 to bring the total to zero
test buy_with_negative_price_lot_fails() fail {
  t_buy([t_lot(0, t_supplier, 97000), t_lot(1, t_supplier, -97000)], [])
}

test buy_all_ten_lots_succeeds() {
  t_buy(
    list.map(list.range(0, 9), fn(i) { t_lot(i, t_supplier, 97000) }),
    [t_pay(t_supplier, 960300), t_pay(t_platform, 9700)],
  )
}

fn t_cancel(signers: List<VerificationKeyHash>) -> Bool {
  market.spend(
    t_platform,
    t_policy,
    "tLKR",
    Some(
      MarketDatum {
        supplier: t_supplier,
        price: 97000,
        invoice_name: t_invoice,
      },
    ),
    Cancel,
    OutputReference { transaction_id: #"00", output_index: 0 },
    Transaction { ..placeholder, extra_signatories: signers },
  )
}

test cancel_with_supplier_sig_succeeds() {
  t_cancel([t_supplier])
}

test cancel_without_supplier_sig_fails() {
  !t_cancel([t_other])
}
