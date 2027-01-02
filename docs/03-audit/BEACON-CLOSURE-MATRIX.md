# PRE-RICH Beacon Closure Matrix

**Branch:** `work/immortal-green-closure`  
**Scope:** B1 / B2 / B3 Beacon architecture  
**Purpose:** close the evidence bookkeeping without claiming cryptographic closure that has not been demonstrated.

## Canonical rule

The Beacon ladder is:

`B1 -> B2 (optional) -> B3`

- **B1** — authorized publisher.
- **B2** — committee attestation.
- **B3** — publisher-independent canonical-state proof.

The downstream game pipeline is intentionally unchanged across the ladder: canonical Beacon -> ticket seed -> deterministic game result.

## Closure matrix

| Layer | What is established | Closure status | Remaining condition |
|---|---|---|---|
| **B1 — Authorized** | Beacon derivation and parts of Pending→Ready validation exist, but Registry initialization/publisher binding and reference provenance are not authenticated. Haskell CEK and local-Yaci adversarial evidence confirms counterfeit Pending/Ready acceptance, Registry Value mutation and round mismatch. | **BLOCKED / P0 Registry identity** | Factory-authenticated per-round identity; exact/unique reference checks in Issue and SyncBeacon; immutable publisher binding; round and full Value continuity. Governance and canonical target derivation remain independent prerequisites for trustless OpenRound. |
| **B2 — Attested** | The trust model and threshold-attestation concept are specified as a transitional model. B2 does not remove the underlying-source canonicality problem by itself. | **CLOSED AS ARCHITECTURAL MODE / NOT DEPLOYED** | No B2 deployment is claimed. A live B2 implementation would require its own normative attestation format, threshold semantics, and evidence. |
| **B3 — Canonical** | Domain separation, deterministic Beacon derivation, 20,000-domain rejection sampling, replay vectors, round/target binding, and the proof/anchor architecture are established. | **GREEN INTERNAL / EXTERNAL PROOF OPEN** | Publisher-independent Materios finality + storage proof + Cardano-verifiable canonicality must still be executed and evidenced. |


## 2026-11-15 — B1 Registry identity and publisher boundary reclassified

The B1 cryptographic derivation and the security of a particular Registry instance are separate claims. The deterministic `deriveBeacon` function can correctly bind a target, `mcHash` and Materios context without proving that those values came from an authentic Registry transition.

Exact local evidence on the current IMMORTAL branch includes:

- Cardano Integration Lab run [`43678893383`](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/43678893383), source SHA `53edd61177968ad4f2e1d0dc761c9c5d152bab1e`: T01b Yaci step **SUCCESS**. Ordinary payment created a Ready-shaped Registry output without Registry validator execution; balanced RegistryPublish accepted a 6M→5M lovelace Value change and accepted `brRound=41` with `btRound(target)=42`.
- In the same run, compiled Haskell V2 adversarial CEK suite **PASS as a test harness**, with findings classified as `CHARACTERIZATION`: positive-price MintPolicy accepts buyer-controlled Pending Registry reference; SyncBeacon accepts fake Ready (including attacker-chosen but correctly derived context), empty commitment/context, same-payment-ScriptHash address with alternate staking credential, and multiple matching references (first match).
- Aiken Plutus V3 SyncBeacon Yaci harness completed with `FAKE_READY_ACCEPTED=true` and `REFERENCE_AMBIGUITY_ACCEPTED=true`. This is separate V3 evidence, not Haskell V2 T04.
- The Counter lookalike Yaci step failed before transaction construction because the test harness expected `CML.StakeCredential.from_scripthash`, which is absent from the Lucid CML surface in that runtime. That harness failure is not a Registry ledger rejection and does not reverse the independent B0 step success.

These are synthetic local-devnet/CEK results, not Preprod/Mainnet qualification. The Haskell V2 native-ledger SyncBeacon twin T04 remains resource-blocked by the measured 16,443-byte parameterized validator against the 16,384-byte transaction limit. Registry authenticity, Issue acceptance and production issuance remain unqualified.

**Interpretation:** retain B1 as an explicitly named authorized-publisher trust profile, but do not describe the current Registry implementation as an authenticated/operational B1 instance or mark it release-green. This correction does not change B2, the internal Beacon derivation/game algorithm, Reveal, or the independent B3 external-proof requirements.

## What we must not claim

B1 is not B3.

A deterministic hash of Materios context does not by itself prove that the context is canonical.

A real Materios checkpoint is evidence for the proof pipeline, not by itself a B3 proof.

The browser, frontend, relayer, ordinary backend, or external adapter must never become the B3 root of trust.

## B3 exact remaining chain

The only remaining B3 chain is:

