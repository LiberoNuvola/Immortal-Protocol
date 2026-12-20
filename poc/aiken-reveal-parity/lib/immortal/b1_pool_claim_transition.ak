/// Full B1 TicketClaimed transaction-context composition.
///
/// It joins the B1 Pool singleton/solvency guards and exact datum transition
/// with the existing Aiken Prize Claim predicate, the Pool-side Prize status
/// binding, and the oracle-valued physical Pool delta. The physical valuation
/// excludes exactly one Pool authority NFT, matching Economic.poolUsdmValue.
///
/// This remains a harness composition, not a deployable B1 validator entrypoint.
/// Native-ledger differential twins and deployment topology qualification remain
/// separate gates.
use aiken/crypto.{ScriptHash, VerificationKeyHash}
use aiken/interval
use cardano/address.{from_script, from_verification_key}
use cardano/assets.{AssetName, PolicyId}
use cardano/assets
use cardano/transaction
use immortal/b1_pool_context.{
  pool_continuing_datum_matches,
  pool_global_context_is_valid,
}
use immortal/b1_pool_prize_context.{
  only_prize_input,
  ticket_claimed_prize_context_is_valid,
}
use immortal/b1_pool_types.{pool_claim_transition_with_solvency_is_valid}
use immortal/claim_transaction.{
  claim_transaction_is_valid,
  pool_claim_physical_value_delta_is_valid,
}
use immortal/reveal_types.{
  BeaconReady, BeaconTarget, B1PrizePoolDatum, Claimed, PrizeDatum, Revealed,
}

/// Composes the normative B1 TicketClaimed branch for one transaction.
///
/// The Prize-side predicate authenticates the ticket owner from the ticket NFT,
/// checks its signature, values the claimant's enterprise-address outputs with
/// authenticated oracle quotes, enforces the Claim validity interval, preserves
/// the Prize output Value, and checks the Prize/B1 datum transition.
///
/// The B1-side predicates independently verify the Pool input/output uniqueness,
/// authority NFT, solvency, exact continuing datum, and oracle-valued Pool
/// input-minus-output delta.
pub fn ticket_claimed_transition_context_is_valid(
  tx: transaction.Transaction,
  own_pool_ref: transaction.OutputReference,
  pool_hash: ScriptHash,
  authority_policy: PolicyId,
  authority_name: AssetName,
  prize_hash: ScriptHash,
  oracle_state_policy: PolicyId,
  oracle_state_name: AssetName,
  oracle_publisher: VerificationKeyHash,
  before: B1PrizePoolDatum,
  after: B1PrizePoolDatum,
  claimed_amount: Int,
) -> Bool {
  when only_prize_input(tx, prize_hash) is {
    Some(prize_before) -> {
      let prize_ref = prize_before.input.output_reference
      let prize_datum = prize_before.datum

      pool_global_context_is_valid(
        tx,
        own_pool_ref,
        pool_hash,
        authority_policy,
        authority_name,
        before,
      )
        && pool_continuing_datum_matches(tx, pool_hash, after)
        && pool_claim_transition_with_solvency_is_valid(
          before,
          after,
          claimed_amount,
        )
        && ticket_claimed_prize_context_is_valid(
          tx,
          prize_hash,
          pool_hash,
          claimed_amount,
        )
        && claim_transaction_is_valid(
          tx,
          prize_ref,
          prize_datum,
          oracle_state_policy,
          oracle_state_name,
          oracle_publisher,
        )
        && pool_claim_physical_value_delta_is_valid(
          tx,
          own_pool_ref,
          pool_hash,
          authority_policy,
          authority_name,
          oracle_state_policy,
          oracle_state_name,
          oracle_publisher,
          claimed_amount,
        )
    }
    None -> False
  }
}

// ---------------------------------------------------------------------------
// Transaction-context fixtures for the complete B1 Claim composition.
// These are synthetic typed-context tests, not native-ledger evidence.
// ---------------------------------------------------------------------------

