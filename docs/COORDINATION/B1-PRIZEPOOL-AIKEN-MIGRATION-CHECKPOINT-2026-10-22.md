# B1PrizePool Aiken Migration — Claim Contract Checkpoint

**Date:** 2026-10-23  
**Branch:** `work/immortal-green-closure`  
**Status:** specification + compiling accounting slice; no deployable Aiken B1PrizePool validator is implemented or qualified by this document.

## Decision

The active Claim trace is hybrid, not all-Aiken: the Prize validator candidate is Aiken Plutus V3, while the B1PrizePool validator is currently compiled from `plutus/B1PrizePool.hs` and executed as Plutus V2. The isolated project `poc/aiken-reveal-parity` explicitly describes itself as a Reveal parity harness, not a deployable validator. Do not label the Claim path all-Aiken until a deployable B1PrizePool Aiken validator is wired into the real topology and passes ledger tests.

Do not modify the already-passing V3 carrier, the economic rules, or the existing Haskell validator while building the candidate.

## Current `TicketClaimed` contract extracted from Haskell

The following are existing requirements to preserve, not new rules:

1. Global guards still apply: pre-state solvency, exactly one pool authority NFT across inputs and outputs (including own input/output), and exactly one input from the pool script.
2. `claimedAmount > 0` and `claimedAmount <= ppPendingLiabilities(pre)`.
3. Exactly one decodable Prize validator input and exactly one decodable Prize validator output are located by the existing helper semantics.
4. Input Prize status is `Revealed`; output Prize status is `Claimed`.
5. Ticket policy and ticket name are unchanged between Prize input and output.
6. Prize amount is unchanged between input and output, and equals the Claim redeemer's `claimedAmount`.
7. The transaction is signed by the payment key controlling the input that carries exactly one unit of the ticket NFT.
8. A payment output to that owner must have canonical oracle-valued USDM amount exactly equal to the Prize datum's `pdPrizeAmount`. Preserve the current oracle valuation semantics; do not replace it with a lovelace or raw token comparison.
9. Canonical oracle-valued pool input minus pool output must equal `claimedAmount`.
10. Continuing Pool datum preserves `ppUnresolvedReserve`, `ppUnresolvedTicketCount`, `ppLockedJackpot`, `ppJackpotThreshold`, `ppSuspendedClasses`, and `ppPrizeHash`.
11. `ppTotalLiquidity(post) = ppTotalLiquidity(pre) - claimedAmount`.
12. `ppPendingLiabilities(post) = ppPendingLiabilities(pre) + EconomicKernel.liabilityClaimDelta(claimedAmount)`.
13. Post-state solvency must hold.

## Important distinction

The contract contains two different value checks: (a) the owner payout is valued using `Economic.totalUsdmValue`; (b) the physical Pool input/output delta is valued using `Economic.poolUsdmValue`. A port must preserve those canonical valuation paths and their oracle/state bindings. Do not simplify either check to a single-asset comparison unless a separate governed change explicitly changes the economic contract.

The existing `B1PrizePoolDatum` Aiken type declaration in the Reveal parity harness is only a schema declaration; it is not evidence of a working Pool validator. Haskell's `solvencyInvariant` delegates into the universal economic state/kernel, so a port must reproduce that exact calculation or establish differential equivalence using canonical fixtures. A superficial `TicketClaimed`-only validator would omit the global guards and other state transitions required by the deployed Pool contract.

## Progress recorded on 2026-10-23

