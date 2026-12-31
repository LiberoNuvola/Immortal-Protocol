# IMMORTAL / PRE-RICH — Agent Operating Instructions

**Updated:** 2026-12-31  
**Current operating baseline:** [Repo-wide Coordination Baseline 2026-12-24](docs/COORDINATION/REPO-WIDE-COORDINATION-BASELINE-2026-12-24.md).  
**Active B1 task addendum (2026-12-31):** [B1 Claim Direct-USDM CEK matrix handoff](docs/COORDINATION/AGENT-A-B1-CLAIM-DIRECT-CEK-MATRIX-HANDOFF-2026-12-31.md). This supplements the active baseline for the Claim test-design scope under Issue #74; it does not amend protocol semantics or authorize a Plutus write.  
**B1 Direct-USDM contract candidate (2026-12-31):** [B1 Direct-USDM Transition Contract — Freeze Candidate v0.1](docs/COORDINATION/B1-DIRECT-USDM-TRANSITION-CONTRACT-FREEZE-CANDIDATE-2026-12-31.md). This is a draft application-profile contract with explicit ratification items; it is not normative and does not authorize implementation, migration or deployment.  
**B1 Direct-USDM authority/ratification matrix (2026-12-31):** [B1 Direct-USDM Authority and Ratification Matrix](docs/COORDINATION/B1-DIRECT-USDM-AUTHORITY-AND-RATIFICATION-MATRIX-2026-12-31.md). Non-normative routing analysis; D7–D9 semantic decisions were ratified by the project owner in Issue #74 comment #8253426774. Technical encoding, source-attribution proof, migration, conformance and deployment gates remain open.  
**B1 Direct-USDM V2 technical handoff (2026-12-31):** [B1 Direct-USDM V2 Technical Implementation Handoff](docs/COORDINATION/B1-DIRECT-USDM-V2-TECHNICAL-HANDOFF-2026-12-31.md). Bounded Agent B Haskell task on an isolated branch from exact SHA `fa6bc29a230cd84027c1163f75996adbb066f0eb`; no shared-branch writes, CI, factory-mirror replacement or migration activation.  
**B1 Direct-USDM V2 datum/Claim design review (2026-12-31):** [B1 Direct-USDM V2 Datum and Claim Technical Design Review](docs/COORDINATION/B1-DIRECT-USDM-V2-DATUM-AND-CLAIM-DESIGN-REVIEW-2026-12-31.md). Read-only cross-consumer design review; proposes versioned datum/ABI and Claim margin predicates, and records the unresolved claimant-funded input source-attribution stop gate.  
**File-level transfer register:** [IMMORTAL Porting Matrix 2026-12-24](docs/COORDINATION/IMMORTAL-PORTING-MATRIX-2026-12-24.md).  
**Historical baseline:** [Repo-wide Coordination Baseline 2026-11-06](docs/COORDINATION/REPO-WIDE-COORDINATION-BASELINE-2026-11-06.md).  
**Historical checkpoint:** [Repository-Wide Branch & Evidence Checkpoint](docs/COORDINATION/REPO-WIDE-BRANCH-CHECKPOINT-2026-10-21.md).

This file is the repository-wide routing and safety index. It does not assign protocol authority or replace normative specifications, GitHub Issues, evidence artifacts, or the current Control Center. The 2026-12-24 baseline supersedes the 2026-11-06 baseline for current role routing, branch state and transfer decisions after acceptance into the shared working lane.

## Agent roles

- **Agent A — PRE-RICH economics / first Preprod Issue:** #37 USD/USDM and EEV/source evidence, ProtectedCapital PA1–PA7, R1/Kc/QNE and deployment-bound approval; #20 authoritative expiry policy and issuance-state snapshot; #41 read-only Treasury receipt journal/carrier evaluation. A also owns the requirement and application-level semantics for ticket identity/serial tasks #53/#54/#58.
- **Agent B — Cardano security / on-chain implementation / Adapter / execution evidence:** #43 BeaconRegistry adversarial characterization; #42 B42-A credential boundary then B42-B provider qualification; Plutus/validator implementation and Cardano integration/lifecycle evidence after admission prerequisites. For #53/#54/#58, B owns Plutus/on-chain implementation and ledger conformance; A owns the requirement and approves business/migration consequences. Any Plutus write requires an explicit scoped handoff.
- **Agent C — Materios B3:** C1 bootstrap/authority provenance, C2 exact historical storage proof, C3 independent verifier, C4 trust-model disposition. Sole lane: `work/b3-materios-provenance-evidence`. Detailed B3-B archive mission: [Agent C B3-B mission](docs/COORDINATION/AGENT-C-B3-B-ARCHIVE-NODE-MISSION-2026-11-06.md).
- **Agent D — Local development-agent enablement:** Issue #39; read-only D0/D1 first, later writes only in an isolated worktree with explicit task/path/command allowlist. Cormia is separate from this IMMORTAL critical path.
- **Agent E — Arb Agent:** exclusive sibling repository `LiberoNuvola/PRE-RICH-AEP-Arb-Agent`, existing branch `Immortal-Protocol`; synthetic/read-only E0–E6 only unless a separate owner-approved gate authorizes more. No write in IMMORTAL or Cormia.

