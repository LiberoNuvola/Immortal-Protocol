/// Transaction-context composition for B1 TicketRevealed.
///
/// This composes the existing global Pool guards, the exact continuing Pool
/// datum, the unique Prize input/output context, and the canonical accounting
/// delta. The payout is read from the resolved Prize output; callers cannot
/// supply a separate amount and detach it from the transaction.
///
/// This remains a compositional action predicate, not a deployable B1
/// validator. The five-action dispatcher, authenticated TicketIssued policy
/// boundary, Claim oracle settlement, and EXPIRE receipt provenance remain
/// separate migration gates.
use aiken/crypto.{ScriptHash}
use cardano/address.{from_script}
use cardano/assets.{AssetName, PolicyId}
use cardano/assets
use cardano/transaction
use immortal/b1_pool_context.{
  pool_continuing_datum_matches,
  pool_global_context_is_valid,
}
use immortal/b1_pool_prize_context.{
  only_prize_output,
  ticket_revealed_prize_context_is_valid,
}
use immortal/b1_pool_types.{pool_ticket_revealed_transition_matches}
use immortal/reveal_types.{
  BeaconPending, BeaconReady, BeaconTarget, B1PrizePoolDatum, Pending, PrizeDatum, Revealed,
}

/// Canonical pre-Reveal effective-pool definition from B1PrizePool.hs:
/// total liquidity - pending liabilities - unresolved reserve - locked jackpot.
fn effective_pool_before_reveal(before: B1PrizePoolDatum) -> Int {
  (before.total_liquidity - before.pending_liabilities - before.unresolved_reserve - before.locked_jackpot)
}

/// Composes the B1 TicketRevealed checks over one transaction context.
///
/// The Prize context validates Pending -> Revealed, stable ticket identity,
/// matching price and payout <= the pre-state effective pool. The B1 accounting
/// predicate then uses the payout read from that same unique Prize output.
/// Global Pool uniqueness, authority-NFT preservation and pre/post solvency
/// are checked by pool_global_context_is_valid.
pub fn ticket_revealed_transition_context_is_valid(
  tx: transaction.Transaction,
  own_ref: transaction.OutputReference,
  pool_hash: ScriptHash,
  authority_policy: PolicyId,
  authority_name: AssetName,
  prize_hash: ScriptHash,
  before: B1PrizePoolDatum,
  after: B1PrizePoolDatum,
  action_price_usdm: Int,
) -> Bool {
  when only_prize_output(tx, prize_hash) is {
    Some(prize_after) -> {
      let payout = prize_after.datum.prize_amount
      let effective_before = effective_pool_before_reveal(before)

      pool_global_context_is_valid(
        tx,
        own_ref,
        pool_hash,
        authority_policy,
        authority_name,
        before,
      )
        && pool_continuing_datum_matches(tx, pool_hash, after)
        && pool_ticket_revealed_transition_matches(
          before,
          after,
          action_price_usdm,
          payout,
        )
        && ticket_revealed_prize_context_is_valid(
          tx,
          prize_hash,
          pool_hash,
          action_price_usdm,
          effective_before,
        )
    }
    None -> False
  }
}

test effective_pool_matches_canonical_haskell_projection() {
  effective_pool_before_reveal(
    B1PrizePoolDatum {
      total_liquidity: 100_000,
      pending_liabilities: 12_500,
      unresolved_reserve: 1_000,
      unresolved_ticket_count: 2,
      locked_jackpot: 500,
      jackpot_threshold: 5_000,
      suspended_classes: 0,
      prize_hash: #"001122",
    },
  ) == 86_000
}

test effective_pool_does_not_subtract_jackpot_threshold() {
  effective_pool_before_reveal(
    B1PrizePoolDatum {
      total_liquidity: 100_000,
      pending_liabilities: 12_500,
      unresolved_reserve: 1_000,
      unresolved_ticket_count: 2,
      locked_jackpot: 500,
      jackpot_threshold: 90_000,
      suspended_classes: 0,
      prize_hash: #"001122",
    },
  ) == 86_000
}


