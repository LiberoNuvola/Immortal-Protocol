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
