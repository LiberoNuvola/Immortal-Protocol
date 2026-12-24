# IMMORTAL / PRE-RICH — File-by-file Porting Matrix 2026-12-24

**Status:** candidate transfer register; no row is an automatic merge instruction.
**Repository:** LiberoNuvola/Immortal-Protocol.
**Destination source snapshot before the documentation-only PR #65 merge:** work/immortal-green-closure @ 44333526e1f2774fac119f208e13d721df2bffab. Current work HEAD after PR #65 is `16b7b1b52cf6a35219cedc24a2deef7f5823b475`; no technical source files were changed by that merge.
**Source base used by PRs #59–#64:** main @ b6abdff453ce45c8ba8fbf4de425ced9b7825f32.
**Matrix method:** for each path, the source commit shown is the most recent commit that touched that file in the source PR branch at the checked head. It is the exact source version to inspect/port, not necessarily the file's first-ever introduction commit. The matrix is file-by-file at the source head; it does not claim that every file has already been compared byte-for-byte with the current work branch.
**Mandatory transfer rule:** before accepting any row, compare common ancestor/main source, PR source head and current destination file; inspect callers, imports, build outputs and path ownership; apply only the minimum patch; run the row's required tests on the new destination SHA. No merge, cherry-pick or bulk copy of an entire PR is approved.

## 1. PR #59 — Ticket serial encoding

Source branch: fix/pre-rich-ticket-serial-encoding-20261220  
PR head: 3113824ebdc39e1dda13eb48c33920b6c95f1ae8  
PR state: open/draft, base main.  
PR purpose: align decimal UTF-8/ASCII serial bytes between TypeScript and Plutus V2; reject negative/unsafe values; add cross-language golden vectors.  
Tests passed: TypeScript ticket-serial tests and Plutus ticket-serial tests in run #50588814126. The whole Integration Lab failed later at Yaci smoke; no full canonical Issue was proven.

| Source file | Last source-touch commit | Dependencies / coupling | Destination | Already passed | Missing / acceptance gate |
|---|---|---|---|---|---|
| .github/workflows/immortal-cardano-lab.yml | d0d0fb2a53931f85d2c4101cadaa48385d5540a6 | Serial TS/Plutus tests; conflicts with #61/#64 edits to same workflow | Shared lab workflow; Agent B single writer after A handoff | Serial test jobs ran in #50588814126 | Three-way merge of workflow gates; preserve PR61/64 lab sequencing; exact-head workflow green after consolidation |
| plutus/MintPolicy.hs | 52c5dbbf1e2dbcf5109b31da46af9602185a4eba | Beacon.integerToBytes; Counter range; MintPolicy token-name comparison | Agent B on work after A approves identity contract | Plutus serial vectors passed | Compile fresh artifact; compare TS/Plutus vectors and edge cases; verify canonical positive Issue on local Yaci; derive new parameterized MintPolicy ID and decide migration/legacy handling |
| plutus/pre-rich-plutus.cabal | 4001787e8a71518b48b3555c8b3301c34e254786 | TicketSerialEncodingTest.hs; direct test dependencies | Agent B with Plutus test harness | Haskell test suite passed in #50588814126 | Cabal reproducibility on destination SHA; prove no unrelated dependency drift |
| plutus/test/TicketSerialEncodingTest.hs | 3113824ebdc39e1dda13eb48c33920b6c95f1ae8 | MintPolicy.tokenNameFromInteger and ticketSerialInRange | Agent B | Golden vectors and negative tests passed | Re-run after port; add direct compiled-policy/CEK or ledger-vector check, not only helper-level tests |
| src/__tests__/ticket-serial-encoding.test.ts | 0ea0cb75ee498108c97a25c90f22878d482a0154 | src/ticketIdentity.ts; Vitest config | Agent A | Golden vectors and range rejection passed | Re-run on destination; add caller integration test for actual Issue builder and datum/mint unit equality |
| src/mint.ts | 52c5dbbf1e2dbcf5109b31da46af9602185a4eba | src/ticketIdentity.ts; Counter decode; MintPolicy parameter and ticketNonce semantics | Agent A; B reviews on-chain boundary | TypeScript checks passed on PR head | Verify exact ticket asset unit equals datum pdTicketName and Plutus bytes; verify counter continuation and ticketNonce remain distinct; full canonical Issue test |
| src/ticketIdentity.ts | 52c5dbbf1e2dbcf5109b31da46af9602185a4eba | src/beacon.ts integerToBytes/toHex; Number.MAX_SAFE_INTEGER bound; Cardano 32-byte asset-name bound | Agent A | Ticket identity vectors passed | Confirm supported maximum is normative and migration-safe; ensure callers reject invalid values before transaction build |

