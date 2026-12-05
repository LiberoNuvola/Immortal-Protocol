# Materios B3 — Live storage proof observation — 2026-12-05

Status: **LIVE RECEIPT-MAP STORAGE PROOF VERIFIED / ANCHOR AND FINALITY NOT VERIFIED**

This report records the completed GitHub Actions run and the exact boundary demonstrated by its artifact. It does not promote B3-B to PASS and does not close B3.

## 1. Workflow provenance

- Workflow: [Materios B3 execution-proof verifier #47494385410](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/47494385410)
- Workflow checkout SHA: `2704a061b53e9a0257a38cc2e6a9f24771c50b45`
- Branch at report time: `work/b3-materios-provenance-evidence`
- Branch HEAD after the prior conformance note: `6cebe9c766ae743409c05754a6d1e39d34b1f071`
- Live storage artifact: `materios-b3b-live-storage-proof`, artifact ID `15921926967`
- Artifact ZIP SHA-256: `122c8fba26294973ee7deb477a90c422e2ac820e0ec7c8647b516e84bd2b6fde`
- Evidence JSON SHA-256: `0xc0304da8665f035adab30d3128fbf9367437c450f3a85de100ec85253bf11552`

The run completed with:
- `finalized-state-capture`: success;
- `live-storage-proof`: success;
- `verifier`: success;
- `real-grandpa-witness`: failure.

The Rust verifier job passed 11 library tests and 3 additional tests. The live-proof job also ran the native storage-proof verifier against the captured artifact and reported:
- `B3_B_STORAGE_PROOF_VALID=true`
- `B3_B_STORAGE_KEY_EXISTS=true`
- `B3_B_STORAGE_VALUE_MATCH=true`
- `B3_B_STATE_ROOT_BOUND=true`
- `B3_B_RESULT=PASS`

## 2. What the live proof actually proves

The capture source constructs the key using:
`twox128("OrinqReceipts") || twox128("Receipts") || blake2_128(receiptId) || receiptId`.

Therefore the demonstrated storage item is:

**`OrinqReceipts::Receipts[receiptId]`**

It is not `OrinqReceipts::Anchors[anchorId]`.

Observed artifact fields:
- receipt ID: `0x6df39f4e898b0f890b9357f23f953dc38acc242107e86f830b7e8473c2c92f58`;
- block used for the storage read: `3,022,940`;
- block hash: `0xcd11a5b3919734daba96516d97c6a49443c6ecdc9d2c5619b40aeda895d8c340`;
- state root: `0x23ca64a9479dea9fa9e3a4b2f3b784d661f4cdaa9d87ab92a3416d6c46a92572`;
- storage key length: 80 bytes;
- storage value length: 330 bytes;
- proof nodes: 10;
- SCALE proof length: 3,266 bytes.

The storage proof verifier authenticated that this exact key resolves to this exact value under the supplied state root. It rejects malformed SCALE, trailing bytes, a wrong root, an absent key, or a value mismatch.

## 3. What remains unproven

The artifact's `finalized_head_observation` is an RPC observation at block `3,022,948` that reports it covers block `3,022,940`. This is not an independently verified GRANDPA finality proof.

The artifact sets `receipt.certification.signers` to `0`; that field is not evidence of an authenticated signer set or quorum. In the automatic-discovery path, the capture reads the receipt-map value from the observed finalized head, extracts its nonzero availability-certificate hash, and then proves the storage read at that observed block. It does not acquire or verify the certificate's signer attestations.

The same run's GRANDPA witness step ended with:
`NO_REAL_GRANDPA_JUSTIFICATION_FOUND_IN_DENSE_SCAN`.
The scan covered 1,025 blocks, `3,021,915–3,022,939`, and found no usable justification. The historical WebSocket candidate at `2,509,824` was not accepted because it could not be matched by HTTP or a verified local snapshot. The snapshot-state probe independently classified that candidate as outside the retained 256-block state window.

This run therefore does not authenticate:
- finality of the observed block/header;
- historical authority-set membership or authority history from genesis;
- `OrinqReceipts::Anchors[anchorId]`;
- the canonical binding from Beacon round/checkpoint to the exact `anchorId`;
- runtime selection inputs or native authority-transition execution proof.

## 4. Gate decision

| Gate | Status | Evidence-based reason |
| --- | --- | --- |
| B3-A — GRANDPA finality and authority provenance | **OPEN** | No accepted real GRANDPA justification or genesis-rooted authority history |
| B3-B — storage / Anchor | **PARTIAL** | Live receipt-map proof verified, but the required Anchor map entry and its canonical round/checkpoint binding are still absent; finality is not independently authenticated |
| B3-C — RootProof composition | **OPEN** | No composed proof binds authenticated finality, the exact AnchorRecord, authority transition/runtime evidence and consumer checkpoint semantics |
| Overall B3 | **OPEN / NOT APPROVED** | B3-A and composition acceptance gates have not passed |

## 5. Next executable gate

Do not repeat the successful `Receipts[receiptId]` scan as a substitute for the missing object. The next storage task is to obtain a concrete `anchorId` from the canonical Beacon round/checkpoint binding, derive the exact `OrinqReceipts::Anchors[anchorId]` key, capture that value and its read proof at the same candidate checkpoint, and bind the state root to an independently authenticated finality witness.

Until that chain of bindings exists, preserve B3-B as PARTIAL and overall B3 as OPEN.

## 6. Non-regression

No changes to Plutus V3, Reveal semantics, PRE-RICH economics, the 500× multiplier, Materios selector semantics, or authority-selection policy are part of this evidence update.
