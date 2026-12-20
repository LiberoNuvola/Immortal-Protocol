/// Canonical B1 PrizePool action dispatcher for the isolated Aiken V3 candidate.
///
/// All five Haskell B1PrizePoolAction constructors are routed to their matching
/// transaction-context composition. No branch is allowed to fall back to a
/// permissive default. This is a compositional dispatcher for the harness; the
/// validator wrapper and native-ledger differential qualification remain
/// independent requirements.
use aiken/crypto.{ScriptHash, VerificationKeyHash}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction
use immortal/b1_pool_claim_transition.{
  ticket_claimed_transition_context_is_valid,
}
use immortal/b1_pool_expired_transition.{
  ticket_expired_transition_context_is_valid,
}
use immortal/b1_pool_fund_treasury_transition.{
  fund_treasury_transition_context_is_valid,
}
use immortal/b1_pool_issue_transition.{
  ticket_issued_transition_context_is_valid,
}
use immortal/b1_pool_revealed_transition.{
  ticket_revealed_transition_context_is_valid,
}
use immortal/b1_pool_types.{
  B1PrizePoolAction, FundTreasury, TicketClaimed, TicketExpired,
  TicketIssued, TicketRevealed,
}
use immortal/reveal_types.{B1PrizePoolDatum}

/// Dispatches one B1 PrizePool action using the canonical action payload.
pub fn b1_pool_action_transition_is_valid(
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
  action: B1PrizePoolAction,
) -> Bool {
  when action is {
    FundTreasury ->
      fund_treasury_transition_context_is_valid(
        tx,
        own_pool_ref,
        pool_hash,
        authority_policy,
        authority_name,
        oracle_state_policy,
        oracle_state_name,
        oracle_publisher,
        before,
        after,
      )
    TicketIssued(price_usdm) ->
      ticket_issued_transition_context_is_valid(
        tx,
        own_pool_ref,
        pool_hash,
        authority_policy,
        authority_name,
        prize_hash,
        before,
        after,
        price_usdm,
      )
    TicketRevealed(price_usdm) ->
      ticket_revealed_transition_context_is_valid(
        tx,
        own_pool_ref,
        pool_hash,
        authority_policy,
        authority_name,
        prize_hash,
        before,
        after,
        price_usdm,
      )
    TicketClaimed(claimed_amount) ->
      ticket_claimed_transition_context_is_valid(
        tx,
        own_pool_ref,
        pool_hash,
        authority_policy,
        authority_name,
        prize_hash,
        oracle_state_policy,
        oracle_state_name,
        oracle_publisher,
        before,
        after,
        claimed_amount,
      )
    TicketExpired ->
      ticket_expired_transition_context_is_valid(
        tx,
        own_pool_ref,
        pool_hash,
        authority_policy,
        authority_name,
        prize_hash,
        before,
        after,
      )
  }
}


// Direct dispatcher fail-closed checks. Detailed positive and adversarial
// transaction contexts for each action live beside the composed action module.
fn dispatcher_test_pool_datum() -> B1PrizePoolDatum {
  B1PrizePoolDatum {
    total_liquidity: 600_000,
    pending_liabilities: 12_500,
    unresolved_reserve: 1_000,
    unresolved_ticket_count: 2,
    locked_jackpot: 500,
    jackpot_threshold: 5_000,
    suspended_classes: 0,
    prize_hash: #"",
  }
}

fn dispatcher_test_own_ref() -> transaction.OutputReference {
  transaction.OutputReference {
    transaction_id: transaction.placeholder.id,
    output_index: 0,
  }
}

fn dispatcher_test_call(action: B1PrizePoolAction) -> Bool {
  let datum = dispatcher_test_pool_datum()
  b1_pool_action_transition_is_valid(
    transaction.placeholder,
    dispatcher_test_own_ref(),
    #"",
    #"",
    #"",
    #"",
    #"",
    #"",
    #"",
    datum,
    datum,
    action,
  )
}

test dispatcher_fund_treasury_fails_closed_without_pool_input() {
  !dispatcher_test_call(FundTreasury)
}

test dispatcher_ticket_issued_fails_closed_without_pool_input() {
  !dispatcher_test_call(TicketIssued(100))
}

test dispatcher_ticket_revealed_fails_closed_without_pool_input() {
  !dispatcher_test_call(TicketRevealed(100))
}

test dispatcher_ticket_claimed_fails_closed_without_pool_input() {
  !dispatcher_test_call(TicketClaimed(100))
}

test dispatcher_ticket_expired_fails_closed_without_pool_input() {
  !dispatcher_test_call(TicketExpired)
}