Transfer decision: selected candidate. Preserve the decimal ASCII identity already emitted by the application and documented in the audit. Do not merge PR #59 wholesale. Keep A as requirement/application owner and B as Plutus/ledger implementation owner. No production script deployment until script ID and any existing ticket-collection migration are explicitly resolved.

## 2. PR #60 — M1-B independent Preprod host preflight

Source branch: agent-b/m1b-preflight-package-provenance-2026-12-22  
PR head: fb9274c7be603f0520a0cea5bbb7e253453e0d30  
PR state: open/draft, base main.  
Tests passed: M1-B deterministic host-preflight contract job, TypeScript, declaration conformance and adversarial lab in run #51521370585. The independent-host workflow was not run and no restore occurred.

| Source file | Last source-touch commit | Dependencies / coupling | Destination | Already passed | Missing / acceptance gate |
|---|---|---|---|---|---|
| .github/workflows/m1-b-independent-preprod-host-preflight.yml | 9ca9b75ec757d9811d9f9f4e7ec9786b99c8c30e | Protected GitHub Environment, secrets, dedicated self-hosted runner, manual dispatch | Keep on separate M1-B branch/PR; do not port to work | PR contract workflow passed | Prove runner isolation outside branch-editable workflow code; human approval and main-only environment protection; no host registration until external control passes |
| audit/cardano-integration/m1bIndependentHostPreflight.contract.mjs | fb9274c7be603f0520a0cea5bbb7e253453e0d30 | m1bIndependentHostPreflight.mjs; Node test runner | Keep separate M1-B branch | Contract suite passed | Add/retain regression for prerelease Cardano versions, package mismatch before executable invocation, private error redaction; re-run at current source head |
| audit/cardano-integration/m1bIndependentHostPreflight.mjs | fb9274c7be603f0520a0cea5bbb7e253453e0d30 | Node OS/process/fs APIs; pinned Mithril .deb; external digest/attestation; restore filesystem | Keep separate M1-B branch | Deterministic preflight job passed | External host/operator independence remains NOT ESTABLISHED; package provenance and version checks must pass before any CLI execution; no restore or authority claim |
| docs/COORDINATION/AGENT-B-M1B-INDEPENDENT-PREPROD-HOST-PREFLIGHT-2026-12-21.md | fb9274c7be603f0520a0cea5bbb7e253453e0d30 | M1-B script and external isolation decision | Keep separate M1-B lane | Documentation and PR job exist | Refresh exact host/operator decision, evidence references and blocked state before any host use |

Transfer decision: retain as a separate M1-B workstream. It is not a prerequisite to the first PRE-RICH Issue and must not be mixed into BeaconRegistry #49 or the Cardano Integration Lab.

## 3. PR #61 — Cardano Integration Lab and V3 carrier ABI

Source branch: ci/fix-yaci-standalone-lab-2026-12-22  
PR head: 2619fe6222c1e7d8f07a29cd87d9125db381de6  
PR state: open/draft, base main.  
Run #3130 tested synthetic merge commit 80975f6a91f847946824b96b9cec5354a415785f (PR61 head into main snapshot). Local E3 evidence: carrier positive accepted, three invalid carrier cases rejected, Reveal accepted, replay rejected because inputs were spent. FundTreasury evaluator failed with Economic: oracle missing; no FundTreasury transaction was submitted. Expire and P2.8 must not be reported as passed.

