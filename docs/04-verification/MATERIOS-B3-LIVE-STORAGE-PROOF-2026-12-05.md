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