- [x] Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_types.ak` as an isolated accounting migration slice with three tests: exact transition accepted, reserve mutation rejected, and payout exceeding pending liability rejected.
- [x] Added `.github/workflows/aiken-b1-pool-slice.yml`, pinned to Aiken `v1.1.22`, running `aiken check` and `aiken build`.
- [x] GitHub Actions run [#1](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39897916470) on commit `78a3747277f7dd2a9e9aedd3dab8d8baafe9d3a2` succeeded. The harness tests/type-checking and isolated V3 prototype build both passed.
- [x] Removed the duplicate Aiken `B1PrizePoolDatum` declaration from `b1_pool_types.ak`; it now imports the canonical harness schema from `immortal/reveal_types`.
- [x] GitHub Actions run [#2](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39898385512) on commit `b69507765199c50d7cea2a73f42e3bff95f14eb1` succeeded after that schema-reuse refactor.
- [x] Tightened `pool_claim_transition_is_valid` in [`claim_transaction.ak`](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/poc/aiken-reveal-parity/lib/immortal/claim_transaction.ak): payout must be positive and no greater than the old pending liabilities; accounting transition checks liquidity and liabilities deltas; reserve, unresolved ticket count, locked jackpot, jackpot threshold, suspended classes, and prize hash must remain invariant as specified by the slice.
- [x] GitHub Actions run [#3](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39899115433) on commit `c1cf860c6587e74181a793b9188c0be605393b9b` succeeded. Job `aiken-check` completed successfully, including isolated harness tests/type checking and the isolated V3 prototype build.
- [x] Extended the generated differential test to construct `reveal_types.PrizeDatum` with typed Aiken fields and typed nested `BeaconTarget`, `PrizeStatus`, and `BeaconStatus`. [Aiken Reveal Parity run #39927478518](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39927478518) completed successfully on commit `0cc842f1412a3c980f176676961db88afa1bd334`; the `pending_prize_datum_serialisation_matches_haskell_fixture` test is reported PASS and `PARITY_EVIDENCE_GATE=success`. Important qualification: the same run explicitly reports an exact source/config/workflow cache hit and says PASS reflects previously validated artifacts, not fresh compiler execution in that run. Treat this as test evidence with cache provenance, not as a clean uncached compiler reproduction. Artifact SHA-256: `f583e285eb1e94f588e9557d415ce07d6ebcdaa3ee5b99cf4dcbaf6124422640` (artifact [12491088324](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39927478518/artifacts/12491088324)). The Plutus V2 probe fails specifically because Aiken `v1.1.22` rejects `plutus = "v2"` with `Aiken only supports Plutus V3`; this is a compiler-target limitation, not evidence that the Reveal source itself failed under V2. The probe should be interpreted as confirmation that this Aiken compiler cannot emit a Plutus V2 script. The production Haskell Prize validator remains V2, so any migration must explicitly target a supported V3 ledger/script path and prove deployment compatibility; do not treat the probe as parity or deployment evidence.
- [x] Added typed Aiken serialization comparisons for `reveal_types.BeaconTarget` and all eight fields of `reveal_types.B1PrizePoolDatum`, using the canonical Haskell-generated Plutus Data fixtures rather than hand-built `constr_data`. Both tests passed in [Aiken Reveal Parity run #39926041085](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39926041085) on commit `e5561c33cbf4cefb359a5254f46834d729fe7974`; the full workflow completed with `PARITY_EVIDENCE_GATE=success`. Artifact digest: `31301243859e9e0763deb479c6897e19f18c4e4bb789b4e543b9e2aad457f36d` (artifact [12490245607](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39926041085/artifacts/12490245607)). The run also records the isolated Plutus V2 compile probe as failed; the canonical harness remains Plutus V3, so version compatibility is still open. This evidence closes typed serialization checks for these two types only—not nested-type coverage, deployable Pool implementation, transaction-context parity, full transaction-size feasibility, or ledger equivalence.
- [ ] The new slice is still not a deployable validator and does not by itself implement the transaction-context Claim checks, authenticated oracle valuation, pool authority NFT checks, or universal solvency invariant. Passing unit/harness CI is not on-ledger parity or deployment evidence.
- [x] Added focused negative unit tests in `b1_pool_types.ak` for zero payout and mutations of locked jackpot, jackpot threshold, and suspended classes (commit `8449da9a7be12f7f34e6c1c8679093172c00195f`); Aiken B1 PrizePool Claim Slice run [#39899937537](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39899937537) and Reveal Parity run [#39899937575](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39899937575) succeeded.


- [x] Extended the canonical Haskell fixture producer in `plutus/test/RevealSchemaFixtures.hs` to emit Plutus Data encodings for all five `B1PrizePoolAction` constructors: `FundTreasury`, `TicketIssued 100`, `TicketRevealed 100`, `TicketClaimed 250`, and `TicketExpired`.
- [x] Extended `scripts/generate-aiken-schema-fixture-tests.mjs` to require those Haskell-produced fixtures and generate Aiken `serialise_data` differential tests for constructor tags and payloads; updated `.github/workflows/aiken-reveal-parity.yml` to fail closed if any action fixture is missing or malformed.
- [x] B1 action serialization differential tests passed on source commit `9a598e7d944974c1b1314e629a4caf4dccb4d860`: [Aiken Reveal Parity run #39917959260](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39917959260) completed successfully. The job generated canonical Haskell Plutus Data fixtures, generated Aiken tests from them, executed Haskell-to-Aiken serialization parity tests, compiled the package, and enforced the fail-closed evidence gate.
- [x] Follow-up hardening: declared `B1PrizePoolAction` in the shared Aiken schema and changed the generated differential tests to serialize its typed constructors rather than manually assembled `constr_data` values. Run [#39921802861](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39921802861) on `a21ec71aae7fb9893ecf1efe4c5fc1348f06f7c2` failed closed at transition-test generation because the schema generator introduced a partial `reveal_types` import combination; the five typed action tests themselves appeared in the Aiken output and passed, but the full job was not a pass. Commit `caeb70aa66e7728c71a40c8f6f134e9342aa0280` fixed constructor qualification, and run [#39922924213](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39922924213) confirmed all five typed action serialization tests pass, but the transition generator still rejected a valid partial-import state. Commit `55cedc077af8d8e6471ed22782af842e33dd4b8c` changed `scripts/generate-aiken-reveal-transition-tests.mjs` to add each missing import independently. The full workflow then passed on that exact source commit: [Aiken Reveal Parity run #39923646543](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39923646543), conclusion `success`; generated Haskell fixtures, generated Aiken tests, serialization parity, Aiken checks/build/size checks, and `PARITY_EVIDENCE_GATE=success` all passed. Artifact digest: `9788ae1ab7d1fc4782de66b5ddad7169ac6a49c8034bfdd24d347627581b73bf` (artifact [12488577951](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39923646543/artifacts/12488577951)). This closes the typed action serialization + transition-test generation workflow blocker only; it does not prove complete datum/nested-type compatibility, a deployable Pool validator, transaction-context parity, or on-ledger equivalence.

- [x] Investigated the V2 probe failure in run #39927478518: Aiken `v1.1.22` rejects the project config `plutus = "v2"` with `Aiken only supports Plutus V3`. This is a compiler target limitation, not a failed test of Reveal semantics. Keep the canonical harness on V3; migration to a V3 deployment path still requires explicit ledger/network compatibility evidence and does not establish Haskell/Aiken parity.

- [x] Extended the canonical Haskell fixture producer and generated Aiken tests for all five enum constructors: `PrizeStatus.Pending`, `PrizeStatus.Revealed`, `PrizeStatus.Claimed`, `BeaconStatus.BeaconPending`, and `BeaconStatus.BeaconReady`. The full uncached workflow [Aiken Reveal Parity #39929348049](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39929348049) completed successfully on source commit `3a95f44d8367d2372ce6d08dfe1960a94c7fd17d`: `CACHE_HIT=false`, Haskell fixture generation, generated Aiken fixture tests, Aiken check/build, size checks and `PARITY_EVIDENCE_GATE=success`. Artifact SHA-256: `cbb98f6fe95372d747de083ce379e989165a9a42f3b49a7b981262d6c1d08f24` (artifact [12491531238](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39929348049/artifacts/12491531238)). This proves serialization of these enum constructors against the generated Haskell fixtures within the isolated harness only; it does not prove full nested-schema coverage, deployable Pool validator parity, actual transaction-size compliance, or on-ledger equivalence. The same run's V2 compatibility probe remains a compiler-target limitation (`Aiken only supports Plutus V3`).

- [x] Extended the schema-fixture generator to serialize the four `PrizeAction` cases using typed Aiken constructors (`SyncBeacon`, `Reveal(ByteArray)`, `Claim`, `Expire`) instead of manually assembled `constr_data`. The uncached [Aiken Reveal Parity run #39932262306](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39932262306) passed on commit `b2b736697adbfc942f4edfb4bf3335d9661ea2dc`: `CACHE_HIT=false`, all four B1 pool-action typed serialization tests passed, and `PARITY_EVIDENCE_GATE=success`. This improves constructor-level schema evidence only; it does not establish deployable Pool validator parity or on-ledger equivalence.
- [x] Follow-up uncached enum coverage: [Aiken Reveal Parity run #39929348049](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39929348049) passed with `CACHE_HIT=false` and checked the three `PrizeStatus` and two `BeaconStatus` constructors against canonical Haskell fixtures. Artifact digest: `cbb98f6fe95372d747de083ce379e989165a9a42f3b49a7b981262d6c1d08f24` (artifact [12491531238](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39929348049/artifacts/12491531238)).

## Required implementation sequence

- [ ] Establish exact Haskell/Aiken Data encoding compatibility for `B1PrizePoolDatum`, `B1PrizePoolAction`, and all nested types.
- [ ] Port or reuse the governed, chain-neutral solvency invariant without introducing new coefficients, thresholds, or fallback behavior.
- [ ] Implement a deployable B1PrizePool Aiken validator with compatible parameters, datum, redeemers, and script purpose; do not treat the Reveal parity harness as deployable without an explicit architecture change.
- [ ] Add differential fixtures for valid and invalid `TicketClaimed` transactions.
- [ ] Negative tests: missing/duplicate Prize input or output, wrong status, changed ticket identity, altered payout, absent owner signature, NFT not held by the signing owner, wrong owner payment, wrong pool value delta, duplicate/missing pool token, multiple pool inputs/outputs, wrong accounting fields, insolvent post-state.
- [x] Added targeted negative tests for zero payout, payout above pending liabilities, and mutations of locked jackpot, jackpot threshold, and suspended classes. Commit `8449da9a7be12f7f34e6c1c8679093172c00195f`; [Aiken B1 PrizePool Claim Slice run](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39899937537) and [Aiken Reveal Parity run](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39899937575) succeeded on that commit.
- [x] Added further negative tests for changed unresolved-ticket count, changed prize hash, and incorrect liquidity delta in commit `4b61994724cf5201f64d47e50bbb9e6ff540a5e5`. All four post-change workflows succeeded on that exact commit: [Aiken B1 PrizePool Claim Slice #39901679341](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39901679341), [Aiken Reveal Parity #39901679365](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39901679365), [IMMORTAL Portability Conformance #39901679368](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39901679368), and [Documentation Link Check #39901679332](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39901679332).
- [x] Verified the canonical Haskell kernel defines `liabilityClaimDelta claimedAmount = negate (max 0 claimedAmount)`, so the slice's `pending_liabilities - payout` arithmetic matches this particular delta for positive payouts. This does not prove full validator parity.
- [ ] Positive test: valid revealed ticket, exact payout, valid owner signature, canonical oracle valuation, exact Pool accounting transition, solvent post-state.
- [ ] Run the compiled Aiken Pool validator on the local ledger with the Aiken Prize validator and compare accepted/rejected outcomes to the existing Haskell implementation on identical fixtures.
- [ ] Bind the generated Aiken artifact and its hash into the integration workflow; only then make the Aiken Pool path active.
- [ ] Keep the Haskell diagnostic opt-in until differential parity is demonstrated. Remove the Haskell runtime dependency only after every active consumer is migrated and CI proves the replacement.

## Gate / acceptance criteria

**Not GREEN** until all of the following are evidenced: buildable deployable Aiken Pool validator; encoding compatibility; positive and negative ledger twins; parity against Haskell on the same fixtures; workflow uses the fresh Aiken artifact; no stale Plutus JSON fallback; V3 carrier unchanged and still independently passing.

This checkpoint records the current migration boundary and acceptance criteria. It does not claim implementation, parity, or deployment.


## Audit follow-up — 2026-10-23

### Source-level confirmation

The current branch was re-read at `work/immortal-green-closure` before this note was added. The Aiken harness remains configured with `plutus = "v3"` and Aiken `v1.1.22`; its README explicitly describes it as an isolated parity prototype, not a deployable validator.

The existing Haskell `plutus/B1PrizePool.hs` Claim branch has mandatory global guards before dispatching on the action:
- pre-state `solvencyInvariant`;
- singleton pool authority NFT conserved as exactly one unit across inputs and outputs, including the own Pool input/output;
- exactly one input from the Pool script.

Its `TicketClaimed` branch additionally verifies the prize input/output, owner signature, oracle-valued claimant payout, physical Pool value delta using `Economic.poolUsdmValue`, immutable Pool fields, accounting deltas, and post-state solvency.

The Aiken `claim_transaction.ak` function is explicitly a Prize-validator transaction-context predicate. Its `pool_claim_transition_is_valid` helper checks only a subset of the Pool datum/accounting transition and explicitly defers the authority NFT, physical Pool value delta, and complete Pool validator responsibilities. It must not be treated as the Pool validator or as proof that the complete Claim path is all-Aiken.

### Implementation boundary

Do not solve this gap by adding a Claim-only replacement for `B1PrizePool.hs`, by weakening the existing Haskell checks, or by changing the passing V3 carrier. The next implementation unit is a complete, separately identifiable Aiken B1 PrizePool validator candidate that preserves every action branch (`FundTreasury`, `TicketIssued`, `TicketRevealed`, `TicketClaimed`, `TicketExpired`) and the global guards, then receives differential tests against the Haskell reference and real ledger/context validation.

The current Aiken package targets Plutus V3 while the production Haskell Pool validator targets Plutus V2. Deployment compatibility and the paired Prize/Pool script-hash topology remain explicit gates; typed serialization and isolated unit tests do not close them.

### Status after this audit

- Typed schema/action serialization: previously passing CI evidence remains valid for the tested schemas/actions only.
- Aiken Claim context predicate: prototype; not production/deployment evidence.
- Complete Aiken B1 PrizePool validator: **NOT IMPLEMENTED / NOT GREEN**.
- V2-to-V3 ledger compatibility, paired validator topology, differential transaction outcomes, and transaction-size feasibility: **OPEN**.


## Follow-up implementation — isolated B1 solvency slice (2026-10-23)

- Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_solvency.ak` at commit `0bbcfb7a6117fa6319ec6dce9f346b185c4c80c0`.
- The function `b1_pool_solvency_is_valid` ports the existing legacy B1 projection into the universal solvency equation: protected capital = pending liabilities + (500 × unresolved reserve) + locked jackpot. It also checks non-negative liquidity, liabilities, unresolved reserve/count, and locked jackpot, matching the current `B1LegacyAdapter.legacyB1ToUniversalEconomicState` and `UniversalEconomicKernel.solvencyInvariant` projection.
- Six Aiken unit tests cover the exact solvency boundary, one sub-unit insolvency, negative liabilities, negative unresolved count, protected locked jackpot, and negative reserve.
- This is deliberately a pure, isolated parity slice. It is not yet wired into an on-chain Pool validator and does not prove transaction-context, authority-NFT, oracle valuation, paired-validator, or ledger parity.
- CI triggered on commit `0bbcfb7a6117fa6319ec6dce9f346b185c4c80c0`: [Aiken B1 PrizePool Claim Slice #39936351139](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39936351139) and [Aiken Reveal Parity #39936351134](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39936351134). Initial observation: both runs were pending/in progress; do not mark this addition PASS until the run results are checked.


### CI result for the solvency slice

- [Aiken B1 PrizePool Claim Slice run #39936351139](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39936351139) completed **SUCCESS** on the exact source commit `0bbcfb7a6117fa6319ec6dce9f346b185c4c80c0`. Both `aiken check` and `aiken build` steps passed with pinned Aiken `v1.1.22`.
- [Aiken Reveal Parity run #39936351134](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39936351134) was still in progress at the time of this update; it is not included in the PASS claim above.
- This closes only the compilation/unit-test gate for the isolated solvency slice. It does not close the complete Pool validator or deployment gates.


### CI follow-up — Reveal parity result confirmed (2026-10-23)

- [Aiken Reveal Parity run #39936351134](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39936351134) has now completed with conclusion **SUCCESS** on exact source commit `0bbcfb7a6117fa6319ec6dce9f346b185c4c80c0` (workflow run #191, push event, branch `work/immortal-green-closure`).
- Combined with [Aiken B1 PrizePool Claim Slice #39936351139](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39936351139), both workflows triggered by the solvency-slice commit are now confirmed successful.
- Evidence scope remains limited: the workflows prove isolated Aiken package checking/building and the tests/serialization gates encoded in each workflow. They do **not** prove a complete deployable Pool validator, Haskell/Aiken transaction acceptance parity, or ledger deployment.
- The Haskell reference remains the normative behavioral inventory. Any complete Aiken candidate must preserve all five action branches and the three global guards before comparing branch-level outcomes. Do not wire the pure solvency helper into a deployable path until its arithmetic and datum decoding are exercised in the full candidate with differential fixtures.
- Status remains **NOT GREEN**. Next gate: create a complete candidate only after the implementation maps every helper and branch in `plutus/B1PrizePool.hs` to the Aiken transaction context, with explicit V2→V3 and paired-validator deployment decisions; no production path switch and no changes to the passing V3 carrier.


## Implementation inventory — branch-by-branch Pool contract (2026-10-23)

This inventory was checked against `plutus/B1PrizePool.hs` at the current `work/immortal-green-closure` branch head. It is a requirements map for a future complete Aiken candidate, not an implementation claim.

### Global preconditions, before action dispatch

Every action must preserve all three existing global guards:

1. `solvencyInvariant datum` on the pre-state, using `B1LegacyAdapter` and the governed PRE-RICH profile.
2. `singletonPoolTokenValid`: the configured pool authority NFT totals exactly one unit across all inputs and all outputs, and exactly one unit is present in the own Pool input and continuing Pool output.
3. `countOwnInputs ctx == 1`: exactly one input spends the Pool script.

The continuing Pool output must resolve to exactly one decodable datum of the expected schema. This is a shared structural dependency, not an optional branch-specific check.

### Action matrix

| Action | Existing Haskell requirements that must survive the port |
| --- | --- |
| `FundTreasury` | Recompute the continuing Pool value through the existing authenticated oracle/value path; datum liquidity equals recomputed value and strictly increases; liabilities, reserve, unresolved count, locked jackpot, jackpot threshold, suspended classes, and prize hash are unchanged; post-state solvency holds. |
| `TicketIssued(price)` | Price is positive; exactly one decodable Prize output; status Pending and prize amount zero; ticket policy/name nonempty; matching Ticket NFT is minted in this transaction; datum price equals redeemer; liquidity/liabilities/locked jackpot/threshold/suspended classes/prize hash unchanged; unresolved count increases by one; reserve increases by the governed issue delta; post-state solvency holds. |
| `TicketRevealed(price)` | Positive unresolved count; exactly one Prize input and output; input is Pending; ticket identity and price are preserved; output status is Revealed; payout is nonnegative and no greater than the existing effective-pool calculation; Pool liquidity and protected fields remain unchanged; unresolved count decreases by one; reserve changes by the governed reveal delta; pending liabilities change by the governed reveal delta; post-state solvency holds. |
| `TicketClaimed(amount)` | Amount positive and no greater than pre-state pending liabilities; exactly one Prize input and output; input Revealed and output Claimed; ticket identity and prize amount are immutable; owner is derived from the ticket NFT input and signs; owner output has exactly the required oracle-valued USDM amount under the current equality check; physical Pool oracle-valued amount decreases by exactly the claim amount; reserve/count/locked jackpot/threshold/suspended classes/prize hash unchanged; liquidity decreases by amount; liabilities follow `liabilityClaimDelta`; post-state solvency holds. |
| `TicketExpired` | Positive unresolved count; exactly one decodable Prize input; transaction lower bound is at/after expiry; Prize datum binds to this Pool script; ticket is Pending with zero payout and positive price; liquidity/locked jackpot/threshold/suspended classes/prize hash unchanged; unresolved count decreases by one; reserve follows the governed expiry delta and remains nonnegative; liabilities unchanged; post-state solvency holds. |

### Helper-level dependencies to map explicitly

- Datum and action constructor/field order must remain compatible with the canonical Haskell Plutus Data fixtures.
- `findSingleContinuingDatum`, Prize input/output uniqueness, and the Pool script identity must be reproduced; merely matching datum arithmetic is insufficient.
- `Economic.totalUsdmValue` for claimant settlement and `Economic.poolUsdmValue` for the Pool delta are distinct normative calculations. Do not replace either with an assumed direct USDM balance or merge the two meanings.
- The Pool validator currently uses `PlutusLedgerApi.V2`; the isolated Aiken harness uses Plutus V3. Script-version and paired Prize/Pool hash topology are separate gates and must not be inferred from successful Aiken unit tests.
- Keep the existing Haskell validator as the behavioral reference until valid and invalid transaction twins have been run against both implementations on the same context/ledger fixtures.

### Gate status

- [x] Branch-level requirements inventoried from the Haskell reference.
- [ ] Full Aiken validator implements all five branches and global guards.
- [ ] Differential positive/negative transaction fixtures for all branches.
- [ ] Actual ledger/context acceptance parity and transaction-size feasibility.
- [ ] Explicitly governed V2-to-V3 and paired-validator deployment path.

Overall migration remains **NOT GREEN**. The inventory is deliberately documentation-only; it does not activate or replace any production validator.


## Composed Claim accounting + solvency slice (2026-10-23)

- Updated `poc/aiken-reveal-parity/lib/immortal/b1_pool_types.ak` at commit `e8a3ccd5d7768310befede651927414d040e678a`.
- Added `pool_claim_transition_with_solvency_is_valid`, a pure harness predicate that composes the existing Claim accounting transition with `b1_pool_solvency_is_valid` on both the pre- and post-datum.
- Added a positive test for an accounting-correct transition with solvent pre/post states and a negative test for an insolvent pre-state. This deliberately does not pretend a valid claim transition can turn a solvent state insolvent when liquidity and liabilities both decrease by the same amount.
- The helper remains isolated: no transaction context, authority NFT, ticket owner/signature, oracle valuation, physical Pool value delta, or on-chain validator has been added.
- Workflows triggered on exact commit `e8a3ccd5d7768310befede651927414d040e678a` were observed in progress at checkpoint time: [Aiken Reveal Parity](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39938987311), [Aiken B1 PrizePool Claim Slice](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39938987315), and [Documentation Link Check](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39938987422). Do not count this new composition as passing until the runs complete successfully.
- The branch-by-branch Haskell contract inventory is recorded above. The complete deployable Aiken Pool validator and all ledger/deployment parity gates remain **NOT GREEN**.

## CI follow-up — composed Claim accounting + solvency slice (2026-10-23)

The three workflows triggered by commit `e8a3ccd5d7768310befede651927414d040e678a` have now completed successfully:

- [Aiken Reveal Parity #39938987311](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39938987311): **SUCCESS**, exact head SHA `e8a3ccd5d7768310befede651927414d040e678a`.
- [Aiken B1 PrizePool Claim Slice #39938987315](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39938987315): **SUCCESS**.
- [Documentation Link Check #39938987422](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39938987422): **SUCCESS**.

This confirms the isolated composition and its workflow checks pass. Scope remains unchanged: no complete deployable Aiken B1PrizePool validator, no transaction-context/authority-NFT/oracle-value proof, no differential ledger twins, and no V2-to-V3 deployment decision. Overall migration status remains **NOT GREEN**. Do not change the passing V3 carrier or switch the production Pool path based on these results alone.

## CI follow-up — isolated accounting predicates for all B1 actions (2026-10-23)

Commit `9df672353b4e6e8dafd0aa6308eaef44f59b166c` adds pure datum-accounting predicates and focused tests for the four actions not covered by the existing Claim accounting slice:

- `FundTreasury`: liquidity increases; all other Pool datum accounting fields remain unchanged; pre/post projected solvency holds.
- `TicketIssued(price)`: positive price; reserve increases by exactly price; unresolved ticket count increases by one; other protected/accounting fields remain unchanged; pre/post solvency holds.
- `TicketRevealed(price)`: positive price, nonnegative payout, reserve decreases by price, unresolved count decreases by one, liabilities increase by payout, other protected fields remain unchanged; pre/post solvency holds.
- `TicketExpired`: positive price and unresolved count; reserve decreases by price and cannot underflow; unresolved count decreases by one; liabilities and other protected fields remain unchanged; pre/post solvency holds.

These are pure harness predicates only. They do not validate the transaction context, continuing datum uniqueness, Prize input/output uniqueness or status, NFT mint/authority, signatures, expiry bounds, oracle valuation, or the physical Pool value delta. They are not a deployable validator and must not be used to switch the production path.

### CI evidence on exact commit `9df672353b4e6e8dafd0aa6308eaef44f59b166c`

- [Aiken B1 PrizePool Claim Slice #39939965687](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965687): **SUCCESS**. Job `aiken-check`; pinned Aiken installation, isolated harness tests/type checking, and isolated V3 prototype build all passed.
- [Aiken Reveal Parity #39939965671](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965671): **SUCCESS**. Canonical Haskell fixture generation, generated Aiken tests, serialization parity, Aiken check/build/size steps, and parity evidence gate passed.
- [IMMORTAL Portability Conformance #39939965583](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965583): **SUCCESS**.
- [Cardano Adapter Sale Conformance #39939965578](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965578): **SUCCESS**.
- [Protocol Declaration Conformance #39939965574](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965574): **SUCCESS**.
- [Documentation Link Check #39939965618](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965618): **SUCCESS**.
- [Algorithmic Governability Adversarial Lab #39939965666](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965666): **SUCCESS**.
- [IMMORTAL Cardano Integration Lab #39939965624](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39939965624): was still **IN PROGRESS** at checkpoint update time; no result claimed.

Overall status remains **NOT GREEN**. The five action branches are now represented by pure accounting slices in the harness, but the full Aiken Pool validator, authenticated transaction-context checks, complete branch-level differential ledger fixtures, V2-to-V3 deployment compatibility, paired-validator topology, and actual integration-ledger evidence remain open. The already-passing V3 carrier and the Haskell reference were not changed.

## CI follow-up — negative accounting tests and integration lab (2026-10-23)

Commit `c30057d276b4f6ce3e47c04a701a19f6ba8da33f` adds seven negative tests to the pure accounting harness predicates in `poc/aiken-reveal-parity/lib/immortal/b1_pool_types.ak`. The change does not modify the Haskell reference validator or the already-passing V3 carrier.

All eight workflows triggered on this exact commit have now completed successfully:

- [Aiken B1 PrizePool Claim Slice #39941199103](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199103): **SUCCESS** — isolated harness tests/type-check and isolated V3 prototype build.
- [Aiken Reveal Parity #39941199219](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199219): **SUCCESS** — canonical Haskell fixture generation, serialization parity, build/size checks, and parity evidence gate.
- [IMMORTAL Cardano Integration Lab #39941199271](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199271): **SUCCESS** — the workflow's full job completed, including Yaci/native-ledger smoke checks and active traces for Reveal, FundTreasury with canonical oracle valuation, TicketIssued at the 500x solvency boundary, Expire, and Prize + Haskell B1PrizePool Claim; P2.8 ledger evidence gate and predeploy structural gate also passed.
- [Cardano Adapter Sale Conformance #39941199241](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199241): **SUCCESS**.
- [Protocol Declaration Conformance #39941199200](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199200): **SUCCESS**.
- [IMMORTAL Portability Conformance #39941199162](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199162): **SUCCESS**.
- [Algorithmic Governability Adversarial Lab #39941199154](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199154): **SUCCESS**.
- [Documentation Link Check #39941199134](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/39941199134): **SUCCESS**.

Interpretation is deliberately scoped: these results validate the current CI and integration-lab scenarios. They do **not** establish that the isolated Aiken harness is a complete deployable B1 Pool validator, nor that it has full transaction-context parity with the Haskell validator across all five actions. The complete validator must still reproduce global guards, authority-NFT and Prize topology, signatures, expiry bounds, canonical physical-value/oracle deltas, and all branch-specific datum invariants. Differential positive/negative ledger twins, transaction-size feasibility, and the governed Plutus V2-to-V3 / paired-validator deployment path remain open.

Overall migration status remains **NOT GREEN**. Do not switch the production Pool path, change the Haskell reference, or modify the passing V3 carrier based on these workflow results alone.

## Next executable gate — transaction-context boundary (2026-10-23)

The follow-up inspection of the integration workflow and its exact run logs confirms an important scope boundary:

- The passing active Reveal, FundTreasury, TicketIssued, and Expire traces exercise the isolated Aiken V3 candidate path in the local Yaci lab.
- The step named **“Execute Aiken Prize + Haskell B1PrizePool Claim trace”** explicitly uses the Haskell B1PrizePool validator for the Pool leg. It is not evidence that an Aiken B1 Pool validator has executed Claim.
- The wrong-secret Reveal twin was submitted to Yaci and rejected by validator execution; the log records that original inputs were preserved. This is useful negative evidence for the isolated Aiken PrizeValidator + Haskell Pool composition, not full Pool migration parity.
- The reference-script publication probe's signed publication transaction is measured separately from the complete Reveal spending transaction. The publication pass must not be used to close the full production transaction-size or V2-to-V3 gates.

### Required implementation sequence

1. **Pool global context guard:** implement and test the canonical B1 Pool transaction-context checks against the typed Aiken transaction model: exactly one own Pool input, exactly one continuing Pool output with a decodable datum, and the Pool authority NFT singleton present exactly once in both transaction inputs and outputs and in the own Pool input/output. Keep the Haskell reference as the normative oracle for the behavior.
2. **Bind action accounting to authenticated context:** connect the existing pure five-action datum predicates to the authenticated pre/post datum and transaction context. Do not treat pure accounting predicates as validators.
3. **Add action-specific context guards:** reproduce Prize input/output uniqueness and datum identity, ticket mint/name matching for Issue, owner signature and canonical oracle-valued settlement for Claim, payout/effective-pool and status checks for Reveal, and lower-bound expiry finality for Expire. FundTreasury must use the existing canonical oracle/value recomputation, not a direct-balance assumption.
4. **Differential ledger twins:** for each action, run positive and adversarial negative transactions against the Aiken candidate and canonical Haskell reference using equivalent fixtures; record acceptance/rejection, context, script version, transaction bytes, ExUnits, and evidence hashes.
5. **Deployment gates remain independent:** prove full transaction-size feasibility and explicitly govern the Plutus V2-to-V3 and paired Prize/Pool validator/hash topology before any production-path switch.

Do not modify the already-passing V3 carrier, change economic semantics, or claim migration GREEN from the current integration-lab pass. The first implementation target is the global transaction-context guard, followed by wiring the action branches to it; the current isolated harness is not yet that validator.


## Implementation update — global Pool context guard slice (2026-10-23 19:15 UTC)

- [x] Hardened `poc/aiken-reveal-parity/lib/immortal/b1_pool_context.ak` in commit [`97809d19`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/97809d19ba11589c82fc2c7d2e414a695d82b24b): `pool_global_context_is_valid` now decodes the datum from the actual Pool input and requires it to equal the supplied pre-state datum before checking the continuing Pool output.
- [x] Added seven typed-transaction context tests: valid context; missing continuing output; duplicate Pool input; missing input datum; mismatched supplied pre-state; duplicate authority NFT outside the Pool output; authority NFT not preserved in the Pool output.
- [x] Aiken B1 PrizePool Claim Slice run [#13](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40009884509) on exact commit `97809d19ba11589c82fc2c7d2e414a695d82b24b` completed **SUCCESS**: `aiken check` and `aiken build` passed.
- [ ] Aiken Reveal Parity run [#197](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40009884366) and Integration Lab [#2088](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40009884371) were still running when this entry was written; record their final outcomes separately before treating them as evidence.
- [ ] This remains a tested **context-guard module**, not a deployable `B1PrizePool` validator. The guard is not yet wired into all five action branches, and the tests are synthetic typed-transaction fixtures rather than Yaci/native-ledger transaction twins. Do not declare the migration GREEN, switch the production Pool path, modify the Haskell reference, or touch the passing V3 carrier.


## Action-context binding review — 2026-10-23

Review of the normative branches in `plutus/B1PrizePool.hs` confirms that composing the global guard with the current pure accounting predicates is necessary but not sufficient. Before any candidate dispatcher can be treated as a validator, each branch must bind its amounts and post-state to authenticated transaction context:

| Action | Existing accounting predicate | Context that must be bound before acceptance |
|---|---|---|
| `FundTreasury` | liquidity increase + invariant fields + solvency | Recomputed canonical oracle-valued physical Pool output; it must equal post-datum liquidity. |
| `TicketIssued(priceUsdm)` | reserve/count deltas + solvency | Exactly one decodable Prize input at configured Prize hash; Pending, zero prize amount, valid ticket identity; `pdPriceUsdm == priceUsdm`; matching Ticket NFT mint in the same transaction. |
| `TicketRevealed(priceUsdm)` | reserve/liability/count deltas + solvency | Unique Prize input and output; Pending-to-Revealed status; immutable ticket identity; input/output price binding; payout derived from output Prize datum and bounded by pre-state effective pool. |
| `TicketClaimed(claimedAmount)` | liquidity/liability deltas + invariant fields + solvency | Unique Prize input/output; Revealed-to-Claimed status; unchanged ticket identity and payout; owner derived from the input holding exactly one ticket NFT and owner signature; canonical oracle-valued owner payment; canonical `Economic.poolUsdmValue` input/output delta exactly equal to claim amount. |
| `TicketExpired` | reserve/count release + solvency | Unique Prize input; transaction at/after `pdExpiresAt`; Prize datum bound to this Pool script hash; Pending status and zero payout; reserve release derived from Prize price. |

**Important:** the existing `price_usdm` and payout arguments used by any shared test helper are not authoritative merely because they are passed into a function. For `TicketRevealed`, payout comes from the continuing Prize datum; for `TicketExpired`, reserve release comes from the consumed Prize datum; for `TicketClaimed`, the owner and payout settlement are transaction-derived and oracle-valued. These bindings must be implemented in the candidate and tested against the Haskell reference, not replaced with caller-supplied values or raw token-balance comparisons.

Next safe coding gate: introduce action-specific Prize-context resolvers and positive/negative typed transaction fixtures, then compose each resolver with its existing accounting predicate. Do not add a production Pool validator entry point or claim full context parity until the five branches are wired and the candidate compiles. Production topology, Plutus V2/V3 compatibility, ledger twins, and full transaction-size feasibility remain independent open gates.


## Prize context resolver module added — 2026-10-23 19:18 UTC

- Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_prize_context.ak` in commit [`7144de55`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/7144de55a181354083c31efd11281a2b14f6378a).
- The module resolves exactly one input/output at a configured Prize script hash, decodes inline or witness datums fail-closed, and can verify that the resolved consumed datum equals the datum supplied to the spending validator.
- This is a reusable helper only. It does not yet validate action-specific Prize status transitions, ticket NFT mint/burn, expiry, signatures, canonical oracle valuation, payout settlement, or the B1 Pool physical-value delta. It is not wired into the Pool validator (no deployable Aiken B1 Pool entrypoint exists yet).
- **Verification status:** commit exists on `work/immortal-green-closure`; an Actions run for this exact commit was not visible at checkpoint update time. Do not mark the module compiled until the Aiken check/build workflow reports success.
- Next: confirm Aiken compilation, then add tests for missing/duplicate Prize inputs and outputs, missing/unresolvable datums, and mismatched own datum; only then wire the resolver into the five action-specific transaction predicates.


## Prize resolver regression tests added — 2026-10-23 19:19 UTC

- Added five typed-transaction tests to `b1_pool_prize_context.ak` in commit [`cd42fcd5`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/cd42fcd5dcc52a801051768b175e5c23bafad888): unique input/output resolution, duplicate Prize input rejection, duplicate Prize output rejection, missing input datum rejection, and mismatch between the actual consumed datum and the supplied spending datum.
- The exact `cd42fcd5` Aiken B1 PrizePool Claim Slice run [#15](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40010383925) completed **successfully**: `aiken check` and `aiken build` both passed, including all five resolver regression tests.
- Commit [`018546fc`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/018546fc199baea6206ef484e525450118747324) added a reusable identity/transition helper and tests. Its exact Aiken workflow [#16](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40011306802) completed successfully, including `aiken check` and `aiken build`.
- A source comparison against `plutus/B1PrizePool.hs` then caught an important parity constraint: the normative Haskell identity predicate compares **only** `ticket_policy` and `ticket_name`; price, status, payout, Pool binding and other fields have separate action-specific guards. Commit [`93a92887`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/93a92887401cf32dbe8e39b7ea0b765301dc734b) narrows `same_prize_identity` to those exact two fields and changes the negative regression test to mutate the ticket name. Its exact workflow [#17](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40011390339) completed successfully, including `aiken check` and `aiken build`.
- `unique_prize_transition_preserves_identity` additionally checks configured Pool-hash binding; it does not validate the action-specific status transition, ticket NFT mint/burn, expiry, signatures, canonical oracle valuation, payout settlement, or B1 Pool physical-value delta.
- This remains context-resolution infrastructure, not a full action validator and not a deployed Pool candidate.


## TicketRevealed Prize-context slice added — 2026-10-23

- Commit [`288698e3`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/288698e35aa287b463d9083dde3d1fb5106be935) adds `ticket_revealed_prize_context_is_valid` to `b1_pool_prize_context.ak`.
- The helper resolves exactly one Prize input and output, requires configured Pool-hash binding on both datums, checks `Pending → Revealed`, compares ticket identity using only `ticket_policy` + `ticket_name` (matching the Haskell predicate), binds both datum prices to the action price, and reads payout from the continuing Prize datum while enforcing `0 <= payout <= pre_state_effective_pool`.
- Four focused tests cover the valid transition, payout above the pre-state pool, action-price mismatch, and negative payout.
- This is only the Prize-context slice. Pool datum accounting deltas, universal solvency, authority NFT, canonical oracle/value context and a full validator entry point remain separate requirements. It is not production parity by itself.
- Exact-SHA workflow [#18](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40011592171) for `288698e3` completed successfully, including `aiken check` and `aiken build`.
- The next commit [`5ab94fd7`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/5ab94fd7bae54ebdf7a03163dd34e1ba9edf0183) adds a TicketClaimed Prize-datum slice: `Revealed → Claimed`, stable ticket identity, positive unchanged payout and claimed amount bound to the consumed datum. Three tests cover valid unchanged payout, payout mutation, and redeemer amount mismatch. Its exact-SHA workflow result is pending verification.


## TicketClaimed CI failure and import fix — 2026-10-23

- The first workflow for commit [`5ab94fd7`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/5ab94fd7bae54ebdf7a03163dd34e1ba9edf0183), [run #19](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40011659890), failed during `aiken check`; the build step was skipped. Inspection identified the missing `Claimed` constructor import in `b1_pool_prize_context.ak`.
- Commit [`87260e35`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/87260e35e2f614382f2f25e48150e27d47946309) adds the missing import. This is a targeted compile fix; do not count TicketClaimed tests as passing until the exact-SHA Aiken workflow succeeds.


## Update 2026-10-23 — TicketExpired

- Commit `87260e35` passed Aiken workflow #20: `aiken check` and `aiken build` succeeded after adding the missing `Claimed` import.
- Commit `5d5a1b17` adds `ticket_expired_prize_context_is_valid`: unique Prize input, configured Pool binding, Pending status, zero payout, positive ticket price, and finite transaction lower bound at/after `expires_at`.
- This is a context helper, not a complete validator branch. Pool reserve/count accounting, solvency, authority NFT and physical-value context remain separate. The exact-SHA workflow for `5d5a1b17` still needs verification.

- The exact-SHA workflow [#21](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40012852721) for `5d5a1b17` completed successfully (`aiken check` and `aiken build`).
- Commit `93cca12a` adds two typed tests for the expiry lower-bound guard (valid at `expires_at`; rejected one unit earlier), with a finite transaction validity interval. The exact-SHA workflow is pending; do not count those tests as green until it completes.

- The first test-bearing commit `93cca12a` failed `aiken check` (the job log only exposes exit code 1, without a compiler diagnostic). Commit `34a19d8a` simplifies the test fixture to use `interval.after(lower)` instead of constructing the interval record inline. Its exact-SHA workflow must be checked before accepting the expiry tests.


## Expiry test verification — 2026-10-23 19:50 UTC

- The exact-SHA workflow [#23](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40013025297) for commit `34a19d8a` completed successfully. The finite-lower-bound expiry tests passed, and both `aiken check` and the isolated V3 prototype build succeeded. This closes the previously pending fixture/test verification; the original failure on `93cca12a` remains unexplained because its log had no compiler diagnostic.
- Commit [`f8cb7a58`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/f8cb7a582bab0dd8182f38da85a7f114cf80dea7) adds a negative regression test proving that `ticket_expired_prize_context_is_valid` rejects a datum whose configured Pool hash does not match the expected Pool hash.
- Its exact-SHA workflow [#24](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40014187720) completed successfully: `aiken check` and the isolated V3 prototype build both passed.
- Scope remains deliberately limited: expiry context and Pool accounting are separate pure/context slices. There is still no deployable Aiken B1PrizePool validator, and no claim of ledger-level or production parity follows from these harness results.


## TicketIssued Prize-context slice — 2026-10-23 20:00 UTC

- Commit [`51c8b1c8`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/51c8b1c8739a74f974d7212b94bbe641f4f9ded5) adds `ticket_issued_prize_context_is_valid` to `b1_pool_prize_context.ak`.
- The helper follows the Haskell `TicketIssued` Prize-side checks: exactly one decodable Prize output at the configured script hash; positive action price; output datum status `Pending`; zero prize amount; non-empty ticket policy and name; mint quantity for that exact ticket NFT equal to one; and Prize datum price equal to the action parameter.
- Four tests cover the valid exact mint, absent mint, mint quantity of two, and action-price mismatch.
- Exact-SHA Aiken workflow [#25](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40014335786) completed successfully: `aiken check` and isolated V3 prototype build passed.
- This helper checks only the Prize output and the matching mint quantity. It does not prove the mint is the only asset minted, does not verify any additional ticket-policy constraints, and does not replace Pool datum accounting, global solvency, authority NFT, or physical/oracle value guards. No deployable Aiken B1PrizePool entrypoint exists yet.


## TicketIssued resolver negative coverage — 2026-10-23 20:05 UTC

- Commit [`4ad39438`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/4ad394387b756ffcf4df84c67b486d8166404a21) adds two negative tests to `ticket_issued_prize_context_is_valid`: rejection when no Prize output is present and rejection when two outputs appear at the configured Prize script hash.
- The exact-SHA Aiken workflow [#26](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40017835789) is queued at the time of this checkpoint update. Do not count these two new tests as green until this exact run completes successfully.


## TicketIssued resolver negative tests verified — 2026-10-23

- Exact-SHA workflow [#26](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40017835789) for commit `4ad394387b756ffcf4df84c67b486d8166404a21` completed successfully.
- `aiken check` (including the isolated harness tests and type checking) and the isolated V3 prototype build both passed. The added `ticket_issued_context_rejects_missing_prize_output` and `ticket_issued_context_rejects_duplicate_prize_outputs` tests are now verified green on that exact source SHA.
- This closes the pending test status only. It does not make the Prize-context helper a deployable Pool validator, nor prove ledger-level parity or transaction-context coverage beyond the tested cases.


## TicketIssued price/status negative tests verified — 2026-10-23

- Commit [`95c603e0`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/95c603e057f25a8c7e92f5fe7bb9bf4e3fc4f504) adds `ticket_issued_context_rejects_zero_action_price` and `ticket_issued_context_rejects_non_pending_output`.
- Exact-SHA workflow [Aiken B1 PrizePool Claim Slice #40020401920](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40020401920) completed successfully: harness tests/type checking and isolated V3 prototype build both passed.
- The TicketIssued Prize-context slice now has explicit negative coverage for absent/duplicate Prize outputs, absent/non-singleton ticket mint, action-price mismatch/zero, and non-Pending status. The existing helper also requires zero prize amount and non-empty ticket policy/name, but dedicated tests for those latter datum conditions remain desirable.
- These are unit/harness results only. The helper is not a deployable B1PrizePool validator and this run does not establish transaction-level parity or on-ledger equivalence.


## TicketIssued invalid datum tests verified — 2026-10-23

- Exact-SHA workflow [Aiken B1 PrizePool Claim Slice #40020504988](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40020504988) for commit [`cd8a8690`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/cd8a869026657847746a698824d279fbf9df093c) completed successfully: isolated harness tests/type checking and the V3 prototype build both passed.
- The additional tests reject a nonzero initial `prize_amount`, an empty ticket policy, and an empty ticket name in a TicketIssued Prize output.
- Combined with the earlier verified tests, the TicketIssued Prize-context helper now has focused coverage for invalid price, non-Pending status, nonzero payout, empty ticket identity fields, absent/duplicate Prize outputs, absent/non-singleton mint, and action-price mismatch.
- This is still only a transaction-context helper within the isolated harness. The Pool accounting predicate, global guards, complete validator entry point, differential ledger tests, and deployment compatibility remain open.


## TicketIssued Pool accounting negative tests verified — 2026-10-24

- Exact-SHA workflow [Aiken B1 PrizePool Claim Slice #40041258930](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40041258930) completed successfully on source commit [`6221759b`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/6221759bd2bd33e5a71c154db3bd8ef9bf799377). The isolated harness tests/type checking and V3 prototype build both passed.
- Six new tests reject TicketIssued transitions that mutate total liquidity, pending liabilities, locked jackpot, jackpot threshold, suspended classes, or prize hash. These complement existing checks for exact reserve increase, unresolved count increment, positive price, and pre/post solvency.
- The tests exercise the pure datum accounting predicate only. They do not establish the actual continuing Pool UTxO value, authority NFT conservation, transaction-level oracle valuation, or a complete deployable validator.

## TicketIssued Pool accounting price/pre-state negative tests verified — 2026-10-24

- Exact-SHA workflow [Aiken B1 PrizePool Claim Slice #40041669372](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40041669372) completed successfully on source commit [`f413df8e`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/f413df8e9e44bee9344cbbb3c0e6475622fa04b2). Job `aiken-check` and all steps, including isolated harness tests/type checking and the isolated V3 prototype build, concluded **success**.
- Three additional negative tests are now verified green on that exact commit: rejection of zero TicketIssued price, negative TicketIssued price, and an insolvent pre-state.
- Combined with the six accounting-mutation tests recorded above, the pure TicketIssued Pool accounting predicate now has targeted negative coverage for price validity, pre-state solvency, post-state solvency, reserve/count deltas, and the listed immutable fields.
- Scope qualification is unchanged: these are isolated harness/pure accounting tests, not a deployable B1PrizePool validator, transaction-context proof, oracle/value validation, Haskell/Aiken differential ledger parity, or deployment evidence.

## TicketRevealed / TicketExpired accounting tests verified — 2026-10-24

- Source commit [`374c2228`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/374c22287a73b3d4f0dc444ab59f8f8c11f677f3) adds six negative tests to `poc/aiken-reveal-parity/lib/immortal/b1_pool_types.ak`: TicketRevealed rejects zero price, zero pre-state unresolved count, and wrong reserve delta; TicketExpired rejects zero price, zero pre-state unresolved count, and wrong ticket-count delta.
- Exact-SHA Aiken B1 PrizePool Claim Slice [run #40042410645](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410645) succeeded, including Aiken harness tests/type checking and isolated V3 prototype build.
- Exact-SHA Aiken Reveal Parity [run #40042410697](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410697) succeeded, including generated Haskell-to-Aiken serialization parity tests, compilation, script-size lower-bound measurement, evidence-gate enforcement and JEV registration. This harness result is not complete Pool validator parity.
- The exact-SHA IMMORTAL Cardano Integration Lab [run #40042410754](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410754) succeeded. Its successful steps include isolated Aiken Reveal ledger twins, a native Cardano ledger smoke transaction, V3 carrier execution, active Reveal trace, FundTreasury canonical oracle valuation trace, TicketIssued 500x solvency boundary trace, Aiken Expire trace, and the **hybrid** Aiken Prize + Haskell B1PrizePool Claim trace. The Aiken Claim build enforcement and optional legacy Haskell V2 Claim comparison steps were skipped; therefore this is not evidence of an all-Aiken Pool or a successful Haskell-vs-Aiken Claim comparison.
- The other exact-SHA checks also succeeded: [Cardano Adapter Sale Conformance #40042410700](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410700), [Algorithmic Governability Adversarial Lab #40042410681](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410681), [IMMORTAL Portability Conformance #40042410663](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410663), [Protocol Declaration Conformance #40042410652](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410652), and [Documentation Link Check #40042410898](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40042410898).
- Qualification unchanged: unit/harness and integration traces have improved, but no deployable complete Aiken B1PrizePool validator has been qualified. The normative Haskell source and passing V3 carrier remain unchanged. Open gates include the complete five-action Aiken Pool entrypoint, action-specific transaction-context bindings, full oracle/value and authority guards, differential ledger twins against the Haskell reference, and explicit V2/V3 production topology compatibility.

## TicketIssued guard composition — 2026-10-24 (CI pending)

- Added `pool_continuing_datum_matches` to `poc/aiken-reveal-parity/lib/immortal/b1_pool_context.ak`. It decodes the unique continuing Pool output and compares its actual datum to the exact `after` datum used by the accounting predicate; this prevents a caller-supplied post-state from being detached from the transaction output.
- Added two focused tests for exact continuing-datum binding and rejection of a mismatched expected post-state.
- Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_issue_transition.ak`, composing the existing global Pool context guard, exact continuing-output datum binding, `pool_ticket_issued_transition_matches`, and `ticket_issued_prize_context_is_valid` in one fail-closed predicate. No economic constants or transition semantics were changed.
- Source commits: [`67986f0e`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/67986f0ec3cc1655d365a6c92b32e0ba472c1a16) (composed predicate) and [`9c529cc0`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/9c529cc0c5bc11cc0f73f9874adb7a4d4aa25ce6) (continuing-datum tests).
- Exact-SHA CI for final code commit `9c529cc0` is queued at checkpoint update time: [Aiken B1 PrizePool Claim Slice #40064272887](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272887), [Aiken Reveal Parity #40064272914](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272914), and [Integration Lab #40064272916](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272916). Do not mark this composition green until the exact-SHA runs finish successfully.
- Boundary: the new function is a compositional predicate inside the isolated harness, not a deployable validator entry point. The Prize mint helper still checks only the quantity of the named ticket NFT, not every asset in the mint field. The composition does not add full oracle-valued physical Pool checks or replace ledger differential tests.


## TicketIssued composition CI update — 2026-10-24 05:10 UTC

- Exact code commit `9c529cc0c5bc11cc0f73f9874adb7a4d4aa25ce6`: Aiken B1 PrizePool Claim Slice [run #40064272887](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272887) **success**; Aiken Reveal Parity [run #40064272914](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272914) **success**.
- On the same code SHA, Algorithmic Governability Adversarial Lab [#40064272888](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272888), IMMORTAL Portability Conformance [#40064272879](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272879), Protocol Declaration Conformance [#40064272870](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272870), and Documentation Link Check [#40064272872](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272872) **succeeded**.
- Cardano Adapter Sale Conformance [run #40064272897](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272897) was **cancelled** on the code SHA. The same workflow succeeded on the docs-only checkpoint descendant [run #40064282745](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064282745); keep the cancellation recorded rather than relabeling the original run.
- IMMORTAL Cardano Integration Lab [run #40064272916](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/40064272916) remains **in progress**. At the last inspection, the 500× TicketIssued solvency trace, Aiken Expire trace, and hybrid Aiken Prize + Haskell B1PrizePool Claim trace had succeeded; the run was executing native Yaci UTxO decoder conformance, with 34 steps successful and no failed steps, followed by 18 pending work/evidence steps plus cleanup.
- Gate status: **CI partially green; TicketIssued composition not yet fully green** until Integration Lab reaches a final successful conclusion. Do not start the TicketRevealed composition or claim complete ledger/evidence qualification before that gate closes.
- Scope remains unchanged: harness/helper verification is not a deployable Aiken B1PrizePool validator, full oracle-valued physical Pool validation, or a complete Haskell/Aiken differential ledger proof.


## B1 TicketRevealed and dual-lifecycle TicketExpired compositions — 2026-12-20

- Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_revealed_transition.ak`. It composes the existing global Pool context, unique continuing Pool datum, Prize `Pending → Revealed` context, and exact Pool accounting transition. The payout is read from the unique continuing Prize output, not supplied independently. The pre-Reveal effective-pool formula matches the existing Haskell `effectivePool` projection: total liquidity minus pending liabilities, unresolved reserve and locked jackpot. Jackpot threshold is not subtracted.
- Added five focused transaction-context cases plus two effective-pool formula cases. The tests cover the valid composition, action-price mismatch, wrong Prize-to-Pool binding, detached continuing Pool datum, and payout outside the pre-state effective pool.
- Added `pool_continuing_value_matches_input` to `b1_pool_context.ak`. It requires the resolved own Pool input and unique continuing Pool output to preserve the entire Cardano `Value`, not merely the authority NFT or one asset.
- Extended `ticket_expired_prize_context_is_valid` in `b1_pool_prize_context.ak` to preserve both lifecycle branches from `B1PrizePool.hs`: Pending with BeaconPending/BeaconReady and zero payout; Revealed with BeaconReady and non-negative payout. Both require positive ticket price, configured Pool binding and a finite lower transaction-validity bound at or after `expires_at`.
- Added `pool_ticket_expired_revealed_transition_matches` in `b1_pool_types.ak`, applying the existing `liabilityClaimDelta` semantics exactly: pending liabilities decrease by `max(0, payout)`; unresolved reserve and ticket count remain unchanged. The Pending expiry accounting helper remains the reserve-release/count-decrement path.
- Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_expired_transition.ak` to compose global Pool/authority guards, exact continuing datum, exact physical Value conservation, the consumed Prize expiry context and the appropriate Pending or Revealed accounting branch.
- The B1-specific workflow was improved to run `aiken check` through a pseudo-terminal with `RUST_BACKTRACE=full`, ensuring Aiken diagnostics are captured by GitHub Actions. The correction changes only CI observability.
- Exact-source Aiken B1 PrizePool Claim Slice [run #62](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50593541416), commit [`96f86208`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/96f86208f04e721b5086380def45e80a4b1a740d), completed successfully: **223 checks, 0 errors, 4 warnings**, and `aiken build` succeeded. The new `b1_pool_expired_transition` transaction-context module reports 4/4 tests passed. The new dual-lifecycle Prize-context coverage reports both Revealed positive-payout and zero-payout expiry cases passed.
- Qualification boundary remains unchanged: these are typed Aiken harness/unit/context tests and a Plutus V3 prototype build, not a deployable B1PrizePool validator or native-ledger proof. Haskell B1PrizePool remains the canonical differential reference. The complete five-action dispatcher, full TicketClaimed oracle/owner settlement, full FundTreasury oracle-valued liquidity binding, TicketIssued complete mint-policy admission, end-to-end Haskell/Aiken transaction twins, and Preprod topology/rebinding remain open.


## B1 Aiken V3 five-action dispatcher and validator entrypoint — 2026-12-20

### Implemented candidate source

- Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_fund_treasury_transition.ak`. `fund_treasury_transition_context_is_valid` composes the shared Pool/authority/solvency checks, the exact continuing Pool datum, the no-other-accounting-mutation predicate, and the canonical Oracle-valued liquidity recomputation over the actual continuing Pool Value after excluding exactly one Pool authority singleton. Oracle time is taken from the transaction's finite upper validity bound. Five tests cover exact valuation, datum/value mismatch, non-increasing liquidity, missing Oracle reference, and unbounded time.
- Added `poc/aiken-reveal-parity/lib/immortal/b1_pool_action_transition.ak`. `b1_pool_action_transition_is_valid` explicitly dispatches all five Haskell `B1PrizePoolAction` constructors: `FundTreasury`, `TicketIssued`, `TicketRevealed`, `TicketClaimed`, and `TicketExpired`. No permissive/default branch exists.
- Added five dispatcher tests, one per redeemer, proving each dispatch path fails closed when the transaction has no authentic Pool input. Positive and action-specific adversarial typed-context tests remain alongside the individual composition modules.
- Added `resolve_pool_spend_output` to `b1_pool_context.ak`. It derives the Pool ScriptHash from the actual own spending input and decodes exactly one continuing output datum. Three tests cover correct hash/datum resolution, missing continuing output, and a non-script own input.
- Added `poc/aiken-reveal-parity/validators/b1_pool.ak` with the parameterized `pre_rich_b1_pool` Plutus V3 candidate. The wrapper accepts the B1 datum and action redeemer, derives the Pool identity from the spending input, resolves the continuing datum, calls the five-action dispatcher, and rejects other purposes. Its parameters are the Prize hash, Pool authority policy/name, Oracle State policy/name, and Oracle publisher. It is an isolated candidate entrypoint, not a production deployment.
- The previous action-specific modules remain in place: `b1_pool_issue_transition.ak`, `b1_pool_revealed_transition.ak`, `b1_pool_claim_transition.ak`, and `b1_pool_expired_transition.ak`. Together they compose the five B1 actions over typed Aiken transaction contexts. Claim uses the existing Aiken Prize Claim predicate and separately validates the Oracle-valued physical Pool delta; Expire supports both Pending and Revealed lifecycle branches and requires exact physical Pool Value conservation.

### Exact-source CI evidence

- Aiken B1 PrizePool Claim Slice [run #68](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50594118564), on commit [`0db8673`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/0db867360908cab4f55af74be0b9159ffef1d22b), succeeded: **240 checks, 0 errors, 4 warnings**, and `aiken build` succeeded. The five FundTreasury composition tests passed.
- Aiken B1 PrizePool Claim Slice [run #72](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50594361407), on commit [`1405bbe`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/1405bbed3cd7b2b32fb03dd092569e0affbca3d2), succeeded: **243 checks, 0 errors, 4 warnings**, and `aiken build` generated `plutus.json`. The resolver's positive and negative tests passed; the new five-action dispatcher and `pre_rich_b1_pool` entrypoint compiled.
- Aiken B1 PrizePool Claim Slice [run #73](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50594466408), on commit [`b35c622`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/b35c6222790f5e13f2e3d90e73c7b4afdd179ed1), succeeded: **248 checks, 0 errors, 4 warnings**, and `aiken build` succeeded. All five direct dispatcher fail-closed tests passed.
- The exact-source run #73 is a source-check/build result. The Aiken B1 workflow does not submit a B1 spending transaction to Yaci or prove full Haskell/Aiken ledger equivalence.

### Contract boundaries preserved

- `TicketIssued` mirrors the B1 Haskell action branch's check that the named ticket NFT quantity is exactly one and binds the output Prize datum to the action price. The separate canonical MintPolicy remains responsible for the complete atomic-sale admission rules (exact serial/name under its policy, counter advance, Prize creation/commitment, Treasury payment, Registry state and Pool reservation). This B1 dispatcher does not port or replace that MintPolicy.
- `TicketClaimed` keeps the distinction between owner payout valuation and Pool physical-value delta: the existing Aiken Claim transaction code validates the claimant settlement; `pool_usdm_value` separately values the physical Pool input/output after removing one authority singleton.
- `TicketExpired` preserves both Haskell branches: Pending releases the ticket-price reserve and decrements unresolved count; Revealed releases the frozen payout liability without changing reserve/count. Both preserve the complete Pool Value.
- Global Pool guards enforce unique own Pool input and continuing Pool output, the singleton authority NFT across inputs/outputs, the supplied pre-state datum matching the actual input datum, and pre/post solvency. The PRE-RICH 500× solvency formula remains unchanged.
- The candidate remains Plutus V3 because the pinned Aiken compiler does not emit Plutus V2. The canonical Haskell B1PrizePool remains Plutus V2 and remains the differential reference/fallback.

### Remaining qualification gates

1. Build and submit B1 action transactions through local Yaci/native ledger using the actual `pre_rich_b1_pool` script, not only the typed synthetic contexts. Exercise a positive and adversarial twin for every action and verify resulting Pool and Prize UTxOs.
2. Run an Haskell-vs-Aiken differential matrix comparing full accept/reject decisions and both Prize and Pool state effects for the five actions, including malformed/hashed datum resolution, duplicated inputs/outputs, authority NFT location, Oracle reference identity/freshness, signatures, validity bounds, asset Value deltas and solvency boundaries.
3. Measure the actual candidate script bytes, reference-script publication transaction, each full action transaction CBOR size and V3 CPU/memory under the exact target ledger cost model. No B1 candidate size/resource pass is claimed by the 248-check suite.
4. Qualify the V2/V3 boundary and one coherent deployment binding: Prize hash in both datums, B1 authority NFT, action redeemers, Oracle parameters/reference, reference-script UTxOs, network era and parameterized script hash.
5. Keep MintPolicy's independent atomic-sale contract and current Haskell V2 implementation as explicit compatibility references until a separately qualified Aiken MintPolicy path exists.
6. Only after the local-ledger and differential gates pass should a separate, explicitly approved Preprod plan be considered. Nothing in these commits authorizes or performs a Preprod/mainnet deployment.

**Status:** an isolated five-action B1 Aiken V3 validator candidate now exists and compiles. It is not yet a production/deployable validator, not yet Yaci/native-ledger qualified, not yet Haskell-differential qualified, and not authorized for Preprod. The canonical Haskell B1PrizePool, existing V3 carrier, Reveal rules, 500× multiplier, economic constants, and production bindings were not changed.


## Local Yaci/native-ledger EXPIRE proof for Aiken Prize + Aiken B1 Pool — 2026-12-20

The Cardano Integration Lab [run #2945](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50594930672), exact commit [`461061d`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/461061df399f0f0fe4d121996fba13493f23a8cc), completed successfully. Its actual execution log confirms the selected Prize and B1 Pool backends were both `aiken-v3` for each lifecycle case, with both scripts typed `PlutusV3`:

- **Pending EXPIRE:** submitted/accepted local ledger transaction `f28ed5bf55dda91d6d872294c8f70ee66c4a5c6acf7cf8512a0b98e96d2c7d40`; consumed Pool + Prize inputs, produced continuing Pool UTxO; replay rejected. Script hashes Prize `3d907a9928c331e31727735df5d4ff0f7cfa428028661bbe3ed7f1a0`, B1 Pool `eabddcad9dcffe12183a9cd3d0bf6981f92a788a0f0997d64781d819`.
- **Revealed Loss EXPIRE:** accepted tx `4fdeed6ea8823315b77f602981a3db53f57aaec86d2d6959d45b11b9a49c5300`; replay rejected. The same Aiken V3 Prize/B1 hashes were used.
- **Revealed Win EXPIRE:** accepted tx `acfed28071ffe2a5bf62d62ca6214105dc1f15e6371670e048f835bb0f721efb`, fixture crystallized payout 100 USDM units; replay rejected. Same paired V3 hashes.

Each signed transaction serialized to 812 bytes, comfortably below Cardano's 16,384-byte transaction limit. The run also completed the three separate Haskell V2 EXPIRE reference traces successfully.

**Qualification scope:** this is genuine local Yaci/native-ledger execution of the Aiken V3 Prize + Aiken V3 B1 Pool EXPIRE lifecycle branches, including replay rejection. Fixtures are synthetic and local-devnet only. It does not qualify all five B1 actions, exhaustive Haskell/Aiken decision-and-state-effect differential parity, production Oracle/USDM/EEV, target-network V3 compatibility, or Preprod deployment/rebinding. The local Yaci pass is evidence to expand the B1 action matrix, not a production deployment approval.


## Local Yaci/native-ledger TicketIssued proof — paired Aiken V3 Prize + B1 Pool — 2026-12-20

The IMMORTAL Cardano Integration Lab [run #2947](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50616156161), on exact workflow commit [`d455291`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/d455291176187e752544050070812845c4c12c08), completed successfully. Step 38, **Execute paired Aiken V3 Prize + B1 Pool TicketIssued boundary on local Yaci**, completed with `success`; the separate Haskell V2 reference TicketIssued trace also completed with `success`.

### Exact Aiken script binding

The trace loaded the exact Aiken V3 blueprint generated by the preceding `aiken check` / `aiken build` step, checked each unparameterized blueprint hash, then parameterized and selected both scripts:

- Prize script hash: `3d907a9928c331e31727735df5d4ff0f7cfa428028661bbe3ed7f1a0`; parameterized script bytes: **12,584**.
- B1 Pool script hash: `eabddcad9dcffe12183a9cd3d0bf6981f92a788a0f0997d64781d819`; parameterized script bytes: **13,295**.
- Both selected scripts are `PlutusV3`. Pool authority singleton and synthetic Oracle State identity were bound to the fixture policy; the fixture does not establish a production Oracle identity.

### Native-ledger outcomes

The trace used a synthetic 1:1 USDM fixture with total liquidity **400,000 subunits** and ticket price **100 subunits**. The eight successful TicketIssued transactions were accepted by local Yaci and each produced the next continuing Pool UTxO with the exact reserve/count progression:

| Issue | Accepted transaction | Reserve | Count |
|---:|---|---:|---:|
| 1 | `bbc4ca078754c8346ef64104b10aca07838dd8f060c8ff122e4eadcd3b802daf` | 100 | 1 |
| 2 | `28ecbbf3eef05013685a4e2347defd81386d28236ffa9fb0d91e7bc9f6151a12` | 200 | 2 |
| 3 | `c9c06d546e03cd221efed23303bb777c3403b1f03d4ccc28475f338e75c448bc` | 300 | 3 |
| 4 | `36eacafdd6a823923339986d8d68723d6b06c0e25b4ebd2af6180f9f97c70114` | 400 | 4 |
| 5 | `8f0157584116b34bc962265f719f272e5dcf155770a74c192e513817c72661ed` | 500 | 5 |
| 6 | `f65dfc2161af76f2325b18f8de6c38611569c1e52a78f2f05258109fcdae3684` | 600 | 6 |
| 7 | `df97db3e7b12d09f06eace547292f03780d8500905af6d621f89e4e593a86f06` | 700 | 7 |
| 8 | `07726214329aab9da26fdcfc9458e5e1486fde1c5b6b486054287fb7bca123ab` | 800 | 8 |

The ninth transaction attempted reserve **900** and the unchanged PRE-RICH solvency projection therefore required **450,000** subunits (`500 × 900`), exceeding the fixture's 400,000. The transaction was rejected at ledger submission with a Plutus V3 script failure; `ninthTxHash=null`, the prior Issue-8 Pool UTxO remained present, and its physical fixture assets remained unchanged.

For this negative case, Yaci's evaluation endpoint returned an expected script-evaluation failure rather than a usable ExUnits result. The trace explicitly recorded reuse of the last successfully measured Issue budget (spend redeemer index 0: **876,500 memory / 306,944,714 steps**) to construct the transaction and let native-ledger submission remain authoritative. It rejects execution-budget failures as inconclusive. The log does not contain a detailed CEK trace identifying the exact failed predicate, so the 500× cause is supported by the controlled one-step state change and the configured invariant, not by an emitted predicate-level trace.

Evidence digest: `7c9a9d50b2ae2414635e12c219e88ccf41755ada549e480ef8b8e3a262ca20f5`.

### Qualification boundary

This closes a real local-Yaci/native-ledger positive sequence and solvency-boundary rejection for the **Aiken V3 B1 TicketIssued branch** with the Aiken V3 Prize script bound in the same fixture. It is not production MintPolicy admission, production Oracle/USDM/EEV, a complete Haskell/Aiken differential decision-and-state-effect matrix, target-network V3/cost-model qualification, or Preprod deployment approval. The MintPolicy in this trace is a native test-only fixture policy; the test does not qualify atomic-sale admission. No production script binding was changed.

The separate Haskell V2 trace is a parallel reference run, not a byte-for-byte identical transaction replay. Do not mark the five-action migration gate GREEN on this single action proof.


## Local Yaci TicketRevealed proof — paired Aiken V3 Prize + B1 Pool — 2026-12-20

The IMMORTAL Cardano Integration Lab [run #2951](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50627029828), on exact workflow commit [`f66c0cb`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/f66c0cb72966bb8a6955f0df1066562d3bd17454), reports step 35, **Execute paired Aiken V3 Prize + B1 Pool TicketRevealed on local Yaci**, completed with `success`.

The exact workflow path sets both `IMMORTAL_REVEAL_AIKEN_V3=1` and `IMMORTAL_B1_AIKEN_V3=1`. Its prerequisite steps also completed successfully on this run: isolated Aiken V3 build (25), Prize reference-script publication (26), isolated Prize V3 positive/negative ledger twins (27), native-ledger Reveal preflight (33), and the paired Prize V3 + Haskell V2 Pool reference trace (34).

The fixture correction on this commit makes the ticket commitment use the same `TICKET_NAME_HEX` value serialized in the Prize datum. This aligns the fixture with the Aiken Reveal validator's recomputation from `input.ticket_name`; it changes no validator rule or production parameter.

### Completed ledger evidence

The run completed successfully. Step 35 is not merely a build or preflight result: the paired Aiken V3 Prize + Aiken V3 B1 Pool transaction was submitted and accepted by local Yaci.

- Accepted transaction: `a7f177f3b107739adac0f121d930e5f73161c21d12112de5923bd2e2c026b981`.
- Consumed the fixture Prize and Pool inputs from bootstrap transaction `57f2c37e7d8e7e42add070172cb14ec5c3979b6fc15ede6deb660b1e816049d8`; produced the continuing Prize and Pool outputs.
- Recorded payout: **200** synthetic USDM subunits. The replay of the accepted transition was rejected.
- Serialized signed transaction: **1,251 bytes**, below the active 16,384-byte limit.
- Yaci-measured spending ExUnits: redeemer index 0 **2,286,712 memory / 495,604,237 steps**; redeemer index 1 **1,415,813 memory / 597,484,922 steps**.
- A wrong-secret negative twin was also submitted and rejected by the ledger; the positive and negative Aiken Reveal ledger gates both completed successfully.
- The fixture correction binds the commitment to the same `TICKET_NAME_HEX` serialized in the Prize datum. No validator semantics were changed.

The completed run uploaded evidence artifact [17367304641](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50627029828/artifacts/17367304641), SHA-256 `a090f3d33db314f42376fc3de343f8e396c482a39e8ab12b1b6ea130c43b8a63`. The sanitized packet contains 73 files and records 82 redactions.

### Other B1 actions qualified by the same run

- **TicketIssued:** step 39 succeeded with paired Aiken V3 Prize + B1 Pool scripts. The eight positive submissions were accepted; the ninth boundary transaction was rejected at ledger submission, preserving the previous Pool UTxO. See the preceding TicketIssued proof and the run's Aiken V3 evidence.
- **EXPIRE Pending:** accepted transaction `6f799c1b6d8d745c8601c13de4da5248cb6fdd529e4f97d8dd98a6535815201c`; signed CBOR **812 bytes**; replay rejected.
- **EXPIRE Revealed Loss:** accepted transaction `e50f4b686dec731d34a3796969b19920b78459dfc9bb0bccd9b9aeec60e5bde3`; signed CBOR **812 bytes**; replay rejected.
- **EXPIRE Revealed Win:** accepted transaction `94951787fc0b14ac8d5e168f80bdd1d2ee5fdc1ea7a613f4a3db9a6acd6e5591`; signed CBOR **812 bytes**; crystallized payout **100** synthetic USDM subunits; replay rejected.

For each EXPIRE trace, the log explicitly selected `aiken-v3` for both Prize and B1 Pool, used the matching Prize/Pool reference script hashes, measured both spending redeemers through Yaci, and submitted the signed transaction. These are synthetic local-devnet proofs, not production Oracle/USDM/EEV or Preprod qualification.

### Remaining action qualification — important backend distinction

| B1 action | Result from run #2951 | What is still required |
|---|---|---|
| FundTreasury | Haskell V2 B1 Pool ledger trace succeeded; tx `71d886350b7801de66cfff7d2253be3ea4e11c8fd6a7d9b55ad842bc873d9a36` | Repeat with Aiken V3 Prize + Aiken V3 B1 Pool entrypoint and Oracle-valued continuing Pool check |
| TicketClaimed | Hybrid Aiken V3 Prize + Haskell V2 B1 Pool Claim trace succeeded at step 47 | Repeat with Aiken V3 B1 Pool script selected, positive and adversarial ledger twins, and continuing Pool/Prize UTxO verification |

The current Aiken FundTreasury and Claim modules are transaction-context compositions in the isolated harness; their unit/context tests are not native-ledger qualification. The existing run's FundTreasury trace imports the canonical `buildScriptsFromLucid` path and does not select the Aiken B1 script. The Claim workflow comment explicitly identifies its path as hybrid: Aiken V3 Prize + Haskell V2 B1 Pool. Neither step can be counted as an Aiken B1 action PASS.

### Haskell V2 comparison blocker and independent SyncBeacon finding

The three optional Haskell V2 EXPIRE reference traces (steps 44–46) did not reach ledger submission. Their Haskell Prize reference-script publication transaction failed during Lucid construction: **16,540 bytes** against the unchanged **16,384-byte** limit; the parameterized script was reported as **16,443 bytes**. This is a pre-submission size/resource block, not a validator rejection and not evidence of a semantic mismatch. Keep these differential cases **BLOCKED**, not FAIL-semantic, until a size-feasible reference-script construction is available.

Separately, the run's SyncBeacon adversarial characterization completed 14 cases and reported two release-blocking properties: an unauthenticated BeaconReady-shaped Registry reference was accepted, and multiple matching Registry references were accepted. Evidence ID `4e5a1172797d1a424224741d9348029e05abc670dfcb0e4fa255193bea29ff4e`; `deploymentGateClosed=true`. This is a separate SyncBeacon/Registry security blocker, not a B1 Pool action qualification result. It must remain visible and must not be bypassed by the B1 migration work.

The Haskell V2 FundTreasury/Claim and EXPIRE results remain differential references only. The Aiken V3 candidate remains an isolated local-Yaci candidate: no Preprod deployment, production rebinding, or mainnet qualification is implied. The existing V3 carrier, canonical Haskell validators, Reveal semantics, economic constants, and 500× multiplier remain unchanged.

## Paired Aiken V3 FundTreasury and TicketClaimed — local Yaci qualification completed — 2026-12-20

### Exact-source integration evidence

The IMMORTAL Cardano Integration Lab [run #2956](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50633241518) completed with conclusion **success** on exact commit [`d229903`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/d229903059dda88e4384359766c80b5d567cd5ef). The job completed the Aiken V3 build, local-Yaci action traces, P2.8 context materialization/decoder/evidence gate, resource audit, JEV generation, evidence packet upload, and Notion ledger registration.

**FundTreasury — paired Aiken V3 Prize + B1 Pool (step 38): PASS.**

- Backend recorded in the evidence: `aiken-v3-prize+aiken-v3-b1-pool`; Plutus V3.
- Parameterized Prize hash: `3d907a9928c331e31727735df5d4ff0f7cfa428028661bbe3ed7f1a0`.
- Parameterized B1 Pool hash: `eabddcad9dcffe12183a9cd3d0bf6981f92a788a0f0997d64781d819`.
- Script sizes: Prize **12,584 bytes**; B1 Pool **13,295 bytes**.
- The Pool reference-script transaction `c277a4ab51b3e669cd78b66b0f651d4e7f7edacbd86879674e226d5ba556c82e` was published and hash-bound; exactly one verified Pool reference input was used by FundTreasury.
- The actual spending pointer was `spend` redeemer index **1** (not assumed to be index 0). Yaci measured **844,991 memory / 297,184,946 steps**; the 1% construction budget was **853,441 / 300,156,796**.
- Accepted FundTreasury transaction: `872996dd39d3f291f1448ddec0f9f3f4b161a10436760053a586fedc1e8e12ea`; bootstrap `f9e066e6b5e00e253c19c53c8e7c2f8b0495329622e247c7f6af72ed1bc51145`.
- The trace verified the Oracle reference, the continuing Pool UTxO and canonical fixture valuation: liquidity **272 → 432** synthetic USDM subunits. Evidence path: `audit/yaci-evidence/fund-treasury-oracle-valuation-aiken-v3-b1-pool.json`.

**TicketClaimed — paired Aiken V3 Prize + B1 Pool (step 48): PASS.**

- Backend recorded: `aiken-v3-prize+aiken-v3-b1-pool`, with the same exact Prize and Pool script hashes above.
- Accepted Claim transaction: `3b752e34f06953d3dfd1e9d6441116b62732e4c1d832e8b894768e758dc719a1`; bootstrap `c7dd640d79c9917586db10cffb32786d80c8744bfc872c7f109813386b81f635`.
- The positive transaction consumed the Prize, Pool and owner-ticket inputs; it produced continuing Prize and Pool outputs. The payout was **50,000 synthetic USDM subunits**, Row1 tier 5 / Row2 tier 0, and the owner retained one Ticket NFT.
- Five negative twins were rejected and transaction replay was rejected.
- Yaci measured the positive Claim spending redeemers at indices 1 and 2: **3,051,106 / 1,129,292,570** and **1,148,885 / 451,923,708** (memory / steps). The trace recorded **15 evaluator fallbacks** while constructing diagnostic/negative variants; the final positive and negative decisions remained subject to native-ledger submission. Preserve this as a resource/evaluator limitation rather than presenting it as clean evaluator-only coverage.
- This fixture starts from a synthetic Revealed state. It is not a production-issued ticket, production Oracle/USDM/EEV, or a full end-to-end issuance-to-claim witness.

### Five-action local-Yaci coverage

At run #2956, the current evidence set includes successful paired Aiken V3 Prize + B1 Pool ledger traces for all five B1 action constructors:

| B1 action | Run #2956 step | Result |
| --- | ---: | --- |
| TicketIssued | 40 | PASS — eight positive issues accepted; ninth 500× boundary case rejected by ledger |
| TicketRevealed | 35 | PASS |
| TicketClaimed | 48 | PASS |
| FundTreasury | 38 | PASS |
| TicketExpired — Pending | 41 | PASS |
| TicketExpired — Revealed Loss | 42 | PASS |
| TicketExpired — Revealed Win | 43 | PASS |

This is **five-action branch coverage with both EXPIRE lifecycle cases** on the ephemeral local Yaci ledger. It does not yet mean a full Haskell/Aiken differential decision-and-state-effect matrix, production MintPolicy atomic-sale admission, production USDM/EEV, target-network cost-model qualification, or Preprod/mainnet deployment approval.

### Remaining Haskell V2 differential blocker

The three Haskell V2 EXPIRE comparison steps (45–47) are `continue-on-error`; their actual JEV outcomes are `failure`, despite the overall Cardano lab job being green. The logs show the Haskell Prize reference-script publication transaction failed during Lucid construction at **16,540 bytes** against the unchanged **16,384-byte** limit; the parameterized script is **16,443 bytes**. The traces did not reach transaction submission. This is a pre-submission size/resource block, not a validator semantic rejection. Keep all three Haskell V2 differential cases **BLOCKED** until a size-feasible reference-script strategy is established.

### Independent SyncBeacon release blocker

The SyncBeacon characterization completed 14 cases (harness itself succeeded), but two negative security properties remain accepted:

- An unauthenticated BeaconReady-shaped Registry reference was accepted (`fakeReadyAccepted=true`).
- Multiple matching Registry references were accepted (`multipleRegistryReferencesAccepted=true`).

Evidence ID: `4ed4345cc650eaf2e447f5198db3d300211eb3a625a8b2fa5e53d5be545cbb5b`; `deploymentGateClosed=true`. This is a separate SyncBeacon/Registry release blocker. The B1 five-action success does not resolve or override it.

### Evidence packet and qualification boundary

The lab uploaded artifact [17370137600](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50633241518/artifacts/17370137600), SHA-256 `09dcf7a60f19b2dbd1b79d0ad6bc39ba6ac3f06c454ad6dcad1f82958edc2d39`. JEV registry generation, P2.8 evidence gate, artifact upload, and Notion evidence registration all succeeded.

**Status:** all five Aiken V3 B1 action branches have local-Yaci transaction evidence, including paired FundTreasury and TicketClaimed. The migration is **not GREEN for production adoption**: Haskell V2 EXPIRE differential references remain blocked by transaction size; comprehensive Haskell/Aiken differential equivalence and production MintPolicy/Oracle/USDM/EEV remain open; the independent SyncBeacon deployment gate remains closed. No merge to `main`, Preprod/mainnet deployment, production rebinding, change to the canonical Haskell validators, change to the existing V3 carrier, or change to Reveal semantics, economic constants or the 500× multiplier is authorized by this evidence.

## SyncBeacon V3 uniqueness hardening follow-up — 2026-12-20 (Yaci retest complete)

Commit [`9789b2a`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/9789b2a9147a4dd89ab7bff3b3f4ea46933064c6) changes the isolated Aiken V3 SyncBeacon reader from first-match selection to exact singleton selection: all reference inputs matching the configured Registry script credential are filtered, and only exactly one match is accepted.

Commit [`4d4a896`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/4d4a89623894d4742ab48375e00b5066783a245d) adds six direct tests covering one matching reference, missing reference, two identical references, both orders of good/conflicting references, and wrong script credential. Exact-source Aiken B1 Claim Slice [run #76](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525107) succeeded: **254 checks, 0 errors, 4 warnings**, and the Plutus V3 blueprint built.

### Exact-source local-Yaci adversarial result

Cardano Integration Lab [run #2958](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525096) completed successfully on exact candidate source commit `4d4a89623894d4742ab48375e00b5066783a245d`. Step 44 completed its 14-case SyncBeacon characterization. Evidence ID: `e76d8105c94302e5b17e42a7b609feb23674addd11ac657ad62f568d106272f3`.

| Property | Observed result |
|---|---|
| `multipleRegistryReferencesAccepted` | `false` |
| `invalidRegistryReferenceAccepted` | `false` |
| `duplicateStructureAccepted` | `false` |
| `immutableMutationAccepted` | `false` |
| `valueMutationAccepted` | `false` |
| `fakeReadyAccepted` | `true` |
| `deploymentGateClosed` | `true` |

The Aiken candidate's multiple-reference ambiguity is now confirmed closed on the ephemeral local Yaci ledger. The fake-Ready finding remains confirmed and independently release-blocking. This is not Preprod/Mainnet qualification and does not authenticate B1 external observations.

### Cross-implementation and Registry lifecycle status

The canonical Haskell V2 `plutus/PrizeValidator.hs::readRegistry` and `plutus/MintPolicy.hs::readRegistry` remain first-match readers; no Haskell/Aiken parity claim is made. The seven-field `BeaconRegistryDatum` has no authenticated Factory/round identity. `src/createRound.ts` continues to accept caller-supplied `BeaconTarget` and `relayerPkh` and creates Pending via ordinary `payToContract`.

The current Haskell `BeaconRegistry.hs` also lacks two transition guards documented by existing CEK characterization: it accepts `brRound /= btRound(brTarget)` and a continuing-output Value delta. These are not changed here; any lifecycle correction requires a separately reviewed compatibility/resource plan, especially given the Haskell V2 16,384-byte transaction ceiling.

The Factory STT remains a non-normative identity/uniqueness candidate, not implemented. Its use cannot bypass the open governance-to-ledger trust root (G1) or the deterministic authenticated complete BeaconTarget rule (G2). Haskell V2 resource feasibility and safe handling of any legacy live tickets also remain open.

**Status:** Aiken V3 cardinality — source, unit/context and local-Yaci PASS; fake-Ready Registry provenance — FAIL / P0; Haskell V2/MintPolicy first-match behavior — unresolved; Factory identity/bootstrap — design only; G1/G2 — BLOCKED. No source validator, datum/redeemer ABI, V3 carrier, Reveal semantics, economic constant, 500× rule, production binding or `main` change is included.


## G2 target-origin source triangulation — 2026-12-20

The Issue #49 readiness audit now traces the unresolved target-authentication gap to exact source behavior:
- `src/mint.ts` accepts caller-provided `networkId`, `roundId`, `mainchainRef`, and `gameVersion`; its default `mainchainRef` is the synthetic UTF-8 string `pre-rich-round-${roundId}`.
- `src/createRound.ts` accepts a caller-supplied full `BeaconTarget` and creates Pending using ordinary `payToContract`; no authenticated Factory/genesis/governance input is checked there.
- `src/registryFlow.ts` checks `GameRoundCommitment` off-chain, while its own comments confirm the canonical seven-field Registry datum does not store/authenticate that commitment.
- `BeaconRegistry.hs` derives the beacon and preserves the supplied target during RegistryPublish. This proves deterministic transition integrity under the designated publisher, not that the target was canonical when Pending was created.

Therefore G2 is specifically **BLOCKED on authenticated target origin/provenance**, not on the encoding/hash primitive. No mainchain schedule, round mapping, selector, time rule, or proof source is selected. B1 publisher authorization remains distinct from target selection; B3/B4 are not silently introduced as fallback.

Full source-level triangulation and exact blob identifiers are recorded in [Issue #49 Factory Readiness audit](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/COORDINATION/AGENT-B-ISSUE49-TRUSTLESS-FACTORY-READINESS-2026-11-08.md). No source, ABI, V3 carrier, Reveal, economics, 500×, deployment, or `main` changes.


## G2 triangulation — authoritative source check completed (2026-12-20)

The companion Issue #49 readiness audit cross-checked the PRE-RICH Constitution, the B3 canonicality specification, application/deployment config, current mint/create-round source, and Materios storage/proof research.

**Result:** no existing production-authoritative mapping was identified for `roundId -> checkpointRef/mainchainRef`.

- Constitution Articles 1–4 prohibit backend, relayer, API/provider or human from becoming economic canonicality authority; economic conditions must be validator-verifiable and/or bound to authenticated on-chain state. B1 is not B3.
- B3 canonicality specification already requires immutable `checkpointRef=f(roundId)` before ticket commitments, but expressly leaves the exact deterministic function and its Materios genesis, checkpoint/finality, timeout and stale rules to be specified.
- Materios `orinq-receipts::Anchors` storage schema and raw storage key are known; `submit_anchor` accepts caller-provided `anchor_id`. The SDK's `SHA256(rootHash || manifestHash)` is only an observed producer convention, not adopted PRE-RICH canonical binding. Storage inclusion at a chosen key does not authenticate its semantic relation to the round.
- Browser/deployment `src/config.ts` has ordinary env config, not authenticated adopted governance state for target resolution. `src/mint.ts`/ `src/createRound.ts` still permit caller-provided target and synthetic default; `relayer/beaconProvider.js` obtains the B1 observation from a configurable Materios API.

**Disposition:** G2 remains BLOCKED on a normative/adopted target-selection rule plus its authenticated ledger representation/proof. No schedule, checkpoint selector, stale/timeout policy, SDK convention, or provider fallback is invented. Details and source identifiers are in [Issue #49 Factory Readiness](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/COORDINATION/AGENT-B-ISSUE49-TRUSTLESS-FACTORY-READINESS-2026-11-08.md). No source/ABI, V3 carrier, Reveal, economics, 500×, deployment, or `main` changes.


## G1 governance-to-ledger source triangulation — 2026-12-20

Cross-check of canonical GovernanceEventSchema, replay, SHA-256 commitment, authorization, ruleset registry, canonicalization witness and root normative Constitution confirms: governance replay/hash semantics exist; the missing piece is authenticated Cardano authority and state binding.

The current Haskell event actor-class mapping does not authenticate Cardano credentials. Evidence references are structurally nonempty, not authenticated/resolved. Canonical replay/ruleset/canonicalization remain a Haskell state projection, with no Factory-consumable on-chain adopted PRE-RICH configuration carrier identified. Deterministic replay/commitment does not prove source PRE snapshot completeness, credential-to-entity binding, actor authenticity or canonical ledger publication.

**Disposition: G1 BLOCKED** pending normative specification and evidence for the governance-to-ledger authority bridge and adopted config representation. No mapping, datum, key/committee, credential witness or bridge was guessed. Details recorded in Issue #49 Factory Readiness audit [commit](https://github.com/LiberoNuvola/Immortal-Protocol/commit/43c0e16a900710188f5e7fb8358b59ee914db592). This is documentation-only; no V3/Reveal/economics/500×/main changes.


## Reusable authority-mechanism audit — 2026-12-20

Reviewed Genesis regime carrier / one-shot mint pattern, protocol declaration layer, Cardano Adapter boundary, GameRoundCommitment, Registry datum and GOV-30 authority-role draft as possible existing mechanisms for Issue #49.

Findings:
- Genesis one-shot token is an identity pattern, but its own source correction says it is only one-shot-per-caller-supplied seed, not globally canonical; carrier identity and source fields are datum-supplied and first-Issue consumer does not bind it. Global authority remains OPEN.
- Protocol Declaration Layer is explicitly non-normative observability and cannot create/approve transitions.
- Adapter is responsible for evidence transport/realization/observation, not economic authority.
- GameRoundCommitment gives domain-separated integrity binding for gameId/roundId/configHash/version; does not authenticate Materios target origin and is not stored/authenticated by the canonical seven-field Registry datum.
- GOV-30 is a discussion draft, non-normative and no implementation authority; its role separation is vocabulary only.

**Conclusion:** existing mechanics may inform a future design, but no already-qualified composition closes G1/G2. G1 governance-to-ledger and G2 canonical target derivation remain BLOCKED pending normative predicates and authenticated ledger bindings. No authority/key/committee, datum, target mapping or deployment invented.


## Governance contract vs Plutus boundary — 2026-12-20

A source-level comparison of `GOVERNANCE_IMPLEMENTATION_CONTRACT_PHASE2.md`, GOV-27/28/21/22/23, the Haskell governance/replay modules and the Plutus tree/tests finds that the frozen governance semantics are implemented as an off-chain Haskell state machine/replay slice, not as an evidenced Cardano governance validator/carrier.

GOV-27's EvidenceRef gate is structural (nonempty reference), explicitly not evidence authenticity/existence or actor identity authentication. Haskell replay commitments and event actor-class authorization do not by themselves authenticate the actor or ledger snapshot. `plutus/test/GovernanceTest.hs` exercises Haskell `Governance`; it is not an on-chain validator test.

No governance-specific Plutus validator or adopted PRE-RICH config carrier was found in the current Plutus source/export tree. Thus Factory has no evidenced on-chain checks for source snapshot completeness, PRE credential mapping, vote actor authentication, finalized/adopted/conformant/canonicalized proposal state, exact adopted config digest/version, or consumption of the canonical config carrier.

**Minimum normative gap:** an explicit relation between canonical governance replay/evidence, a precise adopted application-config digest/version, and a ledger carrier that Factory consumes; with a defined cryptographic checking boundary and fail-closed behavior for absent/stale/conflicting/revoked authority. This is gap identification only, not a proposed key, committee, credential system, datum schema, validator or interface.

G1 remains BLOCKED; G2 separately remains BLOCKED for round-to-checkpoint/target derivation and Materios source/finality authentication. No source, ABI, economic constants, V3, Reveal, 500× or deployment changed.


## PRE snapshot boundary and voter credential gap — 2026-12-20

Focused review of the Phase 2 governance contract and Haskell snapshot/authorization source confirms that frozen voting arithmetic is not a source-authentic snapshot mechanism. The Haskell `Snapshot` is a timestamp plus caller-supplied EntityId/weight pairs; validation checks positivity and uniqueness only. It carries no exact Cardano slot/block boundary, PRE policy/asset identity, completeness/conservation proof, or EntityId-to-credential mapping. Votes/delegations use EntityIds; actor-class authorization does not verify Cardano credentials/signatures. Evidence refs are structurally nonempty only.

**G1 BLOCKED:** the normative gap is the specification of an exact voting-start ledger boundary, complete/authentic PRE distribution proof, canonical entity/credential mapping, voter/delegate credential witness validation, and a stated cryptographic-vs-observation boundary with fail-closed handling. No snapshot technology, key/committee, custody/transfer regime, datum or validator has been selected. PRE reward/staking rules remain separate from governance.

This narrows G1 without changing frozen linear PRE vote semantics. G2 remains separately blocked on canonical round/checkpoint target derivation and Materios source/finality authentication. Documentation-only; no source, ABI, economics, V3, Reveal, 500×, deployment or `main` changes.


## M1 PRE index prototype inventory — 2026-12-20

Correcting the earlier “no PRE snapshot indexer code” inventory: the branch contains a test-only reducer/index and Ogmios v7 adapter, WAL/journal, dual-loopback-replica exact-byte conformance runner, WholeUTxO bootstrap, and Kupo differential parity modules/tests under `audit/cardano-integration/`. These implement deterministic extraction and replay harness functionality, not ledger authority. The WholeUTxO bootstrap labels its output candidate-only and authority-not-established; node/network/genesis authentication and source response completeness are not established. Dual loopback endpoint/node labels do not prove independent SPO signer operators. Kupo parity depends on externally fixed checkpoint and index completeness. No executed test evidence is being asserted in this checkpoint, no custom Mithril PRE signer module/certificate deployment or Plutus verifier was identified, and production governance EntityId-to-Cardano credential mapping remains unresolved.

**Status:** prototype code exists; M1 live qualification and G1 trustless authority remain blocked. Next bounded evidence target is live fixed-point execution with independent replicas plus reference parity and rollback/fork tests; signer independence, custom Mithril certification and on-chain verification are distinct later gates. No GOV rule, credential scheme, validator, ABI, Factory behavior, V3, Reveal, economics, 500× or `main` changed.


## M1-A CI versus live qualification boundary — 2026-12-20

The existing `.github/workflows/m1-a-pre-snapshot-tests.yml` is configured for Node 22 unit/integration tests (reducer, Ogmios adapter, WAL, replicas and Kupo parity) plus module syntax checks. It does not provision actual Cardano nodes/Kupo/Mithril or establish trusted network/genesis/fixed-point authority. Its push trigger has a path filter and supports manual dispatch. No PASS is asserted here because it has not been run during this audit. The separate Flux Point DoD Pilot workflow run in progress at the prior checkpoint is not M1-A evidence.

Qualification sequence remains: exact-SHA M1-A CI pass → separately provisioned live two-node fixed-point run → independently frozen Kupo/reference parity and rollback/fork adversarial cases → separate Mithril signer independence/custom module and on-chain verification gates. Authority/G1 remains BLOCKED.