| Source file | Last source-touch commit | Dependencies / coupling | Destination | Already passed | Missing / acceptance gate |
|---|---|---|---|---|---|
| .github/workflows/cardano-ledger-audit.yml | fb9c096db5877dfdadf13355774e92163b5b5dd4 | Typed ledger runner build and artifact packet | Shared lab/ledger workflow only after integration review | Build/setup components in PR workflow | Run full P2.8 packet on destination SHA; confirm workflow artifacts and digests |
| .github/workflows/immortal-cardano-lab.yml | 048033c50a87f710cb4d7bec21f7a3e5a19023b8 | Yaci startup, Ogmios mode, Node probes, TS/Haskell traces; same path changed by #59/#64 | Shared lab workflow; Agent B sole writer after handoff | #3130 reached carrier and Reveal ledger tests | Integrate #64 capture/timing carefully; fix all open review issues; ensure collateral is disjoint before submit for Reveal, Expire and FundTreasury; full lab must reach Expire and P2.8 |
| .github/workflows/immortal-v3-carrier-fast.yml | 6d24e22e7bebadc399529629412c01a3b3c13a40 | V3 carrier probe entry point and compiled artifacts | Agent B lab workflow scope | Workflow wiring present | Run independently on exact destination SHA and prove fast path uses same source/artifact identity as main lab |
| PRE-RICH/onchain/V3EconomicStateCarrierMintPolicy.hs | 73b36e63051029e5622a4a97b1f0e320678ac9d6 | BuiltinData ABI; applyParamsToScript; deploy/test callers | Agent B on work after scoped handoff | Carrier positive accepted; three negatives rejected in #3130 | Recompile from destination; compare artifact hash and all factory caller encodings; derive exact policy ID; no deployment/migration assumed |
| audit/cardano-integration/assert-yaci-collateral-disjointness.test.ts | e6bd35cbec6efcf423731de9cea4739fdad1572f | Collateral helper; Yaci transaction input classes | Agent B | Source and TypeScript checks exist | Add cases for every trace; prove assertion runs before submit; make failure block transaction construction |
| audit/cardano-integration/assert-yaci-collateral-disjointness.ts | 338f13159e9260eae1f570e25995a40ea3d44069 | Lucid transaction inputs, collateral, reference inputs, Yaci observed input set | Agent B | Reveal path gained an explicit isolation path | Apply and test to Expire and FundTreasury; check actual transaction input classes before submission, not only after inclusion |
| audit/cardano-integration/expire-ledger-trace.ts | 338f13159e9260eae1f570e25995a40ea3d44069 | Lucid Evolution, Prize/Pool scripts, Oracle identity, timing, wallet manifest, collateral helper | Agent B; any economic/expiry semantics require A review | No Expire verdict in #3130; stage was not reached | Correct Oracle token name; isolate fee/collateral; wait for fixture age; validate exact reference indices and replay result; positive/negative local ledger Expire tests |
| audit/cardano-integration/fund-treasury-oracle-valuation-trace.ts | 338f13159e9260eae1f570e25995a40ea3d44069 | Oracle reference UTxO, PrizePool datum, Lucid provider evaluation context, collateral helper | Agent B; A reviews economic meaning | Oracle UTxO was confirmed in Yaci Store; failure was fail-closed | Resolve provider/evaluator reference-input visibility; inspect exact pinned endpoint contract; do not infer evaluator can see Store-indexed UTxOs; fix additionalUtxoSet guard at correct layer; positive evaluation and ledger submission only after contract proof |
| audit/cardano-integration/ledger-smoke.mjs | 1cb222e18fe1f3aebd002be287c8d01b42f9762f | Wallet manifest, Yaci node, provider and submit path | Agent B | Real local devnet smoke transaction submitted/confirmed in lab | Repeat on final consolidated destination SHA; retain tx hash and evidence packet; ensure no secret-bearing logs |
| audit/cardano-integration/materialize-p28-ledger-context.mjs | 99ab4d91bbc05bb5e360a7134a5f458816a2d30b | Yaci cluster timing, raw genesis/packet sources, hashes, TypedPacketDecode.hs | Agent B / P2.8 lane | Source checks and preceding setup in runs | P2.8 was not reached in #3130; verify raw-source digest, schema/version and exact typed packet against a completed run |
| audit/cardano-integration/reveal-ledger-trace.ts | 2619fe6222c1e7d8f07a29cd87d9125db381de6 | Lucid Evolution, live Yaci, Pool/Prize validator, fee/collateral/reference input selection | Agent B; A reviews economic invariants | Reveal accepted and replay rejected in #3130; tx bytes 1,235, under 16,384 | Recheck all input classes on destination SHA; replay gate must classify only verified spent-input outcome; preserve transaction and state fingerprints |
| audit/cardano-integration/select-yaci-reference-script-utxo.test.ts | 442ab947e1ec6801dc369d313a68a7fe519db35b | Reference-script selector and Yaci UTxO representation | Agent B | TypeScript workflow checks passed on PR head | Re-run focused test; add duplicate, missing, spent, wrong-script-hash and ambiguous-output tests |
| audit/cardano-integration/select-yaci-reference-script-utxo.ts | 442ab947e1ec6801dc369d313a68a7fe519db35b | Yaci address/script outputs, script hash, unspent UTxO selection | Agent B | Selector implementation exists | Prove selection against actual pinned Yaci responses and assert selected output hash/UTxO on exact destination |
| audit/cardano-integration/v3-carrier-ledger-probe.mts | d794b9fa78a7f4ab8a807428fa82874f27dc91f5 | Compiled V3 mint policy, seed TxOutRef, token name, Lucid Evolution, evaluator/ledger | Agent B | Positive and three negative ledger cases passed in #3130 | Repeat with freshly generated artifact hash on final destination; confirm parameter ABI and policy ID |
| audit/cardano-ledger-runner/Main.hs | 623275fdca47c1b6477a2cb07cc0d4fd2d665759 | TypedPacketDecode, raw genesis bytes and manifest hashes, runner CLI | Agent B/P2.8 | Build/setup portions passed | Full native-evidence hash gate and P2.8 typed packet run not demonstrated |
| audit/cardano-ledger-runner/TypedPacketDecode.hs | 8b875a21b92cfbc2f679f0cd738f6d025f648071 | P2.8 packet shape, exact fractional slot length and legacy packet contract | Agent B/P2.8 | Source and compile checks present | Golden decode tests for both Yaci and legacy packet; end-to-end typed runner evidence missing |
| audit/cardano-ledger-runner/cabal.project | effe6affdaeeb6f13ac0facc7c40a10e62ce21d1 | Haskell package source/index and crypto-class API pins | Agent B/P2.8 | Build reached runner in PR runs | Reproducible clean build on destination; no unpinned package or source drift |
| audit/cardano-ledger-runner/cardano-ledger-runner.cabal | e9dca3b55bd9c99090e466c036ab2788ad4897c9 | Main.hs, TypedPacketDecode.hs, Cardano ledger and crypto dependencies | Agent B/P2.8 | Runner build/config checks present | Test executable and library dependency graph on exact destination; P2.8 run not completed |
| scripts/deployV3Carrier.mts | 926985b01e1836a778b8eedda31b34b77f06322d | V3 parameter ABI, raw token-name bytes, compiled policy artifact | Agent B | TypeScript checks pass on PR head | Unit tests for parameter encoding; deployment command must remain non-executed until separately authorized |
| scripts/deployV3EconomicStateCarrier.mjs | d74b0a1c0f61866aee074c54da234bdfd76c669d | Legacy TxOutRef constructor encoding, V3 policy factory | Agent B | Static/code path present | Plain Node smoke test and script-hash equality test; no remote deployment authorized |
| scripts/testV3CarrierMintPolicyLegacyRemote.mjs | b332c1ae7da7dbd8b0945b6fcfbe3509c78aa4c0 | Legacy Lucid ABI, seed TxOutRef and compiled artifact | Agent B | Script exists | Offline deterministic fixture test; remote test must not run without an explicit network/test authorization |
| scripts/testV3CarrierMintPolicyRemote.mts | 4675e78b1fb223f5b90f0129e51a33016482ce8a | Lucid Evolution, V3 artifact, seed and token-name encoding | Agent B | TypeScript checks pass | Exact artifact/parameter hash test; no Preprod/Mainnet submission or deployment |

