# IO6 T01 — isolated implementation task record

**Status:** SCOPED HANDOFF ACCEPTED — IMPLEMENTATION AUTHORIZED WITHIN THE ALLOWLIST — AUTONOMY NOT CLAIMED.

## Task identity

- **Role / owner:** Agent B — Cardano security and Plutus implementation.
- **Requirement owner / handoff authority:** Agent A / Project Owner.
- **Repository:** `LiberoNuvola/Immortal-Protocol`.
- **Dedicated branch:** `work/io6-t01-lock-singleton-continuity-20270101`.
- **Exact source starting SHA:** `fa6bc29a230cd84027c1163f75996adbb066f0eb`.
- **Task-record preparation commit:** `7453f87f3f159b525ae74d6b8dc1079614937fba`.
- **Local worktree:** `E:\\AI\\02-IMMORTAL-PROTOCOL\\worktrees\\io6-t01-lock-singleton-continuity-20270101`.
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

## Accepted scoped handoff — 2 January 2027

The Project Owner's `vai` in response to the constitutional review and the proposal to proceed with the previously enumerated seven-path T01 scope is recorded as approval of that exact scope and as confirmation that Agent A pauses competing edits to those paths for this bounded work window.

- **Authorization begins:** 2 January 2027, upon that confirmation.
- **Authorization ends:** delivery of the T01 implementation and local evidence report, or immediately upon any stop condition below.
- **Source baseline:** exact starting source SHA `fa6bc29a230cd84027c1163f75996adbb066f0eb`; task-record commit is coordination metadata and does not change the stated source baseline.
- **Concurrency:** Agent A pauses edits to the exact paths below for this window. Shared branch remains read-only. Any newly discovered conflicting edit or branch movement is a stop-and-reconcile condition.

## Exact path allowlist

- `PRE-RICH/onchain/IO6LockState.hs`
- `PRE-RICH/onchain/IO6LockMarkerMintPolicy.hs`
- `plutus/pre-rich-plutus.cabal`
- `plutus/export/Export.hs`
- `plutus/test/IO6LockStateTest.hs`
- `audit/io6/t01-lock-singleton-continuity.ts`
- `docs/COORDINATION/IO6-T01-IMPLEMENTATION-HANDOFF-2027-01-01.md` (this task record)

No other path is implicitly allowed. In particular, do not edit `plutus/Types.hs`, `B1PrizePool.hs`, existing Genesis files, existing workflows, package manifests, V3, Reveal, ticket issuance, expiry semantics, economics, shared branches or A-owned Treasury/expiry files. No workflow file is included in this phase.

## Constitutional and autonomy boundary

T01 is a narrowly scoped implementation/conformance test. It is **not** an autonomy implementation, liveness certificate, IO6 profile adoption, production-readiness decision, or grant of execution authority.

The implementation must preserve these boundaries:

1. **One-shot genesis authority only.** The seed TxOutRef authorizes only the one-time creation of the marker and its canonical initial Lock State output. It must not create a continuing administrator, signer, owner override, upgrade key, or privileged path for later transitions.
2. **No recurring founder dependency.** Neither the marker nor the Lock State design may require the founder's recurring signature, approval, online presence, or manual state maintenance for ordinary protocol transitions. T01 can inspect the structural absence of such a privilege in its own modules, but cannot establish end-to-end operational autonomy.
3. **No authority from infrastructure.** Keeper, watcher, scheduler, relayer, adapter, frontend or Agent roles can observe, construct, submit or facilitate only actions already admissible under canonical predicates. They gain no discretion to change economic truth, protected rights, obligations, safety bounds, or release authority.
4. **Fail closed.** Missing/stale/unverified authoritative inputs, incomplete obligation accounting, unsafe post-state, uncheckable viability, or invalid transition must reject or safe-stall. A liveness mechanism must never weaken the economic gate.
5. **Atomicity and isolation.** Marker mint and canonical initialization are bound in one transaction. Each later transition is per-lock, atomic and replay-resistant; one lock cannot consume or rewrite another lock's state.
6. **No implicit unlock or terminality.** Timeout, inactivity, quote expiry, keeper failure, recovery assertion or silence cannot by themselves establish cancellation, settlement, discharge or release. T01 does not define those lifecycle decisions.
7. **No IO6 economic authority by testing.** Profile/right/mandate fixture values are synthetic placeholders only. B1a/B1b/B4 remain governed by their separate authority and evidence gates.

