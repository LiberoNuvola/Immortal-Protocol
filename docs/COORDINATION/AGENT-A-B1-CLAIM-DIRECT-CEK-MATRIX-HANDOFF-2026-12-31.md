# B1 Claim — Direct-USDM CEK differential handoff

**Date:** 2026-12-31  
**Repository:** `LiberoNuvola/Immortal-Protocol`  
**Documentary baseline:** `work/immortal-green-closure` @ `fa6bc29a230cd84027c1163f75996adbb066f0eb`  
**Classification:** coordination and test-only handoff; the R1/QNE margin criterion is confirmed by Agent A; no production implementation authority.  
**Status:** The first authorized Agent B test-only handoff has completed. Compiled CEK characterization now confirms that the current PrizeValidator and B1PrizePool both accept three Claim contexts, including two with negative Direct-margin delta. FundTreasury ADA/tUSDM substitution is also reproduced in a synthetic CEK context. These are E2 synthetic findings only; no production implementation is authorized.

## 1. Why this addendum exists

This handoff integrates the Claim/Direct analysis into the existing B1 transition-correctness work. It does **not** create a parallel protocol stream and does not widen PR #73.

The three repository work items have separate scopes:

| Work item | Scope | Relationship |
|---|---|---|
| [PR #73 — preserve B1 Pool Value during Reveal](https://github.com/LiberoNuvola/Immortal-Protocol/pull/73) | Exact physical Pool `Value` preservation during `TicketRevealed` | Separate, bounded Reveal change; keep unchanged |
| [Issue #74 — bind B1 FundTreasury EEV to approved physical Preprod tUSDM](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74) | Direct-USDM source perimeter for `FundTreasury`, with a required Claim falsification test | **Parent work item for this Claim test handoff** |
| [Issue #75 — reconcile stale B1 factory bundle](https://github.com/LiberoNuvola/Immortal-Protocol/issues/75) | Generated factory parity, parameterized script identities and historical deployment compatibility | Separate artifact/deployment work; do not mix into this test package |

Issue #74 required a compiled CEK Claim counterexample in which a loss of the Pool's Direct asset is offset in Oracle-valued accounting while represented protected components remain unchanged. That test has now run on an isolated branch. The results are recorded in §2.5 and do not constitute asset-identity qualification or ledger-validity evidence.

## 2. Current evidence disposition

### 2.1 Existing compiled Claim characterization

The existing test in `plutus/test/B1DirectUsdmTransitionCharacterizationTest.hs` evaluates PrizeValidator and B1PrizePool against one shared synthetic `TxInfo`. Both compiled predicates accept the documented Claim fixture:

- qualified tUSDM in Pool: 4,000,000 → 2,000,000 atomic units;
- Direct EEV: 400 → 200 USDM sub-units;
- Claim and liability extinguished: 200 sub-units;
- `ΔProtectedCapital = -200`;
- `Δm_Direct = -200 - (-200) = 0`;
- the holder receives an Oracle-equivalent foreign asset and no physical tUSDM.

**Classification:** compiled synthetic CEK positive characterization; margin-neutral. It is not a Direct-margin breach and must not be relabelled as an erosive Claim.

### 2.2 Source-level countermodel

The source audit provides an arithmetic countermodel:

- Direct EEV: 100 → 50 (loss 50);
- another Oracle-valued Pool component: 0 → 49;
- Oracle Pool EEV: 100 → 99;
- Claim / ProtectedCapital reduction: 1;
- Oracle margin delta: 0;
- Direct margin delta: (1 - 50 = -49).

This demonstrates that Oracle reconciliation does not mathematically imply Direct non-erosion. It is source-level arithmetic, **not** a constructed or evaluated transaction.

### 2.3 Candidate boundary family

For the parameterized handoff family, at `c=200, d=50, r=0, H_in=H_out=0`:

| Quantity | Before | After | Delta |
|---|---:|---:|---:|
| Oracle EEV | 570 | 370 | -200 |
| Direct EEV | 400 | 150 | -250 |
| ProtectedCapital | 200 | 0 | -200 |
| Oracle margin | 370 | 370 | 0 |
| Direct margin | 200 | 150 | **-50** |

This is a candidate arithmetic boundary vector. It is **not yet a CEK result** and does not prove that the complete transaction context satisfies all validator predicates.

### 2.4 Separate parametric settlement model

The companion `Claim_Direct_Margin_Model_2026-12-31.xlsx` explores a second, differently parameterized illustration: `Y=100`, Direct loss `T=150`, and `H_ADA=50` USDM sub-units per ADA. It balances the two assets with an 80-sub-unit tUSDM holder output, 0.4 ADA to the holder, a net 1 ADA Pool inflow and 1.4 ADA external source input. It leaves 70 tUSDM sub-units in a distinct “other output” and obtains `Δm_Direct=-50`.

This model is an arithmetic construction, **not CEK/Preprod evidence**. The separate 70-sub-unit tUSDM output must map to an already authorized transaction purpose; balanced Value alone does not authorize an output. `H_ADA` is an analytic ADA Oracle-price parameter, not a live quote or protocol constant. It must not be confused with `H_in/H_out` below.

### 2.5 Executed compiled CEK differential — exact tested head

The authorized test-only branch completed its first evidence package:

- Branch: `test/b1-claim-direct-cek-differential-20261231`.
- Base: `fa6bc29a230cd84027c1163f75996adbb066f0eb`.
- Tested HEAD: `520354c2b2d07707c34891197fb76e1c4c82793d` (five commits ahead, zero behind; the only changed path is `plutus/test/B1DirectUsdmTransitionCharacterizationTest.hs`).
- Workflow: [Haskell Semantic Conformance #52892536107](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/52892536107), `workflow_dispatch`, **SUCCESS**; `haskell-conformance` job `163747779721`.
- Command: `cabal test b1-direct-usdm-transition-characterization-tests --test-show-details=direct`.

Both compiled validators accepted every shared-`TxInfo` Claim context:

| Claim vector | Pool Direct EEV delta | Represented ProtectedCapital delta | Direct-margin delta | PrizeValidator | B1PrizePool |
|---|---:|---:|---:|---|---|
| Erosive | -100 | -50 | **-50** | ACCEPT | ACCEPT |
| Exact boundary | -50 | -50 | 0 | ACCEPT | ACCEPT |
| One sub-unit beyond | -51 | -50 | **-1** | ACCEPT | ACCEPT |

In all three cases the Oracle-valued Pool EEV moves from 820 to 770, matching Claim amount 50. The test fixture holds the represented non-liability protected components unchanged and at zero (including unresolved reserve/worst-case exposure and locked Jackpot); the pending liability alone falls by 50. The recorded `ΔProtectedCapital=-50` therefore applies to this fixture, not to a general state with nonzero reserve or other H terms. The test reconciles ADA, native assets, ticket and Pool Value, includes a 200,000-lovelace fee, and has no mint.

The test also confirms the source-derived output asymmetry for these contexts: the enterprise payout output is exactly 50, while a separate base/staking output shares the owner's payment credential and carries the remaining tUSDM. PrizeValidator's claimant aggregation is exact-enterprise-address scoped; B1's payout check searches individual outputs by payment credential. Both predicates nevertheless accept the constructed contexts. This is a confirmed compiled-code acceptance result, not merely a source-level hypothesis.

**Critical asset-identity limitation:** the fixture's tUSDM-labelled asset is synthetic (`policy = 28 bytes of 0x0b`; asset name = ASCII `tUSDM`). It is **not** the Issue #37 approved Preprod unit (`e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c90014df10745553444d`). The CEK result characterizes the current generic Oracle-valued basket logic; it does not prove behavior when the official Preprod asset identity is bound, and it does not test an asset-identity parameter because the current B1 ABI does not receive one.

The same suite reproduced the FundTreasury counterexample in a synthetic context: tUSDM-labelled quantity `10,000,000 → 9,000,000` atomic units; ADA `1.6 → 2.7`; Oracle Pool EEV `1,000 → 1,010`; represented ProtectedCapital delta `0`; compiled B1 FundTreasury **ACCEPT**. Direct EEV falls by 100 while Oracle-valued liquidity rises by 10. This reproduces the accounting mismatch but carries the same synthetic-asset limitation.

**Interpretation of PASS:** the characterization suite passes because it successfully records the current predicates' acceptance. It is not a security regression suite asserting that erosive Claims should pass; under the confirmed Agent A R1/QNE criterion, the erosive and one-sub-unit-breach rows are counterexamples to margin preservation, while the exact-boundary row is neutral. No validator fix was made.

**Remaining evidence gaps:** no ledger minimum-ADA qualification, transaction-size/ledger validation, Yaci/local-ledger, Preprod or Mainnet execution; no proof of exploitability. The test does not exercise the official Issue #37 asset identity, nonrepresentable atomic-to-subunit conversion residues, arbitrary non-canonical quoted assets, or insufficient Direct-token cases. The test helper's integer conversion is not a validator-enforced fail-closed Direct profile. External H is not demonstrated by this B1 fixture. R1/Kc/Ω remain open.

## 3. Variables and R1/QNE margin criterion

For the supplied differential family:

- `c`: holder-compartment gross Oracle value and Claim amount extinguished from an initial pending liability of 200;
- `d`: change in the Pool's Oracle ADA contribution (not a raw ADA quantity);
- `r`: tUSDM atomic remainder, with the supplied grid using `r ∈ {0,1}`;
- `ε = 0` for `r=0`, and `ε = 1` for `0<r<10,000`;
- `H_in`, `H_out`: other aggregate ProtectedCapital components, **not** the ADA Oracle price;
- `ΔH = H_out-H_in`;
- `k`: tUSDM atomic units in the holder compartment in the parameterized mix; the candidate values are `0`, `floor((c-30)/2)`, and `c-30`, with coincident mixes deduplicated.

All monetary values in the matrix are USDM sub-units unless stated otherwise. ADA quantities are lovelace; tUSDM quantities are token atomic units.

The supplied equations are:

```text
Δm_Oracle = -ΔH
Δm_Direct = -d-ε-ΔH

EEV_Oracle_pre  = 570
EEV_Oracle_post = 570-c

EEV_Direct_pre  = 400
EEV_Direct_post = 400-c-d-ε

PC_pre  = 200+H_in
PC_post = 200-c+H_out
```

The R1/QNE transition margin-preservation criterion is:

```text
ΔEEV_Direct >= ΔProtectedCapital
equivalently Δm_Direct >= 0
```

**Agent A economic-owner disposition:** the condition `ΔEEV_Direct >= ΔProtectedCapital` is the necessary transition condition for a state change to qualify as a QNE / R1 margin-preserving candidate, because `b_D = EEV_Direct - ProtectedCapital` and `Δb_D >= 0` is algebraically equivalent. For a `TicketClaimed(Y)` transition where the only ProtectedCapital change is extinguishing that liability and all other protected components remain unchanged, `ΔProtectedCapital = -Y`, hence the Claim-specific QNE condition is `ΔEEV_Direct >= -Y`. If any other protected component changes, use the complete measured `ΔProtectedCapital`, not `-Y` alone.

This decision does **not** classify every Claim transaction as a QNE witness, does not require the Pool's physical tUSDM decrease to equal `Y`, and does not create an exact-asset settlement rule. It only defines the margin-preservation criterion when a Claim is relied upon as a QNE/R1-preserving transition. R1/Kc/Ω as a whole remains open. The CEK test must first report the actual compiled behavior; it must not assume in advance that the current B1 predicate accepts or rejects an adversarial vector.

Do not collapse different boundaries:

- Direct final non-negativity: `H_out <= 200-d-ε`;
- Direct non-erosion: `H_out <= H_in-d-ε`;
- Oracle final non-negativity: `H_out <= 370`.

For the reference slice `c=200,d=50,r=0,H_in=100`, the respective caps are 150, 50 and 370. A non-negative final margin is not the same as a preserved margin.

**H ownership caution:** `H_in/H_out` represent other protected-capital components. A B1-only CEK fixture must not claim to test H unless those components are actually represented and bound in the state carrier being evaluated. Use a zero-H fixture only when the relevant additional protected components (including locked Jackpot where applicable) are demonstrably zero and preserved. The separate `H_ADA` symbol in the companion model means ADA quote and is unrelated.

## 4. Independently checked differential arithmetic matrix

The 20 supplied matrix rows were recalculated from the equations above. Formula deltas reconcile with zero arithmetic mismatches. This check is an arithmetic review of the spreadsheet, **not** a CEK execution.

| ID | c | d | r | H_in | H_out | ε | ΔEEV Direct | ΔPC | Δm Direct | mD post |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| M01 | 200 | 50 | 0 | 100 | 100 | 0 | -250 | -200 | -50 | 50 |
| M02 | 200 | 0 | 0 | 100 | 100 | 0 | -200 | -200 | 0 | 100 |
| M03 | 200 | 0 | 1 | 100 | 100 | 1 | -201 | -200 | -1 | 99 |
| M04 | 200 | -1 | 1 | 100 | 100 | 1 | -200 | -200 | 0 | 100 |
| M05 | 200 | 50 | 0 | 100 | 50 | 0 | -250 | -250 | 0 | 100 |
| M06 | 200 | 50 | 0 | 100 | 150 | 0 | -250 | -150 | -100 | 0 |
| M07 | 200 | 50 | 0 | 100 | 151 | 0 | -250 | -149 | -101 | -1 |
| M08 | 200 | 50 | 0 | 100 | 370 | 0 | -250 | 70 | -320 | -220 |
| M09 | 200 | 50 | 0 | 100 | 371 | 0 | -250 | 71 | -321 | -221 |
| M10 | 200 | 50 | 0 | 200 | 200 | 0 | -250 | -200 | -50 | -50 |
| M11 | 200 | 50 | 0 | 201 | 201 | 0 | -250 | -200 | -50 | -51 |
| M12 | 200 | 50 | 0 | 370 | 370 | 0 | -250 | -200 | -50 | -220 |
| M13 | 200 | 50 | 0 | 371 | 371 | 0 | -250 | -200 | -50 | -221 |
| M14 | 50 | 50 | 0 | 100 | 100 | 0 | -100 | -50 | -50 | 50 |
| M15 | 100 | 50 | 0 | 100 | 100 | 0 | -150 | -100 | -50 | 50 |
| M16 | 200 | 50 | 0 | 100 | 100 | 0 | -250 | -200 | -50 | 50 |
| M17 | 200 | 199 | 1 | 100 | 100 | 1 | -400 | -200 | -200 | -100 |
| M18 | 200 | 200 | 0 | 100 | 100 | 0 | -400 | -200 | -200 | -100 |
| M19 | 200 | -1 | 0 | 100 | 100 | 0 | -199 | -200 | 1 | 101 |
| M20 | 200 | -2 | 1 | 100 | 100 | 1 | -199 | -200 | 1 | 101 |

Rows M10–M13 also cross pre/post non-negativity boundaries; their arithmetic status must not be mistaken for admissible CEK fixtures without checking every underlying state constraint. M17 is a positive physical Pool balance of 9,999 tUSDM atoms but a Direct integer floor of zero. M18 is the exact zero-Pool boundary. Neither is interchangeable with the positive-Direct-EEV profile.

## 5. Per-asset quantities and a correction required before fixture construction

The original derivation gives the following post-transition compartment quantities:

```text
Pool ADA      = 5,000,000 + 20,000·d           lovelace
Pool tUSDM    = 10,000·(400-c-d) - r           atomic units
Holder ADA    = 1,600,000 + 20,000·(c-30-k)    lovelace
Holder tUSDM  = 10,000·k                       atomic units
Prize ADA     = 5,000,000                      lovelace (unchanged)
Rest ADA      = 13,800,000 - 20,000·(c+d-k)    lovelace
Rest tUSDM    = 10,000·(c+d-k) + r             atomic units
Fee ADA       = 200,000                        lovelace
```

The fixed `Prize ADA = 5,000,000 lovelace` row is present in the original derivation but absent from the handoff workbook's `Quantities` sheet. Without it, the sheet's ADA subtotals are short by exactly 5,000,000 lovelace. Adding the unchanged Prize compartment reconciles each of the nine quantity rows to:

- total ADA including fee: 25,000,000 lovelace;
- total tUSDM: 4,000,000 atomic units.

For CEK fixture construction, retain this fixed Prize component. Do not copy the incomplete ADA sum from the handoff sheet.

Additional boundaries from the original derivation:

- `1 <= c <= 200`; where the fixed F unit remains with the holder, `c >= 30`;
- `0 <= k <= c-30`;
- non-negative tUSDM remainder requires `d >= k-c`;
- ADA contribution representation requires `d >= -170`;
- positive physical Pool tUSDM requires `d <= 399-c`;
- `d=400-c,r=0` is a zero-tUSDM Pool boundary, outside the positive-tUSDM Direct profile;
- the rest-ADA bound is `d <= 690-c+k` and is not active before the upper positive-Pool bound in the stated family.

The original derivation reports 8,500 sampled rows, 34 distinct `d` values and summary counts for valid/invalid/erosive/invariant/improving rows. The complete `Assi` sheet containing the 34-value `d` axis was not available among the supplied files inspected for this handoff. Therefore those grid counts remain **source-reported, not independently reproduced**; the 20 explicit matrix rows and their formulas were independently checked. The supplied 20-row CEK matrix is not a reproduction of the 8,500-row grid.

## 6. CEK test design and acceptance discipline

The test-only package should use the existing compiled validator factories and one shared balanced synthetic `TxInfo` for PrizeValidator and B1PrizePool, so both predicates evaluate the same context.

For every adversarial vector, preserve all unrelated predicates and bind them to real fixture objects:

1. Exact B1 Pool singleton input and unique continuing output; exact Prize input/output identity and status transition.
2. Ticket policy/name and ticket-owner derivation from typed inputs; correct owner signature.
3. Claim amount, Prize amount, datum fields, Pool/Prize cross-hashes, and all frozen continuing fields.
4. Oracle reference input, exact singleton, publisher, quote set, quote timestamps and validity interval.
5. The Prize continuation's exact physical `Value` preservation; do not confuse this with the B1 Pool `Value`.
6. ADA and native-asset conservation per asset, including the fixed Prize ADA row and fee; no implicit mint/burn.
7. Every output must have an identified existing transaction purpose. The “other output” in the companion settlement model is not authorized merely because the aggregate Value balances.
8. Keep ADA lovelace, tUSDM atoms, RU and USDM sub-units in separate unit domains.

Minimum differential cases:

| Case | Expected role in test |
|---|---|
| Existing margin-neutral Claim | Positive control; both compiled predicates should continue to accept |
| Oracle-flat / Direct-erosive | Required falsification candidate; record both actual compiled predicate results |
| Exact Direct boundary | `Δm_Direct=0`; verify exact integer-unit behavior |
| One-sub-unit violation | `Δm_Direct=-1`; distinguish from the boundary |
| Direct improvement | `Δm_Direct>0`; ensure no accidental false rejection by any adopted profile rule |
| Phase pair | Same Oracle result for `r=0` and `r=1`; demonstrate ceiling/floor phase separation |
| Mix pair | Same `c` with ADA-only, mixed and tUSDM-heavy holder mixes; deduplicate coincident `k` values |
| H boundary | Only at the profile/state layer that owns and actually binds `H_in/H_out`; not a B1-only claim without those state components |

The completed CEK run records tested source SHA `520354c2b2d07707c34891197fb76e1c4c82793d`, isolated base `fa6bc29a230cd84027c1163f75996adbb066f0eb`, workflow/job identity, one shared synthetic `TxInfo`, and separate actual outcomes for PrizeValidator and B1PrizePool. This is E2 synthetic compiled-code evidence only. It is not Yaci/local-ledger, Preprod or Mainnet proof. See §2.5 for the exact results and limitations.

## 7. Routing, owners and stop conditions

- **Economic/specification owner (Agent A):** has confirmed the R1/QNE criterion above. The existing tUSDM EEV identity/conversion is scoped to the approved Preprod profile; this decision does not approve any unqualified token, Oracle source, or exact settlement medium.
- **On-chain owner (Agent B / assigned B1 owner):** Agent A has issued a test-only scoped handoff. Exact branch: `test/b1-claim-direct-cek-differential-20261231`, created from `fa6bc29a230cd84027c1163f75996adbb066f0eb`. Exclusive write allowlist: `plutus/test/B1DirectUsdmTransitionCharacterizationTest.hs`.
- **Task window:** one isolated branch/work window, effective with the handoff recorded on 2026-12-31 and ending with the first evidence package or any scope-expansion request. Agent A has paused changes to the allowlisted test path for this window; shared `work/immortal-green-closure` remains single-writer and is not released.
- **Completed objective:** the authorized first test window produced a shared-`TxInfo` differential with the existing margin-neutral control, an erosive vector, an exact boundary and a one-sub-unit breach. Both compiled predicates accepted all three new contexts. The evidence does not qualify ledger validity or the official Preprod asset identity; see §2.5. The test-only handoff window ended with this first evidence package.
- **Candidate Pool arithmetic:** for an illustrative `Y=50` sub-unit vector, Pool tUSDM `4,000,000 → 3,000,000` atoms (Direct EEV `400 → 300`, delta `-100`), while Pool ADA `10,000,000 → 11,000,000` lovelace with a synthetic CEK fixture quote of `50` sub-units/ADA (not a live or newly qualified Oracle quote; Oracle contribution `420 → 470`). Oracle Pool EEV therefore moves `820 → 770`, matching `Y=50`, while ProtectedCapital falls by `50` if all other components are fixed. The resulting Direct margin delta is `-100 - (-50) = -50`. This is a target arithmetic vector, not yet a CEK-valid transaction.

- **Candidate output routing to test (source-based hypothesis):** the current `PrizeValidator.rawClaimantValue` builds the exact enterprise address `Address (PubKeyCredential owner) Nothing` and aggregates only outputs at that address. B1 `payoutPaidUsdm`, by contrast, matches any output whose payment credential is the owner and accepts when an individual matching output has exactly the required value. First test whether the same owner's ordinary base/staking change output can carry the remaining 500,000 tUSDM atoms without being counted in the Prize enterprise-address aggregate, while the enterprise payout output remains exactly 50 sub-units. This avoids inventing a third-party recipient, but remains a source-based hypothesis until both compiled validators are evaluated on the same balanced `TxInfo`.
- **Illustrative per-asset balance for that hypothesis:** Pool input `4,000,000` tUSDM + `10,000,000` lovelace; Pool output `3,000,000` tUSDM + `11,000,000` lovelace. The owner spends two UTxOs with the same payment credential: the Ticket-bearing input contains `2,800,000` lovelace, and a second owner input contains `1,600,000` lovelace. The owner enterprise output contains the Ticket NFT, `500,000` tUSDM and `1,600,000` lovelace; the same owner's base/staking change output contains `500,000` tUSDM and `1,600,000` lovelace. The Prize continuation remains unchanged at `5,000,000` lovelace. A `200,000` lovelace fee balances ADA: inputs `19,400,000`; outputs `19,200,000` plus fee `200,000`. tUSDM balances: `4,000,000` in = `3,000,000 + 500,000 + 500,000` out. The enterprise output's synthetic EEV is exactly `Y=50` (1.6 ADA floor contributes zero, 500,000 tUSDM at quote 100 contributes 50); the base/change output has the same payment credential with a staking credential. The source path suggests Prize ignores the latter while B1's per-output search can see it. This is a fixture blueprint only: verify the exact stake-address constructor, min-ADA sufficiency under the relevant protocol parameters, and all datum/Oracle/signature predicates. If any of these are not satisfied, stop and report rather than weakening them.
- **Acceptance evidence obtained:** tested SHA and run/job identity are recorded in §2.5; the fixture records a shared balanced synthetic `TxInfo`, per-asset balance, Pool/Prize continuity, and separate CEK outcomes. This does not supply ledger min-ADA, Yaci or official-asset-identity proof. No production predicate change.
- **Stop condition:** if the surplus tUSDM leaving the Pool cannot be assigned to an existing authorized purpose/change output without inventing a recipient, if ledger-minimum/output validity cannot be represented, or if any unrelated predicate requires an ABI/economic/production change, stop and report the blocker instead of weakening the fixture or adding an arbitrary output.

## 8. Non-interference

This is a documentation and test-only coordination artifact. The only approved on-chain-side write is the existing CEK test file on the isolated Agent B branch named in §7.

No action is authorized or claimed on:
- production Haskell/Plutus source or compiled validator artifacts;
- PR #73 Reveal guard or its branch;
- Issue #75 generated factory mirrors, script identities or deployment topology;
- `work/immortal-green-closure` or `main` (no shared-branch write is released);
- any file outside the single test-file allowlist in §7;
- production workflow, deployment, wallet, signing, transaction submission, reference scripts or ledger state. (The one Haskell Semantic Conformance workflow execution described in §2.5 was performed by Agent B as part of the authorized test-only handoff; no CI or workflow edits were made.)

The current working PR #73 remains Draft and separate. Issue #74 remains the parent for the Claim/FundTreasury Direct-USDM work. This document is an addendum to the active coordination index and a scoped test-only handoff. It does not approve a validator change, new predicate, exact settlement policy, ABI change, deployment, or ledger action.

## 9. Inputs and references

User-supplied read-only handoff:
- `Claim_Direct_CEK_Matrix_RO_2026-12-31(1).xlsx` — SHA-256 `8d865fd71ee4e901a9e4231fe36de389921c86a5a5aef36bef3d724a09d4eaae`.
- `Claim_Direct_CEK_Handoff_RO_2026-12-31(1).md` — SHA-256 `c0bc2ee9a78a71e80f2b6404cdc77b4804ce77c954178711734f9616c9633b6f`.
- Companion parametric model: `Claim_Direct_Margin_Model_2026-12-31.xlsx` — SHA-256 `ab475d445be1147929540c2ee0f5303132e49bf8d8647991b83582a470ada80e`.
- Original derivation text: `Markdown incollato(20261231-014920).md`; records the 8,500-row family and fixed Prize ADA component.

Repository references pinned to the documentary baseline:
- [Issue #74](https://github.com/LiberoNuvola/Immortal-Protocol/issues/74) — parent Claim/FundTreasury Direct-USDM work.
- [PR #73](https://github.com/LiberoNuvola/Immortal-Protocol/pull/73) — bounded Reveal Pool Value preservation; keep separate.
- [Issue #75](https://github.com/LiberoNuvola/Immortal-Protocol/issues/75) — generated factory/deployment reconciliation; keep separate.
- [Issue #37](https://github.com/LiberoNuvola/Immortal-Protocol/issues/37) — approved Preprod tUSDM identity and source qualification limits.
- [R1 B1 Direct-USDM transition-delta audit](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/docs/COORDINATION/AGENT-A-R1-B1-DIRECT-USDM-TRANSITION-DELTA-VERIFICATION-2026-11-15.md).
- [Existing B1 Direct-USDM Claim/FundTreasury CEK characterization](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/docs/COORDINATION/AGENT-A-B1-DIRECT-USDM-CEK-CLAIM-FUND-2026-11-15.md).
- [B1PrizePool.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/B1PrizePool.hs).
- [PrizeValidator.hs](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/PrizeValidator.hs).

---

**Disposition:** the R1/QNE transition criterion remains `ΔEEV_Direct >= ΔProtectedCapital`; for a liability-only Claim it reduces to `ΔEEV_Direct >= -Y`. The first isolated compiled CEK run confirms that current PrizeValidator and B1PrizePool accept both an erosive (`Δmargin=-50`) and a one-sub-unit-breach (`Δmargin=-1`) Claim context, as well as the exact (`Δmargin=0`) boundary. FundTreasury also accepts the synthetic ADA/tUSDM substitution context while Direct EEV falls. These are confirmed E2 synthetic acceptance findings, not ledger-validity or official-asset-identity proof. No implementation authority is created by this evidence. R1/Kc/Ω, Direct-profile/ABI implementation, asset-identity binding, conversion-boundary tests, ledger qualification and deployment certification remain OPEN.