```
real Materios finalized checkpoint
        ↓
GRANDPA finality evidence
        ↓
canonical state / storage proof
        ↓
publisher-independent proof
        ↓
Cardano verifier
        ↓
CanonicalBeaconAnchor
        ↓
BeaconRegistry
        ↓
Beacon
```

This matrix therefore closes the **three Beacon work classifications** without converting an unresolved external cryptographic witness into a false green status.

## Frontend implication

The public frontend must expose the observed Beacon mode explicitly:

- `B1 — AUTHORIZED`
- `B2 — ATTESTED`
- `B3 — VERIFIED`

It must never display B3 merely because B3 code paths exist. The displayed mode must come from the authoritative deployment/round declaration.

## Evidence references

- `plutus/Beacon.hs`
- `plutus/BeaconRegistry.hs`
- `src/beacon.ts`
- `PRE-RICH/docs/B3-BEACON-CONFORMANCE-INVESTIGATION.md`
- `docs/archive/B1-B3_evidence/beacon-canonicality-spec.md`
- `verification/pre-rich-gamerules-v1-vectors.json`

**Conclusion:** Beacon architecture is now explicitly classified at the evidence boundary. The remaining B3 item is one external cryptographic/provenance witness, not an undefined collection of frontend or game-rule tasks.

## 2026-10-10 — Real Materios Preprod witness reconnaissance

A real Preprod receipt/anchor chain has now been bound at the provenance level without promoting it to B3 cryptographic closure.

### Verified provenance chain

The observed real receipt is:

`0x552e9e621ad05f0b824b24c36d71b87afbd65387316b7be7406df57d3a598871`

The corresponding certification hash is:

`78c0bbd6a33dd38009858d540b70e02c756f352ffce30bb4feaa0251e161aa8a`

The receipt was observed on-chain in block `1856393`. The checkpoint leaf construction:

`SHA256("materios-checkpoint-v1" || chain_genesis || receipt_id || cert_hash)`

reproduces exactly:

`0x807c464cc9064a73e22d07cbaba9f05a07eaa12a7fba68539d2654c704ba941c`

That leaf is the singleton root of the real batch associated with the receipt and is bound to the first observed anchor:

- anchor block: `1856408`
- anchor block hash: `0x7db6da35478aa3b56cba56bfbff4feeab7287f2d580df03548528d894cfdf44e`
- anchor id: `0x01b459db196564ea1768e71663b4caa2439279839c52e758f605a5fbd6026b55`
- content/root hash: `0x807c464cc9064a73e22d07cbaba9f05a07eaa12a7fba68539d2654c704ba941c`
- manifest hash: `0xebd2ea0e0e463344c3caecf6d97279ef87077737adc997570afa8a26c1febeb8`

The current `OrinqReceipts::Anchors[anchor_id]` value was also observed with matching content hash, root hash and manifest hash. The upstream runtime path for `submit_anchor` stores the record under a new anchor id and rejects duplicate ids, so this is an immutable-anchor binding for this witness.

### Exact B3-B target

The remaining state-authentication witness is now narrowed to one exact object:

`Anchor block 1856408 -> header StateRoot -> Anchors[anchor_id] storage proof -> exact AnchorRecord`

The public Materios Preprod RPC serves the historical header, but the state at block `1856408` is pruned. Therefore both historical `state_getStorage` and historical `state_getReadProof` fail with `UnknownBlock: State already discarded`.

This is a **state-retention/infrastructure blocker**, not an unresolved storage-key derivation problem.

A conforming B3-B witness therefore requires an archive/full-state Materios node (or an equivalent independently retained historical-state source) from which the verifier can obtain:

1. the exact header and StateRoot for block `1856408`;
2. the exact `Anchors[anchor_id]` value;
3. the native storage proof for that key at that block;
4. an offline proof verification against the exact StateRoot.

### B3-A remains separate

The same real anchor finding does **not** establish GRANDPA finality for block `1856408`.

The currently exposed public RPC does not provide `grandpa_proveFinality`, so the B3-A requirement remains:

`exact checkpoint -> real GRANDPA justification -> authenticated authority-set state/transition -> independent verification`

No B3 GREEN claim is made from the receipt/anchor lineage alone.

### Current classification

| Evidence component | Status |
| --- | --- |
| Real receipt observed | **FOUND** |
| Real availability certificate bound to receipt | **FOUND** |
| Real checkpoint leaf recomputed | **FOUND / independently reproducible** |
| Real anchor identified and bound to leaf/root | **FOUND** |
| Current AnchorRecord observed | **FOUND** |
| Historical StateRoot at anchor block | **HEADER AVAILABLE / STATE PRUNED** |
| Historical `state_getReadProof` | **BLOCKED BY STATE RETENTION** |
| GRANDPA finality proof for anchor block | **OPEN** |
| Authority-set provenance/transition proof | **OPEN** |
| Publisher-independent B3 closure | **OPEN** |