const claim_fixture_pool_hash: ScriptHash = #"a1"
const claim_fixture_prize_hash: ScriptHash = #"b1"
const claim_fixture_authority_policy: PolicyId = #"c1"
const claim_fixture_authority_name: AssetName = #"01"
const claim_fixture_usdm_policy: PolicyId = #"d1"
const claim_fixture_usdm_name: AssetName = #"5553444d"
const claim_fixture_ticket_policy: PolicyId = #"e1"
const claim_fixture_ticket_name: AssetName = #"01"
const claim_fixture_oracle_state_policy: PolicyId = #"f1"
const claim_fixture_oracle_state_name: AssetName = #"02"
const claim_fixture_oracle_publisher: VerificationKeyHash = #"1122"
const claim_fixture_owner: VerificationKeyHash = #"3344"

fn claim_fixture_pool_before() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 600_000,
    pending_liabilities: 200,
    unresolved_reserve: 0,
    unresolved_ticket_count: 0,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: claim_fixture_prize_hash,
  }
}

fn claim_fixture_pool_after() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 599_800,
    pending_liabilities: 0,
    unresolved_reserve: 0,
    unresolved_ticket_count: 0,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: claim_fixture_prize_hash,
  }
}

fn claim_fixture_prize(status: immortal/reveal_types.PrizeStatus) -> PrizeDatum {
  PrizeDatum {
    ticket_policy: claim_fixture_ticket_policy,
    ticket_name: claim_fixture_ticket_name,
    player_commitment: #"0102",
    price_usdm: 100,
    commitment: #"0304",
    game_version: #"7631",
    ticket_nonce: 7,
    prize_amount: 200,
    payment_policy: claim_fixture_usdm_policy,
    payment_name: claim_fixture_usdm_name,
    status,
    result: #"aa",
    prize_tier: 1,
    beacon_target: BeaconTarget {
      network_id: 0,
      round: 1,
      mainchain_ref: #"00",
      version: #"7631",
    },
    beacon_status: BeaconReady,
    beacon_value: #"bb",
    mc_hash: #"cc",
    materios_context: #"dd",
    prize_pool_hash: claim_fixture_pool_hash,
    issued_at: 100,
    expires_at: 1_000,
    row1_tier: 1,
    row2_tier: 0,
  }
}

fn claim_fixture_pool_value(usdm_quantity: Int) -> assets.Value {
  assets.zero
    |> assets.add(claim_fixture_usdm_policy, claim_fixture_usdm_name, usdm_quantity)
    |> assets.add(claim_fixture_authority_policy, claim_fixture_authority_name, 1)
}

fn claim_fixture_prize_value() -> assets.Value {
  assets.from_lovelace(3_000_000)
}

fn claim_fixture_ticket_value() -> assets.Value {
  assets.zero
    |> assets.add(claim_fixture_ticket_policy, claim_fixture_ticket_name, 1)
}