Transfer decision: #61 is the source for selected ABI, V3 probe, Reveal and runner improvements. It is not a Git base for work. Resolve current Kody/CodeRabbit findings and the FundTreasury evaluation-context blocker before claiming the Integration Lab is complete.

## 4. PR #62 — Security and dependency tooling

Source branch: chore/security-tooling-baseline-20261224  
PR head: f44e3e94e9dee114c31a1a2cb5da1f47bd5cc31a  
PR state: open, non-draft, base main.  
Run #51520859696 and related jobs passed on the PR head. CodeQL scope is JavaScript/TypeScript and Python; it does not analyze Haskell/Plutus semantics. Default-branch Scorecard/CodeQL reporting occurs only after promotion to main.

| Source file | Last source-touch commit | Dependencies / coupling | Destination | Already passed | Missing / acceptance gate |
|---|---|---|---|---|---|
| .coderabbit.yaml | 27dcfa3d941cbdec724ae55c671dcf444e47360d | CodeRabbit app/config; path-specific instructions | Keep separate security tooling PR | Configuration present; automated review comments exist | Confirm current exact-head review coverage; treat AI reviews as leads, not formal security proof |
| .github/dependabot.yml | f44e3e94e9dee114c31a1a2cb5da1f47bd5cc31a | Root/nested npm manifests and GitHub Actions | Keep separate security tooling PR | Dependabot config validated in PR checks | Reconcile zizmor cooldown alerts with final seven-day setting; verify default-branch alert state after promotion |
| .github/workflows/actionlint.yml | 9d30e1e0218cf77d2eebc258e0e4a396f3962961 | GitHub workflow files, actionlint action pin | Keep separate security tooling PR | Workflow lint passed | Run on final default branch and include all intended workflow paths |
| .github/workflows/codeql-security.yml | 07cd1fd57620b416d96cd456a64b68c2369fcbc9 | CodeQL; JS/TS and Python code | Keep separate security tooling PR | CodeQL job passed on PR | Default-branch scan after promotion; add separate Haskell/Plutus review/test gates because CodeQL does not prove validator semantics |
| .github/workflows/dependency-review.yml | 0952278b0c2df5eb2c53310d9b5a576a0af4aa2a | Dependency graph and PR changed dependency set | Keep separate security tooling PR | Dependency Review passed | Verify branch protection/required checks separately; this PR does not change protection or required-check settings |
| .github/workflows/scorecard.yml | 5fa3e683b8da1a6c782137569e14887051c2154b | OpenSSF Scorecard and public repo metadata | Keep separate security tooling PR | PR job passed | Default-branch report and scorecard output after promotion |
| .github/workflows/zizmor-security.yml | 9f9286feb34a90d451b4e3c26bce65422c3e2a44 | GitHub Actions syntax/permissions/supply-chain patterns | Keep separate security tooling PR | Zizmor job passed on PR run | Reconcile all code-scanning alerts against final head; maintain pinned actions and per-job least privilege |
| SECURITY-TOOLING.md | b27f828113f92ae72d5e3c9f8e83b2698da7b704 | Workflow set and tool scope/limits | Keep with security tooling PR | Documentation exists | Keep limitations explicit; verify docs match final workflow behavior |

