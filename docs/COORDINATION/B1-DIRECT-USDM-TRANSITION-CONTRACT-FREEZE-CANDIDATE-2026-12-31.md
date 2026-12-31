# B1 Direct-USDM Transition Contract — Freeze Candidate v0.1

**Date:** 2026-12-31  
**Repository:** LiberoNuvola/Immortal-Protocol  
**Implementation baseline reviewed:** work/immortal-green-closure @ fa6bc29a230cd84027c1163f75996adbb066f0eb  
**Reveal candidate reviewed:** PR #73 head a0da59d92d624357c544521e733ff12c826f24d4  
**Claim/FundTreasury CEK test head:** 520354c2b2d07707c34891197fb76e1c4c82793d  
**Status:** **DRAFT — FREEZE CANDIDATE; D7–D9 SEMANTICS RATIFIED; TECHNICAL ADOPTION OPEN**  
**Classification:** application-profile transition contract proposal; not a universal IMMORTAL norm, not an R1/Kc/Ω certificate, and not implementation or deployment authority.

---

## 1. Purpose and reading rule

This document consolidates the B1 Direct-USDM accounting boundary and the transition obligations needed to prevent Oracle-valued basket accounting from being mistaken for physical Direct-USDM EEV.

It is deliberately a **freeze candidate**, not a declaration that every design choice is already normative. Decisions already recorded by the specification authority or Agent A are identified separately from proposed changes and unresolved decisions. A report in docs/COORDINATION/ does not override the Constitution, normative contracts, or a recorded authority decision.

GitHub remains the versioned source of code, contracts and test evidence. Notion is the navigation/continuity layer. The repository documentation manifest and authority matrix govern source precedence.

### Scope

This contract covers the B1 PrizePool accounting perimeter for:

- the exact approved Preprod tUSDM asset;
- the relationship between Pool physical Value and the B1 accounting datum;
- FundTreasury and Claim transition predicates;
- the adjacent B1 Issue, Reveal and Expire action surfaces which can spend and recreate the same Pool UTxO;
- the versioned datum, validator ABI, factory and migration consequences.

It does **not** decide USD/USDM parity, an external USD/USDM source, a new payout ladder, the 500× bound, the universal economic kernel, governance rules, Pyth activation, V3 semantics, or the full deployment-specific R1/Kc/Ω proof.

### Non-interference

No production validator, ABI, datum, redeemer, factory, workflow, deployment, wallet, transaction or ledger state is changed by this document. PR #73 remains a separate Reveal change. Issue #75 remains the factory/deployment reconciliation lane. The isolated Agent B test handoff ended with its first evidence package; it is not reopened by this document.

---

## 2. Authority and evidence baseline

### 2.1 Decisions already recorded

