# B1 Direct-USDM V2 — Datum and Claim Technical Design Review

**Date:** 2026-12-31  
**Status:** Agent A read-only technical design / implementation guidance; D7–D9 semantics ratified, technical details non-normative, claimant-input source attribution unresolved.  
**Source baseline:** `fa6bc29a230cd84027c1163f75996adbb066f0eb` (the isolated Agent B implementation branch and shared work branch were verified identical to this SHA before the handoff).  
**Owner decisions:** [Issue #74 ratification comment #8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774).  
**Implementation handoff:** [Issue #74 Agent A → Agent B comment #8253532626](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253532626).  
**Artifact/migration dependency:** [Issue #75](https://github.com/LiberoNuvola/Immortal-Protocol/issues/75).

This review does not write to Agent B's Haskell allowlist and does not authorize any additional implementation path, CI run, factory export/mirror update, deployment, migration or ledger action.

## 1. Executive recommendation

Treat the new work as two independent accounting domains:

1. **Pool Direct EEV (D7):** derive only from the exact approved Preprod tUSDM quantity physically present in the B1 Pool Value. It is not Oracle-valued and must be bound to the consumed and continuing Pool Value.
2. **Claimant settlement (D9):** determine whether the exact canonical enterprise recipient received the frozen payout, using the separately qualified settlement valuation path. This can use an Oracle-quoted non-tUSDM asset; D9 does not require physical tUSDM to reach the claimant.

For Claim, preserve the owner-approved margin condition:

`DeltaDirectEEV >= DeltaProtectedCapital`.

Do **not** replace this with the equality `DeltaDirectEEV == -claimedAmount`. A Claim that leaves the Pool's tUSDM quantity unchanged has `DeltaDirectEEV = 0`; if the only protected-capital change is extinguishing the liability `Y`, then `DeltaProtectedCapital = -Y`, so the margin improves by `Y`. This is permitted by the approved non-erosion criterion and is consistent with no mandatory physical tUSDM settlement.

There is one unresolved D9 source-attribution issue: netting only inputs and outputs at the exact enterprise address does not detect claimant-owned inputs spent from a different staking address whose value is routed to the enterprise address. The exact recipient domain is settled; how to exclude every form of claimant-funded value still needs an explicit source rule. Agent B must not silently choose an interpretation that changes wallet/settlement requirements.

## 2. Verified source facts at the handoff base

### 2.1 Existing Pool datum ABI

At the base SHA, `plutus/Types.hs` defines one `B1PrizePoolDatum` constructor with eight fields in this order:

0. `ppTotalLiquidity`
1. `ppPendingLiabilities`
2. `ppUnresolvedReserve`
3. `ppUnresolvedTicketCount`
4. `ppLockedJackpot`
5. `ppJackpotThreshold`
6. `ppSuspendedClasses`
7. `ppPrizeHash`

The existing custom `ToData`, `FromData` and `UnsafeFromData` encode/decode constructor index 0 with exactly eight fields. Existing legacy meaning is Oracle-valued liquidity in USDM sub-units. See [Types.hs at the base SHA](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/Types.hs#L170-L318).

### 2.2 Existing validator and factory parameters

The current `B1PrizePool.mkValidator` takes five factory parameters before datum/redeemer/context:

1. PrizeValidator script hash;
2. Oracle State identity as `BuiltinData`;
3. Oracle publisher key hash;
4. B1 Pool singleton policy;
5. B1 Pool singleton token name.

The compiled wrapper exposes those five parameters. See [B1PrizePool.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/B1PrizePool.hs#L570-L620) and [loadValidator.ts](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/src/loadValidator.ts#L255-L310).

The Direct tUSDM identity is a different asset from the B1 singleton identity. The V2 B1 factory must bind the tUSDM policy and token name as two additional immutable parameters. Append them after the existing five parameters and record the complete ABI order explicitly. Do not place the asset identity in a redeemer or let a transaction choose it.

PrizeValidator does not currently take a B1 Pool hash or Direct-USDM identity as factory parameters; it reads the Pool hash from the Prize datum and reads the B1 Pool datum from that script address. MintPolicy binds the parameterized B1 script hash. A new B1/Prize/Mint source bundle therefore requires coordinated factory regeneration and identity review; this is not just a B1 factory-file copy.

### 2.3 Existing accounting conversion

The current B1 path calls `recomputedLiquidity` / `Economic.poolUsdmValue` for FundTreasury. This removes the Pool singleton, then values the remaining non-zero assets through the authenticated Oracle State. It is the exact path that permits an ADA/tUSDM substitution to increase Oracle-valued liquidity while direct tUSDM falls.

The current B1 Claim uses Oracle-valued Pool input/output and requires their difference to equal `claimedAmount`; it also sets `ppTotalLiquidity(after) = ppTotalLiquidity(before) - claimedAmount`. PrizeValidator has a corresponding exact subtraction requirement in its Pool cross-check. Those equality constraints must be revisited for Direct-USDM V2 because the approved rule is a margin inequality and settlement need not be tUSDM.

### 2.4 Current Claim recipient asymmetry

- PrizeValidator's `rawClaimantValue` aggregates complete output Values at the exact enterprise address `Address (PubKeyCredential owner) Nothing`.
- B1's `payoutPaidUsdm` walks outputs independently, accepts when one output has Oracle value exactly equal to the payout, and matches only the payment credential. It neither aggregates all outputs nor excludes another staking credential with the same payment credential.

The mismatch is recorded in [Issue #74 comment #8242451210](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8242451210). The follow-up compiled CEK result on isolated test HEAD `520354c2b2d07707c34891197fb76e1c4c82793d` confirmed that both validators accepted the erosive, exact-boundary and one-subunit-breach vectors; B1's output predicate also accepted a matching output while a separate same-payment-credential/base-staking output was present. See [Issue #74 comment #8242624204](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8242624204) and [Haskell run #52892536107](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52892536107).

These are compiled synthetic CEK characterizations, not Yaci, ledger-validity or Preprod exploitability evidence.

## 3. Recommended datum V2 representation

### 3.1 Version tag, not silent field reinterpretation

Recommended Plutus Data representation:

- Constructor index **0**, exactly eight fields in the existing order: **Legacy Oracle-valued B1 datum**. Its serialized bytes and semantics must remain unchanged.
- Constructor index **1**, exactly eight fields in the same order: **Direct-USDM V2 B1 datum**. The constructor index is the explicit version discriminator; `ppTotalLiquidity` in this constructor means exact Direct EEV, not Oracle-valued EEV.

The proposed V2 payload retains all eight existing state fields. It does not append a redundant version integer or put the tUSDM identity into the datum. The exact asset identity is bound in the new B1 validator parameters; the constructor tag identifies the datum/profile version. If the implementation concludes an additional immutable profile fingerprint is needed, stop and propose it before changing the payload layout.

Keep the legacy Haskell value constructor name `B1PrizePoolDatum` for the tag-0 case if that preserves existing test and source call sites; add an explicit V2 constructor such as `B1DirectUsdmV2Datum` for tag 1. Both variants should expose the same typed accounting fields or a common payload/accessor layer so existing accounting functions do not accidentally select an undefined record accessor.

### 3.2 Serialization and decoder obligations

Implement custom serialization explicitly:

- `ToData`: Legacy → tag 0; Direct V2 → tag 1.
- `FromData`: accept only the exact known tag/arity pair (0/8 or 1/8); reject unknown tags, wrong arity and malformed fields.
- `UnsafeFromData`: same tag/arity discipline, with deterministic trace errors.
- Provide explicit profile predicates/decoders. A V2 validator invocation must reject a Legacy datum; a legacy adapter must not silently treat V2 as legacy.
- Test that decoding and re-encoding a legacy fixture is byte-identical and that V2 round-trips with constructor index 1.

Do not let an eight-field constructor-1 datum pass through an old decoder simply because the field count matches. Do not silently turn constructor 1 into constructor 0 when building a continuation.

### 3.3 Adapter boundary

Keep the legacy projection explicit:

- `legacyB1ToUniversalEconomicState` remains the legacy projection and must not be called on V2.
- Add an explicitly named V2 projection, e.g. `directV2B1ToUniversalEconomicState`, whose EEV input is the V2 Direct EEV field and whose protected-capital components are derived from the V2 datum.

At the current B1 representation boundary, the represented protected-capital projection is:

`PC_B1 = ppPendingLiabilities + 500 * ppUnresolvedReserve + ppLockedJackpot`.

This follows the current `B1LegacyAdapter` mapping to `UniversalEconomicState`: crystallized liabilities, 500× unresolved exposure and locked Jackpot/additional protected capital are represented; safety capital, reserve protection and mandatory future costs are currently projected as zero because the eight-field B1 datum does not carry them. See [B1LegacyAdapter.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/B1LegacyAdapter.hs#L83-L105) and [UniversalEconomicKernel.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/kernel/UniversalEconomicKernel.hs#L13-L26).

This formula is the **B1 encoded projection**, not a proof that unrepresented external ProtectedCapital components do not exist. Do not claim global R1/Kc completeness from this Pool datum alone. If any additional protected component becomes part of the V2 contract, it requires an explicit field/provenance and a separate migration/compatibility review.

## 4. D7 Direct-USDM V2 predicates

Approved Preprod asset identity:

- Policy: `e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9`
- Asset name hex: `0014df10745553444d`
- Full unit: `e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c90014df10745553444d`
- 1,000,000 atomic units/token; 100 protocol sub-units/token; 10,000 atomic units/sub-unit.

Define `q(Value)` as the exact amount of that unit in the specified Pool Value. Then:

`DirectEEV(Value) = q / 10,000`

only when `q >= 0` and `q mod 10,000 == 0`; otherwise return failure and reject the transition. There is no FLOOR, nearest rounding or Oracle fallback. A token with the same ticker/name but another policy is not the approved unit.

The B1 V2 validator must bind these exact policy/name bytes as factory parameters and must tie the consumed datum to the consumed physical Pool Value and the continuing datum to the continuing physical Pool Value:

- At spend entry: `ppTotalLiquidity(inputDatum) == DirectEEV(inputPoolValue)`.
- At continuation: `ppTotalLiquidity(outputDatum) == DirectEEV(outputPoolValue)`.
- Enforce these links for every B1 action, not only FundTreasury.
- FundTreasury additionally requires a strict Direct EEV increase and all unrelated accounting fields preserved as currently specified. A gain in ADA or any foreign Oracle-priced asset cannot substitute for a tUSDM increase.
- Issue, Reveal and Expire must preserve Direct EEV when their physical Pool Value is preserved. PR #73's exact Reveal Pool Value check remains the existing owner of the Reveal fix; do not port or duplicate Reveal changes here.
- Claim computes the actual Direct EEV delta from the two physical Pool Values and applies the margin predicate in §5. It does not assume the Pool loses exactly the payout amount.

The current `B1PrizePool.mkValidator` has five immutable factory parameters. Append the Direct tUSDM policy and name as parameters 6 and 7. The resulting parameterized B1 hash changes; the dependent MintPolicy identity and derived reference-script/address topology must be recomputed under Issue #75. This design does not authorize editing `plutus/export/Export.hs`, generated files or frontend factory mirrors.

## 5. Claim margin predicate — no mandatory tUSDM settlement

For the B1 V2 input/output states:

`DeltaDirectEEV = DirectEEV(outputPoolValue) - DirectEEV(inputPoolValue)`

`DeltaProtectedCapital = PC_B1(outputDatum) - PC_B1(inputDatum)`

`DeltaMargin = DeltaDirectEEV - DeltaProtectedCapital`

The accepted condition is:

`DeltaMargin >= 0`

The exact `DeltaProtectedCapital` must be derived from the complete B1 protected-capital projection represented by the datum; do not hard-code `-Y` unless all other protected components are proven unchanged. For the canonical Claim that reduces only `ppPendingLiabilities` by `Y`, with reserve, unresolved count and locked Jackpot unchanged, `DeltaProtectedCapital = -Y`.

### Required Claim vectors

| Case | Delta Direct EEV | Delta PC | Delta margin | Expected |
|---|---:|---:|---:|---|
| Liability Y extinguished, no tUSDM leaves Pool | 0 | -Y | +Y | ACCEPT |
| tUSDM leaves Pool by exactly Y | -Y | -Y | 0 | ACCEPT |
| Pool loses more than protected capital falls | -(Y+1) | -Y | -1 | REJECT |
| Existing characterized erosive example | -100 | -50 | -50 | REJECT |
| Existing exact boundary | -50 | -50 | 0 | ACCEPT |
| Existing one-subunit breach | -51 | -50 | -1 | REJECT |

These vectors must use the same TxInfo and matching datum transitions for both validators. In particular, the new V2 CEK suite must reverse the currently observed acceptance of the erosive and one-subunit-breach vectors.

### Required source changes implied by this predicate

- B1 Claim must stop requiring `poolInputOracleValue - poolOutputOracleValue == claimedAmount`.
- B1 Claim must stop setting V2 `ppTotalLiquidity(after) = ppTotalLiquidity(before) - claimedAmount` independently of physical Pool Value.
- Instead, derive the next Direct EEV from the continuing Pool Value, bind the datum to it, and check `DeltaDirectEEV >= DeltaProtectedCapital`.
- PrizeValidator's current check `ppTotalLiquidity(poolOut) == ppTotalLiquidity(poolIn) - payout` must be revised consistently; otherwise it silently reintroduces the forbidden equality and rejects the no-tUSDM-settlement case. The cross-validator should continue to require the exact liability reduction and unchanged non-Claim protected fields.
- Keep the claimant's paid settlement test separate from the Pool's Direct EEV margin test. No code should infer that a claimant receiving an Oracle-valued non-tUSDM asset changes the Pool's Direct EEV.

## 6. D9 claimant settlement — exact domain and a remaining source rule

### 6.1 Settled recipient identity

The output recipient domain is exactly:

`Address (PubKeyCredential owner) Nothing`

Aggregate every complete Value at that exact output address **before** valuation. Outputs that share the payment credential but carry a staking credential are not part of the recipient output aggregate. B1 and PrizeValidator must use the same predicate and same aggregation logic. The comparison to the frozen payout remains exact; a greater value must not be silently accepted as exact settlement.

### 6.2 Why gross output aggregation is insufficient

The current PrizeValidator helper aggregates enterprise-address outputs but does not subtract claimant-provided value. If the claimant spends a UTxO under their own key and routes its change to the canonical enterprise address, gross outputs can misclassify that value as prize settlement.

A natural candidate is:

1. aggregate all inputs and outputs at the exact enterprise address;
2. value each aggregate under the authenticated settlement Oracle rules;
3. calculate net received value as output value minus input value;
4. require the net to equal the frozen payout.

This handles claimant inputs already at the enterprise address and prevents per-output split/rounding from being applied independently. It is **not a complete guarantee** when the claimant spends an input at a different staking address but routes its value to the enterprise address. D9 says those alternate staking addresses are excluded from the recipient output domain; it does not, by itself, specify the source-attribution treatment for inputs at those addresses.

### 6.3 Conservative implementation candidate requiring owner confirmation

To demonstrate that claimant-funded change cannot enter the enterprise payout, consider this stricter Claim transaction-shape rule:

- identify the unique input carrying the ticket NFT and its full original Address/Value;
- require the ticket NFT and the complete Value to be returned unchanged to that same full address;
- for any other input whose payment credential is the claimant, require its complete Value to be preserved at its original full address or reject the Claim;
- count payout only from the exact enterprise-address aggregate; never add values sent to other staking addresses to the payout.

This prevents a claimant's own supplemental wallet input from being relabeled as enterprise payout while keeping D9's recipient address exact. It may constrain wallet transaction composition and could require a sponsor-funded fee; it must not be silently imposed as a new settlement rule without owner confirmation.

Alternative source-attribution rules may exist, but an exact-enterprise-only output aggregate plus exact-enterprise-only input subtraction cannot prove that value coming from an owner's different staking address was not claimant-funded. **Agent B must stop at this boundary and report the counterexample if the owner has not ratified a complete source-attribution rule.** Do not claim D9 is closed from gross outputs alone.

### 6.4 Shared valuation/rounding

The source contract must define how net recipient Value is converted to USDM sub-units. Existing `Economic.totalUsdmValue` uses `ceilingDiv` per non-zero asset and excludes the ADA minimum-UTxO amount. Applying it independently to gross output and input aggregates and subtracting the results can differ by a sub-unit from valuing the signed per-asset delta. The implementation must test fractional quote boundaries, mixed positive/negative asset deltas, ADA minimum-UTxO handling and exact payout equality. If the existing rounding cannot be proven non-inflating for net receipt, the settlement helper needs a separately reviewed conservative rule; no implicit rounding change is approved here.

## 7. Concrete consumer / ABI sweep required after Haskell ABI freeze

The new constructor tag and additional B1 factory parameters have consumers beyond the Plutus validators. These were confirmed on the same source baseline:

| Path | Existing behavior | V2 follow-up required |
|---|---|---|
| `src/loadValidator.ts` | Builds B1 with five parameters: Prize hash, Oracle State, publisher, Pool singleton policy/name | Append approved tUSDM policy/name in exact ABI order; keep Pool singleton identity distinct |
| `src/gameFlow.ts` | Accepts any 8-field B1 datum without checking constructor; generic `datumFromFields` always emits constructor 0; Reveal, Claim and Expire all rebuild Pool datum from fields | Decode/store B1 constructor index; use a B1-specific serializer that preserves the tag; validate V2; build Claim EEV from continuing Pool Value rather than subtracting `Y` blindly |
| `src/mint.ts` | Accepts exactly 8 fields and `buildNextPoolDatum` always emits constructor 0 | Recognize V2 constructor 1 and preserve its tag during TicketIssued |
| `relayer/preprodIssueObservation.js` | Requires eight datum fields and forwards `poolUsdmValue` supplied by an external authoritative producer | Distinguish V1/V2 and bind the V2 Direct EEV to the observed approved tUSDM quantity; reject stale Oracle-valued interpretation for V2 |
| `plutus/MintPolicy.hs` | Decodes the eight-field B1 datum for atomic TicketIssued reservation | Decode the versioned datum and require the expected V2 form under the V2 B1 hash; retain legacy interpretation only on the legacy path |
| `plutus/PrizeValidator.hs` | Reads B1 Pool datums for Reveal/Claim/Expire cross-validation | Decode V2 explicitly; keep the Claim margin and recipient predicates coherent with B1 |
| `plutus/B1PrizePool.hs` | Oracle-valued FundTreasury/Claim accounting | Add exact asset parameters, V2 physical binding and margin rule |
| `plutus/B1LegacyAdapter.hs` | Legacy projection into UniversalEconomicState | Preserve tag-0 projection; add distinct V2 projection and shared protected-capital delta helper |
| `plutus/export/Export.hs`, generated `plutus/out` and frontend factory mirrors | Emit and store current factories | Remain owned by the separate Issue #75 controlled bundle-export/migration work; excluded from this handoff |

**Ownership:** Agent B's existing eight-path Haskell allowlist covers the Plutus files and tests only. The confirmed TypeScript/relayer readers are not added to Agent B's scope. Agent A must open a separate, sequential application/observation handoff after Agent B freezes the exact datum and factory ABI; that follow-up must enumerate `src/loadValidator.ts`, `src/gameFlow.ts`, `src/mint.ts`, `relayer/preprodIssueObservation.js` and any further exact consumer found by a repo-wide search. No broad `src/**` or `relayer/**` write access is implied.

## 8. Required test matrix and evidence status

### Datum compatibility

- Legacy constructor 0 exact eight-field bytes round-trip unchanged.
- V2 constructor 1 exact eight-field bytes round-trip unchanged.
- Unknown tag, tag/arity mismatch, truncated fields and wrong typed fields reject.
- V2 validator rejects tag 0; legacy projection rejects tag 1; no fallback based on matching integers.
- All V2 B1 actions preserve constructor 1 in output datums.

### D7 physical quantity

- q = 0, 9,999, 10,000, 10,001, 20,000 and large exact multiples.
- Exact policy/name accepted; wrong policy, wrong name and ticker-lookalike excluded.
- A positive remainder fails closed on both input and output.
- ADA increase/foreign Oracle asset increase cannot substitute for Direct tUSDM increase.
- Datum EEV mismatch with either consumed or continuing Pool Value rejects.

### Claim QNE and recipient

- The six margin vectors in §5.
- Same shared TxInfo for B1 and PrizeValidator, with separate acceptance results.
- Multiple outputs at the exact enterprise address are aggregated before valuation.
- Same-payment-credential outputs at staking addresses are excluded from recipient payout.
- Claimant enterprise inputs and claimant wallet inputs at alternate staking addresses are exercised; if the latter are not covered by an owner-ratified source rule, the relevant case remains an explicit blocker rather than a pass.
- Claimant-provided change must not inflate the payout.
- Exact payout passes; underpayment, over-counting, Oracle missing/duplicate quote, fractional quote rounding and malformed raw context fail closed.

### Evidence boundary

- Focused local Plutus/CEK evidence is E1/E2 only.
- The existing Haskell Semantic Conformance runs are on their own exact SHAs. The current baseline result [#52892536107](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52892536107) is characterization of the pre-fix acceptance, not a passing implementation of the new rules.
- No local CEK pass proves Yaci transaction validity, min-ADA validity, Preprod identity/current UTxO status, USD/USDM parity, R1/Kc/Ω completeness or migration safety.
- Do not rerun CI/workflows under the current handoff; local tests only until a separate exact test-run authorization.

## 9. Issue #75 and migration gate

The latest topology evidence is now recorded in [Issue #75 comment #8253533371](https://github.com/LiberoNuvola/Immortal-Protocol/issues/75#issuecomment-8253533371). The exact-head Genesis run exported the current source, successfully reproduced the historical topology, then recorded three factory mirror mismatches (PrizeValidator, B1PrizePool, MintPolicy). The freshly generated parameterized identities differ from the archived 2026-12-26 Preprod snapshot. Classification: `HISTORICAL_PARAMETERIZED_IDENTITIES_CHANGE_MIGRATION_REVIEW_REQUIRED`.

The archive is historical read-only evidence; it is not a fresh current-chain query. The new V2 datum and new B1 parameters will produce another candidate topology. Issue #75 must therefore:
1. capture the complete six-factory export bundle at the final V2 source SHA;
2. derive the complete parameterized topology from the final ABI, including PrizeValidator, B1 Pool and MintPolicy;
3. compare old/new identities and all deployed reference-script/address/Pool-UTxO dependencies;
4. define and prove deterministic, verifiable, atomic, rights-preserving migration under U1–U8;
5. only then propose a separate factory mirror update and migration/redeployment decision.

No part of this design authorizes that update or migration.

## 10. Disposition for the current Agent B handoff

- **May proceed within existing Haskell allowlist:** D7 conversion helper, constructor-tagged V2 type/adapter, physical Pool Value↔datum binding and focused D7/legacy CEK tests.
- **May proceed conditionally:** QNE margin helper/tests, provided the exact B1 encoded ProtectedCapital projection and its limits are recorded.
- **Must stop before claiming D9 complete:** claimant-funded value from alternate staking-address inputs needs an explicit source-attribution rule. The exact recipient address alone is not sufficient to prove provenance.
- **Separate Agent A phase after ABI freeze:** update `src/loadValidator.ts`, `src/gameFlow.ts`, `src/mint.ts`, `relayer/preprodIssueObservation.js` and any discovered consumer in a new sequential path window.
- **Separate Issue #75 gate:** factory export/mirrors, parameterized identity reconciliation and migration design.

No implementation path outside the existing handoff is authorized by this review.