const test_pool_hash: ScriptHash = #"aa"
const test_prize_hash: ScriptHash = #"bb"
const test_authority_policy: PolicyId = #"cc"
const test_authority_name: AssetName = #"01"

fn revealed_fixture_pool_before() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 600_000,
    pending_liabilities: 12_500,
    unresolved_reserve: 1_000,
    unresolved_ticket_count: 2,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: test_prize_hash,
  }
}

fn revealed_fixture_pool_after() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 600_000,
    pending_liabilities: 12_600,
    unresolved_reserve: 900,
    unresolved_ticket_count: 1,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: test_prize_hash,
  }
}

fn revealed_fixture_prize(status: immortal/reveal_types.PrizeStatus, payout: Int, pool_hash: ScriptHash) -> PrizeDatum {
  PrizeDatum {
    ticket_policy: #"0a",
    ticket_name: #"01",
    player_commitment: #"0102",
    price_usdm: 100,
    commitment: #"0304",
    game_version: #"7631",
    ticket_nonce: 1,
    prize_amount: payout,
    payment_policy: #"0b",
    payment_name: #"02",
    status,
    result: #"aa",
    prize_tier: 1,
    beacon_target: BeaconTarget {
      network_id: 0,
      round: 0,
      mainchain_ref: #"00",
      version: #"7631",
    },
    beacon_status: BeaconReady,
    beacon_value: #"bb",
    mc_hash: #"cc",
    materios_context: #"dd",
    prize_pool_hash: pool_hash,
    issued_at: 1,
    expires_at: 1000,
    row1_tier: 1,
    row2_tier: 0,
  }
}

fn revealed_fixture_pool_value() -> assets.Value {
  assets.from_lovelace(20_000_000)
    |> assets.add(test_authority_policy, test_authority_name, 1)
}

fn revealed_fixture_prize_value() -> assets.Value {
  assets.from_lovelace(5_000_000)
}

fn revealed_fixture_output(
  hash: ScriptHash,
  value: assets.Value,
  datum: transaction.Datum,
) -> transaction.Output {
  transaction.Output {
    address: from_script(hash),
    value,
    datum,
    reference_script: None,
  }
}

fn revealed_fixture_input(
  reference: transaction.OutputReference,
  hash: ScriptHash,
  value: assets.Value,
  datum: transaction.Datum,
) -> transaction.Input {
  transaction.Input {
    output_reference: reference,
    output: revealed_fixture_output(hash, value, datum),
  }
}

fn revealed_fixture_ref(index: Int) -> transaction.OutputReference {
  transaction.OutputReference {
    transaction_id: transaction.placeholder.id,
    output_index: index,
  }
}

fn revealed_fixture_tx(
  inputs: List<transaction.Input>,
  outputs: List<transaction.Output>,
) -> transaction.Transaction {
  transaction.Transaction {
    inputs,
    reference_inputs: [],
    outputs,
    fee: 0,
    mint: assets.zero,
    certificates: [],
    withdrawals: [],
    validity_range: transaction.placeholder.validity_range,
    extra_signatories: [],
    redeemers: [],
    datums: transaction.placeholder.datums,
    id: transaction.placeholder.id,
    votes: [],
    proposal_procedures: [],
    current_treasury_amount: None,
    treasury_donation: None,
  }
}