1. **Exact asset eligibility — accepted for Cardano Preprod only.** Specification authority decision in [Issue #37 comment #6387213299](https://github.com/LiberoNuvola/Immortal-Protocol/issues/37#issuecomment-6387213299):
2. **D7–D9 semantic decisions — ratified within the PRE-RICH/Cardano scope.** Project-owner ratification in [Issue #74 comment #8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774): D7 exact/fail-closed Direct-USDM V2 superseding V1 FLOOR for the new profile; D8 explicit legacy/V2 distinction and rights-preserving migration invariants; D9 exact enterprise recipient and complete-Value aggregation with claimant-funded change excluded. This does not approve a specific constructor, ABI, netting algorithm, deployment or migration activation.
   - Network: Cardano Preprod.
   - Policy ID: e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9.
   - Asset name hex: 0014df10745553444d.
   - Full unit: e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c90014df10745553444d.
   - The accepted role is to count the exact asset's physically present quantity as VerifiedUSDM in the qualified Preprod B1 PrizePool UTxO. This does not imply Mainnet identity, issuer redemption, dollar parity, or a guaranteed market price.
2. **Accounting unit.** Protocol USDM is represented by 100 sub-units per protocol reference unit. This is not a statement that one protocol USDM equals one USD.
3. **External conversion approach.** Option B — verify USD/USDM separately — was selected by protocol authority. The source and consumer contract remain unqualified in Issue #37. This contract must not infer parity or introduce an Oracle source.
4. **R1/QNE margin criterion.** For a transition relied on as a QNE/R1 margin-preserving candidate, Agent A confirmed: ΔEEV_Direct >= ΔProtectedCapital, equivalently Δb_Direct >= 0. For Claim(Y), it reduces to ΔEEV_Direct >= -Y only when extinguishing Y is the sole ProtectedCapital change and all other protected components are unchanged. It is not a blanket declaration that every Claim is a QNE witness.
5. **No exact-token payout rule.** The Claim criterion does not, by itself, require the Pool's physical tUSDM decrease or claimant's physical tUSDM receipt to equal Y. A mandatory physical settlement medium would be a separate application decision.

### 2.2 Evidence that must not be over-promoted

- Haskell Semantic Conformance [run #52892536107](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52892536107) executed the compiled Claim/FundTreasury characterization suite on test-only head 520354c2b2d07707c34891197fb76e1c4c82793d. Both compiled PrizeValidator and B1PrizePool accepted the erosive, exact-boundary and one-sub-unit-breach shared-TxInfo Claim vectors.
- The tested tUSDM-labelled asset is synthetic: policy bytes 0x0b repeated 28 times and asset name ASCII tUSDM. It is **not** the approved Issue #37 Preprod unit. The same identity limitation applies to the older run #482 characterization after source inspection.
- The CEK vectors are synthetic compiled-code evidence. They do not establish ledger minimum-ADA, transaction validity under network parameters, Yaci/Preprod acceptance, or exploitability.
- The suite's PASS means the characterization assertions recorded current acceptance. It does not mean the erosive safety property passed.
- The fixture's ΔProtectedCapital = -50 is specific to its represented fields and zero-reserve/zero-Jackpot construction. It is not a proof about nonzero reserves or unrepresented external H.

---

## 3. Unit system and conversion contract

All validator accounting deltas in this contract are **protocol USDM sub-units**. Do not mix lovelace, tUSDM atomic units, protocol sub-units, or reference units.

The accepted Preprod tUSDM asset has six ledger decimals in the existing direct-USDM source contract. Existing source-set qualification uses:

**Old PRE-RICH-EEV-USDM-DIRECT-V1:** verifiedSubunits = floor(atomicQuantity × 100 / 1,000,000).

That is a real historical implementation contract. It is **not** equivalent to exact representability.

### 3.1 Strict conversion proposed for the B1 validator contract

For atomic quantity q:

- denominator = 1,000,000 / 100 = 10,000 atomic units per protocol sub-unit;
- if q < 0, reject;
- if q mod 10,000 != 0, reject;
- DirectUsdmSubunits(q) = q / 10,000.

The candidate contract requires **fail-closed exactness**: no floor, ceiling, truncation, rounding, or tolerance may turn a non-representable atomic quantity into a larger or smaller integer EEV.

Boundary examples:

| Atomic quantity | Exact sub-unit result | Candidate outcome |
|---:|---:|---|
| 9,999 | 0.9999 | REJECT — remainder |
| 10,000 | 1 | ACCEPT |
| 10,001 | 1.0001 | REJECT — remainder |
| 1,000,000 | 100 | ACCEPT |
| 1,000,000,000 | 100,000 | ACCEPT |

### 3.2 Versioning consequence — unresolved ratification

The existing PRE-RICH-EEV-USDM-DIRECT-V1 source-set/qualification artifacts explicitly encode floor(...) and rounding: FLOOR. Issue #74 requires exact conversion and fail-closed behavior for the on-chain Direct profile.

Those semantics differ. The strict conversion rule **must not be silently described as the old V1 contract**. Candidate versioning is:

- preserve the existing V1 source/evidence semantics as historical, including its floor rule;
- ratify a new PRE-RICH-EEV-USDM-DIRECT-V2 contract for exact representability and B1 on-chain binding;
- rebuild source-set/qualification evidence under V2 before any V2 approval or deployment.

The existing historical quantity of 1,000,000,000 atomic units is divisible by 10,000 and yields 100,000 sub-units under either formula. That single equality does not make the contracts interchangeable for other quantities.

**Ratification required:** specification authority must accept the V2 bump and strict representability rule before code is changed. If the authority instead retains floor semantics, Issue #74's exact/fail-closed requirement must be explicitly revised; an implementation must not choose between the two silently.

---

## 4. Direct EEV definition

Let PoolValue(s) be the exact Value in the unique B1 PrizePool UTxO for state s. Let PoolSingleton be the exact B1 singleton NFT already bound by the B1 validator.

- q_D(s) = quantity of the exact approved Preprod tUSDM unit in PoolValue(s), after excluding only the exact Pool singleton NFT.
- EEV_Direct(s) = DirectUsdmSubunits(q_D(s)).

Requirements:

1. Asset identity is the exact policy ID **and** asset-name bytes in §2.1. Ticker, token name alone, Oracle quote, caller-supplied Value, a similarly named policy, or another network is not identity.
2. The B1 validator must bind the exact direct asset identity as a versioned validator parameter/profile constant. It must not accept the identity from a redeemer, datum supplied by an untrusted caller, or Oracle quote.
3. The direct amount is read from the consumed/continuing Pool UTxO Values, not inferred from the datum.
4. ADA is never a component of Direct EEV. Neither are other native assets, regardless of whether an Oracle quote exists for them.
5. An unrelated asset may remain physically present only where another approved basket/transaction rule permits it. Its presence contributes exactly zero to Direct EEV and may not offset a loss of the approved tUSDM.
6. The only excluded Pool Value component is the exact singleton NFT quantity required by the Pool identity check. Do not subtract arbitrary assets or caller-selected exclusions.
7. The accounting datum must equal the Direct EEV derived from the corresponding Pool Value. A datum cannot make an absent or non-representable asset count.

The Preprod network scope is enforced through the deployment/profile manifest and approval binding. A Plutus validator cannot infer the intended off-chain network label merely from a token ticker; the exact policy/name binding is the on-chain identity boundary, while network qualification remains part of deployment provenance.

---

## 5. ProtectedCapital and the R1/QNE predicate

For a state s:

- b_Direct(s) = EEV_Direct(s) - ProtectedCapital_B1(s)
- Δb_Direct = ΔEEV_Direct - ΔProtectedCapital_B1

A transition relied on as a B1 QNE/R1 margin-preserving transition must satisfy:

**ΔEEV_Direct >= ΔProtectedCapital_B1.**

### 5.1 Complete represented B1 ProtectedCapital

Do not manually approximate ProtectedCapital by summing only pending liability, reserve and Jackpot fields. The current adapter maps B1 state to the universal state and the kernel computes:

- crystallized liabilities;
- worst-case exposure;
- safety capital;
- reserve protection;
- mandatory future costs;
- additional protected capital.

The current legacy B1 projection derives worstCaseExposure = 500 × unresolvedReserve, carries pending liabilities and locked Jackpot, and sets safety capital, reserve protection and mandatory future costs to zero because the legacy B1 datum does not represent them.

The V2 implementation must calculate pre/post ProtectedCapital through one canonical profile projection and the universal protectedCapital function (or a byte-for-byte equivalent proven refinement). It must not use a test-only partial sum. If external H or other protected components are not represented in the B1 state being evaluated, the result may only be called ProtectedCapital_B1; it must not be advertised as complete deployment-wide ProtectedCapital or a complete R1 certificate.

### 5.2 Claim(Y)

For TicketClaimed(Y):

**ΔEEV_Direct >= ΔProtectedCapital_B1.**

Only if the full state comparison establishes that extinguishing liability Y is the sole ProtectedCapital change does this simplify to:

**EEV_Direct(out) - EEV_Direct(in) >= -Y.**

The one-line -Y shortcut is invalid when another protected component changes. The exact amount Y is expressed in protocol USDM sub-units.

This predicate protects the Direct margin; it does not create an exact tUSDM payout rule. Claim settlement-value verification remains a separate contract and remains bounded by the unqualified external source/Oracle gates in Issue #37.

### 5.3 Claim recipient aggregation — consistency requirement

The compiled CEK differential also confirmed an output-domain asymmetry in the constructed contexts:

- PrizeValidator aggregates outputs at the exact enterprise address Address(PubKeyCredential owner, no staking credential).
- B1's current payoutPaidUsdm searches outputs by payment credential and accepts if **one individual output** has Oracle value exactly equal to the required payout.

The V2 contract must not let the two validators evaluate different claimant-output domains. They must use one canonical claimant-output selection and aggregation function, with the complete selected Value aggregated before valuation. A per-output “any one equals Y” predicate is not equivalent to an aggregate payout predicate.

**Candidate resolution:** match the exact canonical enterprise address already constructed by PrizeValidator and aggregate every output at that address. If a different address policy is desired, both validators must adopt the same explicitly ratified rule. This address choice is a settlement-interface decision and must be ratified before implementation; it does not imply mandatory physical tUSDM payout.

---

## 6. B1 action-transition requirements

The same physical Pool UTxO is a serialization point. Every B1 action that consumes and recreates it must be specified; correcting only FundTreasury and Claim leaves other Pool-spend paths outside the contract.

Let P be ticket price and Y be crystallized payout, in USDM sub-units. Let ΔPC be calculated from the complete represented pre/post B1 state.

| B1 action | Required Direct-USDM / Pool rule | ProtectedCapital effect in current PRE-RICH mapping | Status / boundary |
|---|---|---|---|
| FundTreasury | Input datum must match input Pool direct EEV; continuing datum must match output Pool direct EEV; output Direct EEV must be strictly greater for a successful funding action. ADA/other assets cannot create the increase. | 0 when all obligation/protected fields are invariant. | Required by Issue #74; current Oracle-valued recomputation is insufficient. |
| TicketClaimed(Y) | Input/output datums must bind their Pool direct EEVs; enforce ΔEEV_Direct >= ΔPC. | Normally -Y only when all other protected components are unchanged. | Required by Issue #74; current CEK test confirms erosive acceptance. |
| TicketIssued(P) | Require exact full Pool Value equality across the B1 input/continuation; datum EEV unchanged. | +500P under the current worst-case-reserve mapping. | Adjacent B1 closure requirement. The current B1 branch freezes datum fields but has no full-Value equality check. A separate Yaci characterization on an isolated donor branch used the identical vulnerable B1 source blob and demonstrated why the B1 predicate must be closed even when a canonical MintPolicy normally participates. This is not fixed by PR #73. |
| TicketRevealed(P,Y) | Require exact full Pool Value equality; datum EEV unchanged. | Y - 500P when reserve release and liability crystallization are the only protected changes. | PR #73 adds the exact Pool Value guard; PR #73 is still Draft/unmerged at the reviewed head. Do not count it as merged protection. |
| TicketExpired | Require exact full Pool Value equality; datum EEV unchanged. | Pending expiry: -500P; Revealed Win expiry: -Y; Revealed Loss expiry: 0, under the current mapping. | The inspected B1 branch already includes the physical Pool Value equality predicate. A separate V3 refinement mismatch for Revealed Win expiry remains open. |

Rules common to all actions:

- Preserve the exact Pool singleton and exactly one continuing Pool output where the action requires continuation.
- Bind the Prize input/output identity, ticket policy/name, owner and signatures, status transition, datum cross-fields, and time window as required by the relevant action.
- Preserve all fields not explicitly transitioned.
- Recompute Direct EEV from physical Values and compare it with the accounting datum on both sides.
- Run the profile's solvency invariant against Direct EEV and complete represented ProtectedCapital after the transition.
- Any future B1 action that can consume/recreate or otherwise mutate the Pool must be added to this action matrix before it is included in the certified action perimeter.

**Important distinction:** TicketIssued increases obligations by the 500× worst-case reserve while preserving EEV. It is therefore not a QNE witness merely because the Pool Value is preserved. Its admission remains subject to the separate Issue/R1 gate. This contract does not weaken or replace that gate.

---

## 7. Datum and ABI versioning

### 7.1 Datum semantics

The current B1PrizePoolDatum.ppTotalLiquidity comment describes USDM-denominated liquidity, but the inspected current FundTreasury/Claim predicates compute or compare it using Economic.poolUsdmValue, which Oracle-values all nonzero assets (with the special ADA minimum-UTxO deduction). The executable code, not the comment, defines current runtime behavior.

The V2 profile must not silently reinterpret a legacy Oracle-valued datum as Direct EEV.

Candidate V2 datum semantics:

- a distinct, explicit accounting-profile constructor/tag;
- a field whose name and contract mean directUsdmEevSubunits (not an ambiguous generic total-liquidity scalar);
- the same obligation/lifecycle fields, with their meanings and protected-state projection preserved;
- deterministic decoding and rejection of mismatched profile/version combinations.

The existing legacy datum constructor/bytes must remain identifiable as legacy. A migration must explicitly consume the legacy Pool state and create the V2 state; a validator must not accept a legacy datum under the V2 Direct profile merely because the integer happens to match one observed EEV.

Whether to use a new constructor in a sum type or a separate V2 datum type is an implementation choice, but the encoded version boundary and migration proof are mandatory.

### 7.2 Validator ABI

The B1 V2 factory must bind, at minimum:

1. PrizeValidator script hash;
2. Oracle State singleton identity and authorized publisher, for those separate paths that still require them;
3. B1 Pool singleton policy/name;
4. Direct accounting profile/version;
5. exact Direct asset policy ID and asset-name bytes.

The Direct asset identity must not be an untrusted transaction argument. The deployment manifest must also bind the network as Cardano Preprod and the exact source/approval evidence. No Mainnet parameter may be inferred from the Preprod asset.

The loader/factory consumer, generated Haskell factory, frontend mirror and build checks must agree on parameter order and CBOR encoding. The current src/loadValidator.ts B1 builder applies five parameters and has no tUSDM identity parameter.

### 7.3 Oracle separation

Oracle valuation may remain in a separately qualified Claim settlement path. It must not contribute to Direct EEV, FundTreasury Direct accounting, or the Direct Pool-margin predicate.

Do not automatically activate Pyth, reuse Mainnet USDM prices for Preprod tUSDM, or treat a reserve/NAV datum as a USD/USDM unit price. Issue #37's Option B gate remains independent and open.

---

## 8. Required conformance matrix

All cases must record exact source SHA, datum/redeemer/context identity, compiler/factory identity, parameters, and the result of each validator independently. Shared-TxInfo cases must use exactly the same context for PrizeValidator and B1PrizePool.

### 8.1 Identity and conversion

- approved full Preprod unit accepted;
- same ticker/name under wrong policy rejected;
- same policy with wrong asset name rejected;
- ADA-only Pool and Oracle-quoted foreign asset do not increase Direct EEV;
- exact Pool singleton excluded, no arbitrary asset exclusion;
- quantities 0, 9,999, 10,000, 10,001, repeated exact multiples and high values;
- non-representable quantities fail closed at every input/output boundary;
- datum mismatch with physical input or continuation quantity rejected.

### 8.2 FundTreasury

- positive Direct tUSDM increase accepted with exact datum recomputation;
- unchanged or reduced Direct quantity rejected for a successful FundTreasury;
- ADA-value increase with tUSDM loss rejected;
- foreign Oracle-valued asset increase with tUSDM loss rejected;
- insufficient Direct EEV against ProtectedCapital rejected;
- unrelated assets do not inflate the datum even if they have valid Oracle quotes.

### 8.3 Claim

- existing margin-neutral Claim remains a positive control;
- erosive Claim rejected when ΔEEV_Direct < ΔPC;
- exact Δb=0 boundary accepted;
- one sub-unit beyond boundary rejected;
- direct improvement accepted if all independent action predicates pass;
- nonzero unresolved reserve verifies the 500× worst-case-exposure delta;
- nonzero locked Jackpot and every represented protected field are held invariant or their exact deltas are included;
- external H is not claimed unless it is actually represented and bound;
- claimant output aggregation is identical in PrizeValidator and B1; split same-payment-credential outputs do not bypass the canonical recipient rule;
- physical tUSDM settlement is not made mandatory unless separately ratified.

### 8.4 Other B1 actions and transaction validity

- TicketIssued alternate-policy/Pool-Value drain rejected by the B1 predicate itself;
- canonical TicketIssued positive control remains valid subject to separate Issue admission;
- Reveal unchanged-Value positive control and Pool-Value mutation negative controls;
- Pending, Revealed-Win and Revealed-Loss Expire controls;
- all tests preserve per-asset ADA/tUSDM/native-asset conservation, ticket and Pool singleton identity, fees, no unintended mint/burn and every output's authorized purpose;
- ledger minimum-ADA must use explicit target-network protocol parameters; the repository's 1.6 ADA project floor is not a ledger min-ADA proof.

### 8.5 Evidence layers

1. Compiled CEK: proves the compiled predicate's result for the synthetic context only.
2. Yaci/local ledger: proves local-ledger transaction validity under its actual parameters/configuration.
3. Preprod read-only/deployment-bound evidence: proves only the exact observed chain state and artifacts at the recorded tip/interval.
4. No Preprod/Mainnet signing, submission, migration or deployment is authorized by this specification candidate.

Record serialized validator size, execution units and complete transaction CBOR size separately. The Cardano complete-transaction limit is 16,384 bytes; a factory/script byte count is not a transaction-size proof.

---

## 9. Factory and migration implications

Adding a Direct asset/profile parameter changes the parameterized B1 script bytes, script hash and address. The current frontend loader applies five parameters to B1 and imports a generated factory artifact.

The topology has downstream bindings:

- B1's parameterized script hash is passed into MintPolicy.
- MintPolicy therefore needs a rebuilt parameterized identity when the B1 hash changes.
- PrizeDatum records pdPrizePoolHash and pdTicketPolicy; PrizeValidator freezes identity fields during continuing transitions.
- Existing Pool and Prize UTxOs, ticket NFTs, reference scripts, addresses, deployment manifests and consumers may be bound to the old script hashes/policy identities.

Do not assume a new B1 hash is a local factory refresh. Do not assume existing active tickets can be continued under a new Pool hash or ticket policy without a rights-preserving mapping.

Before migration, apply the normative Upgrade & Kernel Migration contract U1–U8:

- deterministic versioned map μ for the exact activation state;
- new-kernel admission;
- preservation of every crystallized right and obligation;
- no protection regression;
- historical monotonicity;
- non-narrowing of the applicable Ω;
- one atomic activation, not a half-migrated Pool/Prize state;
- anti-trivialisation and reproducible disclosure.

Issue #75 owns generated-factory parity, hash derivation and deployment-topology reconciliation. It must be coordinated with this contract before any implementation that changes B1's hash. No factory mirror, script address, reference script or live Pool migration is authorized here.

---

## 10. Decision register — what is frozen and what remains open

| ID | Decision | Status |
|---|---|---|
| D1 | Exact Preprod tUSDM policy/name and narrow physical-accounting role | **APPROVED** — Issue #37 authority record |
| D2 | Protocol USDM sub-unit scale: 100 per reference unit | **EXISTING PROFILE FACT** |
| D3 | Direct EEV counts only the exact approved physical Pool asset; ADA/other assets never inflate it | **REQUIRED BY ISSUE #74** |
| D4 | FundTreasury must derive datum from exact Pool Direct quantity and reject Oracle/ADA substitution | **REQUIRED BY ISSUE #74** |
| D5 | Claim QNE predicate uses complete ΔEEV_Direct >= ΔProtectedCapital; -Y only for liability-only delta | **CONFIRMED BY AGENT A** |
| D6 | Claim does not imply mandatory exact physical tUSDM settlement | **CONFIRMED BOUNDARY; no settlement medium selected** |
| D7 | Replace floor conversion by exact fail-closed conversion and version it as a new profile | **SEMANTICS RATIFIED; ABI / implementation / consumer conformance OPEN** |
| D8 | V2 datum encoding and deterministic migration from legacy Oracle-valued datum | **SEMANTICS / MIGRATION INVARIANTS RATIFIED; ENCODING / U1–U8 PROOF OPEN** |
| D9 | Claim recipient output domain and aggregation must be common to PrizeValidator and B1 | **RECIPIENT SEMANTICS RATIFIED; CLAIMANT-INPUT SOURCE-ATTRIBUTION PROOF OPEN** |
| D10 | TicketIssued full Pool Value equality and separate Issue/R1 admission | **ADJACENT B1 REQUIREMENT; owner/issue routing required** |
| D11 | B1 factory ABI, MintPolicy dependency, ticket/Prize and Pool migration | **OPEN; coordinate with Issue #75** |
| D12 | Full R1/Kc/Ω and deployment-bound ProtectedCapital completeness | **OPEN; not closed by this contract or CEK evidence** |
| D13 | External USD/USDM source, freshness and settlement Oracle qualification | **OPEN in Issue #37** |

D7–D9 are ratified only within the scope and wording of Issue #74 comment #8253426774. Their technical encoding, source-attribution proof, consumer coverage, conformance and migration gates remain open. D10–D13 are not ratified by that comment and must not be inferred as approved.

---

## 11. Stop conditions

Stop before implementation or deployment if any of the following remains unresolved:

- the V2 profile/effective boundary and exact asset parameter ABI have not yet been encoded and verified against every consumer;
- the explicit legacy/V2 datum representation has not yet been implemented and the deterministic rights-preserving migration map has not passed U1–U8;
- claimant-funded source attribution for inputs at alternate staking addresses cannot be proven, or PrizeValidator and B1 use different recipient/aggregation predicates;
- complete represented ProtectedCapital cannot be computed from the state the validator actually consumes;
- unrepresented external H is silently assumed to be zero;
- B1 action coverage is incomplete, particularly TicketIssued's independent Pool-spend boundary;
- generated factory, MintPolicy binding, addresses, ticket policy, active Prize UTxOs and Pool migration have no coherent rights-preserving map;
- tests use only the synthetic 0b…0b / ASCII tUSDM asset and claim qualification of the approved Preprod unit;
- CEK results are reported as Yaci, Preprod, Mainnet or exploitability evidence;
- any step requires changing V3, universal kernel, 500×, payout ladder, governance, workflow, wallet, signing or ledger behavior outside a separately authorized scope.

---

## 12. Sources pinned for this candidate

### Authority and issue records

- [Issue #37 — accepted Preprod tUSDM identity and remaining Option B gates](https://github.com/LiberoNuvola/Immortal-Protocol/issues/37)
- [Issue #37 authority decision comment #6387213299](https://github.com/LiberoNuvola/Immortal-Protocol/issues/37#issuecomment-6387213299)
- [Issue #74 — B1 FundTreasury / Claim Direct-USDM](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74)
- [Issue #75 — B1 generated factory/deployment reconciliation](https://github.com/LiberoNuvola/Immortal-Protocol/issues/75)

### Code and profile baseline

- [B1PrizePool.hs at baseline](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/B1PrizePool.hs) — blob 175be60b8f01ef214c92d7527191bcebb66ad656.
- [B1PrizePool.hs at PR #73 head](https://github.com/LiberoNuvola/Immortal-Protocol/blob/a0da59d92d624357c544521e733ff12c826f24d4/plutus/B1PrizePool.hs) — blob 571ee2e784b0d6ac210f96c7f000c2aaac0a9e70; PR #73 adds exact Pool Value preservation during Reveal only.
- [Types.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/Types.hs) — blob 60caeb747018b512e8e6ae7d8a100bb7023863d9.
- [Economic.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/Economic.hs) — blob e50366a65ce34e9433d5ff179dfc03a35a24c1a1.
- [B1LegacyAdapter.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/B1LegacyAdapter.hs) — blob 133f40f13b960596451bd3eed8a5d8f5c8409583.
- [UniversalEconomicKernel.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/kernel/UniversalEconomicKernel.hs) — blob cd304c26c5ae9795cf5a1c4f8ca5cf9a8bf65785.
- [loadValidator.ts](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/src/loadValidator.ts) — blob 004c8d2281da0cb062b2e7387b597b6bd7578ae3.
- [Direct-USDM source-set builder](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/audit/cardano-integration/preprod-direct-usdm-source-set.mjs) — blob ddc9679cb8aa49f46fa72d8ab790f7809ea64f58; current formula records FLOOR.
- [Upgrade & Kernel Migration U1–U8](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/docs/01-contracts/14_UPGRADE_AND_KERNEL_MIGRATION.md).

### Evidence and separated work

- [Haskell Semantic Conformance #52892536107](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52892536107) — synthetic compiled CEK, test-only head 520354c2b2d07707c34891197fb76e1c4c82793d.
- [PR #73 — Reveal Pool Value preservation](https://github.com/LiberoNuvola/Immortal-Protocol/pull/73) — Draft, separate bounded Reveal guard.
- [PR #76 — Claim Direct CEK coordination](https://github.com/LiberoNuvola/Immortal-Protocol/pull/76) — this document is a coordination/specification candidate only.

---

**Disposition:** D1–D9 semantic inputs are now ratified only as recorded in Issue #74 comment #8253426774: exact Preprod tUSDM identity/perimeter, strict Direct-USDM V2 conversion, explicit legacy/V2 datum semantics and rights-preserving migration invariants, canonical enterprise Claim recipient and full-Value aggregation, and the conditional R1/QNE margin criterion without mandatory physical tUSDM settlement. The candidate remains non-normative as a technical freeze: constructor/CBOR encoding, B1 factory parameter order, claimant-funded source attribution, net settlement valuation/rounding, full consumer porting, CEK/ledger conformance and Issue #75/U1–U8 migration remain open. See the [V2 Datum and Claim Technical Design Review](B1-DIRECT-USDM-V2-DATUM-AND-CLAIM-DESIGN-REVIEW-2026-12-31.md) and the bounded [Agent B handoff](B1-DIRECT-USDM-V2-TECHNICAL-HANDOFF-2026-12-31.md). No implementation, mirror synchronization or migration activation is authorized beyond the exact scoped Haskell handoff.

## 13. Post-ratification clarification — 2026-12-31

The original draft sections and decision register were written before the project-owner ratification. Where they say D7 or D9 is awaiting owner ratification, that status is superseded by [Issue #74 comment #8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774). D8's semantic target is ratified; its specific serialization and migration implementation remain open.

The remaining substantive D9 issue is not the recipient address: that is fixed to the exact enterprise address. It is the source-attribution rule needed to prove that claimant-provided inputs/change cannot become part of the gross enterprise output aggregate. In particular, the current source does not yet define how claimant-owned inputs from a different staking address are excluded from the payout calculation. See the [V2 Datum and Claim Technical Design Review](B1-DIRECT-USDM-V2-DATUM-AND-CLAIM-DESIGN-REVIEW-2026-12-31.md). Do not claim D9 implementation complete from gross output aggregation alone.

Issue #75's latest offline topology result is recorded in [comment #8253533371](https://github.com/LiberoNuvola/Immortal-Protocol/issues/75#issuecomment-8253533371): parameterized historical identities change and migration review is mandatory. The archived snapshot is historical, not a current UTxO observation. U1–U8 remain required before any migration activation.
