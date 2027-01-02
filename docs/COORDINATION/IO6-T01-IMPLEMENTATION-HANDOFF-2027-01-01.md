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

## Implementation and local evidence report — 2 January 2027

**Disposition:** IMPLEMENTED IN ISOLATED WORKTREE — CEK TEST PASS — EXPORT PASS — LEDGER QUALIFICATION BLOCKED / NOT EXECUTED — NO FULL T01 PASS CLAIM.

**Implementation commit:** `a19f28a3a18ee3610f03422fa74f8ddea5df0042` on `work/io6-t01-lock-singleton-continuity-20270101`.

### Changed paths

Only the six implementation paths in the allowlist were changed:

- `PRE-RICH/onchain/IO6LockState.hs`
- `PRE-RICH/onchain/IO6LockMarkerMintPolicy.hs`
- `plutus/pre-rich-plutus.cabal`
- `plutus/export/Export.hs`
- `plutus/test/IO6LockStateTest.hs`
- `audit/io6/t01-lock-singleton-continuity.ts`

This task record is the seventh allowed path. No code change was made to `plutus/Types.hs`, B1PrizePool, Genesis modules, V3, Reveal, workflows, economics or the shared integration branch. The pre-existing `plutus/out` directory was not altered.

### On-chain implementation

- `IO6LockState` defines a dedicated 19-field Lock State datum carrying marker identity, genesis reference, version, profile/state/network, asset/custody, right/mandate/operation and evidence/partition commitments. Fixture values are synthetic only.
- The current Lock State TxOutRef is not self-encoded in the datum; it remains a ledger-derived external locator.
- `IO6LockMarkerMintPolicy` is one-shot against the exact configured seed TxOutRef, requires exactly one marker minted under its own policy, and inspects transaction outputs to require exactly one marker-bearing canonical v0 Lock State output at the configured script address in that same transaction.
- The spending validator identifies the current lock by its marker policy/name, requires exactly one marked input and one marked successor at the same exact address, preserves the entire input Value, rejects marker mint/burn during this structural transition, preserves immutable fields and increments the version by exactly one.
- Distinct lock markers can coexist at the same generic validator address. The validator does not require an owner/founder/admin signature for the structural successor action. The positive CEK context has an empty signatory list.
- The only T01 action is a generic structural version advance. Its non-version fields are held constant only for this structural continuity test. This does **not** make every field permanently immutable across every future IO6 lifecycle action: changes to current state, event sequence, quantity partition or evidence root require a separately specified and authorized action/profile. T01 does not define an IO6 lifecycle transition, settlement, cancellation, recovery, release or unlock rule.

### CEK suite

Command, executed in WSL from this isolated worktree:

`cabal test io6-lock-state-tests --test-show-details=direct`

- **Result:** PASS — exit code 0; 1 of 1 test suites and 1 of 1 test cases passed.
- **Assertions:** 25 PASS.
- Coverage includes canonical synthetic v0 binding; version +1; unchanged/skipped version rejection; mutations to right, mandate hash, current-state, network, genesis seed and custody; marker redirect/loss/duplicate rejection; same-transaction initialization binding; wrong seed/name/quantity; duplicate initial marker outputs; and per-lock isolation with lock B present at the same validator address as lock A.
- The tests evaluate the compiled Plutus scripts in synthetic ScriptContext values. The empty signatory list in the positive transition test confirms that this structural action does not impose a recurring founder/admin signature.
- This is CEK evidence only. It is not a ledger replay, Yaci, Preprod or Mainnet result.

### Exported script artifacts

`cabal build export-scripts` completed with exit code 0. The official exporter was run from a temporary directory outside the repository so that no generated file was written to a path outside the seven-path allowlist and the pre-existing `plutus/out` artifacts were not overwritten.

Both IO6 artifacts were parsed as valid JSON, declare `PlutusScriptV2`, and contain non-empty `cborHex`:

| Artifact | Size | SHA-256 |
|---|---:|---|
| `io6LockState.plutus.json` | 7,611 bytes | `0059f0cdebb932c672ee6c6ce3379b03dfd290e0a47603a8b7680262764bdeb3` |
| `io6LockMarkerMintPolicy.plutus.json` | 5,186 bytes | `e2ff5d798ccedc523916765cec3479d3e622b33ee8716b1bf12e57f60cf83055` |

