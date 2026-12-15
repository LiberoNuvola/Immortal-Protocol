# Materios B3 — operator environment recheck — 2026-12-15

## Classification

**Read-only environment inventory / evidence-source qualification.** This report records a local recheck of the previously identified archive-state candidate and the locally present Materios operator-kit directory. It does not change Materios, IMMORTAL protocol semantics, or any running service.

## 1. Repository and branch provenance

- Repository: `LiberoNuvola/Immortal-Protocol`
- Work branch: `work/b3-materios-provenance-evidence`
- Confirmed branch tip: `79c1c5a6bd125d3f734b7af07765a8a1595572bf`
- The branch is identical to that recorded tip (zero commits ahead/behind the recorded SHA).
- Compared with current `main`, the work branch is **DIVERGED**: 1,859 commits ahead and 13 commits behind. The branch must not be blindly merged or rebased; inspect the 13 main-only commits and preserve the Workstream A / Workstream B boundary before any integration.

## 2. Previously recorded RocksDB candidate

The earlier checkpoint referred to:

`C:\Users\M&M\Downloads\materios-preprod-rocksdb-work\db\full`

The current Windows profile visible on the host is `C:\Users\Nitropc`, not `C:\Users\M&M`.

Read-only checks on 2026-12-15 found:

- `C:\Users\Nitropc\Downloads` exists; its top-level listing does not contain `materios-preprod-rocksdb-work`.
- A filename search for `materios-preprod-rocksdb-work` under `C:\Users\Nitropc` completed with **0 matches**.
- The exact previously recorded path is therefore **NOT PRESENT AT THE RECORDED LOCATION**.

This is not proof that no copy exists elsewhere on another drive or external volume. The old candidate's pruning mode remains **UNCLASSIFIED**; do not infer archive capability or reuse the earlier `Constrained(256)` result from a different database.

## 3. Locally present Materios operator kit is not a full node

The directory `C:\Users\Nitropc\materios-operator-kit` contains the public Materios External Validator / attestation-daemon kit.

Its README explicitly states that an operator does **not** need to run a Materios blockchain node. The daemon connects to the public RPC and blob gateway, observes receipts, and can submit committee attestations. This is not the Full Validator / Full Node required by the B3 local proof-acquisition route.

An archived diagnostics directory named `materios-evidence-attestor-1-20261010T051242Z` contains a snapshot dated 2026-10-10. It records:

- `CHECKPOINT_ENABLED=false`;
- `bestBlock=2,220,784`, `finalizedBlock=2,220,782`;
- `certsSubmitted=0` in that captured status;
- health/ready responses marked OK at capture time.

These are **historical snapshot values**, not current runtime measurements. The snapshot does not contain a historical Anchor trie proof or a GRANDPA justification for target block 1,856,408. No daemon command, transaction, restart, or service configuration was performed during this recheck.

## 4. Existing B3 artifacts — do not recreate

The following work is already present on the B3 branch:

- `docs/research/B3-C-ROOTPROOF-VERIFICATION-CONTRACT-v1.md` — frozen non-normative RootProof contract.
- `docs/research/B3-C-SUCCINCT-BENCHMARK-CONTRACT-v1.md` — benchmark contract.
- `docs/04-verification/MATERIOS-B3-COMPOSITION-TEST-CONTRACT-v1.md` — composition and adversarial acceptance contract.
- `docs/04-verification/MATERIOS-B3-LOCAL-OPERATOR-CLI-PROOF-v1.md` — local FullClient proof-acquisition design, **DESIGN FROZEN / NOT APPLIED**.
- `docs/04-verification/MATERIOS-B3-LIVE-STORAGE-PROOF-2026-12-05.md` — current evidence ledger for the 5 December live receipt proof and historical Anchor gap.

No new RootProof contract, selector, verifier, proof system, or synthetic vector is introduced by this recheck.

## 5. Evidence classification and gate impact

| Item | Classification | B3 impact |
|---|---|---|
| Local operator-kit README | Source/documentation observation | Confirms the installed kit is an attestor daemon, not a full node |
| 2026-10-10 attestor snapshot | Historical operational snapshot | Does not establish current status, historical state, or GRANDPA proof |
| Missing RocksDB candidate at recorded profile path | Read-only filesystem observation | Previous local candidate cannot be used from that path; no pruning classification |
| Mainnet genesis docs in the 2026-12-14 Flux Point digest | User-supplied external documentation update | Does not authenticate the separate Preprod target or its historical authority/state |
| Aegis scheduled-campaigns TypeScript port | Unrelated external development | No B3 impact |

Gate statuses remain unchanged:

- **B3-A: OPEN** — no accepted real GRANDPA justification and genesis-rooted authority history for the target; native selector execution proof remains unmaterialized.
- **B3-B: PARTIAL** — recent `Receipts[receiptId]` storage proof is valid, but the exact historical `Anchors[anchorId]` proof at block 1,856,408 is still missing.
- **B3-C: OPEN** — no real composed RootProof binds authenticated finality, the exact historical AnchorRecord, authority/runtime evidence, and consumer checkpoint semantics.
- **Overall B3: OPEN / NOT APPROVED**.

## 6. Next executable gates

1. Locate or reacquire an archive-capable, consistent Materios state database from an identified source. Do not treat the missing path as an invitation to rebuild or modify Materios.
2. Run the existing read-only pruning-mode inspector against that exact database. Record the database identity and result; keep **UNCLASSIFIED** until established.
3. Only if archive state is actually available, run the existing `capture:anchor` path against the exact historical target:
   - block number: `1,856,408`;
   - block hash: `0x7db6da35478aa3b56cba56bfbff4feeab7287f2d580df03548528d894cfdf44e`;
   - previously observed StateRoot: `0x82500209387c4322ecf0aa877bc3ba09d35f719664c35d90a7fb5165da46e9b3`;
   - anchor ID: `0x01b459db196564ea1768e71663b4caa2439279839c52e758f605a5fbd6026b55`.
4. Independently verify the returned trie proof against the exact header StateRoot.
5. Separately acquire a real GRANDPA justification, genesis-rooted authority history, and native selector execution proof for the relevant transition. Do not treat a storage proof as finality evidence or vice versa.
6. Reconcile the 13 main-only commits before changing the B3 branch ancestry. Do not merge unrelated Workstream A changes automatically.

## 7. Non-regression

No Materios source, node, operator configuration, deployment, or on-chain state was changed. No transaction was submitted. No changes were made to IMMORTAL authority-selection semantics, V3, Reveal, PRE-RICH economics, or the 500× multiplier.