Agent labels are coordination roles, not protocol actors, principals, signers or autonomous authorities. Agent F/G are not registered roles. Any future split must be a bounded package with owner, issue, dependencies, path allowlist and acceptance criteria.

## Branch lanes

- `main`: protected curated release snapshot; no direct development.
- `work/immortal-green-closure`: shared A/B integration lane. Single writer at a time; pushes serialized. Agent B remains read-only on A-owned/shared paths until an explicit Agent A/coordination handoff records release SHA, exact paths, time/window and confirmation that A paused those paths.
- `work/b3-materios-provenance-evidence`: Agent C only.
- Arb sibling repository branch `Immortal-Protocol`: Agent E only.
- Agent D uses a separate local project/worktree; no default write access to A/B/C worktrees.
- Current source PR branches #59–#64 are based on the curated `main` snapshot and do not share direct merge ancestry with the current `work` head. Use the Porting Matrix; do not merge/cherry-pick entire PRs or treat a PR branch as the Git base for `work`.

## Required task record and write discipline

Before work, every task must record: role/owner, repository, branch, exact starting SHA, allowed paths, objective, dependencies, commands/tests, required evidence, and stop conditions. Before each write, refetch branch HEAD and inspect the changed-path diff. For files from PRs #59–#64, perform a three-way content comparison against the common ancestor/source and the exact destination file. After work, record ending SHA, exact CI/workflow runs, artifacts and digests, and unresolved limits.

Do not write outside the task allowlist. `plutus/Types.hs` changes require cross-validator impact review. Shared workflow changes require explicit path-owner coordination. No concurrent pushes to the shared ref. Do not alter frozen economic constants, formulae, price ladder, expiry semantics, V3, Reveal, BeaconRegistry ABI or Materios trust assumptions without a separately authorized, evidence-backed task.

No bulk merge, cherry-pick, branch deletion/rename, rebase, deployment, wallet signature, on-chain transaction or automatic promotion is authorized by this index. A documentation-only coordination PR is not a technical port or write handoff.

## Evidence discipline

Code presence, fixture counts, workflow wiring, successful build, endpoint availability, stale data, synthetic witnesses, or tests on another SHA are not proof of current-head readiness. Record evidence as E0 source, E1 test, E2 CEK, E3 local ledger, E4 Preprod, or E5 Mainnet, and classify each claim as implementation, tested-on-exact-SHA, observed, qualified, certified, historical, hypothesis or open. Missing evidence is UNKNOWN, not PASS. A CI green badge is not a protocol certificate.

`READY_FOR_WALLET_REVIEW` is a human review gate only. Only the project owner may personally review and sign the actual purchase from their connected wallet. Agents never custody keys, sign, submit or perform financial/on-chain actions on the owner's behalf.

## First Preprod Issue guard

The first real ticket remains BLOCKED until B0 security disposition, qualified Option B USD/USDM source, current same-candidate EV1–EV7, PA1–PA7/source evidence, deployment-bound R1/Kc/QNE/viability, versioned expiry policy/issuance state, B2/Counter/control bindings, and authoritative Issue witness all refer to the same approved candidate/deployment snapshot. One hundred sub-units per USDM is an accounting convention, not a 1:1 USD parity guarantee. The Treasury receipt journal is observational and grants no spending or posting authority.

## B3 mission preservation

The previous root-level Materios archive-node instructions have been preserved, with the working lane scoped to Agent C, in [AGENT-C-B3-B-ARCHIVE-NODE-MISSION-2026-11-06.md](docs/COORDINATION/AGENT-C-B3-B-ARCHIVE-NODE-MISSION-2026-11-06.md). They no longer define the mission of every worker using the shared green branch.
