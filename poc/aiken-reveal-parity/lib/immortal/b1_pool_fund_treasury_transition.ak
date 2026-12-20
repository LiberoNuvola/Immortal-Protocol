/// Full B1 FundTreasury transaction-context composition.
///
/// The continuing Pool datum's total_liquidity must equal the canonical
/// oracle-valued continuing Pool Value after subtracting exactly one Pool
/// authority NFT, matching Economic.poolUsdmValue. The transaction's finite
/// upper validity bound is used as the oracle quote time, as in Haskell.
///
/// This remains a harness composition, not a deployable B1 validator entrypoint.
use aiken/collection/list
use aiken/crypto.{ScriptHash, VerificationKeyHash}
use aiken/interval
use cardano/address.{Script, from_script}
use cardano/assets.{AssetName, PolicyId}
use cardano/assets
use cardano/transaction
use immortal/b1_pool_context.{
  pool_continuing_datum_matches,
  pool_global_context_is_valid,
}
use immortal/b1_pool_types.{pool_fund_treasury_transition_matches}
use immortal/claim_transaction.{OracleDatum, pool_usdm_value}
use immortal/reveal_types.{B1PrizePoolDatum}

/// Mirrors the Haskell FundTreasury branch:
/// - unique/authorized Pool context and solvency before/after,
/// - exact continuing datum,
/// - liquidity increases and other accounting fields remain unchanged,
/// - recorded total_liquidity equals oracle-valued continuing Pool Value.
pub fn fund_treasury_transition_context_is_valid(
  tx: transaction.Transaction,
  own_pool_ref: transaction.OutputReference,
  pool_hash: ScriptHash,
  authority_policy: PolicyId,
  authority_name: AssetName,
  oracle_state_policy: PolicyId,
  oracle_state_name: AssetName,
  oracle_publisher: VerificationKeyHash,
  before: B1PrizePoolDatum,
  after: B1PrizePoolDatum,
) -> Bool {
  when (
    transaction.find_input(tx.inputs, own_pool_ref),
    tx.validity_range.upper_bound.bound_type,
  ) is {
    (Some(pool_input), interval.Finite(now)) ->
      when list.filter(tx.outputs, fn(output) {
        output.address.payment_credential == Script(pool_hash)
      }) is {
        [pool_output] ->
          pool_input.output.address.payment_credential == Script(pool_hash)
            && pool_global_context_is_valid(
              tx,
              own_pool_ref,
              pool_hash,
              authority_policy,
              authority_name,
              before,
            )
            && pool_continuing_datum_matches(tx, pool_hash, after)
            && pool_fund_treasury_transition_matches(before, after)
            && when pool_usdm_value(
              pool_output.value,
              tx,
              oracle_state_policy,
              oracle_state_name,
              oracle_publisher,
              authority_policy,
              authority_name,
              now,
            ) is {
              Some(recomputed_liquidity) ->
                after.total_liquidity == recomputed_liquidity
              None -> False
            }
        _ -> False
      }
    _ -> False
  }
}

// ---------------------------------------------------------------------------
// Synthetic typed transaction-context fixtures.
// ---------------------------------------------------------------------------

const treasury_fixture_pool_hash: ScriptHash = #"a1"
const treasury_fixture_prize_hash: ScriptHash = #"b1"
const treasury_fixture_authority_policy: PolicyId = #"c1"
const treasury_fixture_authority_name: AssetName = #"01"
const treasury_fixture_usdm_policy: PolicyId = #"d1"
const treasury_fixture_usdm_name: AssetName = #"5553444d"
const treasury_fixture_oracle_state_policy: PolicyId = #"e1"
const treasury_fixture_oracle_state_name: AssetName = #"02"
const treasury_fixture_oracle_publisher: VerificationKeyHash = #"1122"

fn treasury_fixture_pool_before(total_liquidity: Int) -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity,
    pending_liabilities: 0,
    unresolved_reserve: 0,
    unresolved_ticket_count: 0,
    locked_jackpot: 0,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: treasury_fixture_prize_hash,
  }
}

fn treasury_fixture_pool_after(total_liquidity: Int) -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity,
    pending_liabilities: 0,
    unresolved_reserve: 0,
    unresolved_ticket_count: 0,
    locked_jackpot: 0,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: treasury_fixture_prize_hash,
  }
}

fn treasury_fixture_pool_value(usdm_quantity: Int) -> assets.Value {
  assets.zero
    |> assets.add(treasury_fixture_usdm_policy, treasury_fixture_usdm_name, usdm_quantity)
    |> assets.add(
      treasury_fixture_authority_policy,
      treasury_fixture_authority_name,
      1,
    )
}

