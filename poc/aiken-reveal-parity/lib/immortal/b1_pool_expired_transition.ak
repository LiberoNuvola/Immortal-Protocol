/// Transaction-context composition for both B1 TicketExpired lifecycles.
///
/// Pending expiry releases the ticket-price reserve and decrements the
/// unresolved ticket count. Revealed expiry releases the payout liability
/// without changing reserve or unresolved count. Both branches require the
/// exact Pool physical Value to be conserved and the transaction's finite
/// lower validity bound to reach the Prize expiry time.
///
/// This remains a compositional action predicate, not a deployable B1
/// validator. It does not replace the five-action dispatcher or ledger tests.
use aiken/crypto.{ScriptHash}
use aiken/interval
use cardano/address.{from_script}
use cardano/assets.{AssetName, PolicyId}
use cardano/assets
use cardano/transaction
use immortal/b1_pool_context.{
  pool_continuing_datum_matches,
  pool_continuing_value_matches_input,
  pool_global_context_is_valid,
}
use immortal/b1_pool_prize_context.{
  only_prize_input,
  ticket_expired_prize_context_is_valid,
}
use immortal/b1_pool_types.{
  pool_ticket_expired_revealed_transition_matches,
  pool_ticket_expired_transition_matches,
}
use immortal/reveal_types.{
  BeaconPending, BeaconReady, BeaconStatus, BeaconTarget, B1PrizePoolDatum,
  Pending, PrizeDatum, PrizeStatus, Revealed,
}

/// Composes the exact B1 TicketExpired checks over one transaction context.
/// The lifecycle is selected from the consumed Prize datum; no caller-supplied
/// status, price or payout can choose a different accounting branch.
pub fn ticket_expired_transition_context_is_valid(
  tx: transaction.Transaction,
  own_ref: transaction.OutputReference,
  pool_hash: ScriptHash,
  authority_policy: PolicyId,
  authority_name: AssetName,
  prize_hash: ScriptHash,
  before: B1PrizePoolDatum,
  after: B1PrizePoolDatum,
) -> Bool {
  when only_prize_input(tx, prize_hash) is {
    Some(prize_before) -> {
      let prize = prize_before.datum

      pool_global_context_is_valid(
        tx,
        own_ref,
        pool_hash,
        authority_policy,
        authority_name,
        before,
      )
        && pool_continuing_datum_matches(tx, pool_hash, after)
        && pool_continuing_value_matches_input(tx, own_ref, pool_hash)
        && ticket_expired_prize_context_is_valid(
          tx,
          prize_hash,
          pool_hash,
        )
        && when prize.status is {
          Pending ->
            pool_ticket_expired_transition_matches(
              before,
              after,
              prize.price_usdm,
            )
          Revealed ->
            pool_ticket_expired_revealed_transition_matches(
              before,
              after,
              prize.prize_amount,
            )
          _ -> False
        }
    }
    None -> False
  }
}

const expiry_test_pool_hash: ScriptHash = #"aa"
const expiry_test_prize_hash: ScriptHash = #"bb"
const expiry_test_authority_policy: PolicyId = #"cc"
const expiry_test_authority_name: AssetName = #"01"

fn expiry_test_pool_before() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 600_000,
    pending_liabilities: 12_500,
    unresolved_reserve: 1_000,
    unresolved_ticket_count: 2,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: expiry_test_prize_hash,
  }
}

fn expiry_test_pool_pending_after() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 600_000,
    pending_liabilities: 12_500,
    unresolved_reserve: 900,
    unresolved_ticket_count: 1,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: expiry_test_prize_hash,
  }
}

fn expiry_test_pool_revealed_after() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 600_000,
    pending_liabilities: 12_400,
    unresolved_reserve: 1_000,
    unresolved_ticket_count: 2,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: expiry_test_prize_hash,
  }
}

fn expiry_test_prize(
  status: PrizeStatus,
  beacon_status: BeaconStatus,
  payout: Int,
) -> PrizeDatum {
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
    beacon_status,
    beacon_value: #"bb",
    mc_hash: #"cc",
    materios_context: #"dd",
    prize_pool_hash: expiry_test_pool_hash,
    issued_at: 1,
    expires_at: 1_000,
    row1_tier: 1,
    row2_tier: 0,
  }
}

