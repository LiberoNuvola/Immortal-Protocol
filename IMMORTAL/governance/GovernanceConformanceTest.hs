module Main where

import Governance

assert :: String -> Bool -> IO ()
assert l ok = if ok then putStrLn ("PASS " ++ l) else error ("FAIL " ++ l)

main :: IO ()
main = do
  let seedSnapshot = Snapshot 1 0 [(1,60),(2,40)]
      activeSnapshot = Snapshot 2 (4 + communityReviewSeconds) [(1,60),(2,40),(3,20)]
      gates = GateResult True True True True
      initialGates = GateResult False False False False
      p = Proposal 1 DocumentationOnly seedSnapshot 0 Nothing Nothing Nothing Nothing Nothing [] [] initialGates Draft
      votingAt = 4 + communityReviewSeconds
      Right s1 = applyEvent emptyState (ProposalSubmitted p)
      Right reviewState = replay s1
        [ StatusChanged 1 Proposed 1
        , ProposalClassified 1 DocumentationOnly
        , StatusChanged 1 ImpactReview 2
        , StatusChanged 1 EvidenceReview 3
        , GatesSet 1 gates
        , StatusChanged 1 CommunityReview 4
        ]
      opening = VotingOpened 1 activeSnapshot [SnapshotDelegation 1 2 (votingAt - 1)] votingAt

  assert "generic status change cannot open voting without a committed snapshot"
    (case applyEvent reviewState (StatusChanged 1 Voting votingAt) of
       Left _ -> True
       Right _ -> False)

  assert "snapshot delegation effective before opening is valid"
    (snapshotDelegationsValid activeSnapshot
      [SnapshotDelegation 1 2 (votingAt - 1)])
  assert "snapshot delegation at or after opening is invalid"
    (not (snapshotDelegationsValid activeSnapshot
      [SnapshotDelegation 1 2 votingAt]))

  assert "vote cannot be cast before VOTING_OPENED"
    (case applyEvent reviewState (VoteCast (Vote 1 2 For votingAt)) of
       Left _ -> True
       Right _ -> False)

  let Right votingState = applyEvent reviewState opening
      openedProposal = head (proposals votingState)
  assert "VOTING_OPENED atomically sets status, timestamp, active snapshot and delegation map"
    (proposalStatus openedProposal == Voting &&
     votingOpenedAt openedProposal == Just votingAt &&
     proposalSnapshot openedProposal == activeSnapshot &&
     proposalDelegations openedProposal == [Delegation 1 2])

  assert "the snapshot timestamp is exactly the voting start"
    (snapshotAt (proposalSnapshot openedProposal) == votingAt)

  assert "post-snapshot delegation mutation is rejected"
    (case applyEvent votingState (DelegationSet 1 (Delegation 3 2) (votingAt + 1)) of
       Left _ -> True
       Right _ -> False)

  assert "delegator cannot cast a direct vote after its weight is delegated"
    (case applyEvent votingState (VoteCast (Vote 1 1 For votingAt)) of
       Left _ -> True
       Right _ -> False)

  let Right votedFor = applyEvent votingState (VoteCast (Vote 1 2 For votingAt))
      Right votedAgainst = applyEvent votedFor (VoteCast (Vote 1 3 Against votingAt))
      finalProposal = head (proposals votedAgainst)
      votes = proposalVotes finalProposal
  assert "delegated For vote receives delegator weight exactly once"
    (case [v | v <- votes, voter v == 2] of
       [v] -> effectiveVoteWeight activeSnapshot (proposalDelegations finalProposal) v == 100
       _ -> False)
  assert "opposing direct vote retains only its own snapshot weight"
    (case [v | v <- votes, voter v == 3] of
       [v] -> choice v == Against &&
              effectiveVoteWeight activeSnapshot (proposalDelegations finalProposal) v == 20
       _ -> False)
  assert "participation stays bounded by eligible snapshot weight"
    (participatingWeight activeSnapshot (proposalDelegations finalProposal) votes == 120 &&
     eligibleWeight activeSnapshot == 120 &&
     participatingWeight activeSnapshot (proposalDelegations finalProposal) votes
       <= eligibleWeight activeSnapshot)
  assert "25% quorum"
    (quorumReached activeSnapshot (proposalDelegations finalProposal) votes)
  assert "ordinary >50% approval"
    (approvalReached DocumentationOnly activeSnapshot (proposalDelegations finalProposal) votes)

  assert "abstention is participation"
    (quorumReached activeSnapshot [] [Vote 1 2 Abstain votingAt])
  assert "abstention is excluded from approval"
    (not (approvalReached DocumentationOnly activeSnapshot [] [Vote 1 2 Abstain votingAt]))
  assert "direct delegation conserves weight"
    (delegationConserves activeSnapshot [Delegation 1 2])
  assert "delegation cycle rejected"
    (not (delegationValid activeSnapshot [Delegation 1 2, Delegation 2 1]))
  assert "late vote rejected"
    (not (voteWindowOpen openedProposal (votingAt + votingSeconds)))

  let ungated = finalProposal
        { proposalClass = Application
        , proposalGates = GateResult False False False False
        }
      closeAt = votingAt + votingSeconds
      ungatedClose = applyEvent (votedAgainst { proposals = [ungated] })
        (StatusChanged 1 DecisionRecorded closeAt)
  assert "decision closure is recorded after the voting window even when acceptance gates are unresolved"
    (case ungatedClose of
       Right st -> proposalStatus (head (proposals st)) == DecisionRecorded
       Left _ -> False)
  assert "acceptance requires gates"
    (case ungatedClose of
       Right st ->
         case applyEvent st (StatusChanged 1 Accepted (closeAt + 1)) of
           Left _ -> True
           Right _ -> False
       Left _ -> False)

  let Right closed = applyEvent votedAgainst
        (StatusChanged 1 DecisionRecorded (votingAt + votingSeconds))
      Right accepted = applyEvent closed
        (StatusChanged 1 Accepted (votingAt + votingSeconds + 1))
      Right adopted = applyEvent accepted
        (StatusChanged 1 Adopted (votingAt + votingSeconds + 2))
  assert "adoption follows accepted state"
    (proposalStatus (head (proposals adopted)) == Adopted)

  let emergency = finalProposal { emergencyActivatedAt = Just 100 }
  assert "72h emergency expires"
    (emergencyExpired emergency (100 + emergencySeconds))

  let fanInSnapshot = Snapshot 3 votingAt [(1,30),(2,20),(3,50),(4,20)]
      fanInDelegations = [Delegation 1 3, Delegation 2 3]
      fanInVotes = [Vote 1 3 For votingAt, Vote 1 4 Against votingAt]
  assert "fan-in accepts multiple direct delegators without multiplying aggregate weight"
    (delegationValid fanInSnapshot fanInDelegations &&
     delegationConserves fanInSnapshot fanInDelegations &&
     effectiveVoteWeight fanInSnapshot fanInDelegations (head fanInVotes) == 100)
  assert "fan-in participation and quorum remain bounded by eligible weight"
    (participatingWeight fanInSnapshot fanInDelegations fanInVotes == 120 &&
     eligibleWeight fanInSnapshot == 120 &&
     quorumReached fanInSnapshot fanInDelegations fanInVotes)
  assert "fan-in approval uses conserved For/Against weights"
    (approvalReached DocumentationOnly fanInSnapshot fanInDelegations fanInVotes)