fn treasury_fixture_oracle_input() -> transaction.Input {
  transaction.Input {
    output_reference: transaction.OutputReference {
      transaction_id: transaction.placeholder.id,
      output_index: 7,
    },
    output: transaction.Output {
      address: from_script(#"e2"),
      value: assets.zero
        |> assets.add(
          treasury_fixture_oracle_state_policy,
          treasury_fixture_oracle_state_name,
          1,
        ),
      datum: transaction.InlineDatum(
        OracleDatum {
          asset_policy: treasury_fixture_usdm_policy,
          asset_name: treasury_fixture_usdm_name,
          price: 1_000_000,
          timestamp: 900,
          publisher: treasury_fixture_oracle_publisher,
        },
      ),
      reference_script: None,
    },
  }
}

fn treasury_fixture_tx(
  input_liquidity: Int,
  output_liquidity: Int,
  finite_upper: Bool,
  include_oracle: Bool,
) -> transaction.Transaction {
  let before = treasury_fixture_pool_before(input_liquidity)
  let after = treasury_fixture_pool_after(output_liquidity)
  transaction.Transaction {
    inputs: [
      transaction.Input {
        output_reference: transaction.OutputReference {
          transaction_id: transaction.placeholder.id,
          output_index: 0,
        },
        output: transaction.Output {
          address: from_script(treasury_fixture_pool_hash),
          value: treasury_fixture_pool_value(input_liquidity),
          datum: transaction.InlineDatum(before),
          reference_script: None,
        },
      },
    ],
    reference_inputs: if include_oracle { [treasury_fixture_oracle_input()] } else { [] },
    outputs: [
      transaction.Output {
        address: from_script(treasury_fixture_pool_hash),
        value: treasury_fixture_pool_value(output_liquidity),
        datum: transaction.InlineDatum(after),
        reference_script: None,
      },
    ],
    fee: 0,
    mint: assets.zero,
    certificates: [],
    withdrawals: [],
    validity_range: if finite_upper {
      interval.before(1_000)
    } else {
      interval.after(900)
    },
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

test fund_treasury_composition_accepts_oracle_valued_continuing_pool() {
  let tx = treasury_fixture_tx(1_000, 1_200, True, True)
  fund_treasury_transition_context_is_valid(
    tx,
    transaction.OutputReference {
      transaction_id: transaction.placeholder.id,
      output_index: 0,
    },
    treasury_fixture_pool_hash,
    treasury_fixture_authority_policy,
    treasury_fixture_authority_name,
    treasury_fixture_oracle_state_policy,
    treasury_fixture_oracle_state_name,
    treasury_fixture_oracle_publisher,
    treasury_fixture_pool_before(1_000),
    treasury_fixture_pool_after(1_200),
  )
}

test fund_treasury_composition_rejects_liquidity_not_matching_pool_value() {
  let tx = treasury_fixture_tx(1_000, 1_200, True, True)
  !fund_treasury_transition_context_is_valid(
    tx,
    transaction.OutputReference {
      transaction_id: transaction.placeholder.id,
      output_index: 0,
    },
    treasury_fixture_pool_hash,
    treasury_fixture_authority_policy,
    treasury_fixture_authority_name,
    treasury_fixture_oracle_state_policy,
    treasury_fixture_oracle_state_name,
    treasury_fixture_oracle_publisher,
    treasury_fixture_pool_before(1_000),
    treasury_fixture_pool_after(1_199),
  )
}

test fund_treasury_composition_rejects_non_increasing_liquidity() {
  let tx = treasury_fixture_tx(1_200, 1_200, True, True)
  !fund_treasury_transition_context_is_valid(
    tx,
    transaction.OutputReference {
      transaction_id: transaction.placeholder.id,
      output_index: 0,
    },
    treasury_fixture_pool_hash,
    treasury_fixture_authority_policy,
    treasury_fixture_authority_name,
    treasury_fixture_oracle_state_policy,
    treasury_fixture_oracle_state_name,
    treasury_fixture_oracle_publisher,
    treasury_fixture_pool_before(1_200),
    treasury_fixture_pool_after(1_200),
  )
}

test fund_treasury_composition_rejects_missing_oracle_reference() {
  let tx = treasury_fixture_tx(1_000, 1_200, True, False)
  !fund_treasury_transition_context_is_valid(
    tx,
    transaction.OutputReference {
      transaction_id: transaction.placeholder.id,
      output_index: 0,
    },
    treasury_fixture_pool_hash,
    treasury_fixture_authority_policy,
    treasury_fixture_authority_name,
    treasury_fixture_oracle_state_policy,
    treasury_fixture_oracle_state_name,
    treasury_fixture_oracle_publisher,
    treasury_fixture_pool_before(1_000),
    treasury_fixture_pool_after(1_200),
  )
}

test fund_treasury_composition_rejects_unbounded_oracle_time() {
  let tx = treasury_fixture_tx(1_000, 1_200, False, True)
  !fund_treasury_transition_context_is_valid(
    tx,
    transaction.OutputReference {
      transaction_id: transaction.placeholder.id,
      output_index: 0,
    },
    treasury_fixture_pool_hash,
    treasury_fixture_authority_policy,
    treasury_fixture_authority_name,
    treasury_fixture_oracle_state_policy,
    treasury_fixture_oracle_state_name,
    treasury_fixture_oracle_publisher,
    treasury_fixture_pool_before(1_000),
    treasury_fixture_pool_after(1_200),
  )
}
