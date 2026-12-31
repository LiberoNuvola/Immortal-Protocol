# B1 Direct-USDM V2 — Technical Implementation Handoff

**Date:** 2026-12-31  
**Parent scope:** Issue #74  
**Migration/artifact dependency:** Issue #75  
**Normative decision source:** Issue #74 project-owner ratification comment [#8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774)  
**Status:** SCOPED HANDOFF — ISOLATED CANDIDATE BRANCH; NO SHARED-BRANCH, CI, FACTORY-MIRROR OR DEPLOYMENT AUTHORITY

This handoff converts the ratified D7–D9 decisions into a technical task. It authorizes only the isolated Haskell/Plutus candidate work listed below. It does not authorize factory mirror replacement, an active Pool migration, CI/workflow dispatch, a PR merge, Preprod activity or ledger mutation.

## 1. Exact task identity and branch

- Repository: `LiberoNuvola/Immortal-Protocol`
- Primary owner: Agent A / project owner — economic/profile requirements and migration consequences.
- Technical implementer: Agent B — Plutus/validator implementation and compiled CEK conformance.
- Parent issue: [#74 — B1 Direct-USDM FundTreasury / Claim](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74)
- Required coordination: [#75 — B1 factory/deployment reconciliation](https://github.com/LiberoNuvola/Immortal-Protocol/issues/75)
- Exact starting SHA: `fa6bc29a230cd84027c1163f75996adbb066f0eb`.
- The shared `work/immortal-green-closure` ref was compared with that SHA immediately before branch creation: **IDENTICAL, 0 ahead / 0 behind**.
- Isolated implementation branch created from that exact SHA: `work/b1-direct-usdm-v2-implementation-20261231`.
- The new branch was re-compared with its source SHA after creation: **IDENTICAL, 0 ahead / 0 behind**; no source file has yet been changed on it.
- The earlier test-only branch `test/b1-claim-direct-cek-differential-20261231` is not the base and its authorization is not reused.

**Write discipline for this window:** Agent A will remain read-only on the Agent B Haskell allowlist below for the duration of this isolated task window. Agent B must write only to the exact allowlist and only on the new isolated branch. The window ends with the first reviewable evidence package or immediately on any scope-expansion request. Do not push this work to `work/immortal-green-closure`.

## 2. Ratified requirements to implement

### D7 — Direct-USDM V2

Approved by the project owner:

- Network: Cardano Preprod only.
- Asset policy ID: `e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9`.
- Asset name hex: `0014df10745553444d`.
- Full unit: `e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c90014df10745553444d`.
- Scale: 1,000,000 atomic units per token; 100 protocol sub-units per token; therefore 10,000 atomic units per protocol sub-unit.
- For quantity `q`, require `q >= 0` and `q mod 10,000 == 0`; derive `DirectEEV = q / 10,000`. A non-zero remainder rejects fail-closed.
- V2 is explicitly versioned and supersedes V1 FLOOR only for the new B1 Direct-USDM profile. V1 remains identifiable for historical/legacy interpretation.
- Direct EEV reads only the exact approved asset quantity physically present in the relevant Pool Value. ADA, the Pool singleton, arbitrary Oracle-priced assets and ticker/name lookalikes cannot increase Direct EEV.
- The direct asset identity must be bound by the validator's versioned profile/parameterization. It must not be caller-selected via redeemer, mutable datum field or Oracle quote.
- Keep the B1 Pool singleton identity and the Direct-USDM asset identity as separate parameters; do not conflate them.

This is not Mainnet asset approval, issuer redemption, market-price qualification or USD/USDM parity. Issue #37 Option B and first-Issue admission remain separate and blocked.

### D8 — versioned datum semantics

Approved by the project owner:

- Preserve the current legacy datum representation and its Oracle-valued meaning as legacy.
- Introduce an explicitly identifiable Direct-USDM V2 datum representation/profile. Do not reinterpret legacy datum bytes as V2.
- New V2 datum liquidity must equal the exact Direct EEV derived from the corresponding physical Pool Value.
- Legacy decoding and legacy interpretation must remain explicit and testable.
- Any future migration must be deterministic, verifiable, atomic and rights-preserving; it must not erase, reduce or substitute accrued rights, liabilities or obligations.
- This ratifies semantic requirements, not a particular Haskell constructor layout or CBOR field ordering. Agent B must document the proposed encoding and all consumer effects before relying on it.

**Migration is not part of this implementation write window.** Issue #75's proven script-identity divergence must first be reconciled with a rights-preserving migration plan. No old Pool UTxO is to be spent or migrated by this task.

### D9 — canonical Claim recipient

Approved by the project owner:

- Canonical claimant address: exact enterprise address `Address (PubKeyCredential owner) Nothing`.
- PrizeValidator and B1 must apply the same address predicate and the same complete-Value aggregation semantics.
- Outputs sharing the payment credential but using a different staking credential are not automatically part of the recipient domain.
- The implementation must prove that claimant-funded change is not mistaken for prize settlement and that the frozen payout is satisfied exactly.
- This does not require physical tUSDM payout; settlement medium remains separate.

The source-level helper mismatch is confirmed in the base code: PrizeValidator's `rawClaimantValue` aggregates gross outputs at the exact enterprise address, while B1's `payoutPaidUsdm` looks for one individual output by payment credential. Gross output aggregation alone is **not** enough to prove that claimant-funded change is excluded. Agent B must first specify and test the net-recipient/change rule.

**Candidate computation to analyze, not silently assume:** aggregate Values of inputs and outputs at the exact canonical enterprise address, then derive the positive net Value received by that address per asset before valuation. The implementation must show how negative/non-positive asset deltas, fees, ticket-NFT return/change, multiple same-address inputs/outputs, and Oracle valuation are handled. If this candidate cannot satisfy the frozen-payout rule for valid Claim contexts, stop and return the counterexample rather than weakening D9.

## 3. Agent B — exact Haskell/Plutus write allowlist

Only these paths are authorized on the new isolated branch:

1. `plutus/Types.hs` — preserve the legacy datum encoding; propose and implement the explicit V2 representation/version discriminator after documenting the encoding.
2. `plutus/B1LegacyAdapter.hs` — add the V2 projection from represented datum fields into the existing universal economic-state interface; preserve the legacy adapter path.
3. `plutus/B1PrizePool.hs` — bind the exact Direct tUSDM identity in the compiled factory parameters; derive Direct EEV from physical input/output Pool Values; enforce FundTreasury and Claim rules against V2 state.
4. `plutus/PrizeValidator.hs` — apply the D9 canonical enterprise recipient and complete-Value/net-change rule consistently with B1.
5. `plutus/MintPolicy.hs` — update only the decoder/consumer path if required by the explicit datum-version design and the existing B1 identity dependency. Do not change ticket-mint economics or serial rules.
6. New `plutus/test/B1DirectUsdmV2TransitionTest.hs` — D7 conversion boundaries, exact asset identity, physical-value/datum binding, FundTreasury positive/negative cases, Claim Direct-EEV / ProtectedCapital boundary cases.
7. New `plutus/test/B1ClaimRecipientAggregationTest.hs` — shared-`TxInfo` differential cases for PrizeValidator and B1, including same-enterprise split outputs, claimant-funded change, same-payment-credential/different-staking-address outputs, underpayment and exact-payout controls.
8. `plutus/pre-rich-plutus.cabal` — register the two new focused test suites; do not remove or repurpose existing test suites.

Existing `plutus/test/B1DirectUsdmTransitionCharacterizationTest.hs`, `plutus/test/B1LegacyAdapterTest.hs`, `plutus/test/MintPolicyB1ValuePreservationTest.hs` and `plutus/test/B1RevealHeadroomTest.hs` are read-only baselines unless a later explicit path amendment is recorded. Reuse their evidence and add dedicated V2 tests rather than overwriting the previous characterization history.

### Agent A-owned follow-up — not in Agent B's allowlist

After Agent B publishes the final Haskell factory parameter order and datum contract, Agent A may prepare a separate, sequential application-builder task for:

- `src/loadValidator.ts` — supply the exact Direct asset parameters in the matching order and keep the Pool singleton parameters distinct.

This path is deliberately excluded from Agent B's allowlist. Do not change it until the exact Plutus ABI is reviewed and the separate Agent A path window is recorded. If additional TS constants or application files prove necessary, stop and add those exact paths through a new handoff; no broad `src/**` permission is implied.

## 4. Mandatory technical invariants

### Direct value and accounting

- Input datum Direct EEV must equal the exact approved-asset quantity in the consumed Pool Value converted by V2.
- Continuing datum Direct EEV must equal the exact approved-asset quantity in the continuing Pool Value converted by V2.
- FundTreasury success requires a strict increase in Direct EEV; ADA/foreign Oracle assets cannot substitute for it.
- Non-representable atomic quantities reject at every relevant input/output boundary.
- No Oracle valuation, floor, rounding or unrelated asset may inflate Direct EEV.
- Retain the liability-first accounting semantics and current 500× application parameter; do not edit the universal economic kernel.

### Claim margin

For a Claim represented as an R1/QNE margin-preserving candidate, use Agent A's already confirmed condition:

`DeltaDirectEEV >= DeltaProtectedCapital`.

Use the complete actual delta of the represented ProtectedCapital projection. The shortcut `DeltaDirectEEV >= -Y` is valid only when extinguishing liability `Y` is the sole ProtectedCapital change and every other protected component is invariant. Do not hand-sum only pending liabilities or silently assume unrepresented external `H` is zero. Do not claim deployment-wide ProtectedCapital completeness that the consumed state does not establish.

Erosive and one-sub-unit-breach Claim vectors must reject; the exact `DeltaMargin = 0` boundary must be exercised. The current CEK characterization accepts the erosive and one-sub-unit-breach vectors, so preserving those acceptances is not a valid completion.

### Recipient equality

- Both compiled validators must use the same exact enterprise recipient identity, aggregation domain, positive net receipt/change semantics and valuation input.
- Use identical shared `TxInfo` contexts for the differential CEK cases.
- The test must show that a second output at a base/staking address with the same payment credential is excluded.
- The test must show that claimant-funded change returning to the canonical enterprise address does not get counted as an additional prize payment.
- A green characterization assertion is not proof of ledger validity or exploitability.

### Legacy and version safety

- V1 and V2 datum representations must remain distinguishable.
- A legacy Oracle-valued datum must not pass a V2 Direct profile simply because its integer happens to match an observed Direct EEV.
- Do not add a migration redeemer/action or claim a migration path is deployable in this task. Report technical migration feasibility and blockers separately.

## 5. Test and evidence plan

On the exact final branch SHA, Agent B must record:

1. Compilation of the Plutus library and each new test suite.
2. Existing focused regression suites:
   - `b1-direct-usdm-transition-characterization-tests`
   - `legacy-adapter-tests`
   - `mint-policy-b1-value-preservation-tests`
   - `b1-reveal-headroom-tests`
3. New V2 exact-asset tests:
   - `q = 0, 9,999, 10,000, 10,001`, repeated exact multiples and large values;
   - approved policy/name accepted; different policy, different name, ticker lookalike and arbitrary quoted token excluded;
   - exact input/output Pool quantity ↔ datum equality;
   - ADA/foreign-asset gain with Direct-token loss cannot fund a successful FundTreasury;
   - input and output non-representable quantity fail closed.
4. Claim margin vectors:
   - margin-neutral positive control;
   - erosive negative vector;
   - exact boundary;
   - one sub-unit beyond;
   - non-zero unresolved reserve and locked-Jackpot cases where represented fields change;
   - explicit stop if a protected component cannot be derived from the consumed state.
5. D9 differential vectors:
   - one exact enterprise payout output;
   - multiple enterprise outputs whose aggregate is exact;
   - claimant-funded change returning to the enterprise address;
   - same payment credential but different staking credential;
   - split payout/change outputs;
   - insufficient, over-counted and malformed recipient cases.
6. Retain compiler version, exact factory source SHA, datum/redeemer/context identifiers, CEK budget/result, script CBOR size and test log/artifact digests.

**Evidence classification:** these are E1/E2 compiled-source/CEK results. They are not Yaci/local-ledger validity, Preprod observation, USD/USDM qualification, deployment approval or R1/Kc certification.

## 6. Issue #75 — newly verified dependency and blocking result

The last Issue #75 narrative update was stale about the parameterized topology result. The latest exact-head PR #73 run now provides:

- Genesis/export [#52884544449](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52884544449), source HEAD `a0da59d92d624357c544521e733ff12c826f24d4`: factory export succeeded; historical topology comparison succeeded; factory parity validation failed.
- Evidence artifact [18297956955](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52884544449/artifacts/18297956955), `pre-genesis-genesis-cardano-evidence`.
- Haskell Semantic Conformance [#52884544511](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52884544511) on the same exact source SHA: PASS.
- No envelope-validation errors, but byte-for-byte mismatches remain for **PrizeValidator, B1PrizePool and MintPolicy**. Treasury, CounterValidator and BeaconRegistry matched.
- The archived historical baseline was reproduced. The freshly generated parameterized identities do **not** match the historical Preprod snapshot:
  - PrizeValidator hash: historical `93ec2ed27121c8b0b54bf1804b29d46cd71148c54128e8e68f7cffb2`; fresh `01259db524f046ff3ad0f9ae63f874ae57a5422a7ace8af5e183fb52`.
  - B1 Pool hash: historical `ee3e164b3cb7a7bc8adfd6e8bdf82af9ec4a8be132ef7c4fc9941f51`; fresh `ce1054f0db00464b0ff9c53a5fa00d0846db2e2d7d2f86cdcf0ba264`.
  - Ticket/MintPolicy ID: historical `ca8ef9a7e51e65da526ad4392f8b1919532368c656c7571107a06e71`; fresh `7e6c95fda8309ad0583f0541d7211c8eb85164c1275e3893ce279e14`.
  - Historical Pool address: `addr_test1wrhru9jt8jm600y2mltw300c9tu7cj5tuyew7lz0ex2p75gja592e`; fresh derived candidate address differs.
- The archived Preprod snapshot is dated 2026-12-26. This is read-only historical re-derivation, **not** a fresh current-chain query and not evidence that the old UTxO is still unspent.
- Generated factory sizes, parameterized script bytes and transaction CBOR are different measurements. The Cardano 16,384-byte limit applies to the complete transaction, not to an individual factory/script byte count.

**Classification:** `HISTORICAL_PARAMETERIZED_IDENTITIES_CHANGE_MIGRATION_REVIEW_REQUIRED`. Treat Issue #75 as a hard dependency before any factory mirror replacement or activation. D8's new V2 profile will change the ABI and likely change the B1/Prize/Mint topology again; compute that candidate only from the exact final V2 source/parameter contract.

## 7. Explicit non-authorization and stop conditions

This handoff does **not** authorize:

- writes to `work/immortal-green-closure` or any other shared branch;
- Agent B writes outside the eight exact Haskell allowlisted paths;
- Agent A writes to `src/loadValidator.ts` before its separate sequential path window;
- changes to `IMMORTAL/kernel/UniversalEconomicKernel.hs`, V3, Ω, governance, the 500× bound, payout ladder, TicketIssued, Reveal or expiry policy;
- changes to `plutus/export/Export.hs`, workflow definitions, Genesis/Yaci scripts, factory mirrors or deployment manifests;
- updates to `plutus/out/*.plutus.json` or `src/plutusScripts/*.plutus.json`;
- CI/workflow dispatch, artifact publication, PR creation/merge, deployment, reference-script publication, wallet action, signing, transaction submission, Pool migration or ledger mutation.

Stop and return a design/evidence report if:
- D8 cannot distinguish legacy and V2 encodings without reinterpreting historical data;
- a rights-preserving migration path cannot be shown under U1–U8;
- D9 cannot be enforced without counting claimant-funded change or without rejecting valid canonical Claim contexts;
- full represented ProtectedCapital cannot be derived from the consumed V2 state;
- any new file/path outside the allowlist is required;
- the candidate would need to modify V3, the universal kernel, Reveal, TicketIssued, or shared workflows.

## 8. Completion package

The first Agent B delivery must contain:

1. Exact ending SHA and changed-path list.
2. The V2 datum encoding/ABI proposal and a consumer matrix (B1, PrizeValidator, MintPolicy, adapter, frontend loader).
3. D7/D9 transition predicate definitions and counterexample/positive-control results.
4. The exact CEK evidence and budget/artifact digests.
5. A separate Issue #75 migration feasibility note: old deployed script/UTxO spending path, new candidate identities, rights-preservation map and U1–U8 status.
6. Explicit unresolved issues and a proposed next owner.

This delivery ends the write window. Any migration implementation, factory synchronization, Agent A frontend loader changes, Yaci/local-ledger evidence or deployment work requires a separate follow-on handoff with its own exact SHA, path allowlist and stop conditions.


## 9. Agent A read-only design review — consumer and D9 source-attribution gate

The detailed read-only technical analysis is now recorded in [B1 Direct-USDM V2 Datum and Claim Technical Design Review](B1-DIRECT-USDM-V2-DATUM-AND-CLAIM-DESIGN-REVIEW-2026-12-31.md). It does not expand the Agent B path allowlist.

Two additional findings are binding stop/coordination notes for this handoff:

1. **D9 source attribution is not yet fully specified.** The owner has ratified the exact enterprise recipient and full-Value aggregation, and required that claimant-funded change not be misclassified as payout. Gross enterprise outputs, or subtracting only inputs already at the enterprise address, do not prove this when the claimant spends an input at a different staking address and routes its value to the enterprise address. Agent B may characterize candidate algorithms inside the existing Haskell allowlist, but must not mark D9 complete or silently impose a stricter wallet/transaction-shape rule. Return the smallest counterexample and stop for a scoped owner decision if claimant-funded source attribution cannot be proven without changing valid canonical Claim behavior.
2. **Application/relayer consumers are confirmed but out of Agent B's allowlist.** At the base SHA, `src/gameFlow.ts` and `src/mint.ts` parse eight fields without preserving the datum constructor tag; their generic datum serializer emits constructor 0. `relayer/preprodIssueObservation.js` also assumes an eight-field legacy datum and accepts a caller-supplied Pool valuation. A future Agent A sequential task must update these exact readers/builders, plus `src/loadValidator.ts`, only after the final Plutus tag/ABI order is frozen. Agent B must not edit these paths under this handoff.

The decision register and old drafts have been reconciled to the project-owner D7–D9 ratification [Issue #74 comment #8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774). This does not close R1/Kc/Ω, Issue #37, Issue #75, U1–U8, or migration/deployment gates.