Transfer decision: do not port to the A/B working lane. Keep as an independent repository hardening PR and promote only after its own review. No auto-merge, branch-protection change or protocol certification is implied.

## 5. PR #63 — Yaci timing branch (superseded as a separate port)

Source branch: fix/yaci-devkit-info-restart-2026-12-24  
PR head: d03022ebec266cdca5aa5ebcd51afd51eff76238  
PR state: open/draft, base main.

The five changed paths in #63 are included or further modified by PR #64: the shared Integration Lab workflow, materialize-p28-ledger-context.mjs, record-yaci-cluster-info.mjs, record-yaci-cluster-info.node.mjs and P2.8 audit documentation. Preserve #63's run #3073 history and original diagnosis, but **do not port #63 separately**. Use the #64 source version for the overlapping files, then compare against #61 and the destination.

## 6. PR #64 — Yaci evaluator capture and timing diagnostics

Source branch: diag/yaci-provider-response-capture-2026-12-24  
PR head: 464b8d3907194f7f83576aa65dd6ecb68780d648  
PR state: open/draft, base main. Includes the useful timing/startup work from #63.  
Run #3128 reached Yaci startup and raw evaluator capture, then failed at V3 carrier evaluation with a Scalus CEK error. No carrier transaction was submitted.

| Source file | Last source-touch commit | Dependencies / coupling | Destination | Already passed | Missing / acceptance gate |
|---|---|---|---|---|---|
| .github/workflows/immortal-cardano-lab.yml | 464b8d3907194f7f83576aa65dd6ecb68780d648 | #61 lab workflow; Admin API timing; process/port/evaluator checks; sanitizer; upload step | Shared lab workflow; consolidate selected startup/capture only | #3128 reached V3 evaluator step | Three-way workflow merge with #61/#59; startup gate must be based on actual process/config; do not upload artifacts until sanitizer is fixed |
| audit/cardano-integration/capture-yaci-evaluation-http.mjs | ba63daae1c99ed6d708328bb9e9d0c88ac3eaf48 | Node fetch wrapper, response clone, SHA-256, JSONL evidence | Agent B diagnostic module | Raw HTTP error response captured in #3128 | Bound body size and sensitive-value policy; assert capture does not mutate Lucid response; tests on final destination SHA |
| audit/cardano-integration/capture-yaci-evaluation-http.node.mjs | 9fd346e69e8264e2771bf44dfb98539b4e550873 | Capture module and Node test runner | Agent B diagnostic tests | Capture behavior/digest tests present | Include HTTP error and oversized body tests; verify no request CBOR, wallet or secret output |
| audit/cardano-integration/capture-yaci-evaluation-http.preload.mjs | fe68276b3a9febacbbd87329bc99194ccb6c51c0 | Node preload options and workflow entrypoint | Agent B workflow integration | Preload used to capture the Yaci evaluation response | Prove preload is active only for intended probe; preserve original fetch semantics and no global side effects |
| audit/cardano-integration/materialize-p28-ledger-context.mjs | c6f9344162f43ad2af11a1c80679ea5a70d064f1 | Yaci timing recorder, raw Admin API body, metadata, hash manifest and typed packet | Agent B/P2.8 | Timing capture allowed run to reach evaluator in #3128 | Full P2.8 packet not reached; verify source hashes, schemas and exact fractional slot data on completed packet |
| audit/cardano-integration/record-yaci-cluster-info.mjs | 1523a730061aaf4a9d1a85caa09cd659289d51a4 | Pinned Yaci DevKit 0.12.0-beta5 Admin API /status and /devnet response | Agent B diagnostic module | #63 tests 4/4 on earlier head; #3128 passed startup/timing sufficiently to reach evaluator | Verify actual API response shape on final destination, raw response digest, initialized status and no synthetic defaults |
| audit/cardano-integration/record-yaci-cluster-info.node.mjs | d03022ebec266cdca5aa5ebcd51afd51eff76238 | record-yaci-cluster-info.mjs; Node-native tests | Agent B | 4/4 timing tests on #63 earlier head | Re-run on exact final consolidated SHA and actual pinned DevKit response; retain raw response and digest |
| audit/cardano-integration/sanitize-yaci-logs.mjs | 464b8d3907194f7f83576aa65dd6ecb68780d648 | Yaci logs, evidence upload directory, text and binary artifacts | **Do not port as accepted code yet**; repair first | Four sanitizer tests were added and CI reached the sanitizer gate | Current review identified multiline/unlabeled secret leak, ineffective residual guard, unfiltered file extensions, and in-place rewrite while Yaci may still write. Fix each; scan every uploaded byte or restrict upload to a safe allowlist; sanitize a quiescent copy; prove adversarial fixtures fail closed |
| audit/cardano-integration/sanitize-yaci-logs.node.mjs | 464b8d3907194f7f83576aa65dd6ecb68780d648 | Sanitizer implementation and Node test runner | Keep out until sanitizer repair | Four tests added | Add multiline mnemonic/key fixtures, unlabeled key material, unknown extensions/binary files, concurrent writer case and positive safe-log case |
| audit/cardano-integration/yaci-evaluation-response-capture-incident-2026-12-24.md | d77d0da547d0905a5aeb313f291b2733e22a0570 | PR #64 run and raw captured response; exact response hash | Agent B audit evidence | Incident record exists | Reconcile with #3128 latest result and artifact SHA; state explicitly Scalus evaluation failure, not ledger rejection; no secret values |
| docs/audits/P2.8-B.1-cardano-ledger-runner.md | 6a83f2518bb60cb8a8d10967b6f18051ae63a7e0 | P2.8 runner/materializer and Yaci Admin API timing provenance | Agent B/P2.8 docs | Timing provenance section exists | Update only after final P2.8 run; retain exact source schema and output hashes |

