# IMMORTAL / PRE-RICH — Coordination Baseline 2026-12-24

**Status:** ACTIVE coordination baseline; ratified and merged by PR #65 (squash commit `16b7b1b52cf6a35219cedc24a2deef7f5823b475`) into `work/immortal-green-closure` on 2026-12-24.
**Snapshot date:** 2026-12-24 (GitHub refs and PR heads refreshed for this document).
**Purpose:** one operational reference for agents, branch routing, ownership, work ordering, evidence status and porting decisions.
**Not an authority:** this document does not amend normative protocol specifications, approve a deployment, authorize a merge, establish an on-chain authority, authorize a wallet signature, or authorize a transaction.

## 1. Canonical references and precedence

This file supersedes the role/branch/task-routing portions of the 2026-11-06 baseline. The 2026-11-06 file remains historical evidence and retains technical decisions not explicitly superseded here.

- Operating index: [AGENTS.md](../../AGENTS.md).
- Current coordination baseline: this document.
- File-level transfer register: [IMMORTAL-PORTING-MATRIX-2026-12-24.md](IMMORTAL-PORTING-MATRIX-2026-12-24.md).
- Historical baseline: [REPO-WIDE-COORDINATION-BASELINE-2026-11-06.md](REPO-WIDE-COORDINATION-BASELINE-2026-11-06.md).
- Current execution checkpoint and run evidence: [IMMORTAL / PRE-RICH — End-to-End System Map & Continuity Checkpoint](https://app.notion.com/p/3e2c4454d6d5817b964bec41aaee041f).
- Operational control center: [PRE-RICH — Control Center](https://app.notion.com/p/3d9c4454d6d581e680d5e5d3f3a9df79).

Precedence rules:
1. Normative protocol specifications and explicit protocol-owner decisions determine protocol meaning.
2. GitHub Issues define task scope and acceptance evidence; they do not silently override normative protocol decisions.
3. This baseline assigns coordination roles, repository lanes, path boundaries and transfer process. It cannot change validator semantics or economics.
4. The Porting Matrix is a subordinate inventory. It identifies candidates; it does not itself authorize a transfer.
5. Notion is the continuity/control surface. GitHub source, commits, tests and artifacts remain the implementation/evidence record.

This baseline is now the active coordination reference through AGENTS.md. It does not itself constitute a technical write handoff, a path lock, or permission to modify a task-owned file.

## 2. Verified repository snapshot and branch topology

Repository: LiberoNuvola/Immortal-Protocol.

| Ref | Verified integration point | Purpose / verified state |
|---|---|---|
| main | b6abdff453ce45c8ba8fbf4de425ced9b7825f32 | Protected curated release snapshot; no direct development |
| work/immortal-green-closure | PR #65 squash merge `16b7b1b52cf6a35219cedc24a2deef7f5823b475` | Shared A/B integration lane; later documentation-only activation commits may advance HEAD; refetch exact HEAD at each task start; one writer at a time; branch API reports not protected |
| work/b3-materios-provenance-evidence | refresh exact SHA at task start | Agent C lane only |
| docs/coordination-baseline-2026-12-24 | created from work SHA 44333526e1f2774fac119f208e13d721df2bffab | This documentation-only proposal; no technical code changes |

### 2.1 Important Git-history finding

The recent PRs #59–#64 are all based on main at b6abdff453ce45c8ba8fbf4de425ced9b7825f32. The shared work branch is not a direct descendant of that curated main snapshot.

GitHub compare results on 2026-12-24:
- main versus work: diverged; work is 4,391 commits ahead and 13 commits behind main; common merge base 8c6873e1d50115659727c82c294426b9a946f1fa.
- work versus PR #61 head: diverged; PR #61 has 103 commits not in work and is 4,391 commits behind work by ancestry; common merge base remains 8c6873e1d50115659727c82c294426b9a946f1fa.
- PR #61 versus PR #64: diverged; #61 has 90 commits not in #64 and #64 has 28 commits not in #61.

These are ancestry comparisons, not evidence that every file differs. They do establish that branch-level merge, cherry-pick or rebase is unsafe as a default transfer mechanism. **No wholesale merge of #59–#64 into work is approved.** Use the Porting Matrix and a file-level three-way comparison against the exact current work SHA before any selected port.

The documentation branch is a one-off coordination deliverable, not a new technical lane and not a precedent for parallel development branches.

## 3. Agent register and exact ownership

Agent labels are coordination roles only. They are not protocol principals, signers, economic authorities, or automatic permission to write.

### Agent A — PRE-RICH economics, sources and first-Issue requirements

Primary outcome: qualify the prerequisites for the first owner-purchased Cardano Preprod ticket.

A owns:
- #37: USD/USDM source qualification, EEV, ProtectedCapital PA1–PA7 inputs, same-candidate source evidence, R1/Kc and deployment-bound approval.
- #20: authoritative, versioned expiry policy and issuance-state snapshot.
- #41: read-only Treasury receipt journal and carrier evaluation; no category posting or spending authority.
- Requirements and application-level semantics for ticket identity / serial representation in #53, #54 and #58.
- The evidence/synthesis paper as a parallel P1 track; it must not delay P0.

Economic guardrails:
- Protocol accounting unit remains USDM with 100 sub-units per USDM. This is a unit convention, not proof that 1 USDM equals 1 USD.
- The accepted Preprod tUSDM identity qualifies only physical quantity in the specified B1 PrizePool UTxO; it does not establish USD parity, redemption, Mainnet identity or substitution rights.
- Option B (qualify USD/USDM separately) was selected. Selection of Option B is not proof that a source is qualified.
- No frozen economics, price ladder, 500× multiplier, ProtectedCapital liability order, or payout rule may be changed under a harness or identity task.
- Treasury receipt observation is not posting policy, spend permission, category credit, allocation target or economic truth.

A-owned file boundaries remain those of the 2026-11-06 baseline:
- Expiry source and registered expiry tests/workflows: PRE-RICH/src/PreRichExpiryPolicy.ts, PRE-RICH/src/PreRichExpiryEvidence.ts, plus exact task-registered tests.
- Treasury observer/journal files: audit/cardano-integration/treasury-receipt-journal.mjs, its tests, observe-preprod-treasury-receipts.mjs, Treasury operational specification/evidence, and only specifically allocated workflow wiring.
- #37 files must be enumerated in each task record. No broad ownership of audit/** is implied.

### Agent B — Cardano security, on-chain implementation, Adapter/provider and ledger evidence

Primary outcome: produce purpose-qualified Cardano security and execution evidence for the admitted candidate, without changing economic requirements.

B owns:
- #43 B0 BeaconRegistry adversarial characterization and security disposition.
- #42 B42-A credential boundary, then B42-B provider qualification.
- Cardano Integration Lab, Yaci/Ogmios/Lucid provider qualification, Plutus validator implementation and ledger-conformance tests, but only within an explicit task/path allowlist.
- The technical on-chain implementation and differential/ledger qualification for ticket identity/serial tasks when A has approved the requirement.

B does not own A's economic decisions. For #53/#54/#58, issue labels and issue ownership do not transfer the existing Plutus path boundary:
- A is specification/requirement owner for ticket identity, issuance and expiry semantics, and approves migration/business consequences.
- A may own the TypeScript application-level encoding and builder changes within an explicit allowlist.
- B owns the Plutus MintPolicy/validator implementation, compiled script identity, and on-chain/ledger conformance.
- The shared Integration Lab workflow has one writer, coordinated with B; A requests test wiring but must not concurrently edit it.
- B's Plutus write requires an explicit scoped handoff from A/coordination, including source SHA, exact paths, time/window and confirmation that A paused those paths.

B-owned areas include BeaconRegistry/Plutus, the Adapter/provider boundary, and Cardano Lab/Plutus files registered in the current task. No broad permission to change shared types, V3, Reveal, economics or A-owned Treasury/expiry source files is implied.

### Agent C — Materios B3 provenance/finality

Sole lane: work/b3-materios-provenance-evidence.

Scope remains C1 authenticated genesis/bootstrap and authority provenance, C2 exact historical storage proof, C3 independent verifier, and C4 trust-model disposition. The B3 lane is separate from the first Cardano Issue and is not an artificial prerequisite for it.

Do not mix Mithril M1-B/IVC/Preview work into BeaconRegistry #49. #49 is a BeaconRegistry per-round identity design task. Later Mithril/independent-host comments in that issue are cross-topic contamination and must be moved or cross-linked to the proper M1/Mithril work item before they are used as status evidence.

### Agent D — local agent/tooling enablement

Issue #39; read-only discovery first, followed by isolated worktree and explicit path/command allowlists. D does not write A/B/C worktrees, cannot auto-merge, and has no deployment, wallet or on-chain authority. Cormia is a separate project and is not part of this IMMORTAL critical path.

### Agent E — PRE-RICH-AEP-Arb-Agent

Exclusive sibling repository: LiberoNuvola/PRE-RICH-AEP-Arb-Agent, existing branch Immortal-Protocol. No Arb implementation inside IMMORTAL or Cormia. Synthetic/read-only E0–E6 only unless a separate owner-approved gate authorizes more. E7 execution/delegation remains not authorized.

No Agent F or G exists in this register. Do not invent extra agent roles; split work into named, bounded packages with owners, paths, dependencies and acceptance tests.

## 4. Branch routing and transfer policy

| Work | Working branch / source | Destination rule |
|---|---|---|
| A/B shared integration | work/immortal-green-closure | Canonical shared lane, serialized writers; B read-only until explicit A/coordination handoff |
| B3/Materios | work/b3-materios-provenance-evidence | Agent C only |
| Ticket serial fix | PR #59 / fix/pre-rich-ticket-serial-encoding-20261220 | Port only selected files after A/B split and file-level comparison; no PR merge |
| M1-B | PR #60 / agent-b/m1b-preflight-package-provenance-2026-12-22 | Keep independent; no host registration or restore until external runner isolation is proven |
| Cardano Integration Lab | PR #61 / ci/fix-yaci-standalone-lab-2026-12-22 | Candidate source for selected lab changes; not a git base for work |
| Security tooling | PR #62 / chore/security-tooling-baseline-20261224 | Keep as independent supply-chain/security PR; promote only after review and required checks |
| Yaci timing | PR #63 / fix/yaci-devkit-info-restart-2026-12-24 | Do not port separately; the useful timing work is included in #64 |
| Yaci diagnostics | PR #64 / diag/yaci-provider-response-capture-2026-12-24 | Selected diagnostic donor for the canonical lab; sanitizer is not accepted yet |

PR status and source heads refreshed 2026-12-24:
- #59: open, draft, base main, head 3113824ebdc39e1dda13eb48c33920b6c95f1ae8.
- #60: open, draft, base main, head fb9274c7be603f0520a0cea5bbb7e253453e0d30.
- #61: open, draft, base main, head 2619fe6222c1e7d8f07a29cd87d9125db381de6.
- #62: open, non-draft, base main, head f44e3e94e9dee114c31a1a2cb5da1f47bd5cc31a.
- #63: open, draft, base main, head d03022ebec266cdca5aa5ebcd51afd51eff76238.
- #64: open, draft, base main, head 464b8d3907194f7f83576aa65dd6ecb68780d648.

No PR in this set is merged. #63 overlaps #64 and is superseded as a separate porting source; preserve its unique run/evidence history. #61 and #64 diverge and touch the same workflow/materializer paths; do not merge either wholesale. #61 is the stronger candidate source for the V3 ABI correction and local ledger traces; #64 is the stronger source for the raw Yaci evaluation response capture and timing/provenance diagnostics. The current lab should be one consolidated implementation on the shared lane after file-level transfer and review.

## 5. Critical path for the first PRE-RICH Issue

First Issue remains BLOCKED until every applicable prerequisite is qualified on the same candidate/deployment snapshot.

1. B completes or obtains an explicit security disposition for B0 BeaconRegistry #43. Keep adversarial characterization separate from semantic remediation.
2. A qualifies a real USD/USDM Option B source or a separately governed exact derivation. No assumed parity, stale Oracle quote, reserve NAV or synthetic conversion may substitute.
3. A produces current, exact-candidate EV1–EV7, PA1–PA7 item-level evidence, source provenance/completeness, liability and obligation lifecycle, deployment-bound approval, and viable R1/Kc/QNE evidence.
4. A completes versioned expiry policy and issuance-state binding under #20.
5. A/B resolve #53/#54/#58 identity and authorization requirements with the explicit split in §3; #58 serial vectors are not a full Issue ledger proof.
6. B integrates the authoritative Issue admission path, B1 Counter/control and MintPolicy bindings, and provider/ledger conformance.
7. Run read-only readiness on the exact candidate and record all source/deployment/script/UTxO identities. READY_FOR_WALLET_REVIEW is a human review gate only.
8. The project owner personally reviews and signs the actual purchase from their connected wallet, submits, and verifies confirmed transaction, Ticket NFT, datum, UTxOs and post-state. Agents never sign, submit, custody keys or perform financial actions for the owner.

Parallel but non-blocking:
- #41 Treasury journal remains observational and may proceed without posting or spend authority.
- #48 records the selected direction: Aiken V3 is the primary migration candidate for the Prize validator; Haskell V2 is retained only as the differential reference during qualification. Haskell compiler-size optimization experiments are frozen. Aiken is not production-qualified until the Issue #48 migration acceptance gates (including SyncBeacon authenticity, complete lifecycle/differential conformance, V3 compatibility and dependency rebinding) are closed and separately reviewed.
- M1-B #60 remains separate from the first Issue.
- Agent C B3, Agent D local tooling, Agent E Arb and the scientific paper remain separate.

## 6. Agent B immediate technical sequence

The immediate technical queue is a single Cardano Integration Lab line, not two parallel Yaci branches.

1. Use PR #61 as a **source of selected code/evidence**, not as a Git branch base. Verify the BuiltinData wrapper ABI change and all caller/parameter encodings against freshly compiled artifacts.
2. Port the smallest needed timing and evaluator-capture modules from #64 after a file-level three-way diff against the exact work SHA.
3. Keep the FundTreasury fail-closed behavior until the pinned Yaci Store/Ogmios evaluation contract and reference-input context semantics are proven. Run #3130 observed the Oracle UTxO in Yaci Store but the evaluator reported Economic: oracle missing; no FundTreasury tx was submitted.
4. Correct the #61 review findings before relying on Expire/FundTreasury: collateral disjointness must be enforced before submit for all traces; do not reject provider-owned fields at the wrong layer; probe the pinned Yaci transaction lookup route; use exact reference-input indices; and make replay detection classify only a verified spent-input result.
5. Fix and adversarially test the #64 sanitizer before any evidence artifact containing Yaci logs can be uploaded. Do not rely on its current implementation.
6. Resume Expire and P2.8 only after FundTreasury and the preceding ledger/evaluator gates pass, and preserve exact artifacts/digests.

### Current run evidence — bounded to the observed local devnet

- PR #64 / run #3128 (ID 51633611829): Yaci startup and evaluator-response capture were reached. The V3 carrier failed during evaluation with an underlying Scalus CEK error (case scrutinized over a built-in value); Lucid's EvaluationResult TypeError was secondary. No carrier transaction was signed or submitted. This is not a ledger rejection.
- PR #61 / run #3130 (ID 51633879764), synthetic merge commit 80975f6a91f847946824b96b9cec5354a415785f: V3 carrier positive accepted; three negative cases rejected; Reveal accepted and replay rejected because the inputs were already spent. FundTreasury then failed evaluator execution with Economic: oracle missing while the Oracle reference UTxO was observed in Yaci Store. No FundTreasury transaction was submitted; later gates must not be claimed as passed.
- PR #63 / run #3073 on an earlier head: timing capture tests 4/4, Yaci readiness and local ledger smoke succeeded; V3 evaluation then failed at the provider/evaluator boundary. This is historical bounded evidence, not a pass on the current #64 or #61 head.
- PR #59 / run #50588814126: TypeScript serial vectors and Plutus serial tests passed; the overall Integration Lab later failed in Yaci smoke. It does not establish a canonical Issue transaction.
- PR #60 / run #51521370585: deterministic M1-B preflight job passed; no independent host isolation or restore is established.
- PR #62 / run #51520859696 and associated jobs: security, dependency, actionlint, CodeQL, zizmor and related checks passed on the PR head. Default-branch reporting and Haskell/Plutus semantic coverage are not established by those checks.

No cross-SHA aggregation is permitted. Every pass applies only to its tested commit, workflow/job, artifacts and stated purpose.

## 7. Mandatory task record, handoff and write protocol

Every task must record before work:
- owner/agent and issue/PR;
- repository and exact branch;
- exact starting SHA;
- exact allowed paths (not broad directory ownership unless explicitly approved);
- objective and protocol invariants that must not change;
- dependencies and upstream artifacts;
- commands/tests and exact acceptance conditions;
- required evidence and stop conditions.

Before any write on work/immortal-green-closure:
1. Refetch the branch ref and inspect the changed-path diff at the current SHA.
2. Obtain an explicit coordination handoff if the path is owned or recently modified by another agent.
3. Handoff records release SHA, exact paths, time/window, and confirmation the prior writer paused.
4. Record the lock/single-writer owner. No concurrent pushes.
5. For files from PR #59–#64, perform a three-way content comparison: common ancestor/main snapshot, source PR head, and current work file. Identify semantics and caller differences before applying a patch.

After work, record ending SHA, diff, tests and run URLs, artifact IDs/digests, evidence class, unresolved findings and the next owner. Never describe a test on a different SHA as a current-head pass.

No bulk merge, cherry-pick, branch rename/deletion, auto-merge, deployment, wallet action, signing, or on-chain transaction is authorized by this baseline. Any production-facing action requires its independent governance and owner gate.

## 8. Evidence classes and stop conditions

Use these labels consistently:
- E0 SOURCE: code, specification, API contract or static analysis.
- E1 TEST: deterministic unit/contract/property test on exact SHA.
- E2 CEK: compiled Plutus evaluation with retained context and artifact hash.
- E3 LOCAL LEDGER: Yaci/local Cardano ledger acceptance/rejection with exact transaction, UTxOs, network parameters and artifact hashes.
- E4 PREPROD: observed/confirmed Preprod transaction and state, purpose qualified.
- E5 MAINNET: observed/confirmed Mainnet transaction and state, purpose qualified.

Also mark each claim as IMPLEMENTED, TESTED, OBSERVED, QUALIFIED, CERTIFIED, HISTORICAL, HYPOTHESIS or OPEN. A CI green badge is not a protocol certificate. Missing evidence is UNKNOWN, not PASS. A run must bind to the exact source SHA and artifact digests.

Stop and escalate when:
- normative/economic semantics would change;
- a task expands beyond its path allowlist;
- a provider contract is assumed rather than inspected;
- evaluation and ledger outcomes are conflated;
- a source/UTxO identity is incomplete or ambiguous;
- sanitizer cannot prove every uploaded artifact safe;
- independent host/operator control is unverified;
- a new script hash changes deployment identity or migration requirements;
- a writer lock/handoff is absent.

## 9. Ratification and remaining gates

- [x] PR #65 merged into `work/immortal-green-closure` as squash commit `16b7b1b52cf6a35219cedc24a2deef7f5823b475`.
- [x] A/B responsibility split ratified: A owns ticket-identity requirements and application semantics; B owns Plutus/on-chain implementation and ledger conformance, subject to explicit handoff.
- [x] Candidate port destinations and path ownership accepted as the planning baseline. This does **not** mark any source file as ported or accepted.
- [x] Shared work branch ref refreshed after the documentation merge; observed HEAD is `16b7b1b52cf6a35219cedc24a2deef7f5823b475`.
- [ ] Before the first technical port, refetch `work` HEAD and record the single-writer lock plus the exact A-to-B path/time handoff.
- [ ] Move or cross-link the unrelated Mithril/M1-B discussion from BeaconRegistry issue #49 to its proper workstream.
- [ ] Keep M1-B #60 blocked until host isolation is externally enforced and independently verified.
- [ ] Repair and adversarially test the PR #64 sanitizer before uploading Yaci logs or evidence artifacts.

**The first PRE-RICH Issue remains BLOCKED.** The coordination baseline does not grant protocol, deployment, wallet, signing or on-chain authority.