fn expiry_test_pool_value(lovelace: Int) -> assets.Value {
  assets.from_lovelace(lovelace)
    |> assets.add(expiry_test_authority_policy, expiry_test_authority_name, 1)
}

fn expiry_test_prize_value() -> assets.Value {
  assets.from_lovelace(5_000_000)
}

fn expiry_test_output(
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

fn expiry_test_input(
  reference: transaction.OutputReference,
  hash: ScriptHash,
  value: assets.Value,
  datum: transaction.Datum,
) -> transaction.Input {
  transaction.Input {
    output_reference: reference,
    output: expiry_test_output(hash, value, datum),
  }
}

fn expiry_test_ref(index: Int) -> transaction.OutputReference {
  transaction.OutputReference {
    transaction_id: transaction.placeholder.id,
    output_index: index,
  }
}

fn expiry_test_tx(
  prize_before: PrizeDatum,
  pool_before: B1PrizePoolDatum,
  pool_after: B1PrizePoolDatum,
  pool_output_value: assets.Value,
  lower_bound: Int,
) -> transaction.Transaction {
  let pool_input_value = expiry_test_pool_value(20_000_000)
  let prize_value = expiry_test_prize_value()
  transaction.Transaction {
    inputs: [
      expiry_test_input(
        expiry_test_ref(0),
        expiry_test_pool_hash,
        pool_input_value,
        transaction.InlineDatum(pool_before),
      ),
      expiry_test_input(
        expiry_test_ref(1),
        expiry_test_prize_hash,
        prize_value,
        transaction.InlineDatum(prize_before),
      ),
    ],
    reference_inputs: [],
    outputs: [
      expiry_test_output(
        expiry_test_pool_hash,
        pool_output_value,
        transaction.InlineDatum(pool_after),
      ),
    ],
    fee: 0,
    mint: assets.zero,
    certificates: [],
    withdrawals: [],
    validity_range: interval.after(lower_bound),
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

test ticket_expired_composition_accepts_pending_lifecycle() {
  let before = expiry_test_pool_before()
  let after = expiry_test_pool_pending_after()
  let prize = expiry_test_prize(Pending, BeaconPending, 0)
  let tx = expiry_test_tx(
    prize,
    before,
    after,
    expiry_test_pool_value(20_000_000),
    1_000,
  )

  ticket_expired_transition_context_is_valid(
    tx,
    expiry_test_ref(0),
    expiry_test_pool_hash,
    expiry_test_authority_policy,
    expiry_test_authority_name,
    expiry_test_prize_hash,
    before,
    after,
  )
}

test ticket_expired_composition_accepts_revealed_lifecycle() {
  let before = expiry_test_pool_before()
  let after = expiry_test_pool_revealed_after()
  let prize = expiry_test_prize(Revealed, BeaconReady, 100)
  let tx = expiry_test_tx(
    prize,
    before,
    after,
    expiry_test_pool_value(20_000_000),
    1_000,
  )

  ticket_expired_transition_context_is_valid(
    tx,
    expiry_test_ref(0),
    expiry_test_pool_hash,
    expiry_test_authority_policy,
    expiry_test_authority_name,
    expiry_test_prize_hash,
    before,
    after,
  )
}

test ticket_expired_composition_rejects_early_expiry() {
  let before = expiry_test_pool_before()
  let after = expiry_test_pool_pending_after()
  let prize = expiry_test_prize(Pending, BeaconReady, 0)
  let tx = expiry_test_tx(
    prize,
    before,
    after,
    expiry_test_pool_value(20_000_000),
    999,
  )

  !ticket_expired_transition_context_is_valid(
    tx,
    expiry_test_ref(0),
    expiry_test_pool_hash,
    expiry_test_authority_policy,
    expiry_test_authority_name,
    expiry_test_prize_hash,
    before,
    after,
  )
}

test ticket_expired_composition_rejects_physical_pool_value_delta() {
  let before = expiry_test_pool_before()
  let after = expiry_test_pool_pending_after()
  let prize = expiry_test_prize(Pending, BeaconPending, 0)
  let tx = expiry_test_tx(
    prize,
    before,
    after,
    expiry_test_pool_value(20_000_001),
    1_000,
  )

  !ticket_expired_transition_context_is_valid(
    tx,
    expiry_test_ref(0),
    expiry_test_pool_hash,
    expiry_test_authority_policy,
    expiry_test_authority_name,
    expiry_test_prize_hash,
    before,
    after,
  )
}