Transfer decision: capture and timing are valuable donor components; sanitizer is blocked by current review findings. Do not merge PR #64 wholesale. The Yaci Scalus failure captured by #64 is useful diagnostic evidence and is not a ledger rejection.

## 7. Cross-PR collision and consolidation decisions

| Collision / overlap | Decision |
|---|---|
| .github/workflows/immortal-cardano-lab.yml in #59, #61, #64 | One file, one writer. Build a minimal combined workflow on work after A/B handoff; preserve serial tests, Yaci startup, evaluator capture and safe artifact policy |
| audit/cardano-integration/materialize-p28-ledger-context.mjs in #61/#63/#64 | Use #64's latest donor version as comparison source; retain #61-specific P2.8 runner dependencies; verify against current work implementation |
| record-yaci-cluster-info files in #63/#64 | Use #64 source version; #63 is evidence/history, not a separate port |
| #61 versus #64 whole branch | Diverged; no merge. Select per-file changes only |
| #59 versus lab workflow | Port TS/Plutus test wiring only after resolving shared workflow ownership |
| #60 versus #49 | Separate M1-B host provenance from BeaconRegistry per-round identity; correct issue cross-linking |
| #62 versus protocol work | Separate supply-chain/CI hardening; does not establish Plutus semantic correctness |

