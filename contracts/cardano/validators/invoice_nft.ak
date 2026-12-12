// validators/invoice_nft.ak : who may create / destroy invoice lot tokens
use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/assets.{PolicyId}
use cardano/transaction.{Transaction, placeholder}
use types.{BurnInvoice, MintAction, MintInvoice, lots_per_invoice}

validator invoice_nft(platform: VerificationKeyHash) {
  mint(redeemer: MintAction, policy_id: PolicyId, self: Transaction) {
    // every token of THIS policy minted or burned in the transaction
    let moved = dict.to_pairs(assets.tokens(self.mint, policy_id))
    when redeemer is {
      MintInvoice -> {
        // all lots of exactly one invoice, and the platform key signed the tx
        expect [Pair(_name, qty)] = moved
        and {
          qty == lots_per_invoice,
          list.has(self.extra_signatories, platform),
        }
      }
      // anyone may burn (only the holder has the token to burn)
      BurnInvoice ->
        moved != [] && list.all(
          moved,
          fn(p) {
            let Pair(_name, qty) = p
            qty < 0
          },
        )
    }
  }

  else(_) {
    fail
  }
}

test mint_with_platform_sig_succeeds() {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let policy_id = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy_id, inv_id, 10),
    extra_signatories: [platform],
  }
  invoice_nft.mint(platform, MintInvoice, policy_id, tx)
}

test mint_without_platform_sig_fails() fail {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let policy_id = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy_id, inv_id, 10),
    extra_signatories: [],
  }
  invoice_nft.mint(platform, MintInvoice, policy_id, tx)
}

test mint_too_many_lots_fails() fail {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let policy_id = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy_id, inv_id, 11),
    extra_signatories: [platform],
  }
  invoice_nft.mint(platform, MintInvoice, policy_id, tx)
}

test burn_succeeds() {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let policy_id = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let inv_id = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy_id, inv_id, -1),
    extra_signatories: [],
  }
  invoice_nft.mint(platform, BurnInvoice, policy_id, tx)
}

test mint_too_few_lots_fails() fail {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let policy_id = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy_id, "invoice", 9),
    extra_signatories: [platform],
  }
  invoice_nft.mint(platform, MintInvoice, policy_id, tx)
}

test mint_two_invoices_at_once_fails() fail {
  let platform = #"000102030405060708090a0b0c0d0e0f101112131415161718191a1b"
  let policy_id = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy_id, "a", 10)
      |> assets.add(policy_id, "b", 10),
    extra_signatories: [platform],
  }
  invoice_nft.mint(platform, MintInvoice, policy_id, tx)
}
