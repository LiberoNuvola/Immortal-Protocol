# B1 Direct-USDM — Authority and Ratification Matrix

**Date:** 2026-12-31  
**Status:** NON-NORMATIVE COORDINATION ANALYSIS — D7–D9 SEMANTIC DECISIONS RATIFIED; TECHNICAL ADOPTION OPEN  
**Parent:** Issue #74  
**Related:** PR #76; Issue #37; Issue #75  
**Purpose:** identify the currently evidenced decision authority, classify D7–D9, and separate a specification decision from implementation, compatibility, conformance and canonical-adoption gates.

This document does not itself amend the protocol, select a technical serialization, certify conformance, authorize migration/deployment, or replace the project-owner record. The semantic decisions D7–D9 were subsequently ratified in [Issue #74 comment #8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774); this matrix records the authority routing and remaining implementation gates.

## 1. Authority finding

### 1.1 Current development-phase authority

The Notion document [PRE-RICH Governance Architecture v0.1 — Application Governance Layer](https://app.notion.com/p/3dfc4454d6d58194aa72cfb27d234166) records an explicit operational statement dated **2026-10-07**:

- PRE-RICH governance is a future/specification architecture, not an active DAO or external community authority.
- No external governance body then blocks design or implementation decisions.
- During the current development phase, specification authority is retained by the project owner.

The same page limits PRE-RICH authority to application scope delegated by IMMORTAL. It reserves the IMMORTAL economic constitution, liability-first ordering, ProtectedCapital, RawSurplus, expiry finality, settlement-value preservation, ticket identity/transferability, CLAIM ≠ BURN, kernel invariants and universal governance invariants to the higher IMMORTAL layer.

The authority statement is therefore a **development-phase, scope-bounded project-owner authority**. It is not a power to waive universal IMMORTAL requirements or to convert an unproven claim into evidence.

### 1.2 Governance design is not proof of an operational vote path

The later [Governance Specification v0.1 — Release Candidate](https://app.notion.com/p/3dfc4454d6d5815c9080c845e5d7a01e) closes the GOV-01…GOV-18 design baseline and defines proposal classes and approval gates. It remains labelled **Release Candidate**. Its own lifecycle distinguishes an accepted decision, adoption, conformance and canonicalization; implementation merge is not canonicalization.

The [GOV-02 Authority / Permission Matrix](https://app.notion.com/p/3dfc4454d6d58107828eedf372de5242) says authority is scoped and explicit, and that no individual role may silently convert a draft, implementation or vote into canonical semantics. The [GOV-18 closure record](https://app.notion.com/p/3dfc4454d6d58197983febe6e77ba13) requires proposal-class gates and preserves the separation between governance approval, conformance and canonicalization.

The current governance-state material ([GOV-28](https://app.notion.com/p/3e4c4454d6d581b8b65dc86ce89e49c0)) and the implementation audit do not establish a complete operational canonicalization path. The records reviewed therefore do **not** establish that a live community/DAO vote is currently available for this B1 decision. Do not simulate or claim such a vote.

**Practical routing:** for this development phase, the project owner may make the scoped PRE-RICH / Cardano-profile specification decisions below. Any decision that crosses into IMMORTAL constitutional/kernel semantics must be escalated to the applicable IMMORTAL governance process; it cannot be ratified by this profile-level authority alone.

### 1.3 Repository authority boundary

The repository's [Documentation Authority Matrix](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/DOCUMENTATION-AUTHORITY-MATRIX.md) is explicitly editorial and non-normative. Coordination documents in `docs/COORDINATION/` are analysis/handoffs, not new protocol authorities. The normative Constitution and contracts remain higher authority.

The project-owner authority statement above is currently evidenced in Notion. This review did not establish a GitHub normative-file mirror of that statement. This matrix cites it for routing; it does not promote the Notion page or this document into a new universal normative source.

## 2. Classification and decision matrix

| Candidate | Correct scope classification | Who may decide now | What the decision may cover | Gates that remain after decision |
|---|---|---|---|---|
| **D7 — strict Direct-USDM conversion V2** | PRE-RICH Direct-USDM application profile + Cardano Adapter valuation contract; not a universal IMMORTAL formula change | Project owner / current specification authority, within the approved Preprod profile | Whether V2 exact/fail-closed semantics supersede the existing V1 FLOOR contract; exact scale, asset/network perimeter and failure rule | Versioned source/consumer contract, exact-asset binding, boundary tests, full consumer audit and compatibility review |
| **D8 — datum version and migration** | PRE-RICH datum semantics + Cardano Adapter ABI/factory/upgrade compatibility | Project owner may ratify the target datum meaning and migration invariants; technical encoding must be proposed by the implementation owner | Explicit version distinction between legacy Oracle-valued datum and new Direct-USDM datum; no silent reinterpretation; deterministic migration requirement | Issue #75 factory/hash topology; deterministic map μ; U1–U8 proof/conformance; atomic activation; no implementation or activation until all required evidence exists |
| **D9 — Claim recipient domain and aggregation** | PRE-RICH Claim settlement policy + Cardano validator realization; not a universal IMMORTAL settlement rule | Project owner / current specification authority, within frozen-payout and value-preservation constraints | Exact beneficiary/address domain, aggregation rule, and treatment of claimant-funded change | Same predicate in PrizeValidator and B1; valid-context CEK tests; ledger/min-ADA validity; no change to payout amount or settlement-value obligation |

The table identifies decision authority and post-decision gates. The project-owner ratification is separately recorded in Issue #74 comment #8253426774; read the dated addendum at the end of this document for the superseding status.

## 3. D7 — conversion contract: precise conflict to resolve

The existing `PRE-RICH-EEV-USDM-DIRECT-V1` source-set contract records **FLOOR**. Issue #74 requires exact conversion and fail-closed behavior for non-representable quantities. These are different acceptance contracts: silently replacing FLOOR would change which physical quantities are accepted.

For the approved Cardano Preprod tUSDM identity, the recorded scale is 1,000,000 atomic units per token and 100 protocol sub-units per token. The strict exact candidate is therefore:

`q >= 0`, `q mod 10,000 = 0`, and `EEV_Direct = q / 10,000`.

A non-zero remainder rejects; it is not rounded or floored into a protocol sub-unit.

Important distinction: FLOOR is an under-valuation for this positive quantity conversion; this review does not claim that FLOOR overstates EEV. The conflict is that the existing V1 contract accepts residual quantities under a different rule, while Issue #74 asks for exact representability. The decision must explicitly version the change rather than relabel V1.

A sufficient owner decision would have to say, in substance:

1. V2 is the new Direct-USDM source/consumer contract for the exact approved Cardano Preprod asset.
2. V2 supersedes V1 FLOOR for this B1 profile from an explicitly declared version/effective point.
3. Only exact multiples of 10,000 atomic units are representable; every non-zero remainder fails closed.
4. This does not create Mainnet asset eligibility, issuer redemption, USD/USDM parity, a new price Oracle, or a valuation for ADA/other assets.

This is a profile-level decision. It must not rewrite the universal EEV contract or infer USD parity.

## 4. D8 — datum and migration: separate semantic approval from technical adoption

The legacy B1 datum's `ppTotalLiquidity` is currently associated with Oracle-valued liquidity. The legacy adapter also projects only the protected fields represented in that datum. Reinterpreting the same stored datum as Direct-USDM EEV without an explicit version distinction would silently change the meaning of historical state.

The target decision should therefore require:

- an explicit datum/profile version discriminator or a distinct versioned datum representation;
- a defined meaning and unit for the Direct-USDM field;
- legacy decoding that preserves the old datum's original Oracle-valued meaning;
- a deterministic, versioned migration map `μ` from the exact activation state;
- no erasure, reduction or substitution of crystallized rights and obligations.

The precise serialization/constructor layout is a technical design choice to be proposed against the actual B1, PrizeValidator, MintPolicy and frontend factory consumers. The project owner can ratify the intended semantics; that does **not** make the chosen encoding or migration conformant.

The normative [Upgrade & Kernel Migration contract U1–U8](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/docs/01-contracts/14_UPGRADE_AND_KERNEL_MIGRATION.md) remains mandatory. In particular, migration requires new-kernel admission, rights preservation, protection non-regression, historical monotonicity, non-narrowing of Ω, one atomic activation, anti-trivialisation and reproducible disclosure. If the required gates cannot be demonstrated, activation must not occur.

Issue #75 owns the generated-factory/script-hash/deployment-topology reconciliation. A new datum or parameter can change the B1 hash and downstream MintPolicy identity. D8 cannot be implemented or activated independently of that work.

## 5. D9 — Claim recipient: the normative application rule is absent

The PRE-RICH system specification defines Claim as a single-use settlement of the frozen payout and requires exact economic-value preservation. It does not specify the Cardano address domain that constitutes payment to the claimant.

The source paths currently differ:

- PrizeValidator's `rawClaimantValue` aggregates outputs at the exact enterprise address `Address (PubKeyCredential owner) Nothing`.
- B1's `payoutPaidUsdm` searches by payment credential across staking-address variants and accepts an individual output whose value equals the required payout; it does not use the same address-and-aggregation predicate.

This is a source-level consistency gap. The synthetic CEK run characterized constructed contexts; it did not prove ledger-valid exploitability or settle the intended recipient policy.

Two policy families are possible:

**A. Exact enterprise-address domain.** The canonical claimant destination is `Address (PubKeyCredential owner) Nothing`. Both validators must use the same address predicate and the same aggregation rule. This is closest to PrizeValidator's current domain, but the final contract must still specify whether payout is one designated output or an aggregate, and how claimant-funded change at that same address is prevented from being misclassified as payout.

**B. Payment-credential domain.** Every output sharing the owner's payment credential is in the recipient domain, regardless of staking credential. Both validators must aggregate identically and define how claimant-funded change is separated from the settlement amount. A naive gross-output sum can count the claimant's own change as payout.

The current code does not authorize choosing A or B by inference. A decision must define (i) recipient identity, (ii) exact output/aggregation rule, (iii) change handling, and (iv) the equality condition against the frozen payout. This decision does not impose physical tUSDM settlement; settlement medium remains separate.

## 6. What is already decided — and what is not

- **Already recorded:** Issue #37 authority comment [#6387213299](https://github.com/LiberoNuvola/Immortal-Protocol/issues/37#issuecomment-6387213299) accepts only the exact configured Cardano Preprod tUSDM identity for its narrow physical-accounting role. It expressly does not establish Mainnet identity, issuer redemption, market parity, or USD/USDM conversion.
- **Already confirmed by Agent A:** the conditional QNE/R1 margin predicate `ΔEEV_Direct >= ΔProtectedCapital`; for Claim, `ΔEEV_Direct >= -Y` only when extinguishing liability Y is the sole ProtectedCapital change and every other protected component is invariant. This is not a blanket QNE claim and not a payout-medium rule.
- **Ratified at the semantic/profile level:** D7 exact/fail-closed V2 conversion superseding V1 FLOOR for the new B1 profile; D8 explicit legacy/V2 datum distinction plus rights-preserving atomic migration invariants; D9 exact enterprise recipient and complete-Value aggregation, with claimant-funded change excluded.
- **Still open technically:** precise Haskell constructor/CBOR encoding, ABI and consumer porting; proof of claimant-funded input/change attribution (including inputs at alternate staking addresses); CEK/ledger/min-ADA conformance; Issue #75 identity reconciliation and U1–U8 migration proof.
- **Separate adjacent item:** TicketIssued full Pool Value preservation remains outside the D7–D9 ratification scope and needs its own owner/issue routing. Do not add it silently to Issue #74.

## 7. Required next records and stop conditions

Before any production implementation handoff:

1. Preserve the owner decision in [Issue #74 comment #8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774) as the semantic authority record. Do not infer additional semantics beyond that comment.
2. Publish the exact profile/schema versions and their effective/legacy interpretation.
3. Use the separately recorded implementation handoff [Issue #74 comment #8253532626](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253532626) and its exact isolated branch/path allowlist. The prior test-only handoff remains ended and is not reused.
4. Coordinate D8 with Issue #75 and demonstrate the applicable U1–U8 migration obligations before activation.
5. Keep Issue #37's USD/USDM source, R1/Kc/Ω, deployment approval, first Issue admission and every existing Preprod gate independent and open until qualified.

No validator, ABI, datum/redeemer, factory, workflow, deployment, wallet, transaction, shared branch or ledger state is changed or authorized by this document. PR #76 remains Draft and unmerged.


## 8. Superseding project-owner ratification record — 2026-12-31

The earlier sections above were drafted before the project-owner decision and are superseded wherever they say D7–D9 remain undecided. The authoritative, scope-bounded ratification is [Issue #74 comment #8253426774](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253426774).

- **D7 — RATIFIED (semantics):** exact, fail-closed V2 conversion for the exact approved Preprod tUSDM unit; V2 supersedes V1 FLOOR for the new B1 Direct-USDM profile at an explicit version/effective boundary; legacy V1 meaning is preserved.
- **D8 — RATIFIED (target semantics and migration invariants):** legacy Oracle-valued datum meaning is preserved; V2 must be explicitly distinguishable; any migration must be deterministic, verifiable, atomic and rights/obligation-preserving. The serialization/constructor ABI is not ratified, and migration activation is not approved.
- **D9 — RATIFIED (recipient semantics):** exact enterprise address `Address (PubKeyCredential owner) Nothing`; aggregate complete Value at that exact address before valuation; other staking addresses with the same payment credential are excluded from the recipient output domain; no mandatory physical tUSDM settlement. The implementation must prevent claimant-funded change from being counted as payout.

**Not thereby closed:** the technical algorithm for attributing claimant-funded value from inputs at alternate staking addresses, net-Value conversion/rounding, Plutus Data tag/encoding, all application/relayer consumers, CEK and ledger validity, min-ADA, factory/script-hash topology, Issue #75 deployment compatibility, U1–U8 migration proof, R1/Kc/Ω completeness, Issue #37 USD/USDM source qualification and first-Issue gates.

The read-only [V2 Datum and Claim Technical Design Review](B1-DIRECT-USDM-V2-DATUM-AND-CLAIM-DESIGN-REVIEW-2026-12-31.md) records a concrete candidate and an explicit stop gate for the remaining D9 source-attribution issue. It is analysis, not a new normative decision. The bounded Agent B implementation handoff is separately recorded in [Issue #74 comment #8253532626](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74#issuecomment-8253532626).