This reconnaissance does not alter V3, Reveal, EEV semantics, B2 semantics or Beacon 4 status. It only replaces the previous generic “real fixture open” statement with a concrete, reproducible partial witness and a precisely identified infrastructure boundary.

## 2026-12-20 — Aiken V3 SyncBeacon cardinality hardening (Yaci verified; provenance still open)

The paired B1 Aiken V3 qualification on Cardano Integration Lab [run #2956](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50633241518) completed its five action branches, but its original 14-case SyncBeacon characterization reported both `fakeReadyAccepted=true` and `multipleRegistryReferencesAccepted=true`, with `deploymentGateClosed=true`.

### Source hardening and direct tests

Commit [`9789b2a`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/9789b2a9147a4dd89ab7bff3b3f4ea46933064c6) changes only the isolated Aiken V3 SyncBeacon candidate in `poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak`: `read_registry` filters all reference inputs matching the configured Registry script credential and accepts only exactly one. The change removes order-dependent first-match selection; it does not authenticate the referenced output's creation because a reference input does not execute the Registry spending validator.

Commit [`4d4a896`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/4d4a89623894d4742ab48375e00b5066783a245d) adds six direct tests: exactly one matching reference is accepted; no reference, two identical references, good-then-conflicting references, conflicting-then-good references, and a wrong Registry script credential are rejected. Aiken B1 PrizePool Claim Slice [run #75](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637141287) passed with 248 checks, 0 errors, 4 warnings. Exact-source Claim Slice [run #76](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525107) passed with **254 checks, 0 errors, 4 warnings** and generated the Plutus V3 blueprint.

### Exact-source native-Yaci retest

Cardano Integration Lab [run #2958](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525096) completed successfully on exact Aiken source commit `4d4a89623894d4742ab48375e00b5066783a245d`. The 14-case SyncBeacon characterization evidence ID is `e76d8105c94302e5b17e42a7b609feb23674addd11ac657ad62f568d106272f3`.

| Property | Observed result |
|---|---|
| `multipleRegistryReferencesAccepted` | `false` |
| `invalidRegistryReferenceAccepted` | `false` |
| `duplicateStructureAccepted` | `false` |
| `immutableMutationAccepted` | `false` |
| `valueMutationAccepted` | `false` |
| `fakeReadyAccepted` | `true` |
| `deploymentGateClosed` | `true` |

The multi-reference ambiguity is therefore **closed for this Aiken candidate on the ephemeral local Yaci ledger**. The unauthenticated Ready-shaped Registry remains accepted and is still a confirmed P0 release blocker. This result is not Preprod/Mainnet qualification and does not authenticate B1 external data.

### Cross-implementation boundary

The canonical Haskell V2 `plutus/PrizeValidator.hs::readRegistry` and `plutus/MintPolicy.hs::readRegistry` still use first-matching Registry script-credential selection. No Haskell change is included in the Aiken candidate; do not claim V2/V3 parity. The seven-field Haskell `BeaconRegistryDatum` still has no authenticated Factory/round identity token, while `src/createRound.ts` still accepts caller-supplied target and relayer values. The Factory STT remains a non-normative design candidate and has not been implemented.

**Current status:** Aiken V3 Registry-reference cardinality — source, unit/context and local-Yaci PASS; fake-Ready provenance — FAIL / P0; canonical Haskell V2 and MintPolicy read semantics — unresolved; Registry initialization and Factory identity — design only. The deployment gate remains closed. No main merge or Preprod/Mainnet deployment is authorized by this evidence.


## 2027-01-02 — B3-A full-proof capture and B3-B recent storage evidence

The B3-A capture/verifier work is isolated in
[PR #77](https://github.com/LiberoNuvola/Immortal-Protocol/pull/77). The branch
integrates the existing outer SCALE `FinalityProof` decoder and full
`verifyFinalityProof` path into the real witness capture. It preserves the
requested checkpoint `B`, the SDK proof's justified descendant `F`, and the
ordered `unknown_headers` bridge `(B,F]`. It does not promote the authority
snapshot returned by RPC into trusted authority provenance.

### B3-A evidence — Actions run #221

[Run #221](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53276798913)
completed with an overall **FAIL** because the required
`real-grandpa-witness` job failed closed:

| Check | Result | Interpretation |
|---|---|---|
| GRANDPA typecheck | **PASS** | Capture/verifier TypeScript types compile. |
| GRANDPA unit/adversarial tests | **147/147 PASS** | 15 Vitest files passed, including missing/disconnected bridge negatives. |
| Rust verifier job | **PASS** | Existing Rust storage/execution verifier suite passed. |
| Checkpoint TypeScript | **PASS** | Existing checkpoint collector checks passed. |
| Real GRANDPA witness | **BLOCKED** | No justification source exposed by public Materios endpoints. |

Both public endpoints returned `justifications: null`; the 768-block dense
scan found no attached FRNK justification. `grandpa_proveFinality` and
`grandpa_subscribeJustifications` returned `METHOD_NOT_FOUND`. The diagnostic
artifact records `BLOCKED_GRANDPA_RPC_METHODS_NOT_EXPOSED`:
[diagnostic artifact](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53276798913/artifacts/18456747492).

Direct inspection of Materios `main` at
`da43bd781511546659d503b3adf6b9499626d60f` confirms that the node already
declares `sc-consensus-grandpa-rpc` and creates `grandpa_link`, but its RPC
builder passes only `client` and `pool`; the SDK GRANDPA module is not
registered. The exact two-file SDK-pinned wiring proposal is in
[MATERIOS-B3-GRANDPA-UPSTREAM-RPC-WIRING-PATCH-2027-01-02.md](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/b3a-finality-proof-capture-20270102/docs/04-verification/MATERIOS-B3-GRANDPA-UPSTREAM-RPC-WIRING-PATCH-2027-01-02.md).
It reuses the same authority set, justification stream and voter state as the
running voter. The current connected GitHub account has read-only permission
on `Flux-Point-Labs/materios`; no upstream source change or PR has been made.

**B3-A status remains OPEN:** implementation-side capture/verification is
improved and synthetic tests pass, but there is no real GRANDPA witness from
the public service and authority-set provenance/transitions are not
authenticated.

### B3-B evidence — recent receipt proof passed, historical PRE-RICH anchor still blocked

In the same workflow, the `live-storage-proof` job completed **PASS** for a
recent certified receipt, not for the PRE-RICH anchor from the 2026-10-10
reconnaissance:

- receipt ID:
  `0x2139ecd606575065f37a2920fa302067136dbe2307fb7b79741393771a31dd28`;
- `AvailabilityCertified` block: **3,400,206**;
- certified block hash:
  `0xf78d70cd4d620a4e317b3247de1ae915819b5591e97f5eb495ff53eadf8c475f`;
- storage proof: **11 nodes**, **3,634 bytes** SCALE;
- Rust result: `SUBSTRATE_STORAGE_PROOF_VALID=true`,
  `B3_B_STORAGE_PROOF_VALID=true`, `B3_B_RESULT=PASS`;
- event proofs for `ReceiptSubmitted` (3,400,205) and
  `AvailabilityCertified` (3,400,206) also passed Rust verification; the
  event signer set matched the event indexer and met the on-chain threshold
  of 2.

Artifact:
[recent-receipt B3-B storage evidence](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53276798913/artifacts/18457273163).

The same run's explicit historical-state probe returned
`UnknownBlock: State already discarded` for both public endpoints at block
**2,507,143**, for both historical `state_getStorage` and
`state_getReadProof`. The two endpoints reported the same genesis hash.

This recent-receipt PASS validates the live collector, native read-proof
verification and event-proof path on recent state. It does **not** close the
specific requirement:

`block 1856408 StateRoot -> OrinqReceipts::Anchors[anchor_id] -> exact AnchorRecord`

The historical PRE-RICH AnchorRecord proof at block **1,856,408** remains
**BLOCKED** by the missing historical trie state. The earlier real anchor
lineage remains useful provenance evidence but is not a storage proof.

### Updated B3 closure classification

| Component | Current status |
|---|---|
| Outer GRANDPA FinalityProof capture and verification integration | **IMPLEMENTED / UNIT TESTS PASS** |
| Real Materios GRANDPA witness on public RPC | **BLOCKED — METHODS NOT EXPOSED** |
| Genesis authority trust anchor | **OPEN** |
| Authenticated authority-set transition chain | **OPEN** |
| Recent receipt storage proof against supplied StateRoot | **PASS** |
| Recent System.Events storage proofs | **PASS** |
| Historical PRE-RICH AnchorRecord proof at block 1,856,408 | **BLOCKED — STATE PRUNED** |
| PRE-RICH round → checkpoint → anchor semantic binding | **OPEN** |
| Publisher-independent B3 / Cardano-verifiable composition | **NOT QUALIFIED** |

A passing proof component at a recent block must not be used to claim a
historical anchor proof, a GRANDPA proof, or overall B3 closure. No Plutus V3,
Beacon economics, B1 Registry semantics, or Cardano deployment state is changed
by this evidence update.