The intended end-state remains: the founder may perform the initial launch/bootstrap, after which routine operation must not depend on the founder. That end-state requires a separate, explicit autonomy/liveness qualification and must not be claimed from T01.

## Separate follow-on qualification: AUTONOMOUS-PROGRESS-01

After T01 has passed, define a separate test/specification for permissionless progress and recovery. It must independently test:

- one-time launch followed by operation without founder availability or recurring signature;
- independent/multiple keepers able to discover and invoke the same admissible transition;
- loss or failure of one keeper without permanent protocol deadlock when another eligible invocation path remains;
- missed-wakeup recovery by rediscovering canonical state from authoritative sources rather than trusting stale local journals;
- idempotent/concurrency-safe invocation, with on-chain revalidation preventing duplicate economic effects;
- deterministic reconstruction and continuation after restart;
- strict separation between liveness infrastructure and economic authority;
- safe stall when authoritative evidence or a safe action is unavailable, rather than unsafe progress.

This follow-on is **not included** in the current seven-path authorization. It must have its own task record, exact path allowlist, baseline SHA, bounded handoff and acceptance evidence. It must not be folded into T01 by scope creep.

## Planned commands and acceptance

- Build the dedicated Plutus modules from fresh source using the repository-pinned GHC/Cabal toolchain.
- Run only the new `io6-lock-state-tests` Cabal suite.
- Run the dedicated TypeScript/Yaci trace only after the actual runtime response confirms PlutusV2 is present and structurally valid.
- Retain the raw Yaci protocol-parameters response, node mode/bootstrap details, artifact hashes, setup/transition transaction refs, decoded datums, marker quantities, immutable-field comparison, version delta, two-lock isolation, all negative outcomes and failure-layer classifications.
- Do not dispatch an existing Genesis, Cardano Integration Lab, Reveal or V3 workflow as a substitute for an IO6 test.

**PASS** requires the full evidence packet defined in Workpaper §31.4. A mirror-only assertion or build-only success is not a T01 pass.

A T01 PASS establishes only singleton initialization binding, per-lock continuity, isolation and tested rejection behavior in the isolated fixture. It does not prove complete IO6 quantity partitioning, protected-right continuity, B1a/B1b, B4, liveness, operational autonomy or production conformance.

## Stop conditions

Stop before any transaction submission if PlutusV2 cost-model preflight fails, if the initialization policy does not bind mint to the canonical initial output, if per-lock isolation cannot be guaranteed, if a persistent privileged key/authority is required, or if the task requires changes outside this allowlist. Do not repair Yaci parameters locally and report the patched result as native Yaci evidence.

Stop and reconcile if the dedicated branch head changes unexpectedly or any concurrent edit appears on an allowed path. Refetch the branch and inspect exact changed paths before each write.

No public Preprod transaction, wallet signing, live B1 UTxO consumption, deployment, merge, CI/workflow dispatch, or on-chain action is included or authorized by T01.

## Environment preflight — 1 January 2027

Observed on the connected Windows workstation:

- GHC: `9.6.7`.
- Cabal: `3.12.1.0`.
- Node: `v22.15.0`.
- Docker CLI: `29.4.0`.
- `ghc-pkg latest plutus-ledger-api`: package not present in the current package database.
- Worktree `node_modules`: absent.
- Worktree `plutus/dist-newstyle`: absent.
- `yaci-devkit` command: not installed globally.

No Cabal dependency installation, npm install, Docker/Yaci start, build, test, workflow run or ledger operation had been performed at handoff preparation.

## Current state

- Dedicated branch and isolated worktree are prepared from the stated source baseline.
- Shared branch and Agent C lane remain untouched.
- The scoped handoff is accepted as recorded above.
- Source implementation and local tests are now authorized only within the seven-path allowlist and bounded window.
- No IO6 profile adoption, public Preprod use, wallet operation, production deployment, or end-to-end autonomy claim is authorized.
