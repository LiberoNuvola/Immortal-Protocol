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

## 2026-12-20 — Aiken V3 SyncBeacon reference uniqueness hardening (Yaci proof pending)

The paired B1 Aiken V3 qualification on Cardano Integration Lab [run #2956](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50633241518) is complete, but it does not close the separate Registry-authenticity finding. That run's 14-case SyncBeacon characterization reported `fakeReadyAccepted=true` and `multipleRegistryReferencesAccepted=true`, with `deploymentGateClosed=true`.

### Narrow source hardening

Commit [`9789b2a`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/9789b2a9147a4dd89ab7bff3b3f4ea46933064c6) changes only the isolated Aiken V3 SyncBeacon candidate in `poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak`: `read_registry` now filters all reference inputs matching the configured Registry script credential and accepts only exactly one. Zero matches or multiple matches return `None`; reference order can no longer select a valid first entry while hiding another conflicting Registry.

The code comment explicitly preserves the trust boundary: a reference input does not execute the Registry spending validator. Exact credential matching plus uniqueness therefore does **not** prove that the Registry UTxO was created by an authenticated Registry transition.

Exact-source Aiken B1 PrizePool Claim Slice [run #75](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637141287) on commit `9789b2a9147a4dd89ab7bff3b3f4ea46933064c6` succeeded: **248 checks, 0 errors, 4 warnings**, and the Plutus V3 blueprint build succeeded. This is compile/unit/context evidence only; it is not the native-Yaci adversarial re-test.

Cardano Integration Lab [run #2957](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637141280) was created for the exact same commit and is still in progress at the last observation: step 7, Setup canonical Plutus CI, was active; step 44, Aiken V3 SyncBeacon adversarial local-Yaci characterization, had not run yet. Therefore the expected property `multipleRegistryReferencesAccepted=false` is **not yet ledger-confirmed** for this patch.

### Remaining security blocker — unauthenticated Registry provenance

The false-Ready case is structurally different and remains open. The trace creates a Ready-shaped datum by ordinary payment to an address with the Registry script credential; no Registry validator is attached or executed. A `reference_input` only supplies data to the spending validator. The seven-field `BeaconRegistryDatum` contains round, target, status, beacon value, `mcHash`, Materios context and relayer PKH, but no authenticated instance identifier or state-token commitment. Merely requiring a non-empty `relayer` or matching `relayer` to an arbitrary signer would not solve this: an attacker can create a synthetic datum naming their own PKH and sign with that key.

The existing governance design note `docs/COORDINATION/AGENT-B-GOVERNANCE-PRE-SNAPSHOT-AND-BEACON-TARGET-TRUSTLESS-GAP-2026-11-08.md` identifies a Factory STT as a candidate for per-round uniqueness/replay prevention, but explicitly says it is not implementation authority and cannot be called trustless until governance/configuration and canonical `BeaconTarget` derivation are authenticated. The older `docs/archive/B1-B3_evidence/beacon-trust-model.md` also warns that an NFT alone is not sufficient: its minting/creation authority and binding to one canonical round must be authenticated.

Do not close fake-Ready by inventing a Registry NFT, reusing the Oracle publisher key as the Registry authority, or silently changing the existing seven-field datum. The governed work unit must specify authenticated Registry creation/initialization, immutable B1 publisher identity, unique per-round state and value continuity, the Issue/MintPolicy reference checks, SyncBeacon reference checks, and the canonical target/configuration boundary. The canonical Haskell V2 path currently has the same first-match / script-credential reference weakness and remains a separate differential/security work item.

**Current classification:** multiple-reference ambiguity has an Aiken source hardening patch and exact-source compile PASS; native-Yaci verification is pending in run #2957. Unauthenticated Ready-shaped Registry provenance remains a confirmed release blocker. B1 remains **BLOCKED / P0 Registry identity**; no production or Preprod deployment is authorized.

### Exact-source unit/context tests added after the initial uniqueness patch

Commit [`4d4a896`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/4d4a89623894d4742ab48375e00b5066783a245d) adds six direct tests beside `read_registry`: exactly one matching Registry is accepted; no reference, two identical references, good-then-conflicting, conflicting-then-good, and a wrong script credential are rejected. The Aiken B1 PrizePool Claim Slice [run #76](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525107) completed successfully on that exact source commit: **254 checks, 0 errors, 4 warnings**, and `aiken build` generated the Plutus V3 blueprint.

The Cardano Integration Lab [run #2958](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525096) is running on the same commit, but at the last observation it had only completed steps 1–6; step 7, Setup canonical Plutus CI, was still active and SyncBeacon Yaci characterization step 44 was pending. Thus the six direct Aiken tests are PASS; the native-Yaci adversarial re-test remains pending. Earlier run #2957 on commit `9789b2a` was cancelled when this newer push entered the workflow's branch-level concurrency group; it is not counted as a failure or as a completed Yaci test.