fn revealed_fixture_valid_tx(
  prize_after: PrizeDatum,
  pool_after: B1PrizePoolDatum,
) -> transaction.Transaction {
  let pool_before = revealed_fixture_pool_before()
  let prize_before = revealed_fixture_prize(Pending, 0, test_pool_hash)
  let pool_value = revealed_fixture_pool_value()
  let prize_value = revealed_fixture_prize_value()
  revealed_fixture_tx(
    [
      revealed_fixture_input(
        revealed_fixture_ref(0),
        test_pool_hash,
        pool_value,
        transaction.InlineDatum(pool_before),
      ),
      revealed_fixture_input(
        revealed_fixture_ref(1),
        test_prize_hash,
        prize_value,
        transaction.InlineDatum(prize_before),
      ),
    ],
    [
      revealed_fixture_output(
        test_pool_hash,
        pool_value,
        transaction.InlineDatum(pool_after),
      ),
      revealed_fixture_output(
        test_prize_hash,
        prize_value,
        transaction.InlineDatum(prize_after),
      ),
    ],
  )
}

test ticket_revealed_composition_accepts_exact_transaction_context() {
  let before = revealed_fixture_pool_before()
  let after = revealed_fixture_pool_after()
  let prize_after = revealed_fixture_prize(Revealed, 100, test_pool_hash)
  let tx = revealed_fixture_valid_tx(prize_after, after)

  ticket_revealed_transition_context_is_valid(
    tx,
    revealed_fixture_ref(0),
    test_pool_hash,
    test_authority_policy,
    test_authority_name,
    test_prize_hash,
    before,
    after,
    100,
  )
}

test ticket_revealed_composition_rejects_action_price_mismatch() {
  let before = revealed_fixture_pool_before()
  let after = revealed_fixture_pool_after()
  let prize_after = revealed_fixture_prize(Revealed, 100, test_pool_hash)
  let tx = revealed_fixture_valid_tx(prize_after, after)

  !ticket_revealed_transition_context_is_valid(
    tx,
    revealed_fixture_ref(0),
    test_pool_hash,
    test_authority_policy,
    test_authority_name,
    test_prize_hash,
    before,
    after,
    101,
  )
}

test ticket_revealed_composition_rejects_wrong_prize_pool_binding() {
  let before = revealed_fixture_pool_before()
  let after = revealed_fixture_pool_after()
  let prize_after = revealed_fixture_prize(Revealed, 100, #"ee")
  let tx = revealed_fixture_valid_tx(prize_after, after)

  !ticket_revealed_transition_context_is_valid(
    tx,
    revealed_fixture_ref(0),
    test_pool_hash,
    test_authority_policy,
    test_authority_name,
    test_prize_hash,
    before,
    after,
    100,
  )
}

test ticket_revealed_composition_rejects_detached_continuing_pool_datum() {
  let before = revealed_fixture_pool_before()
  let actual_after = revealed_fixture_pool_after()
  let detached_after = B1PrizePoolDatum {
    total_liquidity: actual_after.total_liquidity + 1,
    pending_liabilities: actual_after.pending_liabilities,
    unresolved_reserve: actual_after.unresolved_reserve,
    unresolved_ticket_count: actual_after.unresolved_ticket_count,
    locked_jackpot: actual_after.locked_jackpot,
    jackpot_threshold: actual_after.jackpot_threshold,
    suspended_classes: actual_after.suspended_classes,
    prize_hash: actual_after.prize_hash,
  }
  let prize_after = revealed_fixture_prize(Revealed, 100, test_pool_hash)
  let tx = revealed_fixture_valid_tx(prize_after, actual_after)

  !ticket_revealed_transition_context_is_valid(
    tx,
    revealed_fixture_ref(0),
    test_pool_hash,
    test_authority_policy,
    test_authority_name,
    test_prize_hash,
    before,
    detached_after,
    100,
  )
}

test ticket_revealed_composition_rejects_payout_above_effective_pool() {
  let before = revealed_fixture_pool_before()
  let actual_after = revealed_fixture_pool_after()
  let prize_after = revealed_fixture_prize(Revealed, 586_001, test_pool_hash)
  let tx = revealed_fixture_valid_tx(prize_after, actual_after)

  !ticket_revealed_transition_context_is_valid(
    tx,
    revealed_fixture_ref(0),
    test_pool_hash,
    test_authority_policy,
    test_authority_name,
    test_prize_hash,
    before,
    actual_after,
    100,
  )
}