## 8. Acceptance protocol for each ported file

A row can move from CANDIDATE to ACCEPTED only when all applicable conditions are true:

1. Exact source branch and source commit are recorded.
2. Destination work SHA is refreshed immediately before editing.
3. A three-way diff against common ancestor, source branch and destination is reviewed.
4. Dependencies/callers and generated artifacts are identified; shared workflows and script factories receive explicit owner review.
5. Only the minimal approved patch is applied; unrelated branch commits are excluded.
6. Focused test(s) pass on the resulting destination SHA.
7. Relevant workflow runs and artifact IDs/digests are recorded.
8. For Plutus changes, fresh compile, script hash and CEK/ledger conformance are recorded; any script-identity/migration effect is reviewed.
9. For transaction traces, ledger acceptance/rejection is distinguished from provider/evaluator/setup failure.
10. No row transfers a security or economic authority that the source code/test did not prove.

Status vocabulary:
- CANDIDATE: useful source patch identified; not transferred.
- PORTED-UNVERIFIED: patch applied on destination; tests not complete.
- TESTED: focused test passed on exact destination SHA.
- E3-OBSERVED: local ledger transition observed on exact destination code/artifacts.
- ACCEPTED: all row-specific transfer and review gates satisfied.
- BLOCKED: known issue prevents safe transfer.
- REJECTED: patch is not to be transferred.

**Current initial status:** every PR #59–#64 row is CANDIDATE unless the table explicitly records historical test/evidence. No file in this matrix is marked ACCEPTED for the work branch. No cherry-pick or merge has been performed.
