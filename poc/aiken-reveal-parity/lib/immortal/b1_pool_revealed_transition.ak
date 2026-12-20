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
use cardano/assets.{AssetName, PolicyId}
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
use immortal.reveal_types.{B1PrizePoolDatum}

/// Canonical pre-Reveal effective-pool definition from B1PrizePool.hs:
/// total liquidity - pending liabilities - unresolved reserve - locked jackpot.
fn effective_pool_before_reveal(before: B1PrizePoolDatum) -> Int {
  before.total_liquidity
    - before.pending_liabilities
    - before.unresolved_reserve
    - before.locked_jackpot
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
