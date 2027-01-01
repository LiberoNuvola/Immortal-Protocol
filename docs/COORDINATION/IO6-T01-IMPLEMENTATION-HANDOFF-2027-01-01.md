# IO6 T01 — isolated implementation task record (draft handoff)

**Status:** WORKTREE PREPARED — IMPLEMENTATION HANDOFF PENDING — NO SOURCE CODE WRITTEN.

## Task identity

- **Role / owner:** Agent B — Cardano security and Plutus implementation.
- **Requirement owner / handoff authority:** Agent A / Project Owner.
- **Repository:** `LiberoNuvola/Immortal-Protocol`.
- **Dedicated branch:** `work/io6-t01-lock-singleton-continuity-20270101`.
- **Exact starting SHA:** `fa6bc29a230cd84027c1163f75996adbb066f0eb`.
- **Local worktree:** `E:\AI\02-IMMORTAL-PROTOCOL\worktrees\io6-t01-lock-singleton-continuity-20270101`.
- **Shared branch:** `work/immortal-green-closure` — READ-ONLY; no writes planned.
- **Baseline:** `AGENTS.md`, Repo-Wide Coordination Baseline 2026-12-24, and current IO6 T01 specification in the Notion Workpaper §31 / Authority Addendum §24.

## Objective

Implement and locally qualify only the structural T01 mechanics for a dedicated IO6 Lock State object:

1. One-shot mint authority bound to one exact seed TxOutRef.
2. Same-transaction initialization binding: mint exactly one marker and create exactly one canonical v0 Lock State output for that marker, enforced on-chain.
3. Per-lock (marker / lockId) state transition: consume the exact current state and create exactly one successor, preserve immutable bindings, increment version by exactly one.
4. Two-lock isolation: transition A while B remains unchanged and unspent at the same generic validator address.
5. Negative cases and transaction-level replay/conflict evidence, correctly classified by failure layer.
6. Mandatory Yaci PlutusV2 cost-model preflight; missing/malformed V2 is HARNESS_OR_SETUP_FAILURE and stops before transaction submission.

## Proposed exact path allowlist — requires Agent A confirmation before first Plutus write

- `PRE-RICH/onchain/IO6LockState.hs`
- `PRE-RICH/onchain/IO6LockMarkerMintPolicy.hs`
- `plutus/pre-rich-plutus.cabal`
- `plutus/export/Export.hs`
- `plutus/test/IO6LockStateTest.hs`
- `audit/io6/t01-lock-singleton-continuity.ts`
- `docs/COORDINATION/IO6-T01-IMPLEMENTATION-HANDOFF-2027-01-01.md` (this task record)

No other path is implicitly allowed. In particular, do not edit `plutus/Types.hs`, `B1PrizePool.hs`, existing Genesis files, existing workflows, package manifests, V3, Reveal, ticket issuance, expiry semantics, economics, shared branches or A-owned Treasury/expiry files. No workflow file is included in this phase.

## Handoff condition

The task record is a proposed scope, not itself an authorization. Before the first Plutus source write, Agent A / Project Owner must explicitly confirm:

- the exact path allowlist above;
- a single bounded window beginning at that confirmation and ending when the T01 implementation / local evidence report is delivered, or earlier on a stop condition;
- that Agent A has paused edits to those exact paths for that window.

If the owner wants a narrower or broader scope, revise this record before writing. Until confirmation, source implementation and build/dependency installation are on hold.

## Planned commands and acceptance

- Build the dedicated Plutus modules from fresh source using the repository-pinned GHC/Cabal toolchain.
- Run only the new `io6-lock-state-tests` Cabal suite.
- Run the dedicated TypeScript/Yaci trace only after the actual runtime response confirms PlutusV2 is present and structurally valid.
- Retain the raw Yaci protocol-parameters response, node mode/bootstrap details, artifact hashes, setup/transition transaction refs, decoded datums, marker quantities, immutable-field comparison, version delta, two-lock isolation, all negative outcomes and failure-layer classifications.
- Do not dispatch an existing Genesis, Cardano Integration Lab, Reveal or V3 workflow as a substitute for an IO6 test.

**PASS** requires the full evidence packet defined in Workpaper §31.4. A mirror-only assertion or build-only success is not a T01 pass.

## Stop conditions

Stop before any transaction submission if PlutusV2 cost-model preflight fails, if the initialization policy does not bind mint to the canonical initial output, if per-lock isolation cannot be guaranteed, or if the task requires changes outside this allowlist. Do not repair Yaci parameters locally and report the patched result as native Yaci evidence.

No public Preprod transaction, wallet signing, live B1 UTxO consumption, deployment, merge, CI/workflow dispatch, or on-chain action is included or authorized by T01.

## Environment preflight — 2027-01-01

Observed on the connected Windows workstation:

- GHC: `9.6.7`.
- Cabal: `3.12.1.0`.
- Node: `v22.15.0`.
- Docker CLI: `29.4.0`.
- `ghc-pkg latest plutus-ledger-api`: package not present in the current package database.
- Worktree `node_modules`: absent.
- Worktree `plutus/dist-newstyle`: absent.
- `yaci-devkit` command: not installed globally.

No Cabal dependency installation, npm install, Docker/Yaci start, build, test, workflow run or ledger operation has been performed.

## Current state

- Remote branch exists and points to the exact starting SHA above.
- Local dedicated worktree is clean and tracks that remote branch.
- No source files have been modified.
- Implementation handoff remains pending.