fn claim_fixture_oracle_input() -> transaction.Input {
  transaction.Input {
    output_reference: transaction.OutputReference {
      transaction_id: transaction.placeholder.id,
      output_index: 7,
    },
    output: transaction.Output {
      address: from_script(#"f2"),
      value: assets.zero
        |> assets.add(claim_fixture_oracle_state_policy, claim_fixture_oracle_state_name, 1),
      datum: transaction.InlineDatum(
        immortal/claim_transaction.OracleDatum {
          asset_policy: claim_fixture_usdm_policy,
          asset_name: claim_fixture_usdm_name,
          price: 1_000_000,
          timestamp: 900,
          publisher: claim_fixture_oracle_publisher,
        },
      ),
      reference_script: None,
    },
  }
}

fn claim_fixture_ref(index: Int) -> transaction.OutputReference {
  transaction.OutputReference {
    transaction_id: transaction.placeholder.id,
    output_index: index,
  }
}

fn claim_fixture_tx(
  pool_output_quantity: Int,
  owner_payout_quantity: Int,
  upper_bound: Int,
  owner_signed: Bool,
  include_oracle: Bool,
) -> transaction.Transaction {
  let pool_before = claim_fixture_pool_before()
  let pool_after = claim_fixture_pool_after()
  let prize_before = claim_fixture_prize(Revealed)
  let prize_after = claim_fixture_prize(Claimed)
  let pool_input = transaction.Input {
    output_reference: claim_fixture_ref(0),
    output: transaction.Output {
      address: from_script(claim_fixture_pool_hash),
      value: claim_fixture_pool_value(1_000),
      datum: transaction.InlineDatum(pool_before),
      reference_script: None,
    },
  }
  let prize_value = claim_fixture_prize_value()
  let prize_input = transaction.Input {
    output_reference: claim_fixture_ref(1),
    output: transaction.Output {
      address: from_script(claim_fixture_prize_hash),
      value: prize_value,
      datum: transaction.InlineDatum(prize_before),
      reference_script: None,
    },
  }
  let owner_input = transaction.Input {
    output_reference: claim_fixture_ref(2),
    output: transaction.Output {
      address: from_verification_key(claim_fixture_owner),
      value: claim_fixture_ticket_value(),
      datum: transaction.NoDatum,
      reference_script: None,
    },
  }
  let pool_output = transaction.Output {
    address: from_script(claim_fixture_pool_hash),
    value: claim_fixture_pool_value(pool_output_quantity),
    datum: transaction.InlineDatum(pool_after),
    reference_script: None,
  }
  let prize_output = transaction.Output {
    address: from_script(claim_fixture_prize_hash),
    value: prize_value,
    datum: transaction.InlineDatum(prize_after),
    reference_script: None,
  }
  let owner_output = transaction.Output {
    address: from_verification_key(claim_fixture_owner),
    value: assets.zero
      |> assets.add(
        claim_fixture_usdm_policy,
        claim_fixture_usdm_name,
        owner_payout_quantity,
      ),
    datum: transaction.NoDatum,
    reference_script: None,
  }
  transaction.Transaction {
    inputs: [pool_input, prize_input, owner_input],
    reference_inputs: if include_oracle { [claim_fixture_oracle_input()] } else { [] },
    outputs: [pool_output, prize_output, owner_output],
    fee: 0,
    mint: assets.zero,
    certificates: [],
    withdrawals: [],
    validity_range: interval.before(upper_bound),
    extra_signatories: if owner_signed { [claim_fixture_owner] } else { [] },
    redeemers: [],
    datums: transaction.placeholder.datums,
    id: transaction.placeholder.id,
    votes: [],
    proposal_procedures: [],
    current_treasury_amount: None,
    treasury_donation: None,
  }
}

fn run_claim_fixture(
  pool_output_quantity: Int,
  owner_payout_quantity: Int,
  upper_bound: Int,
  owner_signed: Bool,
  include_oracle: Bool,
  claimed_amount: Int,
) -> Bool {
  let tx = claim_fixture_tx(
    pool_output_quantity,
    owner_payout_quantity,
    upper_bound,
    owner_signed,
    include_oracle,
  )
  ticket_claimed_transition_context_is_valid(
    tx,
    claim_fixture_ref(0),
    claim_fixture_pool_hash,
    claim_fixture_authority_policy,
    claim_fixture_authority_name,
    claim_fixture_prize_hash,
    claim_fixture_oracle_state_policy,
    claim_fixture_oracle_state_name,
    claim_fixture_oracle_publisher,
    claim_fixture_pool_before(),
    claim_fixture_pool_after(),
    claimed_amount,
  )
}

test ticket_claimed_composition_accepts_exact_owner_and_pool_settlement() {
  run_claim_fixture(800, 200, 1_000, True, True, 200)
}

test ticket_claimed_composition_rejects_missing_owner_signature() {
  !run_claim_fixture(800, 200, 1_000, False, True, 200)
}

test ticket_claimed_composition_rejects_inexact_owner_payout() {
  !run_claim_fixture(800, 199, 1_000, True, True, 200)
}

test ticket_claimed_composition_rejects_wrong_physical_pool_delta() {
  !run_claim_fixture(799, 200, 1_000, True, True, 200)
}

test ticket_claimed_composition_rejects_claim_after_expiry() {
  !run_claim_fixture(800, 200, 1_001, True, True, 200)
}

test ticket_claimed_composition_rejects_missing_oracle_reference() {
  !run_claim_fixture(800, 200, 1_000, True, False, 200)
}

test ticket_claimed_composition_rejects_wrong_claimed_amount() {
  !run_claim_fixture(800, 200, 1_000, True, True, 199)
}