Temporary export directory: `/tmp/io6-t01-export/plutus/out` in WSL. These generated files are not committed to the repository and are not an addition to the task path allowlist.

### Toolchain and environment qualification

- Windows: GHC 9.6.7 and Cabal 3.12.1.0 are installed. The Windows package database lacks the Plutus packages; MSYS2 has libsodium but lacks libblst. No system package installation was performed.
- WSL: GHC 9.6.7, Cabal 3.16.1.0, libsodium and libblst are available. The CEK test and export build passed there.
- The GHC version matches the repository toolchain; the Cabal version differs. Therefore this is a successful local WSL build/test, not yet a repeat on the exact Windows Cabal 3.12.1.0 environment.
- `git diff --check`: PASS.
- `node --experimental-strip-types --check audit/io6/t01-lock-singleton-continuity.ts`: PASS.

### Yaci / ledger boundary

The dedicated local runner accepts only an HTTP loopback Yaci endpoint and refuses non-loopback URLs. Its first network preflight reads the raw positional Plutus V2 model from `/epochs/latest/parameters` before any transaction construction.

#### Corrected read-only discovery — 2 January 2027

The initial check used the wrong host port. Host port 8080 belongs to a separate Materios service and correctly returned 404; it was not the Yaci Store endpoint.

A separately provisioned Yaci DevKit container was then discovered:

- Container: `io6-t01-pv11-yaci-cli-1`
- Image: `bloxbean/yaci-cli:0.12.0-beta5` (DevKit build banner: commit `29e0000`)
- Compose project: `io6-t01-pv11`
- Host Store API: `http://127.0.0.1:18080/api/v1`
- Host Ogmios mapping: `127.0.0.1:11337`
- Store latest parameters endpoint: `GET /epochs/latest/parameters` — HTTP 200.
- Store latest block endpoint: `GET /blocks/latest` — HTTP 200.
- Protocol major version: **11**.
- `cost_models_raw.PlutusV2`: **332 entries; all 332 are integers**.
- Raw parameters response SHA-256: `69A5143F2E31283AC02FE612C9A2B3E6972F0B75B82537F77B95282B0C1FC6E8`.
- Latest block observed: slot `3395`, epoch `5`, timestamp `1798870353`, hash `9789f7928e7e31d15ad6b98de6a9c49e9b61586c7c7af0415fe009453c684f19`.

This is a **read-only Plutus V2 preflight PASS** for the raw parameter vector. The Store configuration also exposed an important evaluator boundary:

- DevKit node mode: `yano-only`.
- Yaci Store `store.submit.tx-evaluator-mode=scalus`.
- Configured Ogmios URL: `http://localhost:1337`, but no Ogmios process was observed; the host mapping returned connection reset.
- Therefore this was **not** the workflow's Ogmios-evaluator configuration and must not be reported as Ogmios or Haskell-ledger evaluation evidence.

The container was later observed as `Exited (137)`. Docker events show a stop sequence: SIGTERM at `2027-01-02T07:13:28+01:00`, followed by SIGKILL and exit 137 at `07:13:38+01:00`; Docker inspect reported `OOMKilled=false`. The stop occurred outside this worktree/task execution; no actor is attributed. The container has not been restarted or modified by Agent B.

The local wallet bootstrap did not complete. The attempt that would have generated a random CSPRNG-backed mnemonic was blocked by the local security controls before execution; no mnemonic or key was generated by that attempt. A later manifest check confirmed `/tmp/io6-yaci-tools/immortal-yaci-test-wallet.json` does not exist. No wallet manifest was written, no secret was printed or persisted, and no transaction was built, signed or submitted.

Temporary Node/Yaci/Lucid tooling was installed only under `/tmp/io6-yaci-tools`. The pinned Yaci CLI's read-only help command was inspected using a separate temporary HOME and a non-default admin port; `up` was not executed, and no new container or volume was created. No Yaci configuration, Compose file, container, volume or external `E:\\AI\\04-TOOLS\\Yaci-DevKit-IO6-T01` file was modified. No public Preprod/Mainnet endpoint, user wallet, live B1 UTxO, workflow or CI run was used.

#### Runner preparation validation — 2 January 2027

Within the same authorized runner path, the following fail-closed configuration overrides were added:

- `IO6_T01_LUCID_PACKAGE`: optional absolute path to the Lucid module; without it the runner resolves the repository-pinned `@lucid-evolution/lucid` from `audit/cardano-integration`.
- `IO6_T01_ARTIFACT_DIR`: optional directory containing the two exported script JSON files; without it the runner uses the repository's `plutus/out`.
- `IO6_YACI_API`: remains the API override and the default local Yaci Store endpoint is now `http://127.0.0.1:18080/api/v1`, the endpoint actually discovered on this workstation.
- `IO6_YACI_WALLET_PATH`: remains the optional explicit local-only wallet manifest path.

Validation:
- Windows Node 22.15.0 syntax check: PASS.
- `git diff --check`: PASS.
- WSL Node 22.15.0 successfully loaded Lucid 0.6.5 from `/tmp/io6-yaci-tools` and both exported Plutus V2 artifacts from `/tmp/io6-t01-export/plutus/out`.
- The runner then attempted its first read-only Yaci parameter request against the configured loopback endpoint. Because the Yaci container was already stopped, it exited as `HARNESS_OR_SETUP_FAILURE` (`fetch failed`) before wallet loading, transaction construction or signing. This is the expected fail-closed path, not a validator failure.

#### Ledger execution status

The trace was **not run**. The discovered instance was Yano-only/Scalus rather than Ogmios, and it was stopped before the ephemeral wallet could be initialized. The required setup/transition/replay evidence, transaction refs, script evaluation reports and final two-lock chain state have therefore not been produced.

Evaluation endpoint errors without explicit Plutus failure evidence remain `HARNESS_OR_SETUP_FAILURE`; only explicit Plutus V2 failures are classified as validator rejection. Competing/replayed spends are classified as ledger conflicts only when the returned error explicitly identifies a spent/missing/conflicting input.

### Qualification decision

The implementation, CEK and script-export evidence qualify the structural mechanics. The raw local Yaci protocol-parameter preflight also passed read-only. The T01 evidence packet still requires actual ledger initialization, transition, two-lock isolation, competing-spend/replay conflict, and failure-layer observations. Those have not been produced.

Therefore:

- `T01 IMPLEMENTATION: PRESENT`
- `T01 CEK: PASS — 25 ASSERTIONS`
- `T01 SCRIPT EXPORT: PASS`
- `T01 LOCAL YACI RAW PLUTUS V2 PREFLIGHT: PASS — READ-ONLY, PV11, 332/332 INTEGER ENTRIES`
- `T01 YACI EVALUATOR QUALIFICATION: BLOCKED — YANO-ONLY / SCALUS; OGMIOS NOT VERIFIED`
- `T01 EPHEMERAL WALLET INITIALIZATION: NOT COMPLETED`
- `T01 LEDGER TRACE: NOT EXECUTED`
- `T01 LEDGER EVIDENCE: NOT PRODUCED`
- `T01 OVERALL: NOT YET QUALIFIED / NO FULL PASS CLAIM`

A T01 pass would still not prove quantity-partition correctness, protected-right continuity, B1a/B1b, B4, IO6 profile adoption, production conformance, permissionless liveness or end-to-end autonomy.

## Current state

- Dedicated source branch and worktree remain isolated from `work/immortal-green-closure` and Agent C's lane.
- The seven-path scoped handoff was used; no path outside its allowlist was edited.
- The implementation and CEK test are complete within the current task's scope; local script export is verified.
- The raw PV11 Plutus V2 parameter preflight passed read-only against the dedicated local Yaci Store endpoint at `127.0.0.1:18080` (332/332 integer entries). The Yano-only/Scalus evaluator was not qualified as the required Ogmios/native evaluator, and the container was subsequently stopped externally (SIGTERM then SIGKILL; OOMKilled=false). No wallet manifest or ledger transaction was produced. Do not treat the parameter preflight alone as a T01 ledger pass.
- The separate `AUTONOMOUS-PROGRESS-01` qualification remains required to demonstrate ongoing operation after one-time founder bootstrap, redundant keepers, missed-wakeup recovery and restart continuity.
- No IO6 profile adoption, public Preprod use, wallet operation, production deployment, merge, CI/workflow dispatch, or end-to-end autonomy claim is authorized.
