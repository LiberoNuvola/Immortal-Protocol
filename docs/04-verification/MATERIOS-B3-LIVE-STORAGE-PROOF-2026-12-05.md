# Materios B3 — Live storage proof and historical Anchor boundary — 2026-12-05

Status: **LIVE RECEIPT-MAP STORAGE PROOF VERIFIED / HISTORICAL ANCHOR IDENTIFIED / ANCHOR STATE PROOF AND FINALITY NOT VERIFIED**

This report records both the 5 December live receipt-map proof and the recovered historical Anchor identity for block 1,856,408. Neither observation closes B3. In particular, a real storage proof for a receipt map at a recent RPC-observed head is not a substitute for an Anchor-map proof at the historical target.

## 1. Workflow provenance — live receipt-map proof

- Workflow: [Materios B3 execution-proof verifier #47494385410](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/47494385410)
- Workflow checkout SHA: `2704a061b53e9a0257a38cc2e6a9f24771c50b45`
- Branch: `work/b3-materios-provenance-evidence`
- Evidence artifact: `materios-b3b-live-storage-proof`, ID `15921926967`
- Artifact ZIP SHA-256: `122c8fba26294973ee7deb477a90c422e2ac820e0ec7c8647b516e84bd2b6fde`
- Evidence JSON SHA-256: `0xc0304da8665f035adab30d3128fbf9367437c450f3a85de100ec85253bf11552`

The run completed with:
- `finalized-state-capture`: success;
- `live-storage-proof`: success;
- `verifier`: success;
- `real-grandpa-witness`: failure.

The Rust verifier job passed 11 library tests and 3 additional tests. The live-proof job ran the native storage-proof verifier against the captured artifact and reported:
- `B3_B_STORAGE_PROOF_VALID=true`
- `B3_B_STORAGE_KEY_EXISTS=true`
- `B3_B_STORAGE_VALUE_MATCH=true`
- `B3_B_STATE_ROOT_BOUND=true`
- `B3_B_RESULT=PASS`

## 2. Scope of the live proof

The live capture derives the storage key as:

`twox128("OrinqReceipts") || twox128("Receipts") || blake2_128(receiptId) || receiptId`.

The item proven is therefore **`OrinqReceipts::Receipts[receiptId]`**, not `OrinqReceipts::Anchors[anchorId]`.

Observed artifact fields:
- receipt ID: `0x6df39f4e898b0f890b9357f23f953dc38acc242107e86f830b7e8473c2c92f58`;
- block read: `3,022,940`;
- block hash: `0xcd11a5b3919734daba96516d97c6a49443c6ecdc9d2c5619b40aeda895d8c340`;
- state root: `0x23ca64a9479dea9fa9e3a4b2f3b784d661f4cdaa9d87ab92a3416d6c46a92572`;
- storage key length: 80 bytes;
- storage value length: 330 bytes;
- proof nodes: 10;
- SCALE proof length: 3,266 bytes.

This proves that the exact receipt-map key resolves to the exact value under the supplied state root. It does not authenticate that state root as the state of an independently finalized block.

The artifact's `finalized_head_observation` is an RPC observation at block `3,022,948` that reports it covers block `3,022,940`. It is not an independently verified GRANDPA finality proof. The artifact also sets `receipt.certification.signers` to `0`; it does not contain signer attestations or a verified quorum.

## 3. Historical Anchor identity already recorded

The 10 October 2026 system checkpoint records a concrete real Preprod receipt → certification → checkpoint leaf → Anchor observation for the historical target:

- receipt: `0x552e9e621ad05f0b824b24c36d71b87afbd65387316b7be7406df57d3a598871`;
- certification hash: `78c0bbd6a33dd38009858d540b70e02c756f352ffce30bb4feaa0251e161aa8a`;
- receipt block: `1,856,393`;
- checkpoint leaf / singleton root: `0x807c464cc9064a73e22d07cbaba9f05a07eaa12a7fba68539d2654c704ba941c`;
- Anchor block: `1,856,408`;
- Anchor block hash: `0x7db6da35478aa3b56cba56bfbff4feeab7287f2d580df03548528d894cfdf44e`;
- anchor ID: `0x01b459db196564ea1768e71663b4caa2439279839c52e758f605a5fbd6026b55`.

The historical checkpoint says the observed `AnchorRecord` had matching content/root/manifest hashes and that the receipt-to-anchor identity ambiguity was narrowed. This is a valuable historical observation, but the current review did not recover a corresponding raw `MateriosB3AnchorStateWitness.json` or independently verified trie-proof artifact. It must not be relabelled as a verified storage proof.

The repository already contains `poc/materios-checkpoint/src/capture-anchor.ts`, with the exact target key preconfigured for the anchor ID above:

`0xf2f45ef88f71bc25f444a160450145be2893c8b379803be566c94f4bfeab5cb26c42575af239d32de4c42a85bada380301b459db196564ea1768e71663b4caa2439279839c52e758f605a5fbd6026b55`

The capture reads the header, `state_getStorage` value and `state_getReadProof` at the exact block hash. It explicitly does **not** validate the trie proof or finality. The workflow `.github/workflows/materios-b3-b-anchor-proof.yml` is prepared to require `MATERIOS_ARCHIVE_RPC`, run the capture and verify the returned proof natively against the exact header StateRoot.

## 4. Why the historical proof is still missing

The historical checkpoint reports that the public Preprod RPC serves the header at block `1,856,408` but returns `UnknownBlock: State already discarded` for historical state at that block.

The 10 October snapshot archive-probe runs do not supply archive-grade state:
- [run #38076689117](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/38076689117) downloaded the published snapshot (head `2,223,346`, approximately 12 GB), then failed when the node refused requested `ArchiveAll` because the stored database metadata was `Constrained(256)`;
- [run #38075975970](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/38075975970) failed during node startup because a required environment variable was missing.

These runs did not produce the exact historical Anchor proof. The later snapshot-state probe for candidate block `2,509,824` independently confirmed the same 256-block retention limitation for its later snapshot. Repeating receipt-map capture at a recent head will not recover historical Anchor state.

## 5. Anchor ID semantics — do not invent canonicality

The source-level research note `docs/research/B3-C-POC2-MATERIOS-ANCHOR-KEY-TRIANGULATION-2026-09-27.md` establishes:
- Materios `submit_anchor` accepts `anchor_id: H256` explicitly and stores `Anchors::insert(anchor_id, record)`;
- the raw FRAME key for `Anchors[anchorId]` is `Twox128("OrinqReceipts") || Twox128("Anchors") || Blake2_128Concat(anchorId)`;
- the Orynq SDK producer convention `SHA256(rootHash_bytes || manifestHash_bytes)` is observed SDK behaviour, not a normative PRE-RICH canonical rule;
- an older archived PRE-RICH design target proposes a domain-separated derivation from `roundId` and `checkpointRef`, but it is not the final byte-level normative specification.

Thus the historical `anchorId` is known as an observed Materios object identity, and its raw storage-key construction is known. The independent semantic relation `PRE-RICH round/checkpoint → canonical anchorId` remains OPEN. Neither the caller-supplied ID nor the SDK convention can be promoted to canonical Beacon identity without an explicit governing decision and proof.

## 6. GRANDPA witness and authority provenance

The same 5 December workflow's GRANDPA witness step ended with `NO_REAL_GRANDPA_JUSTIFICATION_FOUND_IN_DENSE_SCAN`. The scan covered 1,025 blocks, `3,021,915–3,022,939`, and found no usable justification. The historical WebSocket candidate at `2,509,824` was not accepted because it could not be matched by HTTP or a verified local snapshot. Its candidate block is outside the later snapshot's retained 256-block state window.

This run therefore does not authenticate:
- finality of either the recent observed head or historical Anchor block;
- historical authority-set membership or authority history from genesis;
- the `AnchorRecord` at `OrinqReceipts::Anchors[anchorId]` under the exact StateRoot at block `1,856,408`;
- canonical PRE-RICH round/checkpoint binding to that anchor ID;
- runtime selection inputs or native authority-transition execution proof.

## 7. Gate decision

| Gate | Status | Evidence-based reason |
| --- | --- | --- |
| B3-A — GRANDPA finality and authority provenance | **OPEN** | No accepted real GRANDPA justification or genesis-rooted authority history for the target |
| B3-B — storage / Anchor | **PARTIAL** | Recent `Receipts[receiptId]` proof is valid; historical Anchor ID and receipt lineage are recorded, but exact `Anchors[anchorId]` proof at block 1,856,408 and canonical round/checkpoint binding are not independently verified |
| B3-C — RootProof composition | **OPEN** | No composed proof binds authenticated finality, exact AnchorRecord, authority transition/runtime evidence and consumer checkpoint semantics |
| Overall B3 | **OPEN / NOT APPROVED** | B3-A and composition acceptance gates have not passed |

## 8. Next executable gate

Do not repeat the successful recent `Receipts[receiptId]` capture. The next storage action is to supply an archive/full-state Materios RPC for the exact historical block hash `0x7db6da35478aa3b56cba56bfbff4feeab7287f2d580df03548528d894cfdf44e`, run the existing `capture:anchor` collector against the already recorded anchor ID, and independently verify the returned trie proof against that header's StateRoot. The separate PRE-RICH round/checkpoint → anchor-ID canonicality relation must be resolved from a governing specification; do not infer it from the Orynq SDK convention.

Until both the authenticated historical state proof and the semantic binding are established, preserve B3-B as PARTIAL and overall B3 as OPEN.

## 9. Non-regression

No changes to Plutus V3, Reveal semantics, PRE-RICH economics, the 500× multiplier, Materios selector semantics, or authority-selection policy are part of this evidence update.

## 10. Exact historical public-state probe — re-run 2026-12-05

The original exact-anchor probe from 2026-11-07 was rerun on 2026-12-05, without changing its target, genesis pin, key or RPC origin. This tests whether the public RPC has since begun retaining the historical state.

- Workflow: [Materios B3-B exact anchor public state probe #42339417432](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/42339417432), attempt 2
- Workflow checkout SHA: **69b22d054d52cec8b6b682380c3dcd0fd02c59db**
- Job ID: **145601055833**
- Artifact: **materios-b3-exact-anchor-public-state-42339417432-2**, ID **15922952912**
- Capture time: **2026-12-05T07:57:38.092Z**
- ZIP SHA-256: **69ff8f3622f9841c286b76980981bda79e66c5a5b690381d4868b458257dd5e6**
- Extracted JSON SHA-256: **7b4417de9833fb85c1891b021ff5e53779d0e5dd7b742269c2dd9e3555d5833f**

The probe reconfirmed:
- observed genesis hash equals the pinned Preprod v6 genesis hash;
- block **1,856,408** hash equals the exact expected anchor block hash;
- parent block **1,856,407** hash, header numbers and target parentHash binding all match;
- target header StateRoot observed again as **0x82500209387c4322ecf0aa877bc3ba09d35f719664c35d90a7fb5165da46e9b3**;
- parent StateRoot observed again as **0x8997cb8ad78c69dbdca2cb065e942c3351a1955174656eb645e34e1d4d016a0d**.

Historical state remains unavailable:
- state_call(GrandpaApi_current_set_id), state_call(GrandpaApi_grandpa_authorities) and state_getStorage(Grandpa.CurrentSetId) fail with JSON-RPC code **4003** on both parent and target hashes;
- the exact OrinqReceipts::Anchors[anchorId] state_getStorage fails with code **4003**;
- the exact state_getReadProof fails with code **4003**;
- each unavailable-state error is **UnknownBlock: State already discarded**.

Final classification: **HISTORICAL_STATE_PRUNED**. The job correctly fails the evidence gate and its always-run diagnostic upload succeeds. This is a second, fresh confirmation that the public Preprod RPC exposes the headers but does not retain the state trie for the historical Anchor or its parent. The StateRoot values above remain RPC-observed header fields; this probe does not independently recompute raw SCALE header hashes or authenticate finality.

For reproducibility, the original 2026-11-07 attempt-1 artifact remains:
- artifact ID **13560806867**;
- ZIP SHA-256 **cca843bb9b0ade60c97673015770a56353039f1abe50292e01352a6c458e2e1f**;
- JSON SHA-256 **e72436b93fa4a3757194ffbce46346c0cc32a375cca279a618d0f091a52919b0**;
- it recorded the same target StateRoot and the same parent/height bindings, with historical state also pruned.

## 11. State-retention and upstream replay blockers are distinct

A separate public RPC boundary probe on 2026-11-06 measured this endpoint's effective rolling state window at the sampled best head:
- state calls were available 256 blocks behind the best head;
- state calls failed with State already discarded at 257 and 258 blocks behind;
- accessible samples showed byte-equal Grandpa::Authorities / GrandpaApi_grandpa_authorities and Grandpa::CurrentSetId / GrandpaApi_current_set_id results;
- this is a measured endpoint observation, not proof that every Materios node uses the same pruning configuration.

The upstream Materios repository also tracks a separate Preprod v6 historical replay problem:
- [Issue #105](https://github.com/Flux-Point-Studios/materios/issues/105) documents that v6 committee selection can read moving Cardano data from the current epoch, so later nodes may calculate a different committee for some past blocks. The issue explicitly says that archive/indexer nodes cannot reliably rebuild Preprod v6 from genesis under this behavior; it also notes that a full historical replay was not performed, so no exact failing block was yet established in that issue.
- [Issue #109](https://github.com/Flux-Point-Studios/materios/issues/109) proposes an opt-in chain-state switch to the strict upstream Ariadne rule, after all validators, RPC, explorer, indexer and external operators support it. The issue remains OPEN in the source checked for this report; it requires a coordinated ceremony and freeze of committee inputs. It does not retroactively prove the old history.
- The current docs/OPERATOR_KIT.md mentions a justification-retaining public sync node as being deployed, but the inspected docs do not give a public endpoint for it. No such endpoint was verified during this work.

These are three separate problems and must not be conflated:
1. **State pruning:** the public HTTP RPC has discarded the historical state trie at block 1,856,408.
2. **Justification retention / public sync:** a sync peer that preserves GRANDPA justifications could assist finality evidence collection, but is not itself an archive-state RPC and does not restore the Anchor trie.
3. **Preprod v6 re-verification from genesis:** even an archive database is not sufficient evidence until the historical v6 committee-selection inputs/runtime behavior are independently reproducible or the upstream chain's transition is addressed.

No new public archive-state URL or usable archive-capable snapshot was found. The prepared materios-b3-b-anchor-proof.yml workflow still requires MATERIOS_ARCHIVE_RPC; the restart-kit log in the Library previously recorded that variable as not configured.

## 12. Append-only pallet review — useful, but not a proof substitute

The currently inspected Materios orinq-receipts source shows:
- submit_anchor requires a signed origin;
- it checks !Anchors::contains_key(anchor_id) and returns AnchorAlreadyExists if the key already exists;
- it then inserts the AnchorRecord and emits AnchorSubmitted;
- no ordinary pallet call to remove or overwrite Anchors was found in the inspected pallet call implementation.

This gives an append-only property for the ordinary submit_anchor call path. It is not a chain-wide immutability proof. The runtime's root_gate classifies otherwise-unlisted Root calls as Standard; upstream Issue #109 explicitly describes Root using System.set_storage through RootTimelock. A privileged raw-storage write or runtime upgrade therefore remains outside the duplicate-key guard. The current Explorer implementation also queries OrinqReceipts::Anchors from current storage; on initial load it stores block_num: 0 for query-map entries, so its current API/index is not a historical state proof for block 1,856,408.

Consequently, a current-state Anchor query, the event, and the pallet duplicate-key guard cannot replace the exact historical trie proof. Any alternative proof path would need to bind the target block's header and finality, the Anchor's inclusion at that historical state, and the absence of applicable privileged state mutation or runtime-version ambiguity. No such alternate composed proof has been produced.

## 13. Updated gate decision and next executable action

| Gate | Status | Evidence-based reason |
| --- | --- | --- |
| B3-A — GRANDPA finality and authority provenance | **OPEN** | No accepted real GRANDPA justification or genesis-rooted authority history for the target; v6 historical re-verification is a separate upstream issue |
| B3-B — storage / Anchor | **PARTIAL** | Anchor identity and RPC-observed target header/StateRoot are known; fresh exact probe still returns code 4003 for historical Anchor state and read proof |
| B3-C — RootProof composition | **OPEN** | No composed proof binds authenticated finality, exact historical AnchorRecord, authority transition/runtime evidence and consumer checkpoint semantics |
| Overall B3 | **OPEN / NOT APPROVED** | Required authenticated finality, historical storage proof, semantic checkpoint binding and composition are not all satisfied |

The next executable dependency is external to this repository's current CI: obtain an archive/full-state Materios RPC or an archive-capable snapshot/database whose StateRoot at block **1,856,408** matches the header hash above. Then use the already-existing archive preflight and capture:anchor collector, and require independent Rust trie-proof verification. In parallel, obtain a source-backed answer from Materios operators on the justification-retaining sync node and the Preprod v6 replay limitation; neither answer should be represented as a storage proof.

Keep B3-B as **PARTIAL** and overall B3 as **OPEN** until these gates pass.

## 14. Archive-source refresh and local RocksDB candidate — 2026-12-05

A fresh source inventory was performed without repeating the already conclusive public historical-state probe.

### Upstream publication status

The inspected Materios main head is `6ae94d88265822e1248d92b4231660655f926cf3` (2026-11-22); the inspected Operator Kit main head is `06aeaed105067a14e592c39151093a664ba3bbe3` (2026-11-17). No newer public main-branch commit or open pull request surfaced in these repositories that publishes an archive-state RPC, a public justification-retaining endpoint, or an executable B3 proof transport.

The current Materios `docs/OPERATOR_KIT.md` still says that FPS is deploying a justification-retaining public sync node, in future tense, and gives no URL for that service. It separately describes the existing public RPC and an FPS-side GRANDPA-justification-pruning problem. Therefore the currently documented public RPC must not be assumed to be the promised justification-retaining sync peer, and neither is evidence of historical state retention.

The current Operator Kit `install.sh` builds validator mode as a full node plus cert daemon, but the generated node arguments include the chain spec, base path, RPC port and external RPC settings without `--state-pruning archive` or `--state-pruning archive-canonical`. Consequently, “Full Validator” does not imply archive-state. A database's previously persisted pruning mode still controls; absence of a CLI flag on restart does not reveal or change the mode already stored in that database.

### Existing local RocksDB candidate — status corrected to UNCLASSIFIED

A prior local candidate was identified at:

`C:\Users\M&M\Downloads\materios-preprod-rocksdb-work\db\full`

A 2026-11-21 log shows that a read-only helper opened its `col2` column family and enumerated pruning-journal entries. That helper did not perform the exact `get_cf(col2, b"mode")` lookup and the captured output contains no `RAW_TEXT=archive`, `RAW_TEXT=archive_canonical` or `RAW_TEXT=constrained` result. Therefore this candidate is **not classified** by the available log: it is neither confirmed archive nor confirmed constrained.

The correct read-only inspector already exists as `inspect_state_pruning_mode.rs`. It reads exactly the SDK metadata key `b"mode"` from `col2` and reports the decoded mode; it was found in the user's Library, but no execution result against this candidate was found. The intended check is against an offline/consistent copy of this existing DB, not a live RocksDB directory.

A separate, older bootstrap-snapshot attempt is known to have failed with `stored: Constrained(256); requested: ArchiveAll`. That is evidence about that bootstrap snapshot only; it must not be projected onto the distinct `materios-preprod-rocksdb-work` candidate.

### Next local gate

Run the exact `inspect_state_pruning_mode.rs` read-only inspector against the existing offline candidate:

```powershell
cargo run --bin inspect_state_pruning_mode -- "$HOME\Downloads\materios-preprod-rocksdb-work\db\full"
```

Interpretation is strict:

- `RAW_TEXT=archive` or `RAW_TEXT=archive_canonical`: candidate may proceed to the existing exact-target preflight; verify that historical `state_getStorage` and `state_getReadProof` work at block hash `0x7db6da35478aa3b56cba56bfbff4feeab7287f2d580df03548528d894cfdf44e`. A mode marker alone is not proof that the target state is available.
- `RAW_TEXT=constrained`: candidate is not an archive source. Do not try to promote it by changing the CLI flag; pruning is not reversible.
- `STATUS=NOT_FOUND` or an unknown value: remain unclassified; do not infer archive.

The older constrained bootstrap snapshot, the unclassified local candidate, state pruning, and GRANDPA justification retention are four separate facts and must remain separate in the evidence record.

### Gate status unchanged

- B3-A: **OPEN** — no accepted real GRANDPA justification or genesis-rooted authority history for the target.
- B3-B: **PARTIAL** — exact historical Anchor identity is known, but its historical trie proof is still unavailable.
- B3-C: **OPEN** — no composed RootProof.
- Overall B3: **OPEN / NOT APPROVED**.

No IMMORTAL source code, Materios upstream code, Plutus V3, Reveal, PRE-RICH economics, 500× multiplier, or selector/authority policy was changed by this source audit.
