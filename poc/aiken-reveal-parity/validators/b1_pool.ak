use aiken/crypto.{ScriptHash, VerificationKeyHash}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction
use immortal/b1_pool_action_transition.{
  b1_pool_action_transition_is_valid,
}
use immortal/b1_pool_context.{resolve_pool_spend_output}
use immortal/b1_pool_types.{B1PrizePoolAction}
use immortal/reveal_types.{B1PrizePoolDatum}

/// Parameterized Plutus V3 B1 PrizePool validator candidate.
///
/// The Pool script hash is derived from the actual own spending input. Its
/// unique continuing output is decoded from the same transaction context.
/// Every redeemer branch is dispatched through the corresponding B1 action
/// composition; unknown purposes fail closed.
///
/// This is an isolated migration candidate only. It is not deployed, has not
/// passed native-ledger differential qualification, and does not replace the
/// canonical Haskell Plutus V2 B1PrizePool reference or production topology.
validator pre_rich_b1_pool(
  prize_hash: ScriptHash,
  authority_policy: PolicyId,
  authority_name: AssetName,
  oracle_state_policy: PolicyId,
  oracle_state_name: AssetName,
  oracle_publisher: VerificationKeyHash,
) {
  spend(
    datum_opt: Option<B1PrizePoolDatum>,
    action: B1PrizePoolAction,
    own_ref: transaction.OutputReference,
    self: transaction.Transaction,
  ) {
    expect Some(before) = datum_opt
    when resolve_pool_spend_output(self, own_ref) is {
      Some((pool_hash, after)) ->
        b1_pool_action_transition_is_valid(
          self,
          own_ref,
          pool_hash,
          authority_policy,
          authority_name,
          prize_hash,
          oracle_state_policy,
          oracle_state_name,
          oracle_publisher,
          before,
          after,
          action,
        )
      None -> False
    }
  }

  else(_) {
    False
  }
}
