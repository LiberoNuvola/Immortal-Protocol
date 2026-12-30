module Main where

import Governance

assert :: String -> Bool -> IO ()
assert label ok =
  if ok then putStrLn ("PASS " ++ label)
        else error ("FAIL " ++ label)

baseProposal :: Proposal
baseProposal =
  Proposal
    { proposalId = 1
    , proposalClass = DocumentationOnly
    , proposalSnapshot = Snapshot 1 0 [(1,60),(2,40)]
    , proposalCreatedAt = 0
    , communityReviewOpenedAt = Nothing
    , votingOpenedAt = Nothing
    , votingClosedAt = Nothing
    , finalizationAt = Nothing
    , emergencyActivatedAt = Nothing
    , proposalVotes = []
    , proposalDelegations = []
    , proposalGates = GateResult False False False False
    , proposalStatus = Draft
    }

expectRight :: String -> Either String a -> IO a
expectRight label result =
  case result of
    Right x -> pure x
    Left err -> error (label ++ ": " ++ err)

main :: IO ()
main = do
  let seed = proposalSnapshot baseProposal
      votingAt = 4 + communityReviewSeconds
      openSnapshot = Snapshot 2 votingAt [(1,60),(2,40)]
      openDelegations = [Delegation 1 2]
      openingDelegations = [SnapshotDelegation 1 2 (votingAt - 1)]

  -- GOV-C-01 / C-05
  assert "submission seed snapshot valid" (snapshotValid seed)
  assert "snapshot duplicate entity rejected"
    (not (snapshotValid (Snapshot 2 0 [(1,50),(1,50)])))

  -- GOV-C-06 / C-07 / C-08 / C-09
  assert "25% quorum"
    (quorumReached openSnapshot openDelegations [Vote 1 2 For votingAt])

  assert "ordinary 50/50 rejected"
    (not (approvalReached DocumentationOnly
      (Snapshot 3 votingAt [(1,50),(2,50)]) []
      [Vote 1 1 For votingAt, Vote 1 2 Against votingAt]))

  assert "ordinary 60/40 accepted"
    (approvalReached DocumentationOnly
      (Snapshot 6 votingAt [(1,60),(2,40)]) []
      [Vote 1 1 For votingAt, Vote 1 2 Against votingAt])

  assert "kernel 60/40 rejected"
    (not (approvalReached ConstitutionalKernel
      (Snapshot 7 votingAt [(1,60),(2,40)]) []
      [Vote 1 1 For votingAt, Vote 1 2 Against votingAt]))

  assert "kernel 70/30 accepted"
    (approvalReached ConstitutionalKernel
      (Snapshot 4 votingAt [(1,70),(2,30)]) []
      [Vote 1 1 For votingAt, Vote 1 2 Against votingAt])

  assert "abstention counts for quorum"
    (quorumReached openSnapshot [] [Vote 1 2 Abstain votingAt])

  assert "abstention excluded from approval"
    (not (approvalReached DocumentationOnly openSnapshot []
      [Vote 1 2 Abstain votingAt]))

  -- GOV-C-03 / C-04
  assert "direct delegation conserves"
    (delegationConserves openSnapshot openDelegations)

  assert "self delegation rejected"
    (not (delegationValid openSnapshot [Delegation 1 1]))

  assert "delegation cycle rejected"
    (not (delegationValid openSnapshot [Delegation 1 2, Delegation 2 1]))

  assert "recursive chain rejected"
    (not (delegationValid
      (Snapshot 5 votingAt [(1,30),(2,30),(3,40)])
      [Delegation 1 2, Delegation 2 3]))

  -- Lifecycle / replay: the opening event owns the active snapshot and final delegation map.
  s1 <- expectRight "proposal submission" $
    applyEvent emptyState (ProposalSubmitted baseProposal)

  reviewState <- expectRight "review lifecycle" $
    replay s1
      [ StatusChanged 1 Proposed 1
      , ProposalClassified 1 DocumentationOnly
      , StatusChanged 1 ImpactReview 2
      , StatusChanged 1 EvidenceReview 3
      , GatesSet 1 (GateResult True True True True)
      , StatusChanged 1 CommunityReview 4
      ]

  assert "generic Voting status event rejected"
    (case applyEvent reviewState (StatusChanged 1 Voting votingAt) of
       Left _ -> True
       Right _ -> False)

  s2 <- expectRight "VOTING_OPENED snapshot and delegation" $
    applyEvent reviewState
      (VotingOpened 1 openSnapshot openingDelegations votingAt)

  let p = head (proposals s2)
  assert "active snapshot timestamp equals voting start"
    (snapshotAt (proposalSnapshot p) == votingAt &&
     votingOpenedAt p == Just votingAt)

  assert "delegation is frozen at opening"
    (proposalDelegations p == openDelegations)

  assert "first delegated vote accepted"
    (case applyEvent s2 (VoteCast (Vote 1 2 For votingAt)) of
       Right _ -> True
       Left _ -> False)

  s3 <- expectRight "vote application" $
    applyEvent s2 (VoteCast (Vote 1 2 For votingAt))

  assert "duplicate vote rejected"
    (case applyEvent s3 (VoteCast (Vote 1 2 Against (votingAt + 1))) of
       Left _ -> True
       Right _ -> False)

  assert "late vote rejected"
    (not (voteWindowOpen p (votingAt + votingSeconds)))

  assert "ineligible voter rejected"
    (case applyEvent s2 (VoteCast (Vote 1 99 For votingAt)) of
       Left _ -> True
       Right _ -> False)

  assert "delegator cannot directly vote after opening"
    (case applyEvent s2 (VoteCast (Vote 1 1 For votingAt)) of
       Left _ -> True
       Right _ -> False)

  assert "delegation mutation after opening rejected"
    (case applyEvent s2
       (DelegationSet 1 (Delegation 1 2) (votingAt + 1)) of
       Left _ -> True
       Right _ -> False)

  -- GOV-C-17 / gates
  assert "invalid classification rejected"
    (case applyEvent
      (emptyState {proposals=[baseProposal]})
      (ProposalClassified 1 Specification) of
        Left _ -> True
        Right _ -> False)

  assert "gate update outside review rejected"
    (case applyEvent
      (emptyState {proposals=[baseProposal]})
      (GatesSet 1 (GateResult False False False False)) of
        Left _ -> True
        Right _ -> False)

  putStrLn "GOV-C CORE CONVERGENCE CHECKS PASSED"
